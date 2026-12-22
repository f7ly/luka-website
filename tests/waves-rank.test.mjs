import { test } from 'node:test';
import assert from 'node:assert/strict';
import { putTogether, qualityOf, tasteSay } from '../src/worker/waves-rank.js';
const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const key = (w) => 'p' + w.account_id;
const W = (id, account_id, extra = {}) => ({ id, account_id, views: 500, tags: [], ...extra });

test('a page: makers take turns even when one has all the best waves', () => {
  const list = [...Array.from({ length: 10 }, (_, i) => [5 - i * 0.01, W(i + 1, 1)]), [3, W(20, 2)], [2.9, W(21, 3)], [2.8, W(22, 4)], [2.7, W(23, 5)]];
  const page = putTogether(list, 8, key, seeded(3));
  assert.equal(page.length, 8); assert.equal(page[0].id, 1); assert.equal(new Set(page.map((w) => w.id)).size, 8);
  for (let i = 1; i < 6; i++) assert.notEqual(page[i].account_id, page[i - 1].account_id);
});
test('a page: a new wave gets a place, and few waves still make a page', () => {
  const list = [...Array.from({ length: 20 }, (_, i) => [5, W(i + 1, i + 1)]), [0.1, W(99, 99, { views: 2 })]];
  for (let s = 1; s < 6; s++) assert.ok(putTogether(list, 8, key, seeded(s * 77)).some((w) => w.id === 99));
  assert.equal(putTogether([[1, W(1, 1)], [1, W(2, 1)]], 8, key).length, 2);
  assert.deepEqual(putTogether([], 8, key), []);
});
test('quality: loved beats ignored, and few views leave room to be surprised', () => {
  const avg = (w) => { const r = seeded(11); let n = 0; for (let i = 0; i < 400; i++) n += qualityOf(w, r); return n / 400; };
  const spread = (w) => { const r = seeded(5); const x = Array.from({ length: 400 }, () => qualityOf(w, r)); const m = x.reduce((a, b) => a + b) / 400; return Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / 400); };
  assert.ok(avg({ views: 1000, likes: 200, completes: 700 }) > avg({ views: 1000, likes: 5, completes: 50 }) + 0.1);
  assert.ok(spread({ views: 3, likes: 1 }) > spread({ views: 3000, likes: 1000 }) * 3);
});
test('taste: liked makers and topics lift, disliked ones lower, within bounds', () => {
  const say = tasteSay([{ kind: 'person', key: 'p1', score: 900 }, { kind: 'person', key: 'p2', score: -5 }, { kind: 'tag', key: 'cars', score: 4 }]);
  assert.ok(say(W(1, 1), 'p1') > 1 && say(W(1, 1), 'p1') <= 1.1); assert.ok(say(W(2, 2), 'p2') < 0); assert.ok(say(W(3, 3, { tags: ['Cars'] }), 'p3') > 0.3); assert.equal(say(W(4, 4), 'p4'), 0);
});
