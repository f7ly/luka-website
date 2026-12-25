// Your city and the community in two columns: every wave under the shorter one, none over another.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './app-lib.mjs';
const { lib } = await openApp();
const wave = (id, width, height, caption = '') => ({ id, kind: 'video', width, height, caption });

test('two columns, balanced, nothing on top of anything', async () => {
  const { columnsOf } = await lib('waveColumns');
  const waves = Array.from({ length: 60 }, (_, i) => wave(i, [360, 640, 0, 500][i % 4], [640, 360, 0, 500][i % 4], i % 3 ? 'كلمة' : 'جلسة على البحر مع الشباب ليلة الخميس وكانت جميلة'));
  const { cells, tall } = columnsOf(waves, 390, 8, 8, true);
  const cols = new Map(); for (const c of cells) cols.set(c.x, [...(cols.get(c.x) || []), c]);
  assert.equal(cols.size, 2);
  for (const col of cols.values()) for (let i = 1; i < col.length; i++) assert.ok(col[i].y >= col[i - 1].y + col[i - 1].height, 'none covers another');
  const ends = [...cols.values()].map((c) => c.at(-1).y + c.at(-1).height); assert.ok(Math.abs(ends[0] - ends[1]) < 400); assert.ok(tall >= Math.max(...ends));
  assert.ok(cells[0].x > 100, 'read from the right, the first is on the right'); assert.ok(columnsOf(waves, 390).cells[0].x < 100);
  assert.deepEqual([cells[0].lines, cells[1].lines], [2, 1]); assert.equal(columnsOf([wave(1, 9, 16)], 390).cells[0].lines, 0);
  assert.ok(cells.every((c) => c.picture / c.width <= 1.51 && c.picture / c.width >= 0.79));
});
