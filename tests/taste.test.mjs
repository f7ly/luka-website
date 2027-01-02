// The phone's own recommendations (app/src/lib/taste.ts): plain functions, run here as they are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const code = stripTypeScriptTypes(readFileSync(new URL('../app/src/lib/taste.ts', import.meta.url), 'utf8'));
const taste = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const badges = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(readFileSync(new URL('../app/src/lib/badges.ts', import.meta.url), 'utf8'))).toString('base64'));
const DAY = 864e5; const NOW = new Date(2026, 11, 23, 21, 0).getTime();
const songs = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, artistId: Math.floor(i / 10) + 1, createdAt: new Date(NOW - (i % 10 === 0 ? 5 : 200) * DAY).toISOString(), mood: i % 2 ? 'calm' : '' }));
const heard = (id, plays, daysAgo, extra = {}) => ({ id, artist: Math.floor((id - 1) / 10) + 1, plays, skips: 0, last: NOW - daysAgo * DAY, score: plays, parts: [0, 0, 0, plays], ...extra });

test('rows: repeat, come back to, this time of day, new from your artists, never heard', () => {
  const h = [heard(2, 9, 1), heard(3, 5, 2), heard(12, 4, 1), heard(4, 6, 60), heard(5, 3, 1, { skips: 8 }), heard(13, 3, 1, { parts: [0, 3, 0, 0] })];
  const r = taste.rowsFor(h, songs, new Set([12]), new Set([2]), NOW);
  assert.equal(r.repeat[0], 2); assert.ok(!r.repeat.includes(5), 'skipped a lot: not on repeat'); assert.ok(!r.repeat.includes(4), 'two months ago: not on repeat');
  assert.deepEqual(r.back, [4]);
  assert.ok(r.now.includes(2) && !r.now.includes(13), 'a morning song is not an evening one');
  assert.ok(r.fresh.includes(1) && r.fresh.includes(11) && !r.fresh.includes(21), 'new ones only from artists you like');
  assert.ok(r.discover.length > 4 && r.discover.every((id) => !h.some((x) => x.id === id)), 'none heard before');
  assert.deepEqual(r.discover, taste.rowsFor(h, songs, new Set([12]), new Set([2]), NOW + 36e5).discover, 'the same all day');
});
test('nothing heard yet: no rows made up', () => {
  const r = taste.rowsFor([], songs, new Set(), new Set(), NOW);
  assert.deepEqual([r.repeat, r.back, r.now, r.fresh, r.discover], [[], [], [], [], []]);
});
test('what plays next: goes with the song, not just heard, not skipped, never the queue', () => {
  const h = [heard(3, 4, 5), heard(4, 1, 1, { skips: 6 }), heard(5, 2, 0.01)];
  const next = taste.upNext(songs[1], songs, h, { likes: new Set([3]), follows: new Set(), skip: new Set([2, 7]), with: new Map([[25, 4]]), near: [2], count: 10, now: NOW, random: () => 0.5 });
  assert.equal(next.length, 10); assert.ok(next.includes(3) && next.includes(25)); assert.ok(!next.includes(2) && !next.includes(7) && !next.includes(5));
  assert.ok(!next.includes(4), 'a song always skipped stays out');
  for (let i = 1; i < 5; i++) assert.notEqual(songs[next[i] - 1].artistId, songs[next[i - 1] - 1].artistId, 'artists take turns');
});
test('listening summed up: minutes, before, days in a row, top songs', () => {
  const l = (track, daysAgo, seconds) => ({ track, artist: 1, at: NOW - daysAgo * DAY, seconds });
  const s = taste.sumUp([l(1, 0, 600), l(1, 1, 300), l(2, 2, 120), l(2, 9, 60), l(3, 4, 10)], NOW - 7 * DAY, NOW);
  assert.equal(s.minutes, 17); assert.equal(s.before, 1); assert.equal(s.streak, 3); assert.equal(s.songs[0].id, 1); assert.equal(s.days.length, 7); assert.equal(s.days[6].minutes, 10);
  assert.equal(s.months.length, 12); assert.equal(s.months.reduce((a, b) => a + b.minutes, 0), 17);
});
test('artists take turns and none takes over', () => {
  const x = taste.spread([1, 1, 1, 1, 2, 2, 3].map((artistId, id) => ({ id, artistId })), 3);
  assert.equal(x.filter((y) => y.artistId === 1).length, 3); assert.notEqual(x[0].artistId, x[1].artistId);
});
test('badges: runs of days, steps reached, and nothing from skips', () => {
  const day = (d, h = 14) => new Date(2026, 10, d, h).getTime(); const L = (d, track, seconds = 200, h = 14) => ({ track, artist: 1, at: day(d, h), seconds });
  assert.equal(badges.longestRun([L(1, 1), L(2, 1), L(3, 2), L(5, 1), L(6, 1, 5)]), 3);
  const b = Object.fromEntries(badges.badgesOf([L(1, 1, 3600), L(1, 2), L(2, 3, 5), L(2, 1, 60, 2)]).map((x) => [x.key, x]));
  assert.equal(b.minutes.value, 64); assert.equal(badges.levelOf(b.minutes), 1); assert.equal(b.explorer.value, 2); assert.equal(b.night.value, 1); assert.equal(badges.levelOf(b.streak), 0);
  assert.equal(badges.badgesOf([]).every((x) => x.value === 0), true);
});
test('between songs that fit, the better known come first; unheard ones are picked from the known', () => {
  const many = Array.from({ length: 200 }, (_, i) => ({ id: i + 1, artistId: 1, createdAt: '2010-01-01', order: i < 40 ? 200 + i : 690 }));
  const r = taste.rowsFor([heard(1, 5, 1)].map((h) => ({ ...h, artist: 1 })), many, new Set(), new Set([1]), NOW);
  assert.ok(r.discover.length && r.discover.every((id) => id <= 41), String(r.discover));
  const next = taste.upNext(many[0], many, [], { likes: new Set(), follows: new Set(), skip: new Set(), count: 6, now: NOW, random: () => 0.5 });
  assert.ok(next.every((id) => id <= 40), String(next));
  assert.equal(taste.fameOf({ order: 0 }), 0); assert.ok(taste.fameOf({ order: 200 }) > taste.fameOf({ order: 400 }));
});
