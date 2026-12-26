// The opening: its waves always hide where the pages over them end, nothing jumps, and the app is all there at the end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const L = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(read('app/src/lib/opening.ts'))));
const SCREENS = [[375, 667], [393, 852], [430, 932], [820, 1180]];

test('the waves are gone from the screen at the end, and under it before they begin', () => {
  for (const [w, h] of SCREENS) { const u = L.unitOf(w); const deep = (L.SEA.tall + L.SEA.swing) * u;
    for (const kind of ['first', 'daily']) { assert.ok(L.washAt(0, kind, h, u) - L.SEA.swing * u > h); assert.ok(L.washAt(L.TIMES[kind].washed, kind, h, u) + deep < 0); assert.equal(L.zoomAt(L.TIMES[kind].end, kind), 1); assert.equal(L.zoomAt(1, kind), 1); }
    assert.ok(L.restAt(3.4, h, u) - L.SEA.swing * u > h); assert.ok(L.restAt(L.TIMES.first.opened, h, u) + deep < 0);
    // Resting, they still cover the bottom of the screen: the app isn't seen early.
    for (let t = 0; t < L.TIMES.first.open; t += 1 / 60) assert.ok(L.restAt(t, h, u) + (L.SEA.tall - L.SEA.swing) * u >= h - 1, `${w} ${t}`);
  }
});

test('the straight end of a page is always behind them', () => {
  assert.ok(L.SEAM > L.SEA.swing && L.SEAM < L.SEA.tall - L.SEA.swing - 3);
  for (const f of ['opening-back.svg', 'opening-bands.svg']) { const [w, h] = read('app/assets/' + f).match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number); assert.ok(Math.abs(w - 393 * (1 + L.SEA.wave)) < 0.02 && h === L.SEA.height); }
  for (let t = 0; t < 7; t += 1 / 60) { const x = L.runAt(t, 400); assert.ok(x <= 0 && x >= -400); }
});

test('the flag comes after the waves have passed its place, and all of it leaves before they come back', () => {
  for (const [w, h] of SCREENS) { const u = L.unitOf(w); const top = h * 0.33; const bottom = top + L.LINES.at(-1).under * u + L.FLAG_SIZE.height * u;
    assert.ok(L.washAt(L.FLAG_AT, 'first', h, u) + (L.SEA.tall + L.SEA.swing) * u < top + 1, `${w}`);
    for (let t = L.FLAG_AT; t < 5.8; t += 1 / 60) if (L.leftAt(t) > 0) assert.ok(L.restAt(t, h, u) - L.SEA.swing * u > bottom, `${w} ${t}`);
  }
});

test('nothing jumps from one frame to the next', () => {
  const at = (t) => [L.washAt(t, 'first', 852, 1) / 852, L.restAt(t, 852, 1) / 852, L.leanAt(t), L.liftAt(t, 'first'), L.letterAt(t, 0.96, 3, 0.16).down, L.cameAt(t, 3.51), L.leftAt(t)];
  let was = at(0); for (let t = 1 / 120; t < 7; t += 1 / 120) { const now = at(t); now.forEach((v, i) => assert.ok(Math.abs(v - was[i]) < 0.06, `${i} at ${t}`)); was = now; }
});
