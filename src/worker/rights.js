// Whose song it is, and what happens to a post it's heard in: linked to the song (as it starts), or, once the
// owner is confirmed, without its sound or not shown. The rules themselves are in the database (app_rights_save,
// app_sound_act), and every step is written in app_rights_log. Off until the setting sound_rights says 'on';
// with 'watch', what's heard is only written down for LuKa Studio and nothing happens to anyone's post.
import { systemNote } from './system-notes.js';

const n = (v) => Number(v) || 0;
const list = (p) => p.then((r) => r || []).catch(() => []);
const first = (p) => list(p).then((r) => r[0] || null);
const CLIP = { wave: 'kind,video_path', story: 'kind,media_path' };
const TABLE = { wave: 'app_waves', story: 'app_stories' };
const LOOK = { wave: 'id,account_id,poster_path,caption,visibility,status,track_id,sound_wave_id,created_at', story: 'id,account_id,poster_path,caption,status,track_id,created_at' };

export async function rightsMode(db) {
  const v = (await first(db.select('settings', 'select=value&key=eq.sound_rights&limit=1')))?.value; return ['watch', 'on'].includes(v) ? v : 'off';
}
const songName = (t) => String(t?.title || '').split('|')[0].trim().slice(0, 80);

/** The same recording is often there more than once. The original: whose owner is confirmed, then a verified page's, then the one out first. */
export async function originalOf(db, ids) {
  const [songs, rights] = await Promise.all([list(db.select('app_tracks', 'select=id,title,artist_id,released_at&published=eq.1&id=in.(' + ids.join(',') + ')')), list(db.select('app_track_rights', 'select=track_id&status=eq.confirmed&track_id=in.(' + ids.join(',') + ')'))]);
  if (songs.length < 2) return songs[0] || null;
  const pages = await list(db.select('app_artists', 'select=id,verified,removed&id=in.(' + [...new Set(songs.map((s) => n(s.artist_id)))].join(',') + ')'));
  const page = (s) => pages.find((a) => n(a.id) === n(s.artist_id)); const sure = new Set(rights.map((r) => n(r.track_id)));
  const rank = (s) => (sure.has(n(s.id)) ? 0 : n(page(s)?.verified) ? 1 : 2);
  return songs.filter((s) => !page(s)?.removed).sort((x, y) => rank(x) - rank(y) || Date.parse(x.released_at || 0) - Date.parse(y.released_at || 0) || n(x.id) - n(y.id))[0] || null;
}

/** What the listening said about one post: kept, and acted on when it's sure and turned on. */
export async function heardIn(db, { kind, id, heard, mode }) {
  const score = n(heard?.score), strength = ['strong', 'weak', 'cover'].includes(heard?.strength) ? heard.strength : '';
  if (mode === 'off' || !TABLE[kind] || !n(heard?.id) || !strength) return null;
  const [post, song] = await Promise.all([first(db.select(TABLE[kind], 'select=' + LOOK[kind] + '&id=eq.' + n(id) + '&limit=1')), originalOf(db, [heard.id, ...(strength === 'strong' && Array.isArray(heard.same) ? heard.same : [])].map(n).filter(Boolean).slice(0, 20))]);
  // A post with a song chosen for it is that song's already.
  const track = n(song?.id); if (!post || !song || n(post.track_id) === track) return null;
  const had = await first(db.select('app_sound_matches', 'select=id,state&kind=eq.' + kind + '&item_id=eq.' + n(id) + '&track_id=eq.' + track + '&limit=1'));
  // A person has already decided about this one, or it's done: never undone by listening again.
  if (had && had.state !== 'seen') return { id: n(had.id), state: had.state };
  const state = strength !== 'strong' ? 'review' : 'seen';
  const row = (await db.upsert('app_sound_matches', [{ kind, item_id: n(id), account_id: n(post.account_id), track_id: track, score, share: n(heard.share), parts: n(heard.parts), of_parts: n(heard.of), how: String(heard.how || '').slice(0, 30), heard_from: n(heard.from), song_at: track === n(heard.id) ? Math.max(0, n(heard.at)) : 0, strength, state }], { onConflict: 'kind,item_id,track_id' }))?.[0];
  if (!row || mode !== 'on' || strength !== 'strong') return row ? { id: n(row.id), state } : null;
  const done = await db.rpc('app_sound_act', { p_match: n(row.id), p_do: 'policy', p_actor: null, p_kind: 'auto' });
  if (done) await tell(db, done, post, song);
  return done ? { id: n(done.id), state: done.state } : null;
}

/** Its maker hears what happened, and can say it's wrong; the artist hears of a wave everyone can see. */
async function tell(db, match, post, song) {
  const kind = { linked: 'soundLinked', muted: 'soundMuted', blocked: 'soundBlocked' }[match.state]; if (!kind) return;
  const name = songName(song); const wave = match.kind === 'wave'; const cover = post.poster_path || null;
  await systemNote(db, match.account_id, kind, { song: name, trackId: n(match.track_id), story: !wave, matchId: n(match.id) }, { link: '/sound-dispute?id=' + n(match.id), cover });
  if (match.state !== 'linked' || !wave || (post.visibility && post.visibility !== 'everyone')) return;
  const artist = await first(db.select('app_artists', 'select=account_id&id=eq.' + n(song.artist_id) + '&limit=1'));
  if (artist?.account_id && n(artist.account_id) !== n(match.account_id)) await systemNote(db, artist.account_id, 'soundFound', { song: name, waveId: n(post.id) }, { link: '/wave?id=' + n(post.id), cover });
}

const names = async (db, matches, picture) => {
  const ids = [...new Set(matches.map((m) => n(m.track_id)))]; if (!ids.length) return new Map();
  const songs = await list(db.select('app_tracks', 'select=id,title,artist_id,artwork_url&id=in.(' + ids.join(',') + ')')); const who = [...new Set(songs.map((s) => n(s.artist_id)))];
  const artists = who.length ? await list(db.select('app_artists', 'select=id,name&id=in.(' + who.join(',') + ')')) : [];
  return new Map(songs.map((s) => [n(s.id), { id: n(s.id), title: songName(s), artist: artists.find((a) => n(a.id) === n(s.artist_id))?.name || '', art: picture ? picture(s.artwork_url || '') : '' }]));
};

/** A post's maker: what was heard in it, and saying that's wrong (once; a person looks at it in LuKa Studio). */
export async function handleSoundDispute({ path, method, request, db, me, reply, fail, text, body, allowed, publicFile, picture }) {
  // What was done about the song in one of their own waves, if anything was.
  const of = path.match(/^\/api\/app\/w\/waves\/(\d+)\/sound-match$/);
  if (of && method === 'GET') return reply({ id: n((await first(db.select('app_sound_matches', 'select=id&kind=eq.wave&item_id=eq.' + n(of[1]) + '&account_id=eq.' + n(me) + '&state=in.(linked,muted,blocked)&order=id.desc&limit=1')))?.id) });
  const x = path.match(/^\/api\/app\/w\/sound-matches\/(\d+)$/); if (!x) return null;
  const m = await first(db.select('app_sound_matches', 'select=id,kind,item_id,account_id,track_id,state&id=eq.' + n(x[1]) + '&limit=1'));
  if (!m || n(m.account_id) !== n(me) || ['seen', 'review'].includes(m.state)) return fail('Not found.', 404);
  const had = await first(db.select('app_sound_disputes', 'select=state,words&match_id=eq.' + n(m.id) + '&limit=1'));
  if (method === 'GET') {
    const [post, song] = await Promise.all([first(db.select(TABLE[m.kind], 'select=poster_path&id=eq.' + n(m.item_id) + '&limit=1')), names(db, [m], picture)]);
    return reply({ id: n(m.id), kind: m.kind, item: n(m.item_id), did: m.state, song: song.get(n(m.track_id)) || null, cover: post?.poster_path ? publicFile(post.poster_path) : '', dispute: had?.state || '', words: had?.words || '', can: !had && m.state !== 'dismissed' });
  }
  if (method !== 'POST') return fail('Not found.', 404);
  if (had) return fail('You already appealed this one.', 409);
  if (m.state === 'dismissed') return fail('Not found.', 404);
  if (!(await allowed('appeal', 10, 1440))) return fail('Slow down a little.', 429);
  const words = text((await body(request)).words, 500);
  await db.upsert('app_sound_disputes', [{ match_id: n(m.id), account_id: n(me), words, state: 'waiting' }], { onConflict: 'match_id', ignoreDuplicates: true, returning: false });
  await db.insert('app_rights_log', { actor: n(me), actor_kind: 'maker', action: 'dispute', track_id: n(m.track_id), match_id: n(m.id), now: { words } }, { returning: false }).catch(() => {});
  return reply({ ok: true, dispute: 'waiting' });
}

const SAYS = { 'not-yours': 'Not allowed.', 'staff-only': 'Only LuKaWaves confirms who owns a song.', gone: 'Not found.', proof: 'Write the owner and the proof first.', 'confirm-first': 'Muting and blocking are for confirmed owners only.', wrong: 'One of these isn’t written right.' };
const FIELD = { app_track_rights_isrc_check: 'isrc', app_track_rights_upc_check: 'upc', app_track_rights_countries_check: 'countries', app_track_rights_owner_name_check: 'owner', app_track_rights_distributor_check: 'distributor', app_track_rights_proof_check: 'proof' };
const shown = (r, staff) => ({ owner: r?.owner_name || '', distributor: r?.distributor || '', isrc: r?.isrc || '', upc: r?.upc || '', countries: r?.countries || null, status: r?.status || 'unconfirmed', policy: r?.policy || 'link', proof: r?.proof || '', ...(staff ? { source: r?.source || 'hand', confirmedAt: r?.confirmed_at || null } : {}) });
const RIGHTS = 'select=track_id,owner_name,distributor,isrc,upc,countries,status,policy,proof,source,confirmed_at';

/** A song's rights, read or changed, by its artist or by staff: who may is decided in the database. */
export async function songRights({ method, request, db, id, actor, staff, body, reply }) {
  if (!staff && (await rightsMode(db)) !== 'on') return reply({ error: 'Not found.' }, 404); // artists see none of it before it's turned on
  if (method === 'GET') {
    if (!staff && !(await db.rpc('app_rights_mine', { p_track: id, p_account: actor }))) return reply({ error: SAYS['not-yours'] }, 403);
    return reply(shown(await first(db.select('app_track_rights', RIGHTS + '&track_id=eq.' + id + '&limit=1')), staff));
  }
  const data = (await body(request)) || {}; const p = {};
  for (const k of ['owner', 'distributor', 'isrc', 'upc', 'proof', 'status', 'policy']) if (typeof data[k] === 'string') p[k] = data[k].slice(0, 2000);
  if (data.countries === null || Array.isArray(data.countries)) p.countries = data.countries && data.countries.map(String).slice(0, 250);
  const r = await db.rpc('app_rights_save', { p_track: id, p_actor: actor, p_staff: Boolean(staff), p });
  if (!r || r.error) return reply({ error: SAYS[r?.error] || 'Not allowed.', field: FIELD[r?.field] || '' }, r?.error === 'not-yours' || r?.error === 'staff-only' ? 403 : 400);
  return reply(shown(r, staff));
}

const MOST = 30;
/** LuKa Studio › Rights: what was matched, what waits for a look, who disagrees, and the songs' owners. The owner's accounts and LuKaWaves only. */
export async function handlePanelRights({ rest, method, request, url, db, who, json, faces, file, picture, log }) {
  if (!who.chief) return json({ error: 'Not allowed.' }, 403);
  const from = Math.max(0, n(url.searchParams.get('from'))); const body = (r) => r.json().catch(() => ({}));
  const song = rest.match(/^rights\/song\/(\d+)$/);
  if (song && ['GET', 'POST'].includes(method)) {
    const said = await songRights({ method, request, db, id: n(song[1]), actor: who.id, staff: true, body, reply: json });
    if (method === 'POST' && said.status < 400) await log('changed', 'rights', song[1]); return said;
  }
  if (rest === 'rights' && method === 'GET') {
    const tab = url.searchParams.get('tab') || 'matches';
    if (tab === 'songs') {
      const q = String(url.searchParams.get('q') || '').replace(/[\\%_,()*]/g, ' ').trim().slice(0, 60); const st = url.searchParams.get('status');
      const only = ['confirmed', 'disputed'].includes(st) ? (await list(db.select('app_track_rights', 'select=track_id&status=eq.' + st + '&order=updated_at.desc&limit=500'))).map((r) => n(r.track_id)) : null;
      const rows = only && !only.length ? [] : await list(db.select('app_tracks', 'select=id&published=eq.1' + (q ? '&title=ilike.*' + encodeURIComponent(q) + '*' : '') + (only ? '&id=in.(' + only.join(',') + ')' : '') + '&order=id.desc&offset=' + from + '&limit=' + (MOST + 1)));
      const ids = rows.slice(0, MOST).map((r) => n(r.id)); const [info, rights] = await Promise.all([names(db, ids.map((id) => ({ track_id: id })), picture), ids.length ? list(db.select('app_track_rights', RIGHTS + '&track_id=in.(' + ids.join(',') + ')')) : []]);
      return json({ more: rows.length > MOST, rows: ids.map((id) => ({ ...(info.get(id) || { id }), rights: shown(rights.find((r) => n(r.track_id) === id), true) })) });
    }
    let where = tab === 'review' ? '&state=eq.review' : '&state=in.(seen,linked,muted,blocked,dismissed)'; let said = [];
    if (tab === 'disputes') { said = await list(db.select('app_sound_disputes', 'select=match_id,words,created_at&state=eq.waiting&order=created_at.asc&limit=200')); if (!said.length) return json({ more: false, rows: [] }); where = '&id=in.(' + said.map((d) => n(d.match_id)).join(',') + ')'; }
    const rows = await list(db.select('app_sound_matches', 'select=id,kind,item_id,account_id,track_id,score,share,parts,of_parts,how,heard_from,song_at,strength,state,created_at' + where + '&order=id.desc&offset=' + from + '&limit=' + (MOST + 1))); const page = rows.slice(0, MOST);
    const posts = {}; await Promise.all(Object.keys(TABLE).map(async (k) => { const ids = page.filter((m) => m.kind === k).map((m) => n(m.item_id)); posts[k] = ids.length ? await list(db.select(TABLE[k], 'select=id,poster_path,caption,' + CLIP[k] + '&id=in.(' + ids.join(',') + ')')) : []; }));
    const [songs, them] = await Promise.all([names(db, page, picture), page.length ? faces([...new Set(page.map((m) => n(m.account_id)))]) : new Map()]);
    return json({ more: rows.length > MOST, rows: page.map((m) => { const p = posts[m.kind].find((v) => n(v.id) === n(m.item_id)); const f = them.get(n(m.account_id));
      return { id: n(m.id), kind: m.kind, item: n(m.item_id), who: { id: n(m.account_id), name: f?.name || '', avatar: f?.avatar || '' }, art: p?.poster_path ? file(p.poster_path) : '', clip: p && p.kind !== 'photo' && (p.video_path || p.media_path) ? file(p.video_path || p.media_path) : '', caption: p?.caption || '', song: songs.get(n(m.track_id)) || null, score: n(m.score), parts: n(m.parts), of: n(m.of_parts), how: m.how, from: n(m.heard_from), songAt: n(m.song_at), strength: m.strength, state: m.state, at: m.created_at, ...(tab === 'disputes' ? { words: said.find((d) => n(d.match_id) === n(m.id))?.words || '' } : {}) }; }) });
  }
  const one = rest.match(/^rights\/(match|dispute)\/(\d+)$/);
  if (one && method === 'GET' && one[1] === 'match') return json({ steps: await list(db.select('app_rights_log', 'select=at,actor_kind,action,was,now&match_id=eq.' + n(one[2]) + '&order=id.asc&limit=100')) });
  if (one && method === 'POST') {
    const id = n(one[2]); const data = await body(request); const mode = await rightsMode(db);
    const m = await first(db.select('app_sound_matches', 'select=id,kind,item_id,track_id,state&id=eq.' + id + '&limit=1')); if (!m) return json({ error: 'Not found.' }, 404);
    if (one[1] === 'dispute') {
      const yes = data.accept === true;
      const took = await db.update('app_sound_disputes', 'match_id=eq.' + id + '&state=eq.waiting', { state: yes ? 'accepted' : 'refused', decided_at: new Date().toISOString(), decided_by: who.id });
      if (!took?.length) return json({ error: 'Not found.' }, 404);
      if (yes) await db.rpc('app_sound_act', { p_match: id, p_do: 'dismiss', p_actor: who.id, p_kind: 'staff' });
      await db.insert('app_rights_log', { actor: who.id, actor_kind: 'staff', action: yes ? 'dispute-accepted' : 'dispute-refused', track_id: n(m.track_id), match_id: id }, { returning: false }).catch(() => {});
      await systemNote(db, took[0].account_id, yes ? 'soundYes' : 'soundNo', { story: m.kind === 'story', matchId: id }, { link: '/sound-dispute?id=' + id }); await log(yes ? 'accepted' : 'refused', 'sound dispute', id); return json({ ok: true });
    }
    const act = String(data.act || ''); if (!['policy', 'link', 'mute', 'block', 'dismiss'].includes(act)) return json({ error: 'Nothing to change.' }, 400);
    // Until it's turned on, nothing here changes anyone's post.
    if (mode !== 'on' && act !== 'dismiss') return json({ error: 'It isn’t turned on yet.' }, 409);
    const done = await db.rpc('app_sound_act', { p_match: id, p_do: act, p_actor: who.id, p_kind: 'staff' }); if (!done) return json({ error: 'Not found.' }, 404);
    if (done.state !== m.state && done.state !== 'dismissed') { const [post, s] = await Promise.all([first(db.select(TABLE[m.kind], 'select=' + LOOK[m.kind] + '&id=eq.' + n(m.item_id) + '&limit=1')), first(db.select('app_tracks', 'select=id,title,artist_id&id=eq.' + n(m.track_id) + '&limit=1'))]); if (post && s) await tell(db, done, post, s); }
    await log(act, 'sound match', id); return json({ ok: true, state: done.state });
  }
  return json({ error: 'Not found.' }, 404);
}
