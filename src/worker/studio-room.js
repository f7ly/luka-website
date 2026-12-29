// LuKa Studio, the working side of it: the numbers for any range, one song's numbers, the comments on every
// song (answered, hearted, removed), what's waiting for the artist, changing many songs at once, and
// telling followers when a song comes out (straight away, or on its day).
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const nums = (list, key) => [...new Set((list || []).map((r) => Number(r[key])).filter(Boolean))];

import { awayFor } from './out-of-sight.js';
export async function handleStudioRoom({ part, id, method, url, request, artist, db, body, reply, fail, people, mediaUrl, ctx, bump, look, remover, env }) {
  const aid = Number(artist.id);
  const off = async () => (artist.account_id ? [...await awayFor(db, Number(artist.account_id))].slice(0, 1000) : []);
  const own = async (list) => (list.length ? (await db.select('app_tracks', 'select=id,title,artwork_url,media_url,youtube_id,published,raw_path,file_state,file_parts&artist_id=eq.' + aid + '&id=in.(' + list.join(',') + ')')) || [] : []);

  if (part === 'report' && method === 'GET') {
    const days = Math.max(1, Math.min(730, Math.round(Number(url.searchParams.get('days'))) || 28));
    const r = await db.rpc('app_studio_report', { p_artist: aid, p_days: days });
    return reply({ range: days, ...(r || {}) });
  }
  if (part === 'song' && id && method === 'GET') {
    if (!(await own([id])).length) return fail('Not found.', 404);
    return reply(await db.rpc('app_studio_song', { p_track: id, p_days: Math.max(1, Math.min(365, Math.round(Number(url.searchParams.get('days'))) || 28)) }));
  }
  // Waiting for the artist: comments not seen yet and questions with no answer.
  if (part === 'todo' && method === 'GET') {
    const songs = nums(await db.select('app_tracks', 'select=id&artist_id=eq.' + aid + '&limit=2000'), 'id');
    const out = [Number(artist.account_id || 0), ...await off()].join(',');
    const [comments, questions] = await Promise.all([
      songs.length ? db.count('app_comments', 'select=id&seen_by_artist=eq.false&listener_id=not.in.(' + out + ')&track_id=in.(' + songs.join(',') + ')').catch(() => 0) : 0,
      db.count('app_questions', 'select=id&artist_id=eq.' + aid + '&hidden=eq.0&answered_at=is.null&listener_id=not.in.(' + out + ')').catch(() => 0),
    ]);
    return reply({ comments: Number(comments) || 0, questions: Number(questions) || 0 });
  }
  if (part === 'comments' && !id && method === 'GET') {
    const songs = nums(await db.select('app_tracks', 'select=id&artist_id=eq.' + aid + '&limit=2000'), 'id');
    if (!songs.length) return reply({ comments: [], more: false });
    const before = Number(url.searchParams.get('before')) || 0; const waiting = url.searchParams.get('only') === 'waiting';
    const out = await off();
    const rows = (await db.select('app_comments', 'select=id,track_id,listener_id,body,at_seconds,created_at,reply,reply_at,hearted,seen_by_artist&track_id=in.(' + songs.join(',') + ')' + (out.length ? '&listener_id=not.in.(' + out.join(',') + ')' : '') + (before ? '&id=lt.' + before : '') + (waiting ? '&reply=is.null&listener_id=neq.' + Number(artist.account_id || 0) : '') + '&order=id.desc&limit=40')) || [];
    const [who, titles] = await Promise.all([people(nums(rows, 'listener_id')), own(nums(rows, 'track_id'))]);
    const song = new Map(titles.map((t) => [Number(t.id), t]));
    const fresh = rows.filter((r) => !r.seen_by_artist).map((r) => Number(r.id));
    if (fresh.length) ctx.waitUntil(db.update('app_comments', 'id=in.(' + fresh.join(',') + ')', { seen_by_artist: true }, { returning: false }).catch(() => {}));
    return reply({ more: rows.length === 40, comments: rows.map((c) => ({
      id: Number(c.id), body: c.body, at: c.at_seconds, created: c.created_at, reply: c.reply || '', hearted: Boolean(c.hearted), fresh: !c.seen_by_artist, person: who.get(Number(c.listener_id)) || null,
      song: { id: Number(c.track_id), title: song.get(Number(c.track_id))?.title || '', cover: mediaUrl(song.get(Number(c.track_id))?.artwork_url || '') },
    })) });
  }
  if (part === 'comments' && id && method === 'PATCH') {
    const c = ((await db.select('app_comments', 'select=id,track_id,listener_id,reply&id=eq.' + id + '&limit=1')) || [])[0];
    if (!c || !(await own([Number(c.track_id)])).length) return fail('Not found.', 404);
    const data = await body(request); const patch = {};
    if (data.heart !== undefined) patch.hearted = Boolean(data.heart);
    if (data.reply !== undefined) {
      const said = text(data.reply, 500);
      if (said) { const no = await look(said); if (no) return fail(no); }
      patch.reply = said || null; patch.reply_at = said ? new Date().toISOString() : null;
    }
    if (!Object.keys(patch).length) return fail('Nothing to change.');
    await db.update('app_comments', 'id=eq.' + id, patch, { returning: false });
    // The one who wrote it hears once: the first answer, or the heart.
    const said = patch.reply && !c.reply ? '💬 ' + patch.reply.slice(0, 120) : patch.hearted ? '❤️ ' + artist.name : '';
    if (said && Number(c.listener_id) !== Number(artist.account_id)) await db.insert('app_alerts', { title: String(artist.name).slice(0, 60), body: said, listener_id: Number(c.listener_id), link: '/track/' + Number(c.track_id) }, { returning: false }).catch(() => {});
    return reply({ ok: true });
  }
  // Many songs at once: shown, hidden, moved between trdd and releases, or deleted.
  if (part === 'many' && method === 'POST') {
    const data = await body(request); const act = String(data.do || '');
    const list = await own([...new Set((Array.isArray(data.ids) ? data.ids : []).map(Number).filter(Boolean))].slice(0, 200));
    if (!list.length) return fail('Not found.', 404);
    const ids = (l) => 'artist_id=eq.' + aid + '&id=in.(' + l.map((t) => Number(t.id)).join(',') + ')';
    let changed = list;
    if (act === 'show') { changed = list.filter((t) => t.media_url || t.youtube_id); if (changed.length) await db.update('app_tracks', ids(changed), { published: 1 }, { returning: false }); }
    else if (act === 'hide') await db.update('app_tracks', ids(list), { published: 0 }, { returning: false });
    else if (act === 'release' || act === 'frequency') await db.update('app_tracks', ids(list), { from_release: act === 'release' ? 1 : 0 }, { returning: false });
    else if (act === 'delete') {
      changed = list.filter((t) => !t.youtube_id);
      if (changed.length) await db.remove('app_tracks', ids(changed), { returning: false });
      const files = changed.flatMap((t) => (t.raw_path ? (Number(t.file_parts) > 1 ? Array.from({ length: Number(t.file_parts) }, (_, i) => t.raw_path + '.part' + i) : [t.raw_path]) : []));
      if (files.length) ctx.waitUntil(remover(env).removeMany(files).catch(() => {}));
    } else return fail('Nothing to change.');
    ctx.waitUntil(bump(env));
    return reply({ done: changed.length, left: list.length - changed.length });
  }
  return null;
}

/** Every few minutes: songs whose day has come go out, and followers hear about each new one, once. */
export async function songsOut(env, db, bump) {
  const now = new Date().toISOString();
  const due = (await db.select('app_tracks', 'select=id&published=eq.1&publish_at=lte.' + encodeURIComponent(now) + '&limit=100')) || [];
  for (const t of due) await db.update('app_tracks', 'id=eq.' + Number(t.id), { publish_at: null, released_at: now }, { returning: false });
  const fresh = (await db.select('app_tracks', 'select=id,title,artist_id&announced=eq.false&published=eq.1&private=eq.0&publish_at=is.null&media_url=neq.&limit=50')) || [];
  for (const t of fresh) {
    const mine = await db.update('app_tracks', 'id=eq.' + Number(t.id) + '&announced=eq.false', { announced: true });
    if (!mine?.length) continue;
    const a = ((await db.select('app_artists', 'select=name&id=eq.' + Number(t.artist_id) + '&published=eq.1&limit=1')) || [])[0];
    if (a) await db.rpc('app_alert_followers', { p_artist: Number(t.artist_id), p_title: a.name, p_body: ('🎵 ' + t.title).slice(0, 140), p_link: '/track/' + Number(t.id) }).catch(() => {});
  }
  if (due.length || fresh.length) await bump(env);
  return due.length;
}
