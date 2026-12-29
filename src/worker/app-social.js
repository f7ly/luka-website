// Like SoundCloud (/api/app/s/*): comments, reposts, messages, profile bio/city/spotlight,
// a listener's insights and uploads (private songs too), and who they follow.
import { createSupabaseStorage } from './supabase-db.js';
import { closeSongs, fileLink, shownLink } from './closed-files.js';
import { followedAmong, followersOf } from './ties.js';
import { songWords } from './song-edit.js';
import { endsAt, handleChatMore, starsOf, stillHere, timerOf, votesOn } from './chat-more.js';
import { isRestricted } from './restricts.js';
import { blockersOf, lockedOnes, nobody, pausedOnes, sure } from './blocks.js';
import { awayFor, shutOut } from './out-of-sight.js';
import { handleChatShared, stickerIn } from './chat-shared.js';
import { TRACK_COLUMNS, studioArtistOf } from './app-extras.js';
import { tellLive } from './live-notes.js';
import { cardsOf } from './faces.js';
import { handleMessagesMore, isShot, mediaIn, mediaOut, mediaWord, reactionsOf, sentBefore } from './messages-more.js';
import { openSongs, partWays, songFor } from './song-gate.js';
import { switchOn } from './app-config.js';
import { carriedMedia, hiddenOf, presenceOf } from './message-actions.js';
import { profileLook } from './judge.js';
import { groupUnread, handleGroups } from './groups.js';
import { handleGlance } from './glance.js';
import { handleRequests, noticeOf, notTaken, requestsAmong, rulesOf, unwanted } from './requests.js';

const reply = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});
const fail = (message, status = 400) => reply({ error: message }, status);
const text = (value, max) => String(value ?? '').trim().slice(0, max);
async function body(request) { try { return (await request.json()) ?? {}; } catch { return {}; } }
const dayOf = (offset = 0) => new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10);
const nums = (list, key) => [...new Set((list || []).map((r) => Number(r[key])).filter(Boolean))];

/** A block between these two, either way. */
const blocksWith = async (db, a, b) => ((await sure(() => db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + a + ',blocked_id.eq.' + b + '),and(blocker_id.eq.' + b + ',blocked_id.eq.' + a + '))&limit=1'))) || []).length > 0;

// Days in a row two people have both written to each other (see app_streaks).
async function streaksOf(db, me, people = null) {
  const rows = (await db.rpc('app_streaks', { p_me: me, p_people: people }).catch(() => [])) || [];
  return new Map((Array.isArray(rows) ? rows : []).map((r) => [Number(r.person), { days: Number(r.days), today: Boolean(r.today), mineToday: Boolean(r.mine_today) }]));
}
/** In the evening: whoever still has to write to keep a streak of three days or more is told, once a day. */
export async function remindStreaks(db) {
  const rows = (await db.rpc('app_streaks_ending', {}).catch(() => [])) || [];
  if (!Array.isArray(rows) || !rows.length) return 0;
  const names = new Map(((await db.select('app_listeners', 'select=id,name&id=in.(' + [...new Set(rows.map((r) => Number(r.person)))].join(',') + ')')) || []).map((p) => [Number(p.id), p.name]));
  const list = rows.filter((r) => names.get(Number(r.person))).slice(0, 500);
  if (list.length) await db.insert('app_alerts', list.map((r) => ({ title: '🔥 ' + Number(r.days), body: ('Write to ' + names.get(Number(r.person)) + ' today to keep your streak').slice(0, 140), listener_id: Number(r.account), link: '/chat?id=' + Number(r.person) })), { returning: false });
  return list.length;
}

export async function handleSocial(request, env, url, ctx, { db, listenerFrom, mediaUrl: media, bump = async () => {} }) {
  // A song made private leaves the open room at once (and comes back when it's out again).
  const follow = () => ctx?.waitUntil?.(closeSongs(db, createSupabaseStorage(env)).then((n) => n && bump()).catch(() => {}));
  const path = url.pathname;
  if (!path.startsWith('/api/app/s/') || path === '/api/app/s/import') return null;
  const method = request.method;
  const mediaUrl = (v) => media(env, url, v);
  const viewer = request.headers.get('authorization') ? await listenerFrom(request, db).catch(() => null) : null;
  const me = viewer ? Number(viewer.id) : 0;
  const people = cardsOf(db, mediaUrl);
  const alert = (to, title, message, link) => (to && to !== me ? db.insert('app_alerts', { title, body: message.slice(0, 140), listener_id: to, link: link || null }, { returning: false }).catch(() => {}) : null);

  // ---------- Open to everyone ----------

  // A song's numbers: plays, likes, comments and reposts (and whether you reposted it).
  const trackX = path.match(/^\/api\/app\/s\/track\/(\d+)$/);
  if (trackX && method === 'GET') {
    const tid = Number(trackX[1]);
    if (!(await songFor(db, tid, me, request))) return reply({ plays: 0, likes: 0, comments: 0, reposts: 0, reposted: false });
    const off = [...await awayFor(db, me)].slice(0, 1000).join(','); const but = off ? '&listener_id=not.in.(' + off + ')' : '';
    const [plays, likes, comments, reposts, mine] = await Promise.all([
      db.count('app_track_listens', 'select=track_id&track_id=eq.' + tid).catch(() => 0),
      db.count('app_likes', 'select=listener_id&item_id=eq.' + tid + but).catch(() => 0),
      db.count('app_comments', 'select=id&track_id=eq.' + tid + but).catch(() => 0),
      db.count('app_reposts', 'select=listener_id&track_id=eq.' + tid + but).catch(() => 0),
      me ? db.select('app_reposts', 'select=listener_id&track_id=eq.' + tid + '&listener_id=eq.' + me + '&limit=1').catch(() => []) : [],
    ]);
    return reply({ plays, likes, comments, reposts, reposted: Boolean(mine?.length) });
  }

  // Comments on a song, newest first (with the second of the song they were written at).
  const commentsX = path.match(/^\/api\/app\/s\/comments\/(\d+)$/);
  if (commentsX && method === 'GET') {
    if (!(await songFor(db, Number(commentsX[1]), me, request))) return reply({ comments: [] });
    const rows = (await db.select('app_comments', 'select=id,listener_id,body,at_seconds,created_at,reply,hearted&track_id=eq.' + Number(commentsX[1]) + '&order=created_at.desc&limit=200').catch(() => [])) || [];
    const who = await people(nums(rows, 'listener_id')); const gone = await awayFor(db, me);
    return reply({ comments: rows.filter((c) => !gone.has(Number(c.listener_id))).map((c) => ({ id: Number(c.id), body: c.body, at: c.at_seconds, created: c.created_at, reply: c.reply || '', hearted: Boolean(c.hearted), mine: Number(c.listener_id) === me, person: who.get(Number(c.listener_id)) || null })) });
  }

  // A listener's profile extras: about, city, spotlight, likes, reposts and plays of their songs.
  const personX = path.match(/^\/api\/app\/s\/person\/(\d+)$/);
  if (personX && method === 'GET') {
    const pid = Number(personX[1]);
    if ((await blockersOf(db, me, [pid])).size) return fail('Not found.', 404);
    // A private account says nothing more about itself until it lets you follow it.
    if ((await lockedOnes(db, me, [pid])).size) return reply({ bio: '', city: '', spotlight: [], likes: [], reposts: [], plays: {} });
    const [row, likes, reposts, page] = await Promise.all([
      db.select('app_listeners', 'select=bio,city,spotlight&id=eq.' + pid + '&limit=1').then((r) => r?.[0]).catch(() => null),
      db.select('app_likes', 'select=item_id&listener_id=eq.' + pid + '&order=created_at.desc&limit=50').catch(() => []),
      db.select('app_reposts', 'select=track_id&listener_id=eq.' + pid + '&order=created_at.desc&limit=50').catch(() => []),
      db.select('app_artists', 'select=id&account_id=eq.' + pid + '&listener_page=eq.1&limit=1').then((r) => r?.[0]).catch(() => null),
    ]);
    // Plays of each of their songs (for Top tracks).
    let plays = {};
    if (page) {
      const songs = (await db.select('app_tracks', 'select=id&artist_id=eq.' + Number(page.id) + '&limit=500').catch(() => [])) || [];
      const ids = nums(songs, 'id');
      if (ids.length) {
        const rows = (await db.select('app_track_listens', 'select=track_id&track_id=in.(' + ids.join(',') + ')&limit=200000').catch(() => [])) || [];
        for (const r of rows) plays[r.track_id] = (plays[r.track_id] || 0) + 1;
      }
    }
    const spotlight = Array.isArray(row?.spotlight) ? row.spotlight.map(Number) : [];
    // To others, only songs everyone can hear.
    const heard = pid === me ? null : new Set(await openSongs(db, [...spotlight, ...nums(likes, 'item_id'), ...nums(reposts, 'track_id'), ...Object.keys(plays)]));
    const open = (list) => (heard ? list.filter((id) => heard.has(id)) : list);
    return reply({ bio: row?.bio || '', city: row?.city || '', spotlight: open(spotlight), likes: open(nums(likes, 'item_id')), reposts: open(nums(reposts, 'track_id')), plays: heard ? Object.fromEntries(Object.entries(plays).filter(([id]) => heard.has(Number(id)))) : plays });
  }

  // A private song opened from its link.
  const privateX = path.match(/^\/api\/app\/s\/private\/(\d+)$/);
  if (privateX && method === 'GET') {
    const code = text(url.searchParams.get('k'), 40);
    const row = code ? (await db.select('app_tracks', 'select=' + TRACK_COLUMNS + ',lyrics,story&id=eq.' + Number(privateX[1]) + '&private_code=eq.' + encodeURIComponent(code) + '&limit=1').catch(() => []))?.[0] : null;
    if (!row) return fail('This link is private or expired.', 404);
    return reply({ track: { ...row, media_url: shownLink(row.media_url, url.origin) } });
  }

  // ---------- Signed in ----------
  if (!me) return fail('Sign in first.', 401);

  if (commentsX && method === 'POST') {
    const tid = Number(commentsX[1]);
    const data = await body(request);
    const message = text(data.body, 500);
    if (!message) return fail('Write a comment.');
    const open = await songFor(db, tid, me, request);
    if (!open) return fail('Not found.', 404);
    if (!Number(open.allow_comments)) return fail('Comments are off for this track.', 403);
    if (open.owner && open.owner !== me && (await blocksWith(db, me, open.owner))) return fail('You can\'t comment on this song.', 403);
    const recent = (await db.select('app_comments', 'select=id&listener_id=eq.' + me + '&created_at=gt.' + encodeURIComponent(new Date(Date.now() - 60000).toISOString())).catch(() => [])) || [];
    if (recent.length >= 6) return fail('Slow down a little.', 429);
    const at = Number.isFinite(Number(data.at)) ? Math.max(0, Math.floor(Number(data.at))) : null;
    await db.insert('app_comments', { track_id: tid, listener_id: me, body: message, at_seconds: at }, { returning: false });
    // The song's owner hears about it (a listener's upload, or the artist's account).
    const to = open.owner;
    if (to && to !== me) await alert(to, viewer.name, '💬 ' + message);
    return reply({ ok: true });
  }
  const commentDel = path.match(/^\/api\/app\/s\/comments\/c\/(\d+)$/);
  if (commentDel && method === 'DELETE') {
    const c = (await db.select('app_comments', 'select=id,listener_id,track_id&id=eq.' + Number(commentDel[1]) + '&limit=1').catch(() => []))?.[0];
    if (!c) return fail('Not found.', 404);
    // Yours, or one on your own song.
    let allowed = Number(c.listener_id) === me;
    if (!allowed) {
      const page = await studioArtistOf(db, me);
      const owned = page ? (await db.select('app_tracks', 'select=id&id=eq.' + Number(c.track_id) + '&artist_id=eq.' + Number(page.id) + '&limit=1').catch(() => []))?.[0] : null;
      allowed = Boolean(owned);
    }
    if (!allowed) return fail('Not allowed.', 403);
    await db.remove('app_comments', 'id=eq.' + Number(c.id), { returning: false });
    return reply({ ok: true });
  }

  const repostX = path.match(/^\/api\/app\/s\/reposts\/(\d+)$/);
  if (repostX && (method === 'POST' || method === 'DELETE')) {
    const tid = Number(repostX[1]);
    if (method === 'POST' && !(await songFor(db, tid, me, request))) return fail('Not found.', 404);
    if (method === 'POST') await db.upsert('app_reposts', [{ listener_id: me, track_id: tid }], { onConflict: 'listener_id,track_id', returning: false });
    else await db.remove('app_reposts', 'listener_id=eq.' + me + '&track_id=eq.' + tid, { returning: false });
    return reply({ ok: true });
  }

  // Edit track (like SoundCloud): info, privacy, schedule, advanced and permissions of your own song.
  const editX = path.match(/^\/api\/app\/s\/edit\/(\d+)$/);
  if (editX) {
    const page = await studioArtistOf(db, me);
    const fields = 'id,title,description,genre,caption,record_label,explicit,allow_comments,allow_downloads,private,private_code,publish_at,artwork_url,released_at';
    const own = page ? (await db.select('app_tracks', 'select=' + fields + '&id=eq.' + Number(editX[1]) + '&artist_id=eq.' + Number(page.id) + '&limit=1').catch(() => []))?.[0] : null;
    if (!own) return fail('Not found.', 404);
    if (method === 'GET') return reply({ track: { ...own, artwork_url: mediaUrl(own.artwork_url || '') } });
    if (method === 'PATCH') {
      const data = await body(request);
      const words = songWords(data, text); if (words.wrong) return fail(words.wrong);
      const patch = words.patch;
      if (data.private !== undefined) {
        patch.private = data.private ? 1 : 0;
        if (data.private && !own.private_code) patch.private_code = Array.from(crypto.getRandomValues(new Uint8Array(9)), (n) => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
      }
      if (data.publish_at !== undefined) { const at = data.publish_at ? new Date(data.publish_at) : null; patch.publish_at = at && at.getTime() > Date.now() ? at.toISOString() : null; }
      await db.update('app_tracks', 'id=eq.' + Number(own.id), patch, { returning: false });
      if (patch.private !== undefined) follow();
      return reply({ ok: true, private_code: patch.private_code || own.private_code || null });
    }
  }

  // Your profile: about, city and up to five pinned songs (Spotlight).
  if (path === '/api/app/s/profile' && method === 'PATCH') {
    const data = await body(request);
    const patch = {};
    if (data.bio !== undefined) patch.bio = text(data.bio, 300);
    if (data.city !== undefined) patch.city = text(data.city, 60);
    const no = patch.bio || patch.city ? await profileLook(env, db, me, { words: [patch.bio, patch.city].filter(Boolean).join(' · ') }) : '';
    if (no) return fail(no);
    if (data.spotlight !== undefined) patch.spotlight = (Array.isArray(data.spotlight) ? data.spotlight : []).map(Number).filter(Boolean).slice(0, 5);
    if (Object.keys(patch).length) await db.update('app_listeners', 'id=eq.' + me, patch, { returning: false });
    return reply({ ok: true });
  }

  // Who you follow: artists and people (and which people follow you back).
  if (path === '/api/app/s/following' && method === 'GET') {
    const [artists, out, back, runs] = await Promise.all([
      db.select('app_follows', 'select=artist_id&listener_id=eq.' + me + '&order=created_at.desc').catch(() => []),
      db.select('app_people_follows', 'select=followee_id&follower_id=eq.' + me + '&order=created_at.desc').catch(() => []),
      followersOf(db, me, 5000).catch(() => []),
      db.select('app_artists', 'select=id&account_id=eq.' + me + '&listener_page=eq.0').catch(() => []),
    ]);
    const own = new Set(nums(runs, 'id'));
    const off = await pausedOnes(db, me);
    const ids = nums(out, 'followee_id').filter((x) => !off.has(x));
    const who = await people(ids);
    const backs = new Set(back);
    return reply({ artists: nums(artists, 'artist_id').filter((x) => !own.has(x)), people: ids.map((id) => who.get(id)).filter(Boolean).map((p) => ({ ...p, followsBack: backs.has(p.id) })) });
  }

  // Your uploads, private ones too.
  if (path === '/api/app/s/uploads' && method === 'GET') {
    const page = await studioArtistOf(db, me);
    if (!page) return reply({ tracks: [], pageId: 0 });
    const rows = (await db.select('app_tracks', 'select=' + TRACK_COLUMNS + ',private,private_code,published&artist_id=eq.' + Number(page.id) + '&media_url=neq.&order=created_at.desc&limit=500').catch(() => [])) || [];
    return reply({ tracks: rows.map((t) => ({ ...t, media_url: shownLink(t.media_url, url.origin) })), pageId: Number(page.id) });
  }
  const privX = path.match(/^\/api\/app\/s\/uploads\/(\d+)\/private$/);
  if (privX && method === 'PATCH') {
    const page = await studioArtistOf(db, me);
    const on = Boolean((await body(request)).private);
    const own = page ? (await db.select('app_tracks', 'select=id,private_code&id=eq.' + Number(privX[1]) + '&artist_id=eq.' + Number(page.id) + '&limit=1').catch(() => []))?.[0] : null;
    if (!own) return fail('Not found.', 404);
    const code = own.private_code || Array.from(crypto.getRandomValues(new Uint8Array(9)), (n) => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
    await db.update('app_tracks', 'id=eq.' + Number(own.id), { private: on ? 1 : 0, private_code: code }, { returning: false });
    follow();
    return reply({ ok: true, code });
  }

  // Your insights: plays per day over 7, 30 or 90 days (and the period before), likes and comments.
  if (path === '/api/app/s/insights' && method === 'GET') {
    const days = [7, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30;
    const page = await studioArtistOf(db, me);
    const empty = { days, series: Array(days).fill(0), labels: [], plays: 0, before: 0, likes: 0, comments: 0 };
    if (!page) return reply(empty);
    const songs = nums((await db.select('app_tracks', 'select=id&artist_id=eq.' + Number(page.id) + '&limit=2000').catch(() => [])) || [], 'id');
    if (!songs.length) return reply(empty);
    const list = songs.join(',');
    const since = new Date(Date.now() - days * 864e5).toISOString();
    const [listens, likes, comments] = await Promise.all([
      db.select('app_track_listens', 'select=day&track_id=in.(' + list + ')&day=gte.' + dayOf(days * 2 - 1) + '&limit=500000').catch(() => []),
      db.select('app_likes', 'select=item_id&item_id=in.(' + list + ')&created_at=gte.' + encodeURIComponent(since) + '&limit=100000').catch(() => []),
      db.select('app_comments', 'select=id&track_id=in.(' + list + ')&created_at=gte.' + encodeURIComponent(since) + '&limit=100000').catch(() => []),
    ]);
    const labels = Array.from({ length: days }, (_, i) => dayOf(days - 1 - i));
    const count = new Map();
    for (const l of listens || []) count.set(l.day, (count.get(l.day) || 0) + 1);
    const series = labels.map((d) => count.get(d) || 0);
    const plays = series.reduce((n, v) => n + v, 0);
    return reply({ days, labels, series, plays, before: (listens || []).length - plays, likes: (likes || []).length, comments: (comments || []).length });
  }

  // Messages: your conversations (newest first), one conversation, sending, and how many are unread.
  // So many of something an hour for each person.
  const allowed = async (kind, limit, minutes) => {
    const who = 'a' + me;
    const rows = (await db.select('app_action_marks', 'select=id&who=eq.' + who + '&kind=eq.' + kind + '&created_at=gt.' + new Date(Date.now() - minutes * 60e3).toISOString() + '&limit=' + limit).catch(() => [])) || [];
    if (rows.length >= limit) return false;
    ctx.waitUntil(db.insert('app_action_marks', { who, kind, target: null }, { returning: false }).catch(() => {}));
    return true;
  };
  const glance = await handleGlance({ path, method, url, db, me, reply, people, streaksOf });
  if (glance) return glance;
  const group = await handleGroups({ path, method, request, env, ctx, db, me, viewer, reply, fail, body, text, tellLive, alert, allowed, people, switchOn });
  if (group) return group;
  const extra = await handleChatMore({ path, method, request, env, ctx, db, me, reply, fail, body, text, allowed });
  if (extra) return extra;
  const more = await handleMessagesMore({ path, method, request, env, ctx, db, me, viewer, reply, fail, body, tellLive, alert, allowed });
  if (more) return more;
  const shared = await handleChatShared({ path, method, url, db, me, people, reply, fail, origin: new URL(request.url).origin });
  if (shared) return shared;
  // Your chats, or (asked for them) the ones still waiting as requests.
  // The newest lines on one side. One long chat can fill a page by itself: the people not in it yet are asked for again.
  const linesOf = async (mine, other) => {
    const out = [];
    for (let turn = 0; turn < 6; turn++) {
      const met = [...new Set(out.map((m) => Number(m[other])))].slice(0, 300);
      // (Not read isn't the same as empty: the phone keeps the chats it has.)
      const rows = (await sure(() => db.select('app_messages', 'select=id,from_id,to_id,body,track_id,read_at,created_at,story_note,media&' + mine + '=eq.' + me + (met.length ? '&' + other + '=not.in.(' + met.join(',') + ')' : '') + '&gone_at=is.null&order=created_at.desc&limit=300'))) || [];
      out.push(...rows); if (rows.length < 300) break;
    }
    return out;
  };
  let asks = 0; const threadsOf = async (waiting) => {
    const [inbox, sent, archived, marks] = await Promise.all([
      linesOf('to_id', 'from_id'),
      linesOf('from_id', 'to_id'),
      sure(() => db.select('app_message_archive', 'select=other_id,archived_at&listener_id=eq.' + me)),
      db.select('app_message_marks', 'select=other_id,pinned_at,muted,unread&listener_id=eq.' + me).catch(() => []),
    ]);
    // Deleted for yourself only: the line before it shows.
    const mineOff = await hiddenOf(db, 'chat', me, [...(inbox || []), ...(sent || [])].map((m) => Number(m.id))).catch(() => new Set());
    const hidden = new Map((archived || []).map((a) => [Number(a.other_id), a.archived_at]));
    const last = new Map(); const said = new Map();
    for (const m of [...(inbox || []), ...(sent || [])].filter((m) => !mineOff.has(Number(m.id))).sort((a, b) => b.created_at.localeCompare(a.created_at))) {
      const other = Number(m.from_id) === me ? Number(m.to_id) : Number(m.from_id);
      if (!last.has(other)) last.set(other, { ...m, unread: 0 });
      if (Number(m.to_id) === me && !m.read_at) last.get(other).unread += 1;
      if (Number(m.to_id) === me) (said.get(other) || said.set(other, []).get(other)).push(m);
    }
    for (const [other, m] of [...last.entries()]) if (hidden.has(other) && m.created_at <= hidden.get(other)) last.delete(other);
    // Blocked by you, or banned: no trace of them here. The chat is back as it was once that's undone.
    if (last.size) for (const x of await shutOut(db, me)) last.delete(x);
    // (If it can't be told, everything stays among the chats.)
    const asking = await requestsAmong(db, me, [...last.keys()], new Set((sent || []).map((m) => Number(m.to_id)))).catch(() => new Set());
    // Cleared away before: only what came since counts.
    const kept = (o) => (said.get(o) || []).filter((m) => !hidden.has(o) || m.created_at > hidden.get(o)).map((m) => String(m.body || ''));
    if (!waiting && asking.size) { const r = await rulesOf(db, me).catch(() => ({ hide: false })); asks = [...last.keys()].filter((o) => asking.has(o) && !(r.hide && kept(o).some((w) => unwanted(w, r.words)))).length; }
    for (const other of [...last.keys()]) if (asking.has(other) !== waiting) last.delete(other);
    // Made in the camera for you and not looked at yet: played one after another from the list, the first sent first.
    const origin = new URL(request.url).origin;
    const shotsOf = (o) => { const list = (said.get(o) || []).filter((m) => isShot(m) && !(hidden.has(o) && m.created_at <= hidden.get(o))).slice(0, 20).reverse(); return list.length ? { moments: list.map((m) => ({ id: Number(m.id), at: m.created_at, media: mediaOut(m.media, origin) })) } : {}; };
    const mark = new Map((marks || []).map((x) => [Number(x.other_id), x]));
    const pinnedAt = (o) => mark.get(o)?.pinned_at || '';
    const order = [...last.entries()].sort((a, b) => pinnedAt(b[0]).localeCompare(pinnedAt(a[0])));
    const [who, runs, here, gone] = await Promise.all([people([...last.keys()]), streaksOf(db, me), presenceOf(db, me, [...last.keys()].slice(0, 100)).catch(() => ({ active: new Map(), seen: () => false })), blockersOf(db, me, [...last.keys()])]);
    for (const id of gone) { who.set(id, nobody(id, runs.get(id)?.username || who.get(id)?.username)); runs.delete(id); here.active.delete(id); }
    // Someone's 'active' shows once they've written to you.
    const wrote = new Set((inbox || []).map((m) => Number(m.from_id)));
    const list = order.map(([other, m]) => ({ ...(runs.has(other) ? { streak: runs.get(other) } : {}), pinned: Boolean(pinnedAt(other)), muted: Boolean(mark.get(other)?.muted), flagged: Boolean(mark.get(other)?.unread), ...(wrote.has(other) && here.active.has(other) ? { active: here.active.get(other) } : {}), ...(Number(m.from_id) === me && m.read_at && here.seen(other) ? { seen: true } : {}), media: m.media?.kind || null, ...(waiting || gone.has(other) ? {} : shotsOf(other)), person: who.get(other) || { id: other, name: '', username: '', avatar: '', verified: false }, body: m.body, trackId: m.track_id ? Number(m.track_id) : null, story: m.story_note ? String(m.story_note).split(':')[0] : null, at: m.created_at, mine: Number(m.from_id) === me, unread: m.unread }));
    return waiting ? list.map((thread) => ({ thread, said: kept(thread.person.id) })) : list;
  };
  if (path === '/api/app/s/inbox' && method === 'GET') return reply({ threads: await threadsOf(false), requests: asks });
  const asked = await handleRequests({ path, method, request, db, me, reply, fail, body, threads: () => threadsOf(true), tell: () => tellLive(env, ctx, me, { t: 'message', from: me }) });
  if (asked) return asked;
  if (path === '/api/app/s/unread' && method === 'GET') {
    // The number on the Inbox is what can be found in it: nothing from a chat that's muted, archived, blocked or gone.
    const [groups, gone, shut, rows, marks, archived] = await Promise.all([groupUnread(db, me), blockersOf(db, me).catch(() => new Set()), shutOut(db, me).catch(() => new Set()),
      db.select('app_messages', 'select=from_id,created_at&to_id=eq.' + me + '&read_at=is.null&gone_at=is.null&limit=1000').then((r) => r || []).catch(() => []),
      db.select('app_message_marks', 'select=other_id&listener_id=eq.' + me + '&muted=eq.true').catch(() => []),
      db.select('app_message_archive', 'select=other_id,archived_at&listener_id=eq.' + me).catch(() => []),
    ]);
    const off = new Set([...gone, ...shut]);
    for (const m of marks || []) off.add(Number(m.other_id));
    for (const x of await requestsAmong(db, me, rows.map((m) => m.from_id)).catch(() => [])) off.add(x);
    const away = new Map((archived || []).map((a) => [Number(a.other_id), Date.parse(a.archived_at)]));
    const here = rows.filter((m) => !off.has(Number(m.from_id)) && !(Date.parse(m.created_at) <= (away.get(Number(m.from_id)) || 0)));
    return reply({ unread: here.length + groups });
  }
  // Downloads belong to the account (like Spotify): the same list on every phone it signs into.
  if (path === '/api/app/s/downloads') {
    if (method === 'GET') {
      const rows = (await db.select('app_downloads', 'select=track_id&listener_id=eq.' + me + '&order=created_at.asc&limit=5000').catch(() => [])) || [];
      return reply({ ids: rows.map((r) => Number(r.track_id)) });
    }
    if (method === 'POST' || method === 'DELETE') {
      const data = await body(request);
      const ids = [...new Set((Array.isArray(data.ids) ? data.ids : []).map(Number).filter((x) => Number.isInteger(x) && x > 0))].slice(0, 2000);
      if (!ids.length) return reply({ ok: true });
      if (method === 'POST') await db.upsert('app_downloads', ids.map((track_id) => ({ listener_id: me, track_id })), { onConflict: 'listener_id,track_id', returning: false });
      else await db.remove('app_downloads', 'listener_id=eq.' + me + '&track_id=in.(' + ids.join(',') + ')', { returning: false });
      return reply({ ok: true });
    }
  }
  if (path === '/api/app/s/blocks' && method === 'GET') {
    const rows = (await db.select('app_message_blocks', 'select=blocked_id&blocker_id=eq.' + me + '&order=created_at.desc&limit=500').catch(() => db.select('app_message_blocks', 'select=blocked_id&blocker_id=eq.' + me + '&limit=500').catch(() => []))) || [];
    const who = await people(rows.map((r) => Number(r.blocked_id)));
    return reply({ people: rows.map((r) => who.get(Number(r.blocked_id))).filter(Boolean) });
  }
  const actX = path.match(/^\/api\/app\/s\/messages\/(\d+)\/(block|archive|report)$/);
  if (actX && (method === 'POST' || method === 'DELETE')) {
    const other = Number(actX[1]);
    if (other === me) return fail('Pick someone else.');
    if (actX[2] === 'block') {
      if (method === 'POST') {
        await db.upsert('app_message_blocks', [{ blocker_id: me, blocked_id: other }], { onConflict: 'blocker_id,blocked_id', returning: false });
        // Like TikTok: blocking also ends following both ways.
        await db.remove('app_people_follows', 'or=(and(follower_id.eq.' + me + ',followee_id.eq.' + other + '),and(follower_id.eq.' + other + ',followee_id.eq.' + me + '))', { returning: false }).catch(() => {});
        await partWays(db, me, other).catch(() => {});
        // An artist's page is followed apart from its account: that ends too, and close friends. None of it comes back on unblocking.
        const pages = (await db.select('app_artists', 'select=id,account_id&listener_page=eq.0&account_id=in.(' + me + ',' + other + ')').catch(() => [])) || [];
        for (const p of pages) await db.remove('app_follows', 'artist_id=eq.' + Number(p.id) + '&listener_id=eq.' + (Number(p.account_id) === me ? other : me), { returning: false }).catch(() => {});
        await db.remove('app_close_friends', 'or=(and(owner_id.eq.' + me + ',friend_id.eq.' + other + '),and(owner_id.eq.' + other + ',friend_id.eq.' + me + '))', { returning: false }).catch(() => {});
        await db.remove('app_follow_requests', 'or=(and(requester_id.eq.' + me + ',owner_id.eq.' + other + '),and(requester_id.eq.' + other + ',owner_id.eq.' + me + '))', { returning: false }).catch(() => {});
      }
      else await db.remove('app_message_blocks', 'blocker_id=eq.' + me + '&blocked_id=eq.' + other, { returning: false });
    } else if (actX[2] === 'archive') {
      if (method === 'POST') await db.upsert('app_message_archive', [{ listener_id: me, other_id: other, archived_at: new Date().toISOString() }], { onConflict: 'listener_id,other_id', returning: false });
      else await db.remove('app_message_archive', 'listener_id=eq.' + me + '&other_id=eq.' + other, { returning: false });
    } else {
      const data = await body(request);
      const reasons = (Array.isArray(data.reasons) ? data.reasons : []).map((r) => text(r, 40)).filter(Boolean).slice(0, 10);
      await db.insert('app_message_reports', { reporter_id: me, reported_id: other, reasons, note: text(data.note, 1000) || null }, { returning: false });
    }
    return reply({ ok: true });
  }
  // Typing: the other person's open chat shows it for a few seconds (nothing is stored).
  const typingX = path.match(/^\/api\/app\/s\/messages\/(\d+)\/typing$/);
  if (typingX && method === 'POST') {
    const other = Number(typingX[1]);
    if (other === me) return reply({ ok: true });
    const blocks = (await sure(() => db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + me + ',blocked_id.eq.' + other + '),and(blocker_id.eq.' + other + ',blocked_id.eq.' + me + '))'))) || [];
    if (!blocks.length) tellLive(env, ctx, other, { t: 'typing', from: me });
    return reply({ ok: true });
  }
  const chatX = path.match(/^\/api\/app\/s\/messages\/(\d+)$/);
  if (chatX && method === 'GET') {
    const other = Number(chatX[1]);
    const [every, who, blocks, confs, iFollow, marked, runs, here, asking] = await Promise.all([
      sure(() => db.select('app_messages', 'select=id,from_id,body,track_id,read_at,created_at,story_id,story_note,reply_to,media,gone_at,edited_at,expires_at&or=(and(from_id.eq.' + me + ',to_id.eq.' + other + '),and(from_id.eq.' + other + ',to_id.eq.' + me + '))&order=created_at.desc&limit=' + Math.max(200, Math.min(1000, Number(url.searchParams.get('n')) || 200)))).then((r) => r || []),
      people([other]),
      sure(() => db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + me + ',blocked_id.eq.' + other + '),and(blocker_id.eq.' + other + ',blocked_id.eq.' + me + '))')).then((r) => r || []),
      sure(() => db.select('app_wave_settings', 'select=account_id,read_status,safe_mode&account_id=in.(' + me + ',' + other + ')')).then((r) => r || []),
      followedAmong(db, me, [other]).then((r) => r.has(other)).catch(() => false),
      db.select('app_message_marks', 'select=pinned_at,muted,unread&listener_id=eq.' + me + '&other_id=eq.' + other + '&limit=1').then((r) => (r || [])[0]).catch(() => null),
      streaksOf(db, me, [other]),
      presenceOf(db, me, [other]).catch(() => ({ active: new Map() })),
      requestsAmong(db, me, [other]).then((r) => r.has(other)).catch(() => false),
    ]);
    if (blocks.some((b) => Number(b.blocker_id) === other)) { who.set(other, nobody(other, runs.get(other)?.username || who.get(other)?.username)); runs.delete(other); here.active.delete(other); }
    // Everything about these messages, asked together.
    const about = every.filter((m) => !m.gone_at); const nos = about.map((m) => Number(m.id));
    const [mineOff, votes, stars, timer, reacts, limited] = await Promise.all([hiddenOf(db, 'chat', me, every.map((m) => Number(m.id))).catch(() => new Set()),
      votesOn(db, 'chat', about, me), starsOf(db, 'chat', me, nos), timerOf(db, 'chat', me, other), reactionsOf(db, nos, me), Promise.all([isRestricted(db, me, other), isRestricted(db, other, me)])]);
    const all = every.filter((m) => !mineOff.has(Number(m.id)));
    // Opened: it's not 'marked as unread' any more.
    if (marked?.unread) ctx.waitUntil(db.update('app_message_marks', 'listener_id=eq.' + me + '&other_id=eq.' + other, { unread: false }, { returning: false }).catch(() => {}));
    const rows = all.filter((m) => !m.gone_at && stillHere(m));
    const older = await (async () => {
      // Answered messages further back than this page.
      const have = new Set(all.map((m) => Number(m.id))); const miss = [...new Set(rows.map((m) => Number(m.reply_to)).filter((x) => x && !have.has(x)))];
      return miss.length ? ((await db.select('app_messages', 'select=id,from_id,to_id,body,track_id,media,gone_at&id=in.(' + miss.join(',') + ')').catch(() => [])) || []) : [];
    })();
    const byId = new Map([...older, ...all].map((m) => [Number(m.id), m]));
    const origin = new URL(request.url).origin;
    const answered = (m) => { const o = m.reply_to ? byId.get(Number(m.reply_to)) : null; return m.reply_to ? { id: Number(m.reply_to), mine: o ? Number(o.from_id) === me : false, gone: !o || Boolean(o.gone_at), body: o && !o.gone_at ? String(o.body || '').slice(0, 140) : '', trackId: Number(o?.track_id) || null, media: o && !o.gone_at ? o.media?.kind || '' : '' } : null; };
    // Read status (both people have it on) and Safe mode (links from people you don't follow stay covered).
    const mark = confs.find((c) => Number(c.account_id) === me) || {};
    const theirs = confs.find((c) => Number(c.account_id) === other) || {};
    const readStatus = mark.read_status !== false && theirs.read_status !== false;
    // A request can be read without them knowing.
    const waits = asking && rows.length > 0;
    const nowRead = !waits && rows.some((m) => Number(m.from_id) === other && !m.read_at);
    // Someone you limited isn't told you read it; someone who limited you doesn't show it either.
    if (nowRead) {
      await db.update('app_messages', 'to_id=eq.' + me + '&from_id=eq.' + other + '&read_at=is.null', { read_at: new Date().toISOString() }, { returning: false }).catch(() => {});
      // Their open chat shows "Seen" at once (when both have read status on).
      if (readStatus && !limited[0]) tellLive(env, ctx, other, { t: 'seen', by: me });
      tellLive(env, ctx, me, { t: 'read', with: other });
    }
    const lastMine = rows.find((m) => Number(m.from_id) === me);
    const lastRead = rows.find((m) => Number(m.from_id) === me && m.read_at);
    // Replies to a story show the story (while it's there: the replier for its 24 hours, its owner
    // until it's cleared away); a question's answer shows the question.
    const storyIds = [...new Set(rows.map((m) => Number(m.story_id)).filter(Boolean))];
    const stories = new Map(storyIds.length ? ((await db.select('app_stories', 'select=id,account_id,artist_id,kind,media_path,poster_path,status,expires_at,stickers&id=in.(' + storyIds.join(',') + ')').catch(() => [])) || []).map((s) => [Number(s.id), s]) : []);
    const file = (p) => (p ? new URL(request.url).origin + fileLink(p) : '');
    const storyOf = (m) => {
      if (!m.story_note) return null;
      const [kind, at] = String(m.story_note).split(':');
      const s = stories.get(Number(m.story_id));
      const mineStory = s && Number(s.account_id) === me;
      const there = s && s.status === 'live' && (mineStory || Date.parse(s.expires_at) > Date.now());
      const q = s && kind === 'answer' ? (s.stickers || [])[Number(at) || 0] : null;
      return {
        kind, id: there ? Number(s.id) : null, poster: there ? file(s.poster_path || (s.kind === 'photo' ? s.media_path : '')) : '', video: Boolean(s && s.kind === 'video'),
        owner: s ? (s.artist_id ? { kind: 'artist', id: Number(s.artist_id) } : { kind: 'person', id: Number(s.account_id) }) : null,
        prompt: q?.type === 'question' ? q.prompt || '' : '',
      };
    };
    return reply({ ...(waits ? { request: true } : {}), timer, streak: runs.get(other) || null, active: !waits && rows.some((m) => Number(m.from_id) === other) ? here.active.get(other) || null : null, seenAt: readStatus && !limited[1] && lastMine && lastMine.read_at && rows[0] === lastMine ? lastMine.read_at : null, seen: readStatus && !limited[1] && lastRead ? { id: Number(lastRead.id), at: lastRead.read_at } : null, safeMode: mark.safe_mode !== false, trusted: Boolean(iFollow), blocked: blocks.some((b) => Number(b.blocker_id) === me), blockedBy: blocks.some((b) => Number(b.blocker_id) === other), person: who.get(other) || null, messages: rows.reverse().map((m) => ({ id: Number(m.id), mine: Number(m.from_id) === me, body: m.body, trackId: m.track_id ? Number(m.track_id) : null, ...(m.edited_at ? { edited: true } : {}), story: storyOf(m), at: m.created_at, ...(stars.has(Number(m.id)) ? { starred: true } : {}), media: votes(m, mediaOut(m.media, origin)), replyTo: answered(m), reactions: reacts.get(Number(m.id)) || [] })), pinned: Boolean(marked?.pinned_at), muted: Boolean(marked?.muted) });
  }
  if (chatX && method === 'POST') {
    const other = Number(chatX[1]);
    if (other === me) return fail('Pick someone else.');
    const data = await body(request);
    const message = text(data.body, 1000);
    const track = Number(data.track_id) || null;
    // Forwarded from another chat: a copy of its photo or voice note.
    const media = Number(data.forward) ? await carriedMedia({ id: data.forward, group: Boolean(data.forward_group), me, db, env }) : mediaIn(data.media, me) || (await stickerIn(db, data.media, me));
    if (Number(data.forward) && !media) return fail('This message is gone.', 404);
    if (!message && !track && !media) return fail('Write a message.');
    const before = Number(data.forward) ? 0 : await sentBefore(db, 'app_messages', me, media); if (before) return reply({ ok: true, id: before });
    // Everything that could stop it, asked together, so it's on its way sooner.
    let replyTo = Number(data.reply_to) || null;
    const [on, blocks, no, recent, answered, ends] = await Promise.all([
      switchOn(db, 'messages'),
      sure(() => db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + me + ',blocked_id.eq.' + other + '),and(blocker_id.eq.' + other + ',blocked_id.eq.' + me + '))')),
      // Their "who can message you" setting (Waves privacy).
      sure(() => notTaken(db, me, other)),
      db.select('app_messages', 'select=id&from_id=eq.' + me + '&created_at=gt.' + encodeURIComponent(new Date(Date.now() - 60000).toISOString())).catch(() => []),
      // An answer to one message of this same chat.
      replyTo ? db.select('app_messages', 'select=id&id=eq.' + replyTo + '&gone_at=is.null&or=(and(from_id.eq.' + me + ',to_id.eq.' + other + '),and(from_id.eq.' + other + ',to_id.eq.' + me + '))&limit=1').catch(() => []) : [],
      endsAt(db, 'chat', me, other),
    ]);
    if (!on) return fail('Messages are paused for a little while. Try again soon.', 503);
    if ((blocks || []).length) return fail('You can\'t send messages to this account.', 403);
    if (no) return fail(no, 403);
    if ((recent || []).length >= 20) return fail('Slow down a little.', 429);
    if (!(answered || []).length) replyTo = null;
    const [saved, quiet] = await Promise.all([
      db.insert('app_messages', { ...ends, from_id: me, to_id: other, body: message, track_id: track, ...(media ? { media } : {}), ...(replyTo ? { reply_to: replyTo } : {}) }),
      Promise.all([db.select('app_message_marks', 'select=muted&listener_id=eq.' + other + '&other_id=eq.' + me + '&limit=1').then((r) => Boolean((r || [])[0]?.muted)).catch(() => false), isRestricted(db, other, me)]).then((r) => r.some(Boolean)),
    ]);
    // Both people's phones: the chat and the inbox update at once.
    // (Plain words come with it, so an open chat shows them without asking.)
    const row = Array.isArray(saved) ? saved[0] : saved; const plain = row?.id && message && !track && !media && !replyTo;
    tellLive(env, ctx, other, { t: 'message', from: me, ...(plain ? { said: { id: Number(row.id), body: message, at: row.created_at } } : {}) });
    tellLive(env, ctx, me, { t: 'message', from: me, to: other });
    // A wave shared from its share sheet reads as such in the alert, not as a long link.
    if (!quiet) { const say = await noticeOf(db, other, me, message, /\/wave\?id=\d+\s*$/.test(message) ? '🎬 Sent you a wave' : message || mediaWord(media) || '🎵'); if (say) await alert(other, viewer.name, say.body, say.link); }
    return reply({ ok: true, id: Number((Array.isArray(saved) ? saved[0] : saved)?.id) || null });
  }
  return fail('Not found.', 404);
}
