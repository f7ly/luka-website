// Tuning a video's picture: thin layers over it, checked by the sums the phone does with them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPhone, openApp } from './app-lib.mjs';
import { extraEdits } from '../src/worker/waves-more.js';

const lib = async () => (await openApp(newPhone())).lib('tune');
const num = (v, min, max, or) => { const n = Number(v); return v !== undefined && v !== null && Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : or; };
// (How the phone mixes one layer with the grey under it.)
const soft = (b, s) => (s <= 0.5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * ((b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b)) - b));
const mix = { 'soft-light': soft, 'color-burn': (b, s) => (b >= 1 ? 1 : 1 - Math.min(1, (1 - b) / s)), 'color-dodge': (b, s) => (b <= 0 ? 0 : Math.min(1, b / (1 - s))), screen: (b, s) => b + s - b * s, saturation: (b) => b, plain: (_b, s) => s };
const over = (layers, b) => layers.reduce((v, l) => { const [r, , , a = 1] = l.color.match(/[\d.]+/g).map(Number); return v + a * (mix[l.mode || 'plain'](v, r / 255) - v); }, b);

test('each does what it says: lighter, darker, further apart, closer, and black stays black', async () => {
  const { layersOf } = await lib(); const at = (tune, b) => over(layersOf(tune), b);
  for (const b of [0.2, 0.5, 0.8]) { assert.ok(at({ light: 30 }, b) > b + 0.02); assert.ok(at({ light: -30 }, b) < b - 0.02); assert.ok(at({ light: 50 }, b) > at({ light: 20 }, b)); }
  assert.equal(at({ light: 50, contrast: 50 }, 0), 0); assert.ok(at({ light: 50 }, 1) === 1);
  assert.ok(at({ contrast: 50 }, 0.2) < 0.12); assert.ok(at({ contrast: 50 }, 0.8) > 0.88); assert.ok(Math.abs(at({ contrast: 50 }, 0.5) - 0.5) < 0.01, 'the middle stays');
  assert.ok(at({ contrast: -50 }, 0) > 0.2); assert.ok(at({ contrast: -50 }, 1) < 0.8); assert.ok(at({ fade: 50 }, 0) > 0.2 && at({ fade: 50 }, 1) === 1);
  assert.deepEqual(layersOf(undefined), []); assert.deepEqual(layersOf({}), []);
});
test('back to nothing leaves nothing; ones that only go one way never go under', async () => {
  const { tuned } = await lib();
  assert.deepEqual(tuned(undefined, 'light', 12.4), { light: 12 }); assert.equal(tuned({ light: 12 }, 'light', 0.2), undefined); assert.deepEqual(tuned({ light: 12 }, 'heat', -80), { light: 12, heat: -50 });
  assert.equal(tuned(undefined, 'fade', -20), undefined); assert.deepEqual(tuned(undefined, 'edge', 90), { edge: 50 });
});
test('the server keeps what it knows, inside its limits', () => {
  const kept = (tune) => extraEdits({ tune }, { num, me: 1 }).tune;
  assert.deepEqual(kept({ light: 20, contrast: -99, fade: -5, edge: 70, evil: 3 }), { light: 20, contrast: -50, edge: 50 });
  for (const bad of [undefined, null, 'x', {}, { light: 0 }, { light: 'a' }]) assert.equal(kept(bad), undefined);
});
test('only the picture is tuned, not the bars beside it', async () => {
  const { pictureArea } = await lib();
  assert.deepEqual(pictureArea(400, 800, { width: 1920, height: 1080 }, false), { left: 0, top: 287.5, width: 400, height: 225 });
  assert.deepEqual(pictureArea(400, 800, { width: 1080, height: 1920 }, true), { left: 0, top: 0, width: 400, height: 800 });
});
