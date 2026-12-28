// The control panel's songs: one page for making a song and changing everything about it, its sound file sent straight to storage
// (song-files.js), and the same done to several at once. (Who is asking was checked before this, in partner-panel.js.)
import { savedLink } from './closed-files.js';
import { dropFiles } from './full-music.js';
import { songWords } from './song-edit.js';
import { handleSongFile } from './song-files.js';

const first = (rows) => (rows || [])[0] || null;
const on = (v) => Boolean(Number(v));
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const OURS = /^\/media\/(uploads|covers|canvas|closed)\/[\w./-]+$/;
const moving = (r) => ['uploading', 'processing'].includes(r.file_state);
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (n) => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');

export async function handlePanelSong({ to, method, request, env, ctx, db, json, picture, tools, me, log }) {
  const fail = (error, status = 400) => json({ error }, status); const later = (job) => ctx?.waitUntil?.(Promise.resolve(job).catch(() => {}));
  const body = () => request.json().catch(() => ({})); const read = async (id) => first(await db.select('app_tracks', 'select=*&id=eq.' + Number(id) + '&limit=1'));
  const artistOf = async (id) => (Number(id) ? first(await db.select('app_artists', 'select=id,name,avatar_url,audio_ok,removed&id=eq.' + Number(id) + '&limit=1')) : null); const free = async (id) => { const a = await artistOf(id); return a && !a.removed ? a : null; };
  /** Gone for good, and never brought in again from where it came. */
  const remove = async (rows) => {
    const skip = rows.flatMap((r) => [r.youtube_id, tools.skipKey(r.artist_id, r.title)]).filter(Boolean);
    if (skip.length) await db.upsert('app_skipped_videos', [...new Set(skip)].map((k) => ({ youtube_id: k, reason: 'Deleted' })), { onConflict: 'youtube_id', returning: false });
    const which = 'in.(' + rows.map((r) => Number(r.id)).join(',') + ')';
    await db.remove('app_full_holds', 'kind=eq.track&ref=' + which, { returning: false }); await db.remove('app_tracks', 'id=' + which, { returning: false });
    later(dropFiles(db, env, rows.flatMap((r) => [r.media_url, r.artwork_url, r.canvas_url, r.raw_path]), tools.storage));
  };

  // A new one: its name and whose it is; the rest is sent like any change to it. (Followers hear once it's out: studio-room.js.)
  if (to === '' && method === 'POST') {
    const data = await body(); const title = text(data.title, 200); if (!title) return fail('Write a title.');
    const artist = await free(data.artist_id); if (!artist) return fail('Pick an artist.');
    const made = first(await db.insert('app_tracks', { artist_id: Number(artist.id), kind: 'frequency', title, from_release: data.release ? 1 : 0, published: 0, announced: false, released_at: new Date().toISOString(), cover_checked: true, short_checked: true }));
    later(log('added', 'song', made?.id, title)); return json({ id: Number(made?.id) });
  }
  // Several at once.
  if (to === 'many' && method === 'POST') {
    const data = await body(); const ids = [...new Set((Array.isArray(data.ids) ? data.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100); if (!ids.length) return fail('Nothing to change.');
    const rows = (await db.select('app_tracks', 'select=id,title,artist_id,published,media_url,artwork_url,canvas_url,raw_path,youtube_id&id=in.(' + ids.join(',') + ')')) || []; let done = rows;
    if (data.act === 'hide') await db.update('app_tracks', 'id=in.(' + ids.join(',') + ')', { published: 0, publish_when_ready: false }, { returning: false });
    else if (data.act === 'show') {
      done = rows.filter((r) => r.media_url || r.youtube_id); for (const r of done) if (!on(r.published)) await tools.letGo(db, 'track', r.id);
      if (done.length) await db.update('app_tracks', 'id=in.(' + done.map((r) => Number(r.id)).join(',') + ')', { published: 1 }, { returning: false });
    } else if (data.act === 'move') { const artist = await free(data.artist_id); if (!artist) return fail('Pick an artist.'); await db.update('app_tracks', 'id=in.(' + ids.join(',') + ')', { artist_id: Number(artist.id) }, { returning: false }); }
    else if (data.act === 'delete') { if (data.sure !== true) return fail('Not allowed.'); if (rows.length) await remove(rows); }
    else return fail('Not allowed.', 403);
    later(log(data.act === 'delete' ? 'deleted' : 'updated', 'song', done.map((r) => r.id).join(',').slice(0, 200), done.length + ' · ' + data.act)); return json({ ok: true, done: done.length });
  }

  const way = to.match(/^(\d+)(?:\/(file|file\/done|sound|pull))?$/); if (!way) return null;
  const row = await read(way[1]); if (!row) return fail('Not found.', 404); const id = Number(row.id); const part = way[2] || '';
  const change = (patch) => db.update('app_tracks', 'id=eq.' + id, patch, { returning: false });

  if (part === 'file' || part === 'file/done') {
    if (!Number(row.artist_id)) return fail('Pick an artist.');
    const done = await handleSongFile({ tid: id, aid: Number(row.artist_id), me, act: part === 'file' ? '' : 'done', method, request, env, ctx: { waitUntil: later }, db, body, reply: json, fail, kick: tools.kick, remover: tools.storage, bump: tools.bump });
    if (done?.ok && part === 'file/done') later(log('updated', 'song file', id, row.title)); return done || fail('Not found.', 404);
  }
  // Its sound taken off: it's hidden, and isn't pulled again unless it's asked for.
  if (part === 'sound' && method === 'DELETE') {
    if (moving(row)) return fail('Wait until the file is ready.', 409);
    await change({ media_url: '', published: 0, audio_tries: 9, audio_error: 'removed', file_state: null, file_note: null, publish_when_ready: false });
    if (row.media_url) later(dropFiles(db, env, [row.media_url], tools.storage)); later(log('deleted', 'song file', id, row.title)); return json({ ok: true });
  }
  if (part === 'pull' && method === 'POST') {
    if (!row.youtube_id || row.media_url) return fail('Nothing to change.'); const artist = await artistOf(row.artist_id);
    if (!on(artist?.audio_ok)) return fail('Turn on “Pull their audio” for this artist first.', 409);
    await tools.pullSoon(env, db, id, row.artist_id); return json({ ok: true });
  }
  if (part) return fail('Not found.', 404);

  if (method === 'GET') {
    const [listens, artist] = await Promise.all([db.count('app_track_listens', 'select=day&track_id=eq.' + id).catch(() => 0), artistOf(row.artist_id)]);
    return json({ id, title: row.title || '', description: row.description || '', lyrics: row.lyrics || '', story: row.story || '', genre: row.genre || '', caption: row.caption || '', record_label: row.record_label || '', youtube: row.youtube_id || '', release: on(row.from_release), released_at: String(row.released_at || '').slice(0, 10),
      explicit: on(row.explicit), allow_comments: on(row.allow_comments ?? 1), allow_downloads: on(row.allow_downloads ?? 1), private: on(row.private), private_code: row.private_code || '', publish_at: row.publish_at || '', published: on(row.published),
      artwork: picture(row.artwork_url || ''), ratio: Number(row.artwork_ratio) || 1, canvas: picture(row.canvas_url || ''), artist: artist ? { id: Number(artist.id), name: artist.name, avatar: picture(artist.avatar_url || '') } : null,
      file: Boolean(row.media_url), audio: picture(row.media_url || ''), fileState: row.file_state || '', pulling: Boolean(row.youtube_id && !row.media_url && Number(row.audio_tries || 0) < 3 && on(artist?.audio_ok)), listens });
  }
  if (method === 'DELETE') { const data = await body(); if (data.sure !== true) return fail('Not allowed.'); await remove([row]); later(log('deleted', 'song', id, row.title)); return json({ ok: true }); }
  if (method === 'PATCH') {
    const data = await body(); const words = songWords(data, text); if (words.wrong) return fail(words.wrong); const patch = words.patch;
    if (patch.released_at && !(/^\d{4}-\d{2}-\d{2}$/.test(patch.released_at) && Number.isFinite(Date.parse(patch.released_at)))) return fail('Check the date.');
    for (const [k, max] of [['lyrics', 12000], ['story', 2000]]) if (data[k] !== undefined) patch[k] = text(data[k], max);
    if (data.release !== undefined) patch.from_release = data.release ? 1 : 0;
    if (data.artist_id !== undefined && Number(data.artist_id) !== Number(row.artist_id)) { if (moving(row)) return fail('Wait until the file is ready.', 409); const artist = await free(data.artist_id); if (!artist) return fail('Pick an artist.'); patch.artist_id = Number(artist.id); }
    if (data.artwork_url !== undefined) { const v = savedLink(text(data.artwork_url, 500)); if (!OURS.test(v)) return fail('Send a photo.'); Object.assign(patch, { artwork_url: v, artwork_ratio: Math.min(3, Math.max(0.3, Number(data.artwork_ratio) || 1)), color: '', cover_checked: true }); }
    if (data.canvas_url !== undefined) { const v = savedLink(text(data.canvas_url, 500)); if (v && !OURS.test(v)) return fail('Send a GIF or a short video.'); patch.canvas_url = v; }
    if (data.youtube_url !== undefined) {
      const v = text(data.youtube_url, 300); const yt = v ? tools.youtubeIdOf(v) : ''; if (v && !yt) return fail('Check the links.');
      const other = yt && yt !== row.youtube_id ? first(await db.select('app_tracks', 'select=id&youtube_id=eq.' + encodeURIComponent(yt) + '&id=neq.' + id + '&limit=1')) : null; if (other) return fail('This YouTube video is already in the app.', 409);
      if ((yt || null) !== (row.youtube_id || null)) patch.youtube_id = yt || null;
    }
    if (data.private !== undefined) { patch.private = data.private ? 1 : 0; if (data.private && !row.private_code) patch.private_code = code(); }
    if (data.publish_at !== undefined) { const at = data.publish_at ? Date.parse(data.publish_at) : NaN; patch.publish_at = at > Date.now() ? new Date(at).toISOString() : null; }
    if (data.published !== undefined) {
      const has = row.media_url || (patch.youtube_id === undefined ? row.youtube_id : patch.youtube_id); if (moving(row)) patch.publish_when_ready = Boolean(data.published);
      // (Its sound is on the way: it comes out by itself once it's ready.)
      if (data.published && !has && !moving(row)) return fail('Add the sound file first.');
      if (has || !data.published) patch.published = data.published ? 1 : 0;
      if (patch.published && !on(row.published)) await tools.letGo(db, 'track', id);
    }
    if (!Object.keys(patch).length) return fail('Nothing to change.');
    await change(patch); if (patch.youtube_id && !row.media_url) later(tools.pullSoon(env, db, id, patch.artist_id || row.artist_id));
    later(log('updated', 'song', id, patch.title || row.title)); return json({ ok: true, private_code: patch.private_code || row.private_code || '' });
  }
  return fail('Not found.', 404);
}
