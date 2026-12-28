// The app's own account over a song or an artist's page: what's written on it, and hiding, banning or deleting it.
// (Who is asking was checked before this, in full-access.js, and is again in the database: app_full_music.)
import { openCopy } from './closed-files.js';
import { createSupabaseStorage } from './supabase-db.js';
import { wavesStart } from './faces.js';
import { dropPictures, gifStop } from './old-pictures.js';
import { REASONS } from './powers.js';
import { songWords } from './song-edit.js';

const NO = { no: ['Not allowed.', 403], gone: ['Not found.', 404], mark: ['Not allowed.', 403], reason: ['Pick a reason.', 400] };
const ACTS = { track: ['hide', 'show', 'delete'], artist: ['hide', 'show', 'ban', 'unban', 'delete'] };
const HANDLE = /^(?=.{1,24}$)[A-Za-z0-9](?:[A-Za-z0-9._]*[A-Za-z0-9])?$/;
const SONG = 'id,title,artist_id,published,lyrics,description,genre,caption,record_label,released_at,explicit,allow_comments,allow_downloads,artwork_url,media_url,canvas_url,raw_path,youtube_id';
const first = (rows) => (rows || [])[0] || null;
const lines = (v) => String(v || '').split(/\s+/).filter(Boolean);
const linksOf = (a) => [...lines(a.channel_url), ...lines(a.topic_url), ...lines(a.spotify_url)];

async function optionsOf(db, kind, row) {
  const held = first(await db.select('app_full_holds', 'select=was&kind=eq.' + kind + '&ref=eq.' + Number(row.id) + '&limit=1'));
  if (kind === 'track') return { edit: true, ...(held ? { hide: 'show' } : Number(row.published) ? { hide: 'hide' } : {}), delete: 'delete' };
  const who = row.account_id ? first(await db.select('app_listeners', 'select=id,locked,owner_account&id=eq.' + Number(row.account_id) + '&limit=1')) : null;
  if (Number(row.owner) || who?.owner_account || [6, 19].includes(Number(who?.id))) return { edit: true };
  const banned = who ? who.locked === 'ban' : Boolean(held?.was?.ban);
  return { edit: true, ...(held?.was?.ban ? {} : held ? { hide: 'show' } : Number(row.published) ? { hide: 'hide' } : {}), ban: banned ? 'unban' : 'ban', ...(who ? {} : { alone: true }), delete: 'delete' };
}

/** A song's or a page's files, once it's gone: only ours, and only those nothing else shows or plays. */
export async function dropFiles(db, env, links, storage) {
  const files = [...new Set(links.map((v) => String(v || '').replace(/^\/media\//, '')).filter((p) => /^(audio|closed\/audio|covers|canvas|artists|faces)\/[\w.-]+$/.test(p) || /^waves\/19\/[\w.-]+$/.test(p)))];
  for (let i = 0; i < files.length; i += 100) {
    const part = files.slice(i, i + 100);
    // (Not sure what's still used: they stay.)
    const [used, songs] = await Promise.all([db.rpc('app_files_used', { p_paths: part }), db.select('app_tracks', 'select=media_url,canvas_url&or=(' + ['media_url', 'canvas_url'].map((k) => k + '.in.(' + part.map((p) => '"/media/' + p + '"').join(',') + ')').join(',') + ')')]);
    if (!Array.isArray(used)) return;
    const kept = new Set([...used.map((r) => (typeof r === 'string' ? r : r?.app_files_used)), ...(songs || []).flatMap((s) => [s.media_url, s.canvas_url]).map((v) => String(v || '').replace(/^\/media\//, ''))]);
    const go = part.filter((p) => !kept.has(p)); if (go.length) await storage(env).removeMany(go);
  }
}
async function filesOf(db, artist) {
  const all = []; for (let at = 0; ; at += 1000) { const rows = (await db.select('app_tracks', 'select=media_url,artwork_url,canvas_url,raw_path&artist_id=eq.' + Number(artist) + '&order=id.asc&limit=1000&offset=' + at)) || []; all.push(...rows); if (rows.length < 1000) return all.flatMap((t) => [t.media_url, t.artwork_url, t.canvas_url, t.raw_path]); }
}

export async function handleFullMusic({ kind, id, method, request, env, ctx, db, me, reply, fail, body, text, mediaUrl, handleTaken, shut, bump, music }) {
  const track = kind === 'track'; const table = track ? 'app_tracks' : 'app_artists';
  const row = first(await db.select(table, 'select=' + (track ? SONG : '*') + '&id=eq.' + id + '&limit=1')); if (!row) return fail('Not found.', 404);
  if (method === 'GET') {
    const full = await optionsOf(db, kind, row);
    return reply(track
      ? { full, artwork: mediaUrl(row.artwork_url || ''), title: row.title || '', lyrics: row.lyrics || '', audio: mediaUrl(row.media_url || ''), description: row.description || '', genre: row.genre || '', caption: row.caption || '', record_label: row.record_label || '', released_at: String(row.released_at || '').slice(0, 10), explicit: Boolean(Number(row.explicit)), allow_comments: Boolean(Number(row.allow_comments ?? 1)), allow_downloads: Boolean(Number(row.allow_downloads ?? 1)) }
      : { full, avatar: mediaUrl(row.avatar_url || ''), cover: mediaUrl(row.cover_url || ''), name: row.name || '', username: row.username || '', bio: row.bio || '', links: linksOf(row) });
  }
  if (method === 'PATCH') {
    const data = await body(request); let patch = {}; const old = [];
    if (track) {
      const words = songWords(data, text); if (words.wrong) return fail(words.wrong); patch = words.patch;
      if (patch.released_at && !(/^\d{4}-\d{2}-\d{2}$/.test(patch.released_at) && Number.isFinite(Date.parse(patch.released_at)))) return fail('Check the date.');
      if (data.lyrics !== undefined) patch.lyrics = text(data.lyrics, 12000);
    } else {
      if (data.name !== undefined) { patch.name = text(data.name, 80); if (!patch.name) return fail('Write a name.'); }
      if (data.bio !== undefined) patch.bio = text(data.bio, 1500);
      if (data.username !== undefined) {
        const v = text(data.username, 30).replace(/^@/, ''); if (!HANDLE.test(v)) return fail('Usernames are letters or numbers (dots and _ allowed inside).', 400);
        if (v.toLowerCase() !== String(row.username || '').toLowerCase() && (await handleTaken(db, v, Number(row.account_id) || 0, id))) return fail('That username is taken.', 409);
        patch.username = v;
      }
      if (data.links !== undefined) {
        const list = [...new Set((Array.isArray(data.links) ? data.links : []).map((l) => text(l, 300)).filter(Boolean))].slice(0, 12);
        // YouTube's go to the channel (a topic one stays where it was), the rest is the artist on Spotify, Apple Music or Deezer.
        const topic = lines(row.topic_url); const tube = list.filter((l) => /^https:\/\/((www|m|music)\.)?youtube\.com\/./.test(l)); const others = list.filter((l) => !tube.includes(l)); const found = others.map(music.link);
        if (found.some((x) => !x) || found.length > 1) return fail('Check the links.', 400);
        Object.assign(patch, { channel_url: tube.filter((l) => !topic.includes(l)).join('\n'), topic_url: tube.filter((l) => topic.includes(l)).join('\n'), spotify_url: found[0]?.url || '', spotify_id: found[0]?.id || '' });
        for (const k of ['channel_url', 'topic_url', 'spotify_url', 'spotify_id']) if (patch[k] === (row[k] || '')) delete patch[k];
      }
    }
    for (const [k, field] of track ? [['artwork', 'artwork_url']] : [['avatar', 'avatar_url'], ['cover', 'cover_url']]) if (data[k] !== undefined) {
      const p = text(data[k], 200); if (!new RegExp('^waves/' + me + '/[a-z0-9]+(-cover)?\\.(jpg|jpeg|png|webp|gif)$').test(p)) return fail('Send a photo.');
      const no = await gifStop(env, p); if (no) return fail(no, 413);
      patch[field] = '/media/' + await openCopy(createSupabaseStorage(env), p); old.push(p, row[field]); if (track) Object.assign(patch, { artwork_ratio: 1, color: '', cover_checked: true });
    }
    const what = Object.keys(patch); if (!what.length) return fail('Nothing to change.');
    // (Kept in the log as it was, before anything changes.)
    await db.rpc('app_full_note', { p_actor: me, p_kind: kind, p_ref: id, p_account: Number(row.account_id) || null, p_act: 'edit', p_detail: { was: Object.fromEntries(what.map((k) => [k, row[k] ?? null])) } });
    await db.update(table, 'id=eq.' + id, { ...(track ? {} : wavesStart(row)), ...patch }, { returning: false });
    if (old.length) ctx.waitUntil(dropPictures(db, env, old).catch(() => {}));
    if (!track) ctx.waitUntil(Promise.resolve(music.linked(id, row, { ...row, ...patch })).catch(() => {}));
    ctx.waitUntil(bump());
    return reply({ ok: true });
  }
  if (method === 'POST') {
    const data = await body(request); const act = String(data.act || '');
    if (!ACTS[kind].includes(act)) return fail('Not allowed.', 403);
    if (act === 'delete' && data.sure !== true) return fail('Not allowed.', 400);
    const files = act !== 'delete' ? [] : track ? [row.media_url, row.artwork_url, row.canvas_url, row.raw_path] : [row.avatar_url, row.cover_url, row.wave_avatar, ...await filesOf(db, id)];
    const said = await db.rpc('app_full_music', { p_actor: me, p_kind: kind, p_ref: id, p_act: act, p_reason: act === 'ban' ? REASONS[data.reason]?.[0] || '' : '', p_skip: track && act === 'delete' ? [music.skipKey(row.artist_id, row.title)].filter(Boolean) : [] });
    if (said !== 'ok' && said !== 'same') return fail(...(NO[said] || NO.no));
    if (said === 'ok') {
      if (act === 'ban' && row.account_id) ctx.waitUntil(shut(Number(row.account_id)));
      if (files.length) ctx.waitUntil(dropFiles(db, env, files, music.storage).catch(() => {}));
      ctx.waitUntil(bump());
    }
    const now = act === 'delete' ? null : first(await db.select(table, 'select=*&id=eq.' + id + '&limit=1'));
    return reply({ ok: true, full: now ? await optionsOf(db, kind, now) : null });
  }
  return fail('Not found.', 404);
}
