// The Top 50 remembers: where a song stood last time, its best place, and who is new.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { withMoves } from '../src/worker/chart.js';
test('chart: moves come from the last day written down; today is written once', async () => {
  const saved = []; let days = [{ day: '2026-12-20', track_id: 1, rank: 3 }, { day: '2026-12-21', track_id: 1, rank: 2 }, { day: '2026-12-21', track_id: 2, rank: 1 }];
  const db = { select: async (_t, q) => { if (q.startsWith('select=day&')) return days.filter((d) => d.day < '2026-12-22').sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, 1); return days; }, upsert: async (_t, rows) => { saved.push(rows); days = [...days, ...rows]; } };
  const top = [{ id: 1, listeners: 9 }, { id: 2, listeners: 5 }, { id: 3, listeners: 2 }, { id: 4, listeners: 0 }];
  const r = await withMoves(db, top, '2026-12-22');
  assert.deepEqual(r.map((x) => x.was), [2, 1, null, undefined]); assert.deepEqual(r.map((x) => x.best), [1, 1, 3, undefined]); assert.equal(r[0].days, 3);
  assert.equal(saved.length, 1); assert.equal(saved[0].length, 3, 'filler songs are not written down');
  await withMoves(db, top, '2026-12-22'); assert.equal(saved.length, 1);
  assert.deepEqual(await withMoves({ select: async () => { throw new Error('down'); } }, top, '2026-12-22'), top, 'the chart still opens');
});
test('chart: the live route carries the moves', async () => {
  const s = setup();
  try {
    const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
    s.db.seed('app_tracks', [1, 2].map((id) => ({ id, published: 1, artist_id: 9, media_url: 'x' })));
    s.db.seed('app_track_listens', [{ device_hash: 'a', track_id: 1, day: day(0) }, { device_hash: 'b', track_id: 1, day: day(0) }, { device_hash: 'a', track_id: 2, day: day(0) }]);
    s.db.seed('app_chart_days', [{ day: day(1), track_id: 1, rank: 2, listeners: 1 }, { day: day(1), track_id: 2, rank: 1, listeners: 3 }]);
    const d = (await s.call('GET', '/api/app/charts/top')).data.tracks;
    assert.deepEqual(d.slice(0, 2).map((x) => [x.id, x.was]), [[1, 2], [2, 1]]);
  } finally { s.done(); }
});
