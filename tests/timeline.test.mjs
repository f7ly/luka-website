// The timeline: a video cut into clips, and what the server keeps of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPhone, openApp } from './app-lib.mjs';
import { clipsOf, extraEdits } from '../src/worker/waves-more.js';
import { stitchIn } from '../src/worker/stitch.js';

const C = await (await openApp(newPhone())).lib('waveClips');
const close = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not about ${b}`);
const whole = [{ a: 0, b: 20 }];

test('split: the two halves play what the one played, with no jump between them', () => {
  const two = C.splitAt(whole, 8); assert.deepEqual(two.map((c) => [c.a, c.b]), [[0, 8], [8, 20]]); assert.ok(C.follows(...two)); close(C.totalSeconds(two), 20);
  assert.equal(C.splitAt(whole, 0.1), whole, 'too close to the edge: nothing changes'); assert.equal(C.splitAt(whole, 19.9), whole);
});
test('split a sped-up clip: cut at the moment showing, not at the same number of seconds', () => {
  const two = C.splitAt([{ a: 4, b: 24, speed: 2 }], 3); assert.deepEqual(two.map((c) => [c.a, c.b, c.speed]), [[4, 10, 2], [10, 24, 2]]); close(C.totalSeconds(two), 10);
});
test('speed: 1.1x of 21.9 seconds is 19.9, as in the editor people know', () => close(C.clipSeconds({ a: 0, b: 21.9, speed: 1.1 }), 19.9, 0.05));
test('a moment of the wave and a moment of the file match both ways, with speeds that change', () => {
  const list = [{ a: 2, b: 6, curve: C.CURVES.montage }, { a: 9, b: 9, hold: 3 }, { a: 1, b: 5, speed: 0.5 }];
  for (let t = 0.05; t < C.totalSeconds(list); t += 0.37) {
    const p = C.placeAt(list, t); const c = list[p.i]; close(p.start + p.into, t);
    if (c.hold) assert.equal(p.src, 9); else { assert.ok(p.src >= c.a && p.src <= c.b); close(C.intoClip(c, p.src), p.into); }
  }
});
test('take out, copy and freeze', () => {
  const two = C.splitAt(whole, 8); assert.deepEqual(C.without(two, 0).map((c) => c.a), [8]); assert.equal(C.without(whole, 0), whole, 'the last one stays');
  close(C.totalSeconds(C.doubled(two, 0)), 28); const f = C.frozen(whole, 5); assert.equal(f.length, 3); assert.deepEqual([f[1].a, f[1].hold], [5, 3]); close(C.totalSeconds(f), 23); assert.equal(C.placeAt(f, 6).src, 5); close(C.placeAt(f, 9).src, 6);
});
test('pulling an end stays inside the file and never closes the clip', () => {
  assert.equal(C.pulled({ a: 3, b: 9 }, 'a', -50, 20).a, 0); assert.equal(C.pulled({ a: 3, b: 9 }, 'b', 50, 20).b, 20);
  close(C.clipSeconds(C.pulled({ a: 3, b: 9 }, 'a', 50, 20)), C.LEAST_CLIP); assert.equal(C.pulled({ a: 0, b: 10, speed: 2 }, 'b', -1, 20).b, 8, 'a second as it plays');
});
test('kept plainly when a plain part says it all, and opened again the same', () => {
  assert.deepEqual(C.packed(whole, 20), {}); assert.deepEqual(C.packed([{ a: 2, b: 9 }], 20), { trimStart: 2, trimEnd: 9 });
  const cut = C.packed([{ a: 0, b: 4 }, { a: 10, b: 12, speed: 2 }], 20); assert.equal(cut.clips.length, 2); assert.deepEqual([cut.trimStart, cut.trimEnd], [0, 12]); assert.equal(C.waveSeconds(20, cut), 5);
  const words = [{ from: 2, to: 4 }, {}]; const o = C.opened({ speed: 2 }, words, 20); assert.deepEqual(o.words[0], { from: 1, to: 2 }); assert.equal(o.clips[0].speed, 2); assert.equal(C.opened(cut, words, 20).words, words);
});
test('back and forward through the changes', () => {
  let s = C.stepped(C.noSteps(), 'one', 'speed'); s = C.stepped(s, 'two', 'sound'); const b = C.stepBack(s, 'three'); assert.deepEqual([b.now, b.said], ['two', 'sound']);
  const on = C.stepOn(b.steps, b.now); assert.equal(on.now, 'three'); assert.equal(C.stepBack(C.noSteps(), 'x'), null); assert.equal(C.stepped(b.steps, 'two', 'cut').next.length, 0);
});
test('the picture in its box: cropped to a square, turned on its side', () => {
  const sq = C.pictureBox({ width: 1080, height: 1920 }, { crop: { x: 0, y: 0.21875, w: 1, h: 0.5625 } }, 400, 800).outer; close(sq.width, 400); close(sq.height, 400);
  const side = C.pictureBox({ width: 1080, height: 1920 }, { turn: 90 }, 400, 800).outer; close(side.height, 400); close(side.width, 225);
});
test('the server keeps what a clip may say and nothing else', () => {
  const kept = clipsOf([{ a: 1.23456, b: 5, speed: 99, volume: 0, in: 'zoom', out: 'nonsense', evil: '<b>', crop: { x: 0.9, y: 0, w: 0.5, h: 0.5 } }, { a: 5, b: 2 }, null, { a: 3, hold: 400 }, { a: 'x', b: 'y' }]);
  assert.deepEqual(kept, [{ a: 1.235, b: 5, speed: 10, volume: 0, crop: { x: 0.5, y: 0, w: 0.5, h: 0.5 }, in: 'zoom' }, { a: 3, b: 3, hold: 10 }]);
  assert.equal(clipsOf('x'), null); assert.equal(clipsOf([]), null); assert.equal(clipsOf(Array.from({ length: 90 }, () => ({ a: 0, b: 1 }))).length, 30);
  assert.equal(extraEdits({ back: '#FFaa00' }, { num: Number, me: 1 }).back, '#ffaa00'); assert.equal(extraEdits({ back: 'red' }, { num: Number, me: 1 }).back, undefined);
});
test('a wave cut into several clips cannot be stitched: what was taken out would show', async () => {
  const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const ask = (edits) => stitchIn({ id: 3, from: 0, seconds: 5 }, { num, canSee: async () => true, mayReuse: async () => true, db: { select: async () => [{ id: 3, kind: 'video', status: 'live', visibility: 'everyone', duration: 9, edits }] } });
  assert.equal(await ask({ clips: [{ a: 0, b: 2 }, { a: 5, b: 7 }] }), null); assert.equal((await ask({}))?.id, 3);
});
test('a page that could not open says why: the internet, an update, or us', async () => {
  const { whyStopped } = await (await openApp(newPhone())).lib('whyStopped');
  assert.equal(whyStopped(new TypeError('Failed to fetch')), 'net'); assert.equal(whyStopped(new Error('x is undefined'), false), 'net');
  assert.equal(whyStopped(new Error('Failed to load split bundle from URL')), 'update'); assert.equal(whyStopped(new ReferenceError("Cannot access 'a' before initialization")), 'ours'); assert.equal(whyStopped(undefined), 'ours');
});
test('the speed bar goes there and back, and a crop keeps its shape inside the picture', async () => {
  const { speedPlace, speedFrom, cropTo } = await (await openApp(newPhone())).lib('waveClips');
  for (const s of [0.1, 1, 2, 5, 10]) assert.equal(speedFrom(speedPlace(s)), s);
  assert.equal(speedFrom(-1), 0.1); assert.equal(speedFrom(2), 10);
  const shape = { width: 1080, height: 1920 };
  for (const r of [1, 9 / 16, 16 / 9, 3 / 4, 4 / 3]) { const c = cropTo(r, shape, { x: 0.8, y: 0.8, w: 0.2, h: 0.2 }); assert.ok(Math.abs((c.w * 1080) / (c.h * 1920) - r) < 0.001); assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 1.0001 && c.y + c.h <= 1.0001); }
  assert.deepEqual(cropTo(0, shape), { x: 0, y: 0, w: 1, h: 1 });
});
test('someone is named in the words by an @ at their end, and the name picked goes in its place', async () => {
  const { mentioning, withMention } = await (await openApp(newPhone())).lib('wordMention');
  assert.equal(mentioning('hello'), null); assert.equal(mentioning('hi @'), ''); assert.equal(mentioning('@lu'), 'lu'); assert.equal(mentioning('a@b'), null); assert.equal(mentioning('@lu there'), null); assert.equal(mentioning('مع @lu'), 'lu');
  assert.equal(withMention('hi @lu', 'luka'), 'hi @luka '); assert.equal(withMention('@', 'g'), '@g ');
});
