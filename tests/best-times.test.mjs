// When to post, and screen time's rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { bestHours, bestTimes, nextAt } from '../src/worker/best-times.js';
test('best hours: strongest first, never two side by side, also across the end of the week', () => {
  const r = bestHours([{ day: 6, hour: 23, score: 9 }, { day: 0, hour: 0, score: 8 }, { day: 3, hour: 21, score: 6 }, { day: 3, hour: 22, score: 5 }, { day: 5, hour: 14, score: 3 }]);
  assert.deepEqual(r.map((x) => [x.day, x.hour]), [[6, 23], [3, 21], [5, 14]]); assert.equal(r[0].strength, 100);
});
test('best hours: the next one is ahead, in Riyadh time', () => {
  const now = Date.parse('2026-12-23T17:50:00Z'); // Wednesday 20:50 in Riyadh
  assert.equal(nextAt(3, 21, now), '2026-12-30T18:00:00.000Z', 'ten minutes is too close');
  assert.equal(nextAt(3, 22, now), '2026-12-23T19:00:00.000Z'); assert.equal(nextAt(4, 1, now), '2026-12-23T22:00:00.000Z');
});
test('best hours: too few people says nothing', async () => {
  assert.deepEqual((await bestTimes({ rpc: async () => ({ people: 2, times: [{ day: 1, hour: 1, score: 5 }] }) }, 1)).times, []);
  assert.equal((await bestTimes({ rpc: async () => ({ people: 3, times: [{ day: 1, hour: 1, score: 5 }] }) }, 1)).times.length, 1);
});
test('screen time: limit, sleep over midnight, rest', () => {
  const src = readFileSync(new URL('../app/src/lib/screenTime.ts', import.meta.url), 'utf8');
  const code = stripTypeScriptTypes(src.slice(src.indexOf('export type Rules'), src.indexOf('let kept: Kept'))).replace(/export /g, '');
  const { pauseFor, weekOf } = new Function(code + ';return { pauseFor, weekOf };')();
  const r = { limit: 40, rest: 20, sleep: 23 };
  assert.equal(pauseFor(r, 2400, 0, 12, 0, false), 'limit'); assert.equal(pauseFor(r, 2400, 0, 12, 15, false), null);
  assert.equal(pauseFor(r, 0, 0, 2, 0, false), 'sleep'); assert.equal(pauseFor(r, 0, 0, 6, 0, false), null); assert.equal(pauseFor(r, 0, 0, 23, 0, true), null);
  assert.equal(pauseFor({ ...r, sleep: 1 }, 0, 0, 0, 0, false), null); assert.equal(pauseFor(r, 0, 1200, 12, 0, false), 'rest');
  assert.equal(pauseFor({ limit: 0, rest: 0, sleep: -1 }, 1e6, 1e6, 3, 0, false), null); assert.equal(weekOf({ '2026-12-23': 60 }, new Date(2026, 11, 23))[6].seconds, 60);
});
