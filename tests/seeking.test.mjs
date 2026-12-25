// The progress line: the feed is locked while it's held, and the video follows a few times a second, never missing the last place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './app-lib.mjs';
const { lib } = await openApp(); const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('held, then let go', async () => {
  const S = await lib('seeking'); assert.equal(S.seekingNow(), false); S.setSeeking(true); assert.equal(S.seekingNow(), true); S.setSeeking(false); assert.equal(S.seekingNow(), false);
});
test('a fast drag asks the video a few times only, ending where the finger is', async () => {
  const S = await lib('seeking'); const got = []; const c = S.calmly(40, (v) => got.push(v));
  for (let i = 1; i <= 30; i++) { c.call(i); await wait(4); }
  await wait(60); assert.ok(got.length < 15, 'calls: ' + got.length); assert.equal(got.at(-1), 30);
  c.call(31); c.call(32); c.stop(); await wait(60); assert.notEqual(got.at(-1), 32, 'lifted: nothing late lands after');
});
test('many photos: the last one is told once, and taken back when it turns', async () => {
  const S = await lib('seeking'); assert.equal(S.useLastPhoto(), false); S.setLastPhoto(true); assert.equal(S.useLastPhoto(), true); S.setLastPhoto(false); assert.equal(S.useLastPhoto(), false);
});
