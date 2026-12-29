// The app's extra tools (/api/app/x/*).
// Artists: pre-save countdowns, lyrics and the story behind a song, a pinned song, concerts, polls,
// questions, early access for followers, where listeners stop, comparing songs, a weekly report,
// a team, and the cities listening. Listeners: listen later, history, hidden songs, moods, song of the day.

import { followedAmong } from './ties.js';
import { badge } from './badge.js';
import { handleBlend } from './blend.js';
import { cardsOf } from './faces.js';
import { handleStudioRoom } from './studio-room.js';
import { profileLook } from './judge.js';
import { bannedOnes } from './powers.js';
import { blockBetween } from './blocks.js';
import { awayFor } from './out-of-sight.js';
import { ownersOf } from './labels.js';
import { consumeRateLimit } from './rate-limit.js';
import { openArtists, songFor } from './song-gate.js';
import { createSupabaseStorage } from './supabase-db.js';
const reply = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});
const fail = (message, status = 400) => reply({ error: message }, status);
const text = (value, max) => String(value ?? '').trim().slice(0, max);
async function body(request) { try { return (await request.json()) ?? {}; } catch { return {}; } }
const dayOf = (offset = 0) => new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10);
const ids = (list, key) => [...new Set((list || []).map((r) => Number(r[key])).filter(Boolean))];

export const MOODS = ['calm', 'happy', 'sad', 'energy', 'night', 'focus', 'love'];
export const TRACK_COLUMNS = 'id,artist_id,kind,title,description,media_url,artwork_url,artwork_ratio,youtube_id,from_release,released_at,sort_order,created_at,color,canvas_url,mood';

/** The artist page an account runs: its own, or one whose team it joined. */
export async function studioArtistOf(db, me) {
  const own = (await db.select('app_artists', 'select=*&account_id=eq.' + Number(me) + '&order=id.asc&limit=1').catch(() => []))?.[0];
  if (own) return { ...own, team_member: false };
  const team = (await db.select('app_artist_team', 'select=artist_id&listener_id=eq.' + Number(me) + '&order=created_at.asc&limit=1').catch(() => []))?.[0];
  if (!team) return null;
  const artist = (await db.select('app_artists', 'select=*&id=eq.' + Number(team.artist_id) + '&limit=1').catch(() => []))?.[0];
  return artist ? { ...artist, team_member: true } : null;
}

const presaveOut = (mediaUrl, r, mine, count) => ({ id: Number(r.id), title: r.title, cover: mediaUrl(r.cover_url || ''), releaseAt: r.release_at, trackId: r.track_id ? Number(r.track_id) : null, saved: Boolean(mine), count: Number(count) || 0 });
const eventOut = (r) => ({ id: Number(r.id), title: r.title, city: r.city, venue: r.venue, startsAt: r.starts_at, link: r.link });

/** Answers /api/app/x/* (null when the path is something else). */
export async function handleExtras(request, env, url, ctx, { db, listenerFrom, mediaUrl: media, bump = async () => {} }) {
  const path = url.pathname;
  if (!path.startsWith('/api/app/x/')) return null;
  const method = request.method;
  const mediaUrl = (v) => media(env, url, v);
  const viewer = request.headers.get('authorization') ? await listenerFrom(request, db).catch(() => null) : null;
  const me = viewer ? Number(viewer.id) : 0;
  const need = () => fail('Sign in first.', 401);

  // ---------- Open to everyone ----------

  // An artist page's extras: countdowns, concerts, the pinned song, answered questions, early songs.
  const artistX = path.match(/^\/api\/app\/x\/artist\/(\d+)$/);
  if (artistX && method === 'GET') {
    const aid = Number(artistX[1]);
    const now = new Date().toISOString();
    const [artist, presaves, events, asked, follow, away] = await Promise.all([
      db.select('app_artists', 'select=id,pinned_track_id,published,account_id&id=eq.' + aid + '&limit=1').then((r) => r?.[0]).catch(() => null),
      db.select('app_presaves', 'select=*&artist_id=eq.' + aid + '&release_at=gt.' + encodeURIComponent(new Date(Date.now() - 2 * 864e5).toISOString()) + '&order=release_at.asc&limit=5').catch(() => []),
      db.select('app_events', 'select=*&artist_id=eq.' + aid + '&starts_at=gt.' + encodeURIComponent(new Date(Date.now() - 864e5).toISOString()) + '&order=starts_at.asc&limit=20').catch(() => []),
      db.select('app_questions', 'select=id,body,answer,answered_at,listener_id&artist_id=eq.' + aid + '&hidden=eq.0&answer=neq.&order=answered_at.desc&limit=20').catch(() => []),
      me ? db.select('app_follows', 'select=artist_id&listener_id=eq.' + me + '&artist_id=eq.' + aid + '&limit=1').then((r) => Boolean(r?.length)).catch(() => false) : Promise.resolve(false),
      awayFor(db, me),
    ]);
    const questions = (asked || []).filter((q) => !away.has(Number(q.listener_id)));
    if (!artist || (Number(artist.published) === 0 && Number(artist.account_id) !== me)) return fail('Not found.', 404);
    if (Number(artist.account_id) !== me && (!(await openArtists(db, [aid])).size || (await blockBetween(db, me, artist.account_id)))) return fail('Not found.', 404);
    const pIds = ids(presaves, 'id');
    const [savers, mine] = pIds.length ? await Promise.all([
      db.select('app_presave_users', 'select=presave_id&presave_id=in.(' + pIds.join(',') + ')&limit=100000').catch(() => []),
      me ? db.select('app_presave_users', 'select=presave_id&listener_id=eq.' + me + '&presave_id=in.(' + pIds.join(',') + ')').catch(() => []) : Promise.resolve([]),
    ]) : [[], []];
    const early = follow ? (await db.select('app_tracks', 'select=' + TRACK_COLUMNS + ',early_until&artist_id=eq.' + aid + '&published=eq.1&private=eq.0&publish_at=is.null&media_url=neq.&early_until=gt.' + encodeURIComponent(now) + '&order=released_at.desc&limit=20').catch(() => [])) || [] : [];
    const askers = ids(questions, 'listener_id');
    const names = askers.length ? new Map(((await db.select('app_listeners', 'select=id,name,username&id=in.(' + askers.join(',') + ')').catch(() => [])) || []).map((p) => [Number(p.id), p.username ? '@' + p.username : p.name])) : new Map();
    return reply({
      pinned: artist?.pinned_track_id ? Number(artist.pinned_track_id) : null,
      presaves: (presaves || []).map((r) => presaveOut(mediaUrl, r, (mine || []).some((m) => Number(m.presave_id) === Number(r.id)), (savers || []).filter((s) => Number(s.presave_id) === Number(r.id)).length)),
      events: (events || []).map(eventOut),
      questions: (questions || []).map((q) => ({ id: Number(q.id), body: q.body, answer: q.answer, at: q.answered_at, from: names.get(Number(q.listener_id)) || '' })),
      early, following: follow,
    });
  }

  // A song's words, its story and its mood (shown in the player).
  const trackX = path.match(/^\/api\/app\/x\/track\/(\d+)$/);
  if (trackX && method === 'GET') {
    const row = (await db.select('app_tracks', 'select=lyrics,story,mood,published,private,artist_id&id=eq.' + Number(trackX[1]) + '&limit=1').catch(() => []))?.[0];
    // Not out, or only for who has its link: its words are its artist's (the link's own answer carries them).
    if (row && (!Number(row.published) || Number(row.private)) && !(me && Number((await studioArtistOf(db, me))?.id) === Number(row.artist_id))) return reply({ lyrics: '', story: '', mood: '' });
    return reply({ lyrics: row?.lyrics || '', story: row?.story || '', mood: row?.mood || '' });
  }

  // Where a listener stopped a song (one of ten parts, 10 = to the end), for the artist's drop-off chart.
  if (path === '/api/app/x/drop' && method === 'POST') {
    const data = await body(request);
    const track = Number(data.track_id);
    const bucket = Math.max(0, Math.min(10, Math.floor(Number(data.bucket))));
    if (await consumeRateLimit(request, 'drop', 600, 3600)) return reply({ ok: false });
    if (track && Number.isFinite(bucket)) await db.rpc('app_count_drop', { p_track: track, p_bucket: bucket }).catch(() => {});
    return reply({ ok: true });
  }

  // One song for today: from what's played most this week, the same for everyone all day
  // (an account gets its own pick from the artists it plays).
  if (path === '/api/app/x/day' && method === 'GET') {
    // One set for this account today comes before any other.
    const set = me ? await setFor(db, me) : 0; if (set) return reply({ trackId: set, day: dayOf(0), set: true });
    // Worked out once per account per day (it reads a week of plays), then answered from Cloudflare's cache.
    const cacheKey = new Request('https://cache.lukahere.com/day/' + dayOf(0) + '/' + me + ((await sungFor(db, me)) ? '/sung' : ''));
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    // One the phone doesn't have (taken out, or hidden, since): never that one again.
    const not = Number(url.searchParams.get('not')) || 0;
    const hit = cache ? await cache.match(cacheKey).then((r) => r?.json()).catch(() => null) : null;
    if (hit?.trackId && Number(hit.trackId) !== not && (await heardByAll(db, 'id=eq.' + Number(hit.trackId))).length) return reply(hit);
    const answer = await songOfDay(db, me, not);
    if (cache && answer.trackId) ctx?.waitUntil?.(cache.put(cacheKey, new Response(JSON.stringify(answer), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=21600' } })).catch(() => {}));
    return reply(answer);
  }

  // The home-screen widget: today's song (the same for everyone) with its cover and artist, ready to draw.
  if (path === '/api/app/x/widget' && method === 'GET') {
    const pick = await songOfDay(db, 0);
    const row = pick.trackId ? (await db.select('app_tracks', 'select=id,title,artwork_url,artist_id&id=eq.' + pick.trackId + '&limit=1').catch(() => []))?.[0] : null;
    const artist = row ? (await db.select('app_artists', 'select=name&id=eq.' + Number(row.artist_id) + '&limit=1').catch(() => []))?.[0] : null;
    const short = (v) => String(v || '').split(/\s*[|｜]\s*/)[0].trim();
    return reply({ id: row ? Number(row.id) : 0, title: row ? short(row.title) : '', artist: artist ? short(artist.name) : '', cover: row ? mediaUrl(row.artwork_url || '') : '', day: pick.day });
  }

  // ---------- Signed in ----------
  if (!me) return need();

  /** Whether this artist's page is there for whoever asks. */
  const pageThere = async (id) => Boolean((await openArtists(db, [id])).size) && !(await blockBetween(db, me, ((await db.select('app_artists', 'select=account_id&id=eq.' + Number(id) + '&limit=1')) || [])[0]?.account_id));
  // Pre-save: the song is liked for you the moment it comes out, with an alert.
  const presaveX = path.match(/^\/api\/app\/x\/presave\/(\d+)$/);
  if (presaveX && (method === 'POST' || method === 'DELETE')) {
    const pid = Number(presaveX[1]);
    if (method === 'POST') { const p = ((await db.select('app_presaves', 'select=artist_id&id=eq.' + pid + '&limit=1')) || [])[0]; if (!p || !(await pageThere(p.artist_id))) return fail('Not found.', 404); }
    if (method === 'POST') await db.upsert('app_presave_users', [{ presave_id: pid, listener_id: me }], { onConflict: 'presave_id,listener_id', returning: false });
    else await db.remove('app_presave_users', 'presave_id=eq.' + pid + '&listener_id=eq.' + me, { returning: false });
    return reply({ ok: true });
  }

  // A question for an artist; it shows on their page once they answer it.
  if (path === '/api/app/x/questions' && method === 'POST') {
    const data = await body(request);
    const aid = Number(data.artist_id);
    const q = text(data.body, 300);
    if (!aid || q.length < 3) return fail('Write your question.');
    if (!(await openArtists(db, [aid])).size) return fail('Not found.', 404);
    const asked = (await db.select('app_artists', 'select=account_id&id=eq.' + aid + '&limit=1'))?.[0];
    if (await blockBetween(db, me, asked?.account_id)) return fail('You can\'t ask this artist.', 403);
    const recent = (await db.select('app_questions', 'select=id&listener_id=eq.' + me + '&created_at=gt.' + encodeURIComponent(new Date(Date.now() - 36e5).toISOString())).catch(() => [])) || [];
    if (recent.length >= 5) return fail('Too many questions for now. Try again later.', 429);
    await db.insert('app_questions', { artist_id: aid, listener_id: me, body: q }, { returning: false });
    return reply({ ok: true });
  }

  // A vote in an artist's poll (one per account; it can be changed).
  const pollX = path.match(/^\/api\/app\/x\/polls\/(\d+)$/);
  if (pollX) {
    const pid = Number(pollX[1]);
    const post = ((await db.select('app_posts', 'select=poll,artist_id&id=eq.' + pid + '&limit=1')) || [])[0];
    if (!post?.poll || !(await pageThere(post.artist_id))) return fail('Not found.', 404);
    if (method === 'POST') {
      const choice = Math.floor(Number((await body(request)).choice));
      const options = post?.poll?.options || [];
      if (!(choice >= 0 && choice < options.length)) return fail('Pick an answer.');
      await db.upsert('app_poll_votes', [{ post_id: pid, listener_id: me, choice }], { onConflict: 'post_id,listener_id', returning: false });
    }
    const votes = (await db.select('app_poll_votes', 'select=choice,listener_id&post_id=eq.' + pid + '&limit=100000').catch(() => [])) || [];
    const counts = [0, 0, 0, 0];
    for (const v of votes) counts[Number(v.choice)] = (counts[Number(v.choice)] || 0) + 1;
    return reply({ counts, mine: votes.find((v) => Number(v.listener_id) === me)?.choice ?? null, total: votes.length });
  }

  // A mix for two people.
  const mix = await handleBlend({ path, method, db, me, viewer, reply, fail, people: cardsOf(db, mediaUrl) });
  if (mix) return mix;

  // Listen later and hidden songs: lists kept with the account.
  const listX = path.match(/^\/api\/app\/x\/(later|hidden)(?:\/(\d+))?$/);
  if (listX) {
    const table = listX[1] === 'later' ? 'app_listen_later' : 'app_hidden_tracks';
    const tid = Number(listX[2]);
    if (!tid && method === 'GET') {
      const rows = (await db.select(table, 'select=track_id,created_at&listener_id=eq.' + me + '&order=created_at.desc&limit=1000').catch(() => [])) || [];
      return reply({ ids: rows.map((r) => Number(r.track_id)) });
    }
    if (tid && method === 'POST') { if (listX[1] === 'later' && !(await songFor(db, tid, me, request))) return fail('Not found.', 404); await db.upsert(table, [{ listener_id: me, track_id: tid }], { onConflict: 'listener_id,track_id', returning: false }); return reply({ ok: true }); }
    if (tid && method === 'DELETE') { await db.remove(table, 'listener_id=eq.' + me + '&track_id=eq.' + tid, { returning: false }); return reply({ ok: true }); }
  }

  // Everything this account has played, newest first (on any phone).
  if (path === '/api/app/x/history' && method === 'GET') {
    const rows = (await db.select('app_listener_plays', 'select=track_id,plays,last_at&listener_id=eq.' + me + '&order=last_at.desc&limit=500').catch(() => [])) || [];
    return reply({ items: rows.map((r) => ({ trackId: Number(r.track_id), plays: Number(r.plays), at: r.last_at })) });
  }
  if (path === '/api/app/x/history' && method === 'DELETE') {
    await db.remove('app_listener_plays', 'listener_id=eq.' + me, { returning: false });
    return reply({ ok: true });
  }

  // The year on LuKa (like Wrapped): plays, about how many minutes, top artists and songs.
  if (path === '/api/app/x/wrapped' && method === 'GET') {
    const year = new Date().getUTCFullYear();
    const rows = (await db.select('app_listener_plays', 'select=track_id,artist_id,plays&listener_id=eq.' + me + '&last_at=gte.' + year + '-01-01&order=plays.desc&limit=2000').catch(() => [])) || [];
    const plays = rows.reduce((n, r) => n + Number(r.plays), 0);
    const byArtist = new Map();
    for (const r of rows) if (r.artist_id) byArtist.set(Number(r.artist_id), (byArtist.get(Number(r.artist_id)) || 0) + Number(r.plays));
    return reply({
      year, plays, minutes: Math.round(plays * 3.5), songs: rows.length, artists: byArtist.size,
      topArtists: [...byArtist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => ({ id, plays: n })),
      topSongs: rows.slice(0, 5).map((r) => ({ id: Number(r.track_id), plays: Number(r.plays) })),
    });
  }

  // Joining an artist's team with the code they shared.
  if (path === '/api/app/x/team/join' && method === 'POST') {
    const code = String((await body(request)).code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (code.length < 6) return fail('Enter the team code.');
    if (await consumeRateLimit(request, 'code', 20, 3600)) return fail('Too many tries. Try again in an hour.', 429);
    const artist = (await db.select('app_artists', 'select=id,name,account_id&team_code=eq.' + code + '&limit=1').catch(() => []))?.[0];
    if (!artist) return fail('That team code is wrong.', 404);
    if (Number(artist.account_id) === me) return fail('This is your own artist page.');
    await db.upsert('app_artist_team', [{ artist_id: Number(artist.id), listener_id: me }], { onConflict: 'artist_id,listener_id', returning: false });
    return reply({ artist: { id: Number(artist.id), name: artist.name } });
  }
  if (path === '/api/app/x/team/leave' && method === 'POST') {
    await db.remove('app_artist_team', 'listener_id=eq.' + me, { returning: false });
    return reply({ ok: true });
  }

  // ---------- LuKa Studio ----------
  const studioX = path.match(/^\/api\/app\/x\/studio(?:\/([a-z]+)(?:\/(\d+))?)?$/);
  if (!studioX) return fail('Not found.', 404);
  const artist = await studioArtistOf(db, me);
  if (!artist) return fail('This account is not linked to an artist page.', 403);
  const aid = Number(artist.id);
  const [, part, idText] = studioX;
  const id = Number(idText) || 0;
  const ownTrack = async (tid) => (await db.select('app_tracks', 'select=id,title,artist_id&id=eq.' + Number(tid) + '&artist_id=eq.' + aid + '&limit=1').catch(() => []))?.[0];

  const room = await handleStudioRoom({ part, id, method, url, request, artist, db, body, reply, fail, people: cardsOf(db, mediaUrl), mediaUrl, ctx, bump, remover: createSupabaseStorage, env, look: (words) => profileLook(env, db, me, { words }) });
  if (room) return room;
  if (!part && method === 'GET') {
    const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
    const away = artist.account_id ? await awayFor(db, Number(artist.account_id)) : new Set();
    const [presaves, events, questions, team, cities, tracks, followsNew, followsOld] = await Promise.all([
      db.select('app_presaves', 'select=*&artist_id=eq.' + aid + '&order=release_at.desc&limit=20').catch(() => []),
      db.select('app_events', 'select=*&artist_id=eq.' + aid + '&order=starts_at.desc&limit=30').catch(() => []),
      db.select('app_questions', 'select=id,body,answer,answered_at,hidden,created_at,listener_id&artist_id=eq.' + aid + '&order=created_at.desc&limit=100').then((r) => (r || []).filter((q) => !away.has(Number(q.listener_id)))).catch(() => []),
      db.select('app_artist_team', 'select=listener_id,created_at&artist_id=eq.' + aid).catch(() => []),
      db.select('app_play_cities', 'select=city,country,count&artist_id=eq.' + aid + '&day=gte.' + dayOf(27) + '&limit=20000').catch(() => []),
      db.select('app_tracks', 'select=id,title&artist_id=eq.' + aid + '&limit=2000').catch(() => []),
      db.select('app_follows', 'select=listener_id&artist_id=eq.' + aid + '&created_at=gte.' + encodeURIComponent(weekAgo) + '&limit=100000').catch(() => []),
      db.select('app_follows', 'select=listener_id&artist_id=eq.' + aid + '&created_at=gte.' + encodeURIComponent(new Date(Date.now() - 14 * 864e5).toISOString()) + '&created_at=lt.' + encodeURIComponent(weekAgo) + '&limit=100000').catch(() => []),
    ]);
    const pIds = ids(presaves, 'id');
    const savers = pIds.length ? (await db.select('app_presave_users', 'select=presave_id&presave_id=in.(' + pIds.join(',') + ')&limit=100000').catch(() => [])) || [] : [];
    const people = [...ids(team, 'listener_id'), ...ids(questions, 'listener_id')];
    const who = people.length ? new Map(((await db.select('app_listeners', 'select=id,name,username,avatar_url&id=in.(' + [...new Set(people)].join(',') + ')').catch(() => [])) || []).map((p) => [Number(p.id), p])) : new Map();
    // Cities over 28 days.
    const byCity = new Map();
    for (const c of cities || []) { const k = c.city + '|' + c.country; byCity.set(k, (byCity.get(k) || 0) + Number(c.count)); }
    // The weekly report: plays this week against last week, new followers, the top song.
    const tIds = ids(tracks, 'id');
    const listens = tIds.length ? (await db.select('app_track_listens', 'select=track_id,day&track_id=in.(' + tIds.join(',') + ')&day=gte.' + dayOf(13) + '&limit=200000').catch(() => [])) || [] : [];
    const week = listens.filter((l) => l.day >= dayOf(6));
    const top = new Map();
    for (const l of week) top.set(Number(l.track_id), (top.get(Number(l.track_id)) || 0) + 1);
    const best = [...top.entries()].sort((a, b) => b[1] - a[1])[0];
    const weekCities = (cities || []).length ? [...byCity.entries()].sort((a, b) => b[1] - a[1])[0] : null;
    return reply({
      artistId: aid, teamMember: artist.team_member, pinned: artist.pinned_track_id ? Number(artist.pinned_track_id) : null,
      teamCode: artist.team_member ? '' : artist.team_code || '',
      team: (team || []).map((m) => { const p = who.get(Number(m.listener_id)); return { id: Number(m.listener_id), name: p?.name || '', username: p?.username || '', avatar: mediaUrl(p?.avatar_url || '') }; }),
      presaves: (presaves || []).map((r) => presaveOut(mediaUrl, r, false, savers.filter((s) => Number(s.presave_id) === Number(r.id)).length)),
      events: (events || []).map(eventOut),
      questions: (questions || []).map((q) => { const p = who.get(Number(q.listener_id)); return { id: Number(q.id), body: q.body, answer: q.answer, hidden: Boolean(Number(q.hidden)), at: q.created_at, from: p ? (p.username ? '@' + p.username : p.name) : '' }; }),
      cities: [...byCity.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, n]) => { const [city, country] = k.split('|'); return { city, country, plays: n }; }),
      weekly: {
        plays: week.length, playsBefore: listens.length - week.length,
        followers: (followsNew || []).length, followersBefore: (followsOld || []).length,
        topTrack: best ? { id: best[0], title: (tracks || []).find((x) => Number(x.id) === best[0])?.title || '', plays: best[1] } : null,
        topCity: weekCities ? weekCities[0].split('|')[0] : '',
      },
    });
  }

  // Top listeners: who played this artist most (all time), with whether this account follows them.
  if (part === 'listeners' && method === 'GET') {
    const rows = (await db.select('app_listener_plays', 'select=listener_id,plays&artist_id=eq.' + aid + '&limit=50000').catch(() => [])) || [];
    const sum = new Map();
    for (const r of rows) sum.set(Number(r.listener_id), (sum.get(Number(r.listener_id)) || 0) + Number(r.plays));
    const top = [...sum.entries()].filter(([who]) => who !== me).sort((a, b) => b[1] - a[1]).slice(0, 20);
    const ids2 = top.map(([who]) => who);
    const [people, follows] = ids2.length ? await Promise.all([
      db.select('app_listeners', 'select=id,name,username,avatar_url,verified&id=in.(' + ids2.join(',') + ')').catch(() => []),
      followedAmong(db, me, ids2).catch(() => new Set()),
    ]) : [[], new Set()];
    const byId = new Map((people || []).map((p) => [Number(p.id), p]));
    const followed = follows;
    return reply({ listeners: top.filter(([who]) => byId.has(who)).map(([who, plays]) => { const p = byId.get(who); return { id: who, name: p.name, username: p.username || '', avatar: mediaUrl(p.avatar_url || ''), verified: badge(p), plays, following: followed.has(who) }; }) });
  }

  // Pre-save countdowns.
  if (part === 'presaves' && !id && method === 'POST') {
    const data = await body(request);
    const title = text(data.title, 200);
    const at = new Date(data.release_at);
    if (!title) return fail('Write the song title.');
    if (!(at.getTime() > Date.now())) return fail('Pick a day in the future.');
    // Each one tells every follower.
    if (((await db.select('app_presaves', 'select=id&artist_id=eq.' + aid + '&created_at=gt.' + encodeURIComponent(new Date(Date.now() - 864e5).toISOString()) + '&limit=10')) || []).length >= 10) return fail('Slow down a little.', 429);
    const cover = /^\/media\//.test(String(data.cover || '')) ? String(data.cover) : (artist.avatar_url || '');
    await db.insert('app_presaves', { artist_id: aid, title, release_at: at.toISOString(), cover_url: cover }, { returning: false });
    // Followers hear about the countdown (one statement in the database, however many they are).
    await db.rpc('app_alert_followers', { p_artist: aid, p_title: artist.name, p_body: '⏳ ' + title }).catch(() => {});
    return reply({ ok: true });
  }
  if (part === 'presaves' && id && method === 'DELETE') {
    await db.remove('app_presaves', 'id=eq.' + id + '&artist_id=eq.' + aid, { returning: false });
    return reply({ ok: true });
  }

  // Concerts and events.
  if (part === 'events' && !id && method === 'POST') {
    const data = await body(request);
    const title = text(data.title, 160);
    const at = new Date(data.starts_at);
    if (!title || !(at.getTime() > 0)) return fail('Write the title and pick the day.');
    const link = /^https:\/\//.test(String(data.link || '')) ? text(data.link, 500) : '';
    await db.insert('app_events', { artist_id: aid, title, city: text(data.city, 80), venue: text(data.venue, 120), starts_at: at.toISOString(), link }, { returning: false });
    return reply({ ok: true });
  }
  if (part === 'events' && id && method === 'DELETE') {
    await db.remove('app_events', 'id=eq.' + id + '&artist_id=eq.' + aid, { returning: false });
    return reply({ ok: true });
  }

  // Answering (or hiding) a question; the asker gets an alert.
  if (part === 'questions' && id && method === 'PATCH') {
    const data = await body(request);
    const q = (await db.select('app_questions', 'select=id,listener_id,body&id=eq.' + id + '&artist_id=eq.' + aid + '&limit=1').catch(() => []))?.[0];
    if (!q) return fail('Not found.', 404);
    const patch = {};
    if (data.hidden !== undefined) patch.hidden = data.hidden ? 1 : 0;
    if (data.answer !== undefined) { patch.answer = text(data.answer, 1000); patch.answered_at = patch.answer ? new Date().toISOString() : null; }
    await db.update('app_questions', 'id=eq.' + id, patch, { returning: false });
    if (patch.answer) await db.insert('app_alerts', { title: artist.name, body: '💬 ' + patch.answer.slice(0, 120), listener_id: Number(q.listener_id) }, { returning: false }).catch(() => {});
    return reply({ ok: true });
  }

  // The pinned song at the top of the artist page.
  if (part === 'pinned' && method === 'PATCH') {
    const tid = Number((await body(request)).track_id) || null;
    if (tid && !(await ownTrack(tid))) return fail('Not found.', 404);
    await db.update('app_artists', 'id=eq.' + aid, { pinned_track_id: tid }, { returning: false });
    return reply({ ok: true });
  }

  // A song's words, story, mood and early access; and where listeners stop it.
  if (part === 'track' && id) {
    const own = await ownTrack(id);
    if (!own) return fail('Not found.', 404);
    if (method === 'GET') {
      const [row, drops] = await Promise.all([
        db.select('app_tracks', 'select=lyrics,story,mood,early_until,media_url&id=eq.' + id + '&limit=1').then((r) => r?.[0]).catch(() => null),
        db.select('app_track_drops', 'select=bucket,count&track_id=eq.' + id + '&day=gte.' + dayOf(27) + '&limit=5000').catch(() => []),
      ]);
      const parts = Array(11).fill(0);
      for (const d of drops || []) parts[Number(d.bucket)] += Number(d.count);
      return reply({ lyrics: row?.lyrics || '', story: row?.story || '', mood: row?.mood || '', earlyUntil: row?.early_until || null, drops: parts, title: own.title || '', audio: row?.media_url ? mediaUrl(row.media_url) : '' });
    }
    if (method === 'PATCH') {
      const data = await body(request);
      const patch = {};
      if (data.lyrics !== undefined) patch.lyrics = text(data.lyrics, 12000);
      if (data.story !== undefined) patch.story = text(data.story, 2000);
      if (data.mood !== undefined) patch.mood = MOODS.includes(data.mood) ? data.mood : '';
      if (data.early_days !== undefined) { const d = Math.max(0, Math.min(14, Math.floor(Number(data.early_days) || 0))); patch.early_until = d ? new Date(Date.now() + d * 864e5).toISOString() : null; }
      if (!Object.keys(patch).length) return fail('Nothing to change.');
      await db.update('app_tracks', 'id=eq.' + id, patch, { returning: false });
      return reply({ ok: true });
    }
  }

  // Two songs side by side: plays per day over 28 days.
  if (part === 'compare' && method === 'GET') {
    const a = Number(url.searchParams.get('a')), b = Number(url.searchParams.get('b'));
    if (!(await ownTrack(a)) || !(await ownTrack(b))) return fail('Not found.', 404);
    const rows = (await db.select('app_track_listens', 'select=track_id,day&track_id=in.(' + a + ',' + b + ')&day=gte.' + dayOf(27) + '&limit=200000').catch(() => [])) || [];
    const days = Array.from({ length: 28 }, (_, i) => dayOf(27 - i));
    const line = (tid) => days.map((d) => rows.filter((r) => Number(r.track_id) === tid && r.day === d).length);
    const drops = (await db.select('app_track_drops', 'select=track_id,bucket,count&track_id=in.(' + a + ',' + b + ')&day=gte.' + dayOf(27)).catch(() => [])) || [];
    const finish = (tid) => { const all = drops.filter((d) => Number(d.track_id) === tid); const total = all.reduce((n, d) => n + Number(d.count), 0); return total ? Math.round(100 * all.filter((d) => Number(d.bucket) === 10).reduce((n, d) => n + Number(d.count), 0) / total) : null; };
    return reply({ days, a: line(a), b: line(b), finishA: finish(a), finishB: finish(b) });
  }

  // The team: a code to share, and removing someone. Only the page's own account manages it.
  if (part === 'team') {
    if (artist.team_member) return fail('Only the artist can manage the team.', 403);
    if (!id && method === 'POST') {
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => alphabet[n % alphabet.length]).join('');
      await db.update('app_artists', 'id=eq.' + aid, { team_code: code }, { returning: false });
      return reply({ code });
    }
    if (id && method === 'DELETE') {
      await db.remove('app_artist_team', 'artist_id=eq.' + aid + '&listener_id=eq.' + id, { returning: false });
      return reply({ ok: true });
    }
  }
  return fail('Not found.', 404);
}

/** The songs of these everyone can hear now, as the app's own list has them: out, with a file, by someone who is here. */
async function heardByAll(db, which) {
  try {
    const rows = ((await db.select('app_tracks', 'select=id,artist_id,kind,early_until&published=eq.1&private=eq.0&publish_at=is.null&media_url=neq.&' + which)) || []).filter((r) => r.kind !== 'video' && !(r.early_until && Date.parse(r.early_until) > Date.now()));
    const pages = ids(rows, 'artist_id'); if (!pages.length) return [];
    const [artists, banned] = await Promise.all([db.select('app_artists', 'select=id,account_id&published=eq.1&id=in.(' + pages.join(',') + ')'), bannedOnes(db)]);
    const here = new Set((artists || []).filter((a) => !banned.has(Number(a.account_id))).map((a) => Number(a.id)));
    return rows.filter((r) => here.has(Number(r.artist_id))).map((r) => Number(r.id));
  } catch { return []; }
}

/** Whether an account's song of the day is one that sings: everyone's, or only the owner's while it's being tried (settings, day_words = 'try'). */
async function sungFor(db, me) {
  const said = ((await db.select('settings', 'select=value&key=eq.day_words&limit=1').catch(() => [])) || [])[0]?.value;
  return said !== 'try' || Boolean(me && (await ownersOf(db)).includes(Number(me)));
}

/** The song set by hand for an account for one day (settings, day_song: { "account": { id, day } }), while everyone can hear it. */
async function setFor(db, me) {
  const said = ((await db.select('settings', 'select=value&key=eq.day_song&limit=1').catch(() => [])) || [])[0]?.value;
  let one = null; try { one = JSON.parse(said || '{}')?.[me]; } catch { /* nothing set */ }
  return one?.day === dayOf(0) && Number(one.id) ? (await heardByAll(db, 'id=eq.' + Number(one.id)))[0] || 0 : 0;
}

/** One song for the day: one whose words move with it, when there are any; from what's played most this week, and for an account
 *  from artists it plays, one it hasn't heard. */
async function songOfDay(db, me, not = 0) {
  const but = (list) => list.filter((id) => id !== not);
  const listens = (await db.select('app_track_listens', 'select=track_id&day=gte.' + dayOf(7) + '&limit=50000').catch(() => [])) || [];
  const counts = new Map();
  for (const l of listens) counts.set(Number(l.track_id), (counts.get(Number(l.track_id)) || 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([id]) => id);
  const out = new Set(top.length ? await heardByAll(db, 'id=in.(' + top.join(',') + ')') : []);
  let pool = but(top.filter((id) => out.has(id))).slice(0, 40);
  let artists = []; let heard = new Set();
  if (me) {
    const plays = (await db.select('app_listener_plays', 'select=artist_id,track_id&listener_id=eq.' + me + '&order=plays.desc&limit=2000').catch(() => [])) || [];
    artists = ids(plays.slice(0, 30), 'artist_id'); heard = new Set(plays.map((r) => Number(r.track_id)));
    if (artists.length) { const fresh = but(await heardByAll(db, 'artist_id=in.(' + artists.join(',') + ')&limit=300')).filter((id) => !heard.has(id)); if (fresh.length) pool = fresh; }
  }
  // Words that move with the song first: of those above when any has them, or any song's.
  const timed = but(await heardByAll(db, 'words_timed=is.true&order=id.desc&limit=500'));
  if (timed.length && await sungFor(db, me)) { const both = pool.filter((id) => timed.includes(id)); pool = both.length ? both : timed; }
  if (!pool.length) pool = but(await heardByAll(db, 'order=released_at.desc.nullslast,id.desc&limit=40'));
  const seed = [...(dayOf(0) + ':' + me)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return { trackId: pool.length ? pool[seed % pool.length] : null, day: dayOf(0) };
}

/** Every hour: pre-saved songs that came out are liked for their savers; Mondays: the weekly report. */
export async function extrasRound(env, db) {
  const now = new Date();
  const due = (await db.select('app_presaves', 'select=*&announced=eq.0&release_at=lte.' + encodeURIComponent(now.toISOString()) + '&limit=50').catch(() => [])) || [];
  for (const p of due) {
    let tid = p.track_id ? Number(p.track_id) : 0;
    if (!tid) {
      const fold = (v) => String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      const rows = (await db.select('app_tracks', 'select=id,title&artist_id=eq.' + Number(p.artist_id) + '&published=eq.1&private=eq.0&publish_at=is.null&media_url=neq.&order=created_at.desc&limit=200').catch(() => [])) || [];
      tid = Number(rows.find((r) => fold(r.title).includes(fold(p.title)) || fold(p.title).includes(fold(r.title)))?.id) || 0;
    }
    // Not out in the app yet: try again next hour (for up to three days).
    if (!tid && now - new Date(p.release_at) < 3 * 864e5) continue;
    const savers = (await db.select('app_presave_users', 'select=listener_id&presave_id=eq.' + Number(p.id) + '&order=listener_id.asc&limit=30000').catch(() => null)); if (!savers) continue; // not read: next hour, so nobody is left untold
    if (tid && savers.length) await db.upsert('app_likes', savers.map((s) => ({ listener_id: Number(s.listener_id), item_id: tid })), { onConflict: 'listener_id,item_id', returning: false }).catch(() => {});
    for (let i = 0; i < savers.length; i += 500) {
      await db.insert('app_alerts', savers.slice(i, i + 500).map((s) => ({ title: 'LuKaWaves', body: (tid ? '🎉 Out now: ' : '⏳ ') + p.title, listener_id: Number(s.listener_id), ...(tid ? { note: { kind: 'songOut', data: { song: String(p.title || '').slice(0, 80) } } } : {}) })), { returning: false }).catch(() => {});
    }
    await db.update('app_presaves', 'id=eq.' + Number(p.id), { announced: 1, track_id: tid || null }, { returning: false }).catch(() => {});
  }
  // Monday 09:00 Riyadh (06:00 UTC): each artist's week in one alert.
  if (now.getUTCDay() === 1 && now.getUTCHours() === 6) {
    const artists = (await db.select('app_artists', 'select=id,account_id&account_id=not.is.null').catch(() => [])) || [];
    for (const a of artists) {
      const tracks = ids((await db.select('app_tracks', 'select=id&artist_id=eq.' + Number(a.id) + '&limit=2000').catch(() => [])) || [], 'id');
      if (!tracks.length) continue;
      const n = await db.count('app_track_listens', 'select=track_id&track_id=in.(' + tracks.join(',') + ')&day=gte.' + dayOf(7)).catch(() => 0);
      await db.insert('app_alerts', { title: 'LuKa Studio', body: '📊 Your week: ' + n.toLocaleString('en-US') + ' plays. Open the studio for the full report.', listener_id: Number(a.account_id), note: { kind: 'weekPlays', data: { n } } }, { returning: false }).catch(() => {});
    }
  }
}
