// A video made out of several videos and photos: put in on the timeline, sent one by one, and made one by the workflow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPhone, openApp, storage, until } from './app-lib.mjs';
import { setup } from './helpers.mjs';
import { joinPlan } from '../src/worker/join-files.js';

const video = (uri, duration, width = 1080, height = 1920) => ({ uri, type: 'video', width, height, duration });
const photo = (uri, width = 1080, height = 1920) => ({ uri, type: 'photo', width, height, duration: 0 });
const lib = async (n) => (await openApp(newPhone())).lib(n);
const close = (a, b, d = 0.002) => assert.ok(Math.abs(a - b) <= d, a + ' ≠ ' + b);

test('more videos and photos: each clip is its own part of the line, and never past a minute', async () => {
  const F = await lib('clipFiles'); const C = await lib('waveClips'); const A = video('a', 20), B = video('b', 50), P = photo('p');
  const one = F.withMore([A], [{ a: 0, b: 12 }, { a: 12, b: 20 }], [P, B], 60, { at: 1 });
  assert.deepEqual(one.files.map((m) => m.uri), ['a', 'p', 'b']); assert.equal(one.first, 1); assert.equal(one.clips.length, 4);
  assert.deepEqual(one.clips[1], { a: 21.5, b: 21.5, hold: 3 }); assert.deepEqual(one.clips[2], { a: 23, b: 60 }); close(C.totalSeconds(one.clips), 60);
  assert.deepEqual([0, 19.9, 21, 21.5, 23, 60].map((s) => F.fileAt(one.files, s).i), [0, 0, 1, 1, 2, 2]);
  assert.equal(F.withMore(one.files, one.clips, [A], 60, { at: 0 }), null, 'no room left');
  // The same one again is the same file.
  const twice = F.withMore([A], [{ a: 0, b: 5 }], [A], 60, { at: 1 }); assert.equal(twice.files.length, 1); assert.deepEqual(twice.clips[1], { a: 0, b: 20 });
  // An end is pulled as far as its own file goes, no further.
  const r = F.fileAt(one.files, one.clips[2].a); assert.equal(C.pulled(one.clips[2], 'a', -9, r.end, r.start).a, 23); assert.equal(C.pulled(one.clips[2], 'b', 99, r.end, r.start).b, 73);
});
test('past a minute: a copy, a still or a slower part that would go over is not made, and one over already can only get shorter', async () => {
  const { tooLong } = await lib('clipFiles'); const C = await lib('waveClips'); const l = [{ a: 0, b: 40 }];
  assert.equal(tooLong(l, C.doubled(l, 0), 60), true); assert.equal(tooLong(l, C.change(l, 0, { speed: 0.5 }), 60), true); assert.equal(tooLong(l, C.frozen(l, 20), 60), false); assert.equal(tooLong([{ a: 0, b: 59 }], C.frozen([{ a: 0, b: 59 }], 20), 60), true);
  assert.equal(tooLong([{ a: 0, b: 80 }], [{ a: 0, b: 70 }], 60), false); assert.equal(tooLong([{ a: 0, b: 60 }], [{ a: 0, b: 60 }], 60), false);
});
test('one in the place of a clip: as long as that was, and it comes on and goes the same way', async () => {
  const F = await lib('clipFiles'); const A = video('a', 20);
  const long = F.withMore([A], [{ a: 0, b: 4, in: 'fade', speed: 2 }, { a: 4, b: 9 }], [video('b', 30)], 60, { instead: 0 });
  assert.deepEqual(long.clips, [{ a: 21, b: 23, in: 'fade' }, { a: 4, b: 9 }]);
  assert.deepEqual(F.withMore([A], [{ a: 0, b: 4 }], [video('b', 1.5)], 60, { instead: 0 }).clips, [{ a: 21, b: 22.5 }]);
  assert.deepEqual(F.withMore([A], [{ a: 0, b: 20 }], [photo('p')], 60, { instead: 0 }).clips, [{ a: 21.5, b: 21.5, hold: 10 }]);
});
test('of another shape: each shows whole, cropped ones keep their part, and one alone gets its own shape back', async () => {
  const F = await lib('clipFiles'); const wide = video('w', 10, 1920, 1080), tall = video('t', 10);
  const both = F.withMore([wide], [{ a: 0, b: 5, crop: { x: 0.5, y: 0, w: 0.5, h: 1 } }, { a: 5, b: 10 }], [tall], 60, { at: 2 });
  assert.deepEqual(F.canvasOf(both.files), { width: 1080, height: 1920 }); assert.equal(both.clips[2].crop, undefined);
  const c = both.clips[1].crop; close(c.x, 0, 0.003); close((c.w * 1080) / (c.h * 1920), 16 / 9, 0.01); close(c.y + c.h / 2, 0.5);
  const half = both.clips[0].crop; close(half.x, 0.5, 0.003); close(half.w, 0.5, 0.003); close(half.h, c.h);
  const up = F.goingUp(both.files, both.clips.slice(0, 2), []); assert.equal(up.files.length, 1); assert.deepEqual(up.canvas, { width: 1920, height: 1080 });
  close(up.clips[0].crop.x, 0.5, 0.005); close(up.clips[0].crop.w, 0.5, 0.005); assert.equal(up.clips[1].crop, undefined);
});
test('going up: only the ones in use, a video first, with the clips and what is said moved along', async () => {
  const F = await lib('clipFiles'); const files = [video('a', 10), photo('p'), video('b', 8)]; const s = F.startsOf(files); assert.deepEqual(s, [0, 11, 13]);
  const up = F.goingUp(files, [{ a: 11.5, b: 11.5, hold: 3 }, { a: 14, b: 16 }], [{ f: 1, t: 2, w: 'gone' }, { f: 14.5, t: 15, w: 'here' }]);
  assert.deepEqual(up.files.map((m) => m.uri), ['b', 'p']); assert.deepEqual(up.clips, [{ a: 9.5, b: 9.5, hold: 3 }, { a: 1, b: 3 }]); assert.deepEqual(up.lines, [{ f: 1.5, t: 2, w: 'here' }]);
  assert.deepEqual(F.partOf(up.files, up.clips, 0), { from: 1, to: 3 });
});
test('several players stand for one: the time runs along the line, and loudness and speed go with it', async () => {
  const { JoinedPlayer } = await lib('joined');
  const made = () => ({ currentTime: 0, playing: false, volume: 1, muted: false, playbackRate: 1, duration: 10, play() { this.playing = true; }, pause() { this.playing = false; } });
  const a = made(), b = made(); const turns = []; const p = new JoinedPlayer((i) => turns.push(i)); p.files = [video('a', 10), photo('p'), video('b', 8)]; p.each = [a, null, b];
  p.play(); p.volume = 0.4; p.playbackRate = 2; p.muted = true; p.currentTime = 14; assert.deepEqual(turns, [2]); assert.equal(b.currentTime, 1); assert.equal(a.playing, false); assert.equal(b.playing, true);
  assert.deepEqual([b.volume, b.playbackRate, b.muted], [0.4, 2, true]); b.currentTime = 3; assert.equal(p.currentTime, 16); assert.equal(p.over, false); b.currentTime = 9.98; assert.equal(p.over, true);
  p.currentTime = 11.5; assert.equal(p.playing, false); assert.equal(p.currentTime, 11.5); assert.equal(b.playing, false); p.currentTime = 2; p.play(); assert.equal(a.playing, true);
});

const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k' }; const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const head = enc({ alg: 'RS256', kid: 'k' }) + '.' + enc({ iss: 'https://token.actions.githubusercontent.com', aud: 'lukahere.com', repository: 'f7ly/luka-website', ref: 'refs/heads/main', event_name: 'schedule', exp: Date.now() / 1000 + 600 });
const flow = head + '.' + Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(head))).toString('base64url');
const body = (more = {}) => ({ video: 'waves/1/abc.mp4', poster: 'waves/1/abc-cover.jpg', duration: 8, width: 1920, height: 1080, mainSeconds: 10, canvas: [1080, 1920], joins: [{ path: 'waves/1/abcj0.jpg', seconds: 1 }, { path: 'waves/1/abcj1.mov', seconds: 8, parts: 2 }],
  words: [{ f: 4.5, t: 5, w: 'one' }, { f: 14.5, t: 15, w: 'two' }], edits: { filter: 'warm', clips: [{ a: 4, b: 6, crop: { x: 0, y: 0.3, w: 1, h: 0.3 } }, { a: 11.5, b: 11.5, hold: 3 }, { a: 14, b: 16.01 }, { a: 5, b: 6, volume: 0 }] }, ...more });

test('sent as several files: its maker sees the first meanwhile, nobody else any, then all of it is one', async () => {
  const s = setup(); const real = globalThis.fetch; const gone = [];
  globalThis.fetch = async (u, o) => { const at = String(u.url || u); if (at.endsWith('/.well-known/jwks')) return Response.json({ keys: [jwk] }); if (at.includes('/object/sign/')) return Response.json({ signedURL: '/get/' + at.split('/luka-media/')[1] }); if (o?.method === 'DELETE' && at.includes('/storage/')) gone.push(...(JSON.parse(o.body || '{}').prefixes || [])); return real(u, o); };
  try {
    const me = await s.person(1); const you = await s.person(2);
    const slots = (await s.call('POST', '/api/app/w/upload', { token: me, body: { ext: 'mp4', joins: [{ ext: 'jpg' }, { ext: 'mov', parts: 2 }] } })).data;
    assert.match(slots.joins[0].path, /^waves\/1\/[a-z0-9]+j0\.jpg$/); assert.ok(slots.joins[0].url); assert.deepEqual(slots.joins[1].parts.map((p) => p.path.slice(-6)), ['.part0', '.part1']);
    const w = (await s.call('POST', '/api/app/w/waves', { token: me, body: body() })).data.wave; assert.equal(w.state, 'checking');
    assert.deepEqual(w.edits, { filter: 'warm', clips: [{ a: 4, b: 6 }, { a: 5, b: 6, volume: 0 }] }); assert.deepEqual(w.words, [{ f: 4.5, t: 5, w: 'one' }]);
    const row = s.db.rows('app_waves')[0]; assert.equal(row.status, 'processing'); assert.equal(row.big_parts, 1); assert.equal(row.width, 1920);
    assert.equal((await s.call('GET', '/api/app/w/waves/' + w.id, { token: you })).status, 404);
    const { jobs } = (await s.call('GET', '/api/app/bigvideo/pending', { token: flow })).data; const j = jobs.find((x) => x.kind === 'wave').join;
    assert.deepEqual([j.width, j.height, j.back], [1080, 1920, null]); assert.deepEqual(j.files.map((f) => [f.kind, f.from, f.parts.length]), [['video', 4, 1], ['photo', 0, 1], ['video', 1, 2]]);
    assert.equal((await s.call('POST', '/api/app/bigvideo/done', { token: you, body: { kind: 'wave', id: w.id, ok: true, path: 'waves/1/abc-1080.mp4' } })).status, 403);
    const done = () => s.call('POST', '/api/app/bigvideo/done', { token: flow, body: { kind: 'wave', id: w.id, ok: true, path: 'waves/1/abc-1080.mp4' } });
    assert.equal((await done()).status, 200); const now = s.db.rows('app_waves')[0];
    assert.deepEqual([now.status, now.big_parts, now.join_files, now.video_path, now.width, now.height], ['checking', null, null, 'waves/1/abc-1080.mp4', 1080, 1920]);
    assert.deepEqual(now.edits.clips, [{ a: 0, b: 2, crop: { x: 0, y: 0.3, w: 1, h: 0.3 } }, { a: 2.5, b: 2.5, hold: 3 }, { a: 3, b: 5.01 }, { a: 1, b: 2, volume: 0 }]);
    assert.equal(now.edits.filter, 'warm'); assert.equal(now.edits.trimEnd, undefined, 'all of the joined file plays: no part of it was left out'); assert.deepEqual(now.words, [{ f: 0.5, t: 1, w: 'one' }, { f: 3.5, t: 4, w: 'two' }]);
    assert.deepEqual(gone.sort(), ['waves/1/abc.mp4', 'waves/1/abcj0.jpg', 'waves/1/abcj1.mov.part0', 'waves/1/abcj1.mov.part1']);
    // Told twice: nothing changes.
    await done(); assert.deepEqual(s.db.rows('app_waves')[0], now); assert.equal(gone.length, 4);
  } finally { s.done(); }
});
test('files that are somebody else’s, or no clips: turned down; one waiting for its time waits to be one first', async () => {
  const s = setup();
  try {
    const me = await s.person(1); const post = (more) => s.call('POST', '/api/app/w/waves', { token: me, body: body(more) });
    for (const more of [{ joins: [{ path: 'waves/2/abcj0.jpg' }] }, { joins: [{ path: 'waves/1/abc.mp4', seconds: 3 }] }, { joins: [{ path: 'waves/1/abcj0.mp4' }] }, { edits: {} }]) assert.equal((await post(more)).status, 400, JSON.stringify(more));
    assert.equal(s.db.rows('app_waves').length, 0);
    await post({ publishAt: new Date(Date.now() + 36e5).toISOString() }); const row = s.db.rows('app_waves')[0]; assert.equal(row.status, 'scheduled');
    const { publishScheduled } = await import('../src/worker/app-waves.js'); const { createSupabase } = await import('../src/worker/supabase-db.js');
    row.publish_at = new Date(Date.now() - 1000).toISOString(); await publishScheduled(createSupabase(s.env)); assert.equal(s.db.rows('app_waves')[0].status, 'scheduled');
    Object.assign(s.db.rows('app_waves')[0], { big_parts: null }); await publishScheduled(createSupabase(s.env)); assert.notEqual(s.db.rows('app_waves')[0].status, 'scheduled');
  } finally { s.done(); }
});
test('the parts end on whole pictures, one after another with nothing between', () => {
  const p = joinPlan({ files: [{ kind: 'video', seconds: 10 }, { kind: 'video', seconds: 10 }], clips: [{ a: 0, b: 3.333 }, { a: 12.05, b: 14 }], lines: [] });
  for (const x of p.parts) close((x.seconds * 30) % 1 > 0.5 ? 1 : 0, (x.seconds * 30) % 1, 1e-6); close(p.clips[1].a, p.parts[0].seconds); assert.ok(p.clips[1].b <= p.seconds + 0.001);
});

test('whatever is done to them, what plays once they are one is what played in the editor', async () => {
  const F = await lib('clipFiles'); const C = await lib('waveClips'); const { clipsOf } = await import('../src/worker/waves-more.js'); const { joinsIn } = await import('../src/worker/join-files.js');
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const pick = (n) => Math.floor(rnd() * n); let ones = 0; let manies = 0;
  for (let run = 0; run < 1500; run++) {
    const shapes = [[1080, 1920], [1920, 1080], [720, 1280], [1000, 1000]]; const some = (k) => (rnd() < 0.3 ? photo('p' + k, ...shapes[pick(4)]) : video('v' + k, Math.round((0.6 + rnd() * 50) * 1000) / 1000, ...shapes[pick(4)]));
    let files = [video('v', 3 + rnd() * 40, ...shapes[pick(4)])]; let clips = [{ a: 0, b: files[0].duration }];
    for (let k = 0; k < 2 + pick(9); k++) {
      const total = C.totalSeconds(clips); const t = rnd() * total; const i = pick(clips.length); const what = pick(9); let next = null;
      if (what < 2) next = F.withMore(files, clips, Array.from({ length: 1 + pick(3) }, (_, n) => some(k + '-' + n)), 60, { at: pick(clips.length + 1) });
      else if (what === 2) next = F.withMore(files, clips, [some(k)], 60, { instead: i });
      else if (what === 3) clips = C.splitAt(clips, t); else if (what === 4) clips = C.without(clips, i); else if (what === 5) clips = C.frozen(clips, t); else if (what === 6) clips = C.change(clips, i, { speed: [0.5, 2, 3][pick(3)] });
      else if (what === 7) clips = C.change(clips, i, { curve: C.CURVES.hero, speed: undefined }); else { const r = F.fileAt(files, clips[i].a); clips = clips.map((c, n) => (n === i ? C.pulled(c, rnd() < 0.5 ? 'a' : 'b', rnd() * 20 - 10, r.end, r.start) : c)); }
      if (next) { files = next.files; clips = next.clips; }
      for (const c of clips) { const r = F.fileAt(files, c.a); assert.ok(c.a >= r.start - 0.002 && c.b <= r.end + 0.002, 'inside its own file ' + JSON.stringify([c, r])); assert.ok(c.b >= c.a); }
      assert.ok(files.length <= F.MOST_FILES && clips.length <= C.MOST_CLIPS);
    }
    const up = F.goingUp(files, clips, []); assert.deepEqual(clipsOf(JSON.parse(JSON.stringify(up.clips))).length, up.clips.length, 'the server takes every clip');
    if (up.files.length < 2) { ones++; continue; } manies++;
    const join = joinsIn({ joins: up.files.slice(1).map((m, i) => ({ path: 'waves/1/xj' + i + (m.type === 'photo' ? '.jpg' : '.mp4'), seconds: F.secondsOf(m) })), edits: { clips: up.clips }, canvas: [up.canvas.width, up.canvas.height] }, { me: 1, main: 'waves/1/x.mp4', seconds: F.secondsOf(up.files[0]), parts: 0, bigParts: 16 });
    assert.ok(join); const plan = joinPlan(join); let at = 0; const parts = plan.parts.map((p) => { const x = { ...p, at }; at += p.seconds; return x; });
    close(C.totalSeconds(plan.clips), C.totalSeconds(clips), 0.02);
    for (let k = 0; k < 6; k++) {
      const t = rnd() * C.totalSeconds(clips) * 0.999; const was = C.placeAt(clips, t); const now = C.placeAt(plan.clips, t); if (was.i !== now.i) continue;
      const a = F.fileAt(files, was.src); const p = parts.find((x) => now.src < x.at + x.seconds + 1e-6); const m = files[a.i]; assert.equal(up.files[p.i].uri, m.uri, 'the same file'); if (m.type !== 'photo') close(p.from + now.src - p.at, a.at, 0.06);
    }
  }
  assert.ok(ones > 100 && manies > 500);
});

test('its files go up one by one, a heavy one in pieces; cut short and opened again, the same ones carry on', async () => {
  const p = newPhone(); storage(p); for (const [n, size] of [['a.mp4', 1000], ['b.mov', 90 * 1024 * 1024], ['c.jpg', 500]]) { p.files.add('file:///cache/' + n); p.sizes['file:///cache/' + n] = size; }
  const at = (n) => ({ url: 'https://up/storage/v1/object/upload/sign/luka-media/waves/1/' + n + '?token=KEY', path: 'waves/1/' + n }); let lose = true;
  p.answer = async (path, o) => { if (path === '/api/app/w/upload') return { video: at('x.mp4'), poster: at('x-cover.jpg'), joins: o.body.joins.map((f, i) => { const n = 'xj' + i + '.' + f.ext; return f.parts ? { path: 'waves/1/' + n, parts: Array.from({ length: f.parts }, (_, k) => at(n + '.part' + k)) } : { ...at(n) }; }) };
    if (path === '/api/app/w/waves') { if (lose) { lose = false; throw Object.assign(new Error('No.'), { status: 400 }); } return { wave: { id: 7, kind: 'video', video: 'v', poster: 'p', state: 'live' } }; } return {}; };
  p.sizes['d-j0.mov'] = 90 * 1024 * 1024;
  const app = await openApp(p); app.as(1); const U = await app.lib('waveUpload');
  U.startUpload({ draft: { id: 'd', media: [] }, cover: '', token: 't', list: 'person:1', ext: 'mp4', main: { uri: 'file:///cache/a.mp4', type: 'video/mp4' }, extra: [], poster: null, joins: [{ uri: 'file:///cache/b.mov', type: 'video/quicktime', ext: 'mov', seconds: 8 }, { uri: 'file:///cache/c.jpg', type: 'image/jpeg', ext: 'jpg', seconds: 1 }], body: { edits: { clips: [] } } });
  await until(() => U.useUpload()?.state === 'failed', 'failed'); assert.equal([...p.files].filter((f) => f.includes('/wave-keep/')).length, 3, 'kept until it is up');
  U.retryUpload(); await until(() => U.useUpload()?.state === 'done', 'up');
  const ups = p.asked.filter((x) => x.path === '/api/app/w/upload'); assert.equal(ups.length, 1, 'the same addresses'); assert.deepEqual(ups[0].body.joins, [{ ext: 'mov', parts: 3 }, { ext: 'jpg', parts: 0 }]);
  const posts = p.asked.filter((x) => x.path === '/api/app/w/waves').map((x) => x.body); assert.equal(posts.length, 2); assert.equal(posts[0].key, posts[1].key);
  assert.deepEqual(posts[1].joins, [{ path: 'waves/1/xj0.mov', parts: 3, seconds: 8 }, { path: 'waves/1/xj1.jpg', parts: 0, seconds: 1 }]);
});

test('a part taken out stays with its maker: nobody else saves the file it is still in', async () => {
  const { takenOut, spanOf } = await lib('waveClips');
  for (const e of [{ trimStart: 2, trimEnd: 8 }, { trimEnd: 5 }, { clips: [{ a: 0, b: 2 }, { a: 5, b: 9 }] }, { clips: [{ a: 1, b: 9 }] }]) assert.equal(takenOut(e), true, JSON.stringify(e));
  for (const e of [undefined, {}, { speed: 2 }, { clips: [{ a: 5, b: 9 }, { a: 0, b: 5, speed: 2 }, { a: 3, b: 3, hold: 3 }] }]) assert.equal(takenOut(e), false, JSON.stringify(e));
  assert.deepEqual(spanOf(8, { clips: [{ a: 0, b: 4 }, { a: 0, b: 4 }] }), { from: 0, to: 4 }); assert.deepEqual(spanOf(3, { speed: 2 }), { from: 0, to: 6 }); assert.deepEqual(spanOf(6, { trimStart: 2, trimEnd: 8 }), { from: 2, to: 8 });
});
