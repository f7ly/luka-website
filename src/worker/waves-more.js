import { filteredBy } from './comment-filter.js';
import { cityOf, cityPicked, fromCity } from './wave-reposts.js';
import { followedAmong } from './ties.js';
import { badge } from './badge.js';
import { lockedOnes } from './blocks.js';
import { less, theirsOn } from './out-of-sight.js';
import { WAVE_FACE, waveFace } from './faces.js';
// More of Waves: playlists on a profile (series of your waves), polls and tagged people on a wave, hashtags
// you follow, and what people are searching for. Uses the helpers of app-waves.js (privacy, faces, limits).
const MAX_SERIES = 60;

/** What a new wave may carry: a poll (a question and two to four answers) and people tagged in it. */
export async function carried(data, { text, num, db, me, settingsOf, blockedWith, nums }) {
  const out = {};
  const p = data.poll;
  if (p && Array.isArray(p.options)) {
    const options = p.options.map((o) => text(o, 30)).filter(Boolean).slice(0, 4);
    if (options.length >= 2) out.poll = { question: text(p.question, 80), options, x: num(p.x, 0, 1, 0.5), y: num(p.y, 0, 1, 0.55) };
  }
  const asked = [...new Set((Array.isArray(data.people) ? data.people : []).map(Number).filter((x) => x && x !== me))].slice(0, 10);
  if (asked.length) {
    const [conf, blocked, iFollow] = await Promise.all([settingsOf(asked), blockedWith(),
      followedAmong(db, me, asked).catch(() => new Set())]);
    // Their setting: everyone, whoever follows them, or no one; and whether they're asked before it shows.
    const ok = asked.filter((x) => !blocked.has(x) && conf(x).tags !== 'none' && (conf(x).tags !== 'followers' || iFollow.has(x)));
    const now = ok.filter((x) => !conf(x).tag_approval); const ask = ok.filter((x) => conf(x).tag_approval);
    if (now.length) out.people = now; if (ask.length) out.people_asked = ask;
  }
  return out;
}

export const FILTER_KEYS = ['warm', 'cool', 'vivid', 'fade', 'rose', 'night', 'gold', 'mint', 'dusk', 'film', 'sunset', 'berry', 'drama', 'glow', 'retro', 'ocean'];
export const TEXT_MOVES = ['fade', 'rise', 'pop', 'type', 'beat', 'swing'];
/** Edits that only the player applies: how photos drift, and a voice recorded over the wave (its own small file). */
export function extraEdits(e, { num, me }) {
  const out = {};
  if (['zoom', 'out', 'drift'].includes(e?.motion)) out.motion = e.motion;
  // Photos turning on the beat: how long each stays.
  if ([0.5, 0.75, 1, 1.5, 2.5].includes(Number(e?.pace))) out.pace = Number(e.pace);
  const clips = clipsOf(e?.clips); if (clips) out.clips = clips;
  // The picture tuned by hand: each -50 to 50 (the last two only go up).
  const tune = {}; for (const k of ['light', 'contrast', 'color', 'heat', 'fade', 'edge']) { const n = Math.round(num(e?.tune?.[k], k === 'fade' || k === 'edge' ? 0 : -50, 50, 0)); if (n) tune[k] = n; } if (Object.keys(tune).length) out.tune = tune;
  // What's behind a video that doesn't fill the screen.
  if (/^#[0-9a-f]{6}$/i.test(String(e?.back || ''))) out.back = String(e.back).toLowerCase();
  const v = e?.voice;
  if (v && new RegExp('^waves/' + me + '/c[a-z0-9]+\\.(m4a|aac|mp4)$').test(String(v.path || ''))) out.voice = { path: String(v.path), from: num(v.from, 0, 60, 0), seconds: num(v.seconds, 0, 60, 0), volume: num(v.volume, 0, 1, 1), ...(['deep', 'giant', 'high', 'tiny'].includes(v.effect) ? { effect: v.effect } : {}) };
  return out;
}

export const CLIP_MOVES = ['fade', 'slide', 'rise', 'drop', 'zoom', 'spin', 'swoosh', 'shake', 'fold'];
export const CLIP_LOOPS = ['pulse', 'sway', 'tremble', 'drift', 'flash', 'breathe'];
/** A video cut into clips: each its own part of the file, speed, loudness and look. Null when there's nothing usable. */
export function clipsOf(list) {
  if (!Array.isArray(list)) return null;
  // (Rounded finely: a cut has to meet the next one.)
  const fine = (v, min, max, or) => { const n = Number(v); return v !== null && v !== undefined && Number.isFinite(n) ? Math.round(Math.max(min, Math.min(max, n)) * 1000) / 1000 : or; };
  const out = list.slice(0, 30).map((c) => {
    if (!c || typeof c !== 'object') return null;
    const a = fine(c.a, 0, 600, 0); const b = fine(c.b, 0, 600, 0); const hold = fine(c.hold, 0.3, 10, 0);
    if (!hold && b < a + 0.02) return null;
    const x = { a, b: hold ? a : b };
    if (hold) x.hold = hold;
    else if (Array.isArray(c.curve) && c.curve.length) x.curve = c.curve.slice(0, 10).map((v) => fine(v, 0.1, 10, 1));
    else if (fine(c.speed, 0.1, 10, 1) !== 1) x.speed = fine(c.speed, 0.1, 10, 1);
    if (fine(c.volume, 0, 1, 1) !== 1) x.volume = fine(c.volume, 0, 1, 1);
    if ([90, 180, 270].includes(Number(c.turn))) x.turn = Number(c.turn);
    if (fine(c.opacity, 0, 1, 1) !== 1) x.opacity = fine(c.opacity, 0, 1, 1);
    if (['circle', 'box', 'band', 'pillar'].includes(c.mask?.kind)) x.mask = { kind: c.mask.kind, x: fine(c.mask.x, 0, 1, 0.5), y: fine(c.mask.y, 0, 1, 0.5), size: fine(c.mask.size, 0.1, 1, 0.6) };
    if (c.crop && typeof c.crop === 'object') { const w = fine(c.crop.w, 0.05, 1, 1); const h = fine(c.crop.h, 0.05, 1, 1); if (w < 1 || h < 1) x.crop = { x: fine(c.crop.x, 0, 1 - w, 0), y: fine(c.crop.y, 0, 1 - h, 0), w, h }; }
    if (CLIP_MOVES.includes(c.in)) x.in = c.in; if (CLIP_MOVES.includes(c.out)) x.out = c.out; if (CLIP_LOOPS.includes(c.combo)) x.combo = c.combo;
    return x;
  }).filter(Boolean);
  return out.length ? out : null;
}

/** Added to waves as they go out: the poll with its votes, who's tagged, and the playlist each is in. */
export async function dressed(rows, { db, me, faces, nums, blockedWith }) {
  const ids = rows.map((w) => Number(w.id));
  if (!ids.length) return () => ({});
  const polls = rows.filter((w) => w.poll?.options?.length).map((w) => Number(w.id));
  const tagged = [...new Set(rows.flatMap((w) => [...(w.people || []), ...(Number(w.account_id) === me ? w.people_asked || [] : [])].map(Number)))];
  const [votes, items, face, blocked] = await Promise.all([
    polls.length ? db.select('app_wave_votes', 'select=wave_id,account_id,option&wave_id=in.(' + polls.join(',') + ')&limit=20000').then((r) => r || []).catch(() => []) : [],
    db.select('app_wave_playlist_items', 'select=playlist_id,wave_id,pos&wave_id=in.(' + ids.join(',') + ')').then((r) => r || []).catch(() => []),
    tagged.length ? faces(tagged) : () => null,
    tagged.length || polls.length ? blockedWith() : new Set(),
  ]);
  const listIds = nums(items, 'playlist_id');
  const [lists, all] = listIds.length ? await Promise.all([
    db.select('app_wave_playlists', 'select=id,name&id=in.(' + listIds.join(',') + ')').then((r) => r || []).catch(() => []),
    db.select('app_wave_playlist_items', 'select=playlist_id,wave_id,pos&playlist_id=in.(' + listIds.join(',') + ')&order=pos.asc,added_at.asc&limit=3000').then((r) => r || []).catch(() => []),
  ]) : [[], []];
  // Only waves everyone can watch are counted (a hidden one isn't given away by the number).
  const shown = all.length ? new Set(nums(await db.select('app_waves', 'select=id,visibility&status=eq.live&id=in.(' + nums(all, 'wave_id').join(',') + ')').then((r) => (r || []).filter((w) => !w.visibility || w.visibility === 'everyone')).catch(() => []), 'id')) : new Set();
  const names = new Map(lists.map((l) => [Number(l.id), l.name]));
  const order = new Map(); for (const x of all.filter((y) => shown.has(Number(y.wave_id)))) { const k = Number(x.playlist_id); if (!order.has(k)) order.set(k, []); order.get(k).push(Number(x.wave_id)); }
  return (w) => {
    const id = Number(w.id); const out = {};
    if (w.poll?.options?.length) {
      const mine = votes.find((v) => Number(v.wave_id) === id && Number(v.account_id) === me);
      const counts = w.poll.options.map((_, i) => votes.filter((v) => Number(v.wave_id) === id && Number(v.option) === i && !blocked.has(Number(v.account_id))).length);
      // The numbers show to its maker, and to anyone once they've answered.
      out.poll = { ...w.poll, voted: mine ? Number(mine.option) : null, results: mine || Number(w.account_id) === me ? counts : null, total: counts.reduce((a, b) => a + b, 0) };
    }
    const cards = (list) => (list || []).map(Number).filter((x) => !blocked.has(x)).map((x) => face(x)).filter((p) => p && (p.name || p.username)).map((p) => ({ id: p.id, artistId: p.artistId, name: p.name, username: p.username, avatar: p.avatar, verified: p.verified }));
    const people = cards(w.people); if (people.length) out.people = people;
    // Asked, and not answered yet: known to its maker and to whoever is asked.
    if (Number(w.account_id) === me) { const waiting = cards(w.people_asked); if (waiting.length) out.peopleAsked = waiting; } else if (me && (w.people_asked || []).map(Number).includes(me)) out.askedToTag = true;
    const item = items.find((x) => Number(x.wave_id) === id);
    if (item && names.has(Number(item.playlist_id))) { const run = order.get(Number(item.playlist_id)) || []; if (run.includes(id)) out.series = { id: Number(item.playlist_id), name: names.get(Number(item.playlist_id)), at: run.indexOf(id) + 1, count: run.length }; }
    return out;
  };
}

/** Its own addresses; null when it's not one of them. */
export async function handleWavesMore(h) {
  const { path, method, url, request, ctx, db, me, viewer, reply, fail, text, body, nums, live, WAVE_COLUMNS, shape, visible, canSee, blockedWith, settingsOf, myFollows, faces, publicFile, num, letIn } = h;
  const signedOut = () => fail('Sign in first.', 401);

  // ---------- Playlists: your waves in order, on your profile ----------
  const card = async (lists) => {
    const ids = nums(lists, 'id'); if (!ids.length) return [];
    const items = (await db.select('app_wave_playlist_items', 'select=playlist_id,wave_id,pos&playlist_id=in.(' + ids.join(',') + ')&order=pos.asc,added_at.asc&limit=3000').catch(() => [])) || [];
    const waves = nums(items, 'wave_id');
    const rows = waves.length ? await visible((await db.select('app_waves', 'select=id,kind,account_id,artist_id,visibility,status,poster_path,video_path,views&' + live + '&id=in.(' + waves.join(',') + ')').catch(() => [])) || []) : [];
    const W = new Map(rows.map((w) => [Number(w.id), w]));
    return lists.map((l) => {
      const own = items.filter((x) => Number(x.playlist_id) === Number(l.id)).map((x) => W.get(Number(x.wave_id))).filter(Boolean);
      return { id: Number(l.id), name: l.name, count: own.length, views: own.reduce((n, w) => n + (Number(w.views) || 0), 0), cover: own[0] ? publicFile(own[0].poster_path || (own[0].kind === 'photo' ? own[0].video_path : '')) : '' };
    });
  };
  const ofX = path.match(/^\/api\/app\/w\/playlists\/of\/(person|artist)\/(\d+)$/);
  if (ofX && method === 'GET') {
    const id = Number(ofX[2]);
    const lists = (await db.select('app_wave_playlists', 'select=id,name,account_id&' + (ofX[1] === 'artist' ? 'artist_id=eq.' + id : 'account_id=eq.' + id + '&artist_id=is.null') + '&order=updated_at.desc&limit=50').catch(() => [])) || [];
    const mine = Boolean(me && lists.some((l) => Number(l.account_id) === me));
    if (!mine && lists.length) {
      const o = Number(lists[0].account_id); if ((await blockedWith()).has(o)) return reply({ playlists: [] });
      if ((await settingsOf([o]))(o).private) { const f = me ? await myFollows() : null; if (!f || !(f.people.has(o) || (ofX[1] === 'artist' && f.artists.has(id)))) return reply({ playlists: [] }); }
    }
    const out = await card(lists);
    return reply({ playlists: mine ? out : out.filter((l) => l.count) });
  }
  if (path === '/api/app/w/playlists' && method === 'POST') {
    if (!me) return signedOut();
    const data = await body(request); const name = text(data.name, 40);
    if (!name) return fail('Give it a name.');
    if ((await db.count('app_wave_playlists', 'select=id&account_id=eq.' + me).catch(() => 0)) >= 50) return fail('You have a lot of playlists. Remove one first.');
    let artistId = null;
    if (data.asArtist) artistId = Number(((await db.select('app_artists', 'select=id&account_id=eq.' + me + '&listener_page=eq.0&limit=1').catch(() => [])) || [])[0]?.id) || null;
    const rows = await db.insert('app_wave_playlists', { account_id: me, artist_id: artistId, name });
    const l = Array.isArray(rows) ? rows[0] : rows;
    await put(Number(l.id), data.waves);
    return reply({ playlist: (await card([l]))[0] });
  }
  // Sets a playlist's waves, in this order. A wave is in one playlist at a time (like TikTok).
  async function put(id, waves) {
    const asked = [...new Set((Array.isArray(waves) ? waves : []).map(Number).filter(Boolean))].slice(0, MAX_SERIES);
    const own = asked.length ? nums(await db.select('app_waves', 'select=id&account_id=eq.' + me + '&status=neq.removed&id=in.(' + asked.join(',') + ')'), 'id') : [];
    const mine = new Set(own); const list = asked.filter((x) => mine.has(x));
    // Put in first (each comes over from the playlist it was in), then the ones left out go: never empty in between.
    if (list.length) await db.upsert('app_wave_playlist_items', list.map((wave_id, pos) => ({ playlist_id: id, wave_id, pos })), { onConflict: 'wave_id', returning: false });
    await db.remove('app_wave_playlist_items', 'playlist_id=eq.' + id + (list.length ? '&wave_id=not.in.(' + list.join(',') + ')' : ''), { returning: false });
    await db.update('app_wave_playlists', 'id=eq.' + id, { updated_at: new Date().toISOString() }, { returning: false }).catch(() => {});
  }
  const listX = path.match(/^\/api\/app\/w\/playlists\/(\d+)$/);
  if (listX) {
    const id = Number(listX[1]);
    const l = ((await db.select('app_wave_playlists', 'select=id,account_id,artist_id,name&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
    const own = Boolean(l && me && Number(l.account_id) === me);
    if (!l || (!own && ((await blockedWith()).has(Number(l.account_id)) || (await lockedOnes(db, me, [l.account_id])).size))) return fail('This playlist is gone.', 404);
    if (method === 'GET') {
      const ids = ((await db.select('app_wave_playlist_items', 'select=wave_id&playlist_id=eq.' + id + '&order=pos.asc,added_at.asc&limit=' + MAX_SERIES).catch(() => [])) || []).map((r) => Number(r.wave_id));
      const at = new Map(ids.map((x, i) => [x, i]));
      const rows = ids.length ? ((await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&id=in.(' + ids.join(',') + ')').catch(() => [])) || []) : [];
      const waves = await shape((await visible(rows)).sort((a, b) => at.get(Number(a.id)) - at.get(Number(b.id))));
      const who = (await faces([l.account_id]))(l.account_id);
      return reply({ playlist: { id, name: l.name, mine: own, author: who }, waves });
    }
    if (!own) return fail('Not yours.', 403);
    if (method === 'PATCH') {
      const data = await body(request);
      if (data.name !== undefined) { const name = text(data.name, 40); if (!name) return fail('Give it a name.'); await db.update('app_wave_playlists', 'id=eq.' + id, { name }, { returning: false }); }
      if (Array.isArray(data.waves)) await put(id, data.waves);
      return reply({ ok: true });
    }
    if (method === 'DELETE') { await db.remove('app_wave_playlists', 'id=eq.' + id, { returning: false }); return reply({ ok: true }); }
  }

  // ---------- Polls ----------
  const voteX = path.match(/^\/api\/app\/w\/waves\/(\d+)\/vote$/);
  if (voteX && method === 'POST') {
    if (!me) return signedOut();
    const id = Number(voteX[1]); const data = await body(request); const option = Number(data.option);
    if (!(await canSee(id))) return fail('This wave is gone.', 404);
    const w = ((await db.select('app_waves', 'select=poll&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
    if (!w?.poll?.options || !Number.isInteger(option) || option < 0 || option >= w.poll.options.length) return fail('That answer isn’t there.');
    await db.upsert('app_wave_votes', [{ wave_id: id, account_id: me, option }], { onConflict: 'wave_id,account_id', returning: false });
    const votes = (await db.select('app_wave_votes', 'select=option&wave_id=eq.' + id + '&limit=20000').catch(() => [])) || [];
    const results = w.poll.options.map((_, i) => votes.filter((v) => Number(v.option) === i).length);
    return reply({ voted: option, results, total: votes.length });
  }

  // ---------- Tagged people: take yourself off a wave ----------
  const untagX = path.match(/^\/api\/app\/w\/waves\/(\d+)\/tagged$/);
  if (untagX && (method === 'DELETE' || method === 'POST')) {
    if (!me) return signedOut();
    const id = Number(untagX[1]); const said = await db.rpc('app_tag_say', { p_wave: id, p_me: me, p_yes: method === 'POST' });
    if (method === 'POST' && !(Array.isArray(said) ? said[0] : said)) return fail('This invite is gone.', 404);
    return reply({ ok: true });
  }

  // Waves someone is tagged in, for their profile.
  const inX = path.match(/^\/api\/app\/w\/tagged\/(\d+)$/);
  if (inX && method === 'GET') {
    const id = Number(inX[1]);
    if (id !== me) {
      if ((await blockedWith()).has(id)) return reply({ waves: [] });
      if ((await settingsOf([id]))(id).private && !(me && letIn(await myFollows(), id, (await db.select('app_artists', 'select=id&account_id=eq.' + id + '&limit=1').catch(() => []))?.[0]?.id))) return reply({ waves: [] });
    }
    const rows = (await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&people=cs.{' + id + '}&order=created_at.desc&limit=90').catch(() => [])) || [];
    return reply({ waves: await shape(await visible(rows)) });
  }

  // ---------- Hashtags you follow ----------
  if (path === '/api/app/w/tags/following' && method === 'GET') {
    if (!me) return signedOut();
    const rows = (await db.select('app_tag_follows', 'select=tag,created_at&account_id=eq.' + me + '&order=created_at.desc&limit=200').catch(() => [])) || [];
    return reply({ tags: rows.map((r) => r.tag) });
  }
  const tagX = path.match(/^\/api\/app\/w\/tags\/([^/]{1,200})\/follow$/);
  if (tagX && ['GET', 'PUT', 'DELETE'].includes(method)) {
    let tag = ''; try { tag = text(decodeURIComponent(tagX[1]), 40).replace(/^#/, '').toLowerCase(); } catch { /* not a tag */ }
    if (!/^[\p{L}\p{N}_]+$/u.test(tag)) return fail('That isn’t a hashtag.');
    if (method === 'GET') {
      const [mine, followers] = await Promise.all([me ? db.select('app_tag_follows', 'select=tag&account_id=eq.' + me + '&tag=eq.' + encodeURIComponent(tag) + '&limit=1').then((r) => (r || []).length > 0).catch(() => false) : false, db.count('app_tag_follows', 'select=tag&tag=eq.' + encodeURIComponent(tag)).catch(() => 0)]);
      return reply({ following: mine, followers: Number(followers) || 0 });
    }
    if (!me) return signedOut();
    if (method === 'PUT') {
      if ((await db.count('app_tag_follows', 'select=tag&account_id=eq.' + me).catch(() => 0)) >= 200) return fail('You follow a lot of hashtags. Unfollow one first.');
      await db.upsert('app_tag_follows', [{ account_id: me, tag }], { onConflict: 'account_id,tag', returning: false });
    } else await db.remove('app_tag_follows', 'account_id=eq.' + me + '&tag=eq.' + encodeURIComponent(tag), { returning: false });
    return reply({ ok: true });
  }

  // ---------- Show me less of this: a maker, a sound or a hashtag ----------
  if (path === '/api/app/w/less') {
    if (!me) return signedOut();
    if (method === 'GET') {
      const items = (await db.select('app_wave_less', 'select=kind,key,label&account_id=eq.' + me + '&order=created_at.desc&limit=300').catch(() => [])) || [];
      // Each account's picture, as it is now.
      const keys = (c) => items.filter((x) => x.kind === 'person' && x.key[0] === c).map((x) => Number(x.key.slice(1))).filter(Boolean).slice(0, 150);
      const pics = new Map((await Promise.all([['p', 'app_listeners'], ['a', 'app_artists']].map(async ([c, table]) => { const ids = keys(c); return ids.length ? ((await db.select(table, 'select=id,avatar_url' + (c === 'a' ? WAVE_FACE : '') + '&id=in.(' + ids.join(',') + ')').catch(() => [])) || []).map((r) => [c + r.id, (c === 'a' ? waveFace(r).avatar_url : r.avatar_url) || '']) : []; }))).flat());
      // And for a hashtag, a wave with it.
      const tags = items.filter((x) => x.kind === 'tag').map((x) => x.key).slice(0, 40);
      const withTags = tags.length ? await visible((await db.select('app_waves', 'select=id,kind,account_id,artist_id,visibility,status,tags,poster_path,video_path&status=eq.live&explore=is.true&tags=ov.' + encodeURIComponent('{' + tags.map((x) => '"' + x.replace(/["\\]/g, '') + '"').join(',') + '}') + '&order=id.desc&limit=200').catch(() => [])) || []) : [];
      for (const w of withTags) { const path_ = w.poster_path || (w.kind === 'photo' ? w.video_path : ''); if (path_) for (const x of w.tags || []) if (tags.includes(x) && !pics.has(x)) pics.set(x, path_); }
      return reply({ items: items.map((x) => (pics.get(x.key) ? { ...x, avatar: publicFile(pics.get(x.key)) } : x)) });
    }
    if (method === 'PUT' || method === 'DELETE') {
      const data = await body(request); const key = text(data.key, 40).toLowerCase();
      if (!({ person: /^[ap]\d+$/, sound: /^\d+$/, tag: /^[\p{L}\p{N}_]+$/u }[data.kind] || /$^/).test(key)) return fail('Pick what to see less of.');
      if (method === 'PUT') {
        if ((await db.count('app_wave_less', 'select=key&account_id=eq.' + me).catch(() => 0)) >= 300) return fail('Your list is full. Remove something first.');
        await db.upsert('app_wave_less', [{ account_id: me, kind: data.kind, key, label: text(data.label, 80) }], { onConflict: 'account_id,kind,key', returning: false });
      } else await db.remove('app_wave_less', 'account_id=eq.' + me + '&kind=eq.' + data.kind + '&key=eq.' + encodeURIComponent(key), { returning: false });
      return reply({ ok: true });
    }
  }

  // ---------- What you searched for (For You leans toward it for a while; yours to clear) ----------
  if (path === '/api/app/w/searched') {
    if (!me) return signedOut();
    if (method === 'POST') {
      const term = text((await body(request)).q, 40).replace(/^[#@]/, '').toLowerCase().trim();
      if (term.length < 2) return reply({ ok: true });
      const had = ((await db.select('app_wave_searches', 'select=times&account_id=eq.' + me + '&term=eq.' + encodeURIComponent(term) + '&limit=1').catch(() => [])) || [])[0];
      await db.upsert('app_wave_searches', [{ account_id: me, term, times: (Number(had?.times) || 0) + 1, last_at: new Date().toISOString() }], { onConflict: 'account_id,term', returning: false });
      return reply({ ok: true });
    }
    if (method === 'DELETE') { const term = text(url.searchParams.get('q'), 40).toLowerCase(); await db.remove('app_wave_searches', 'account_id=eq.' + me + (term ? '&term=eq.' + encodeURIComponent(term) : ''), { returning: false }); return reply({ ok: true }); }
  }

  // ---------- The top of the day, the week or the month: waves and who made them ----------
  if (path === '/api/app/w/top' && method === 'GET') {
    const days = [1, 7, 30].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 7;
    const rows = await visible((await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&explore=is.true' + '&created_at=gte.' + new Date(Date.now() - days * 864e5).toISOString() + '&order=views.desc&limit=300').catch(() => [])) || []);
    const points = (w) => (Number(w.views) || 0) + (Number(w.completes) || 0) * 0.5 + (Number(w.likes) || 0) * 4 + (Number(w.comments) || 0) * 5 + (Number(w.saves) || 0) * 6 + (Number(w.shares) || 0) * 7;
    const best = rows.map((w) => [points(w), w]).sort((a, b) => b[0] - a[0]);
    const makers = new Map();
    for (const [p, w] of best) { const k = w.artist_id ? 'a' + w.artist_id : 'p' + w.account_id; const m = makers.get(k) || { points: 0, waves: 0, w }; m.points += p; m.waves++; makers.set(k, m); }
    const top = [...makers.values()].sort((a, b) => b.points - a.points).slice(0, 20);
    const shaped = await shape(top.map((m) => m.w));
    return reply({ days, waves: await shape(best.slice(0, 50).map(([, w]) => w)), people: top.map((m, i) => ({ ...shaped[i]?.author, waves: m.waves, points: Math.round(m.points) })).filter((p) => p.name) });
  }

  // ---------- Every comment on your waves in one place; the ones you haven't answered ----------
  if (path === '/api/app/w/comments-inbox' && method === 'GET') {
    if (!me) return signedOut();
    const mine = (await db.select('app_waves', 'select=id,kind,poster_path,video_path,caption,title&account_id=eq.' + me + '&status=neq.removed&comments=gt.0&order=created_at.desc&limit=200').catch(() => [])) || [];
    if (!mine.length) return reply({ comments: [] });
    const [all, blocked, conf] = await Promise.all([db.select('app_wave_comments', 'select=id,wave_id,account_id,body,parent_id,likes,created_at,media_kind&hidden=not.is.true&wave_id=in.(' + nums(mine, 'id').join(',') + ')&order=created_at.desc&limit=600').then((r) => r || []).catch(() => []), blockedWith(), settingsOf([me])]);
    const unwanted = filteredBy(conf(me));
    const answered = new Set(all.filter((c) => Number(c.account_id) === me && c.parent_id).map((c) => Number(c.parent_id)));
    const rows = all.filter((c) => Number(c.account_id) !== me && !blocked.has(Number(c.account_id)) && !unwanted(c.body)).slice(0, 200);
    const ids = nums(rows, 'id');
    const [face, theirs, likes] = await Promise.all([faces(nums(rows, 'account_id')), theirsOn(db, blocked, ids), ids.length ? db.select('app_wave_comment_likes', 'select=comment_id&account_id=eq.' + me + '&comment_id=in.(' + ids.join(',') + ')').then((r) => new Set(nums(r, 'comment_id'))).catch(() => new Set()) : new Set()]);
    const W = new Map(mine.map((w) => [Number(w.id), w]));
    return reply({ comments: rows.map((c) => { const w = W.get(Number(c.wave_id)); return { id: Number(c.id), waveId: Number(c.wave_id), parentId: Number(c.parent_id) || null, body: c.body || '', media: c.media_kind || '', at: c.created_at, likes: less(c.likes, theirs(c.id)), liked: likes.has(Number(c.id)), answered: answered.has(Number(c.id)), person: face(c.account_id), cover: publicFile(w.poster_path || (w.kind === 'photo' ? w.video_path : '')) }; }).filter((c) => c.person) });
  }

  // ---------- Challenges on a hashtag, set by an artist ----------
  const chalOut = async (every) => {
    const off = every.length ? await blockedWith() : new Set(); const rows = every.filter((c) => !off.has(Number(c.account_id)));
    const face = await faces(nums(rows, 'account_id'));
    const pages = new Map((nums(rows, 'artist_id').length ? ((await db.select('app_artists', 'select=id,name,avatar_url,verified' + WAVE_FACE + '&id=in.(' + nums(rows, 'artist_id').join(',') + ')').catch(() => [])) || []) : []).map((a) => [Number(a.id), waveFace(a)]));
    return rows.map((c) => { const p = pages.get(Number(c.artist_id)); const f = face(c.account_id); return { id: Number(c.id), tag: c.tag, title: c.title, about: c.about, prize: c.prize, trackId: Number(c.track_id) || null, endsAt: c.ends_at, over: c.stopped || Date.parse(c.ends_at) < Date.now(), mine: Boolean(me) && Number(c.account_id) === me, by: p ? { id: Number(c.account_id), artistId: Number(p.id), name: p.name, avatar: p.avatar_url || '', verified: badge(p) } : f ? { id: f.id, artistId: f.artistId, name: f.name, avatar: f.avatar, verified: f.verified } : null }; });
  };
  if (path === '/api/app/w/challenges' && method === 'GET') {
    const rows = (await db.select('app_tag_challenges', 'select=*&stopped=eq.false&ends_at=gt.' + encodeURIComponent(new Date().toISOString()) + '&order=ends_at.asc&limit=20').catch(() => [])) || [];
    return reply({ challenges: await chalOut(rows) });
  }
  const chalX = path.match(/^\/api\/app\/w\/challenges\/tag\/([^/]{1,200})$/);
  if (chalX && method === 'GET') {
    let tag = ''; try { tag = text(decodeURIComponent(chalX[1]), 40).toLowerCase(); } catch { /* none */ }
    const c = ((await db.select('app_tag_challenges', 'select=*&tag=eq.' + encodeURIComponent(tag) + '&order=created_at.desc&limit=1').catch(() => [])) || [])[0];
    if (!c) return reply({ challenge: null });
    // Taking part: waves with the hashtag (and its sound, when it has one) posted while it ran. By what people did, not only views.
    const rows = await visible((await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&explore=is.true' + '&tags=cs.' + encodeURIComponent('{"' + tag + '"}') + '&created_at=gte.' + encodeURIComponent(c.starts_at) + '&created_at=lte.' + encodeURIComponent(c.ends_at) + '&limit=500').catch(() => [])) || []);
    const best = new Map();
    for (const w of rows) {
      if (Number(w.account_id) === Number(c.account_id) || (c.track_id && Number(w.track_id) !== Number(c.track_id))) continue;
      const p = (Number(w.views) || 0) + (Number(w.likes) || 0) * 4 + (Number(w.comments) || 0) * 5 + (Number(w.saves) || 0) * 6 + (Number(w.shares) || 0) * 7; const k = Number(w.account_id);
      if (!best.has(k) || best.get(k)[0] < p) best.set(k, [p, w]); // each person by their best one
    }
    const top = [...best.values()].sort((a, b) => b[0] - a[0]);
    const waves = await shape(top.slice(0, 10).map(([, w]) => w));
    return reply({ challenge: (await chalOut([c]))[0], people: top.length, board: waves.map((w, i) => ({ wave: w, points: top[i][0] })) });
  }
  if (path === '/api/app/w/challenges' && method === 'POST') {
    if (!me) return signedOut();
    const page = ((await db.select('app_artists', 'select=id&account_id=eq.' + me + '&listener_page=eq.0&limit=1').catch(() => [])) || [])[0];
    if (!page) return fail('Challenges are for artists.', 403);
    const data = await body(request);
    const tag = text(data.tag, 40).replace(/^#/, '').toLowerCase(); const title = text(data.title, 60);
    if (!/^[\p{L}\p{N}_]+$/u.test(tag)) return fail('That isn’t a hashtag.');
    if (!title) return fail('Give it a name.');
    const days = Math.round(num(data.days, 1, 30, 7)); const now = encodeURIComponent(new Date().toISOString());
    if (((await db.select('app_tag_challenges', 'select=id&tag=eq.' + encodeURIComponent(tag) + '&stopped=eq.false&ends_at=gt.' + now + '&limit=1').catch(() => [])) || []).length) return fail('This hashtag already has a challenge.');
    if ((await db.count('app_tag_challenges', 'select=id&account_id=eq.' + me + '&stopped=eq.false&ends_at=gt.' + now).catch(() => 0)) >= 5) return fail('You have five challenges running. End one first.');
    let trackId = Number(data.trackId) || null;
    if (trackId && !((await db.select('app_tracks', 'select=id&id=eq.' + trackId + '&published=eq.1&private=eq.0&limit=1').catch(() => [])) || []).length) trackId = null;
    const rows = await db.insert('app_tag_challenges', { tag, account_id: me, artist_id: Number(page.id), title, about: text(data.about, 300), prize: text(data.prize, 80), track_id: trackId, starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + days * 864e5).toISOString(), stopped: false });
    return reply({ challenge: (await chalOut([Array.isArray(rows) ? rows[0] : rows]))[0] });
  }
  const chalEnd = path.match(/^\/api\/app\/w\/challenges\/(\d+)\/end$/);
  if (chalEnd && method === 'POST') {
    if (!me) return signedOut();
    await db.update('app_tag_challenges', 'id=eq.' + Number(chalEnd[1]) + '&account_id=eq.' + me, { stopped: true, ends_at: new Date().toISOString() }, { returning: false });
    return reply({ ok: true });
  }

  // ---------- What to search for: hashtags and sounds rising this week, and people many watch ----------
  if (path === '/api/app/w/trending' && method === 'GET') {
    const read = async (from) => visible((await db.select('app_waves', 'select=id,kind,account_id,artist_id,visibility,status,tags,location,poster_path,video_path,views,likes,created_at&' + live + '&explore=is.true' + (from ? '&or=(' + from + ')' : '') + '&created_at=gte.' + new Date(Date.now() - 14 * 864e5).toISOString() + '&order=views.desc&limit=400').catch(() => [])) || []);
    // Your city's own when there's enough from there (named in the answer), or everyone's.
    const place = cityPicked(url.searchParams.get('city')) || cityOf(request); const near = place ? fromCity(place) : '';
    const words = near ? risingTags(await read(near), publicFile) : [];
    if (words.length >= 3) return reply({ words, city: { en: place.en, ar: place.ar } });
    return reply({ words: risingTags(await read(''), publicFile) });
  }
  return null;
}

/** Hashtags by how much is going on under them, each with how many waves it has and the most watched one's picture. */
function risingTags(rows, publicFile) {
    const now = Date.now(); const say = new Map(); const by = new Map(); const many = new Map(); const face = new Map();
    for (const w of rows) {
      const heat = (Math.log1p(Number(w.views) || 0) + Math.log1p(Number(w.likes) || 0) * 2 + 1) * Math.pow(0.5, (now - Date.parse(w.created_at)) / 864e5 / 4);
      for (const t of new Set(w.tags || [])) { many.set(t, (many.get(t) || 0) + 1); if (!face.get(t)) face.set(t, w.poster_path || (w.kind === 'photo' ? w.video_path : '')); say.set(t, (say.get(t) || 0) + heat); if (!by.has(t)) by.set(t, new Set()); by.get(t).add(Number(w.account_id)); }
    }
    // One person using a hashtag again and again doesn't make it a trend.
    return [...say].map(([t, v]) => [t, v * Math.min(2, 0.6 + by.get(t).size * 0.4)]).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([tag, v], i) => ({ tag, hot: i < 3 && v > 2, count: many.get(tag), cover: face.get(tag) ? publicFile(face.get(tag)) : '' }));
}
