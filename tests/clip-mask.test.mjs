// Only a shape of a clip's picture shows: where it is, what stays with it, and what the server keeps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPhone, openApp } from './app-lib.mjs';
import { clipsOf } from '../src/worker/waves-more.js';

const lib = async (n) => (await openApp(newPhone())).lib(n);
test('it stands where it was put, whichever way the picture is turned, and never past its edge', async () => {
  const { maskBox, MASKS } = await lib('waveClips');
  assert.deepEqual(maskBox(undefined, 90, 300, 600), { left: 0, top: 0, width: 300, height: 600, radius: 0 });
  assert.deepEqual(maskBox({ kind: 'circle', x: 0.5, y: 0.5, size: 0.5 }, 0, 300, 600), { left: 75, top: 225, width: 150, height: 150, radius: 75 });
  const round = { 0: (u, v) => [u, v], 90: (u, v, w, h) => [h - v, u], 180: (u, v, w, h) => [w - u, h - v], 270: (u, v, w) => [v, w - u] };
  for (const kind of MASKS) for (const turn of [0, 90, 180, 270]) for (const x of [0, 0.3, 0.5, 1]) for (const y of [0, 0.7, 1]) for (const size of [0.1, 0.5, 1]) {
    const w = 300, h = 600; const b = maskBox({ kind, x, y, size }, turn, w, h); const side = turn % 180 === 90; const [W, H] = side ? [h, w] : [w, h];
    assert.ok(b.left > -0.01 && b.top > -0.01 && b.left + b.width < w + 0.01 && b.top + b.height < h + 0.01);
    const [sx, sy] = round[turn](b.left + b.width / 2, b.top + b.height / 2, w, h); const [sw, sh] = side ? [b.height, b.width] : [b.width, b.height];
    assert.ok(Math.abs(sx - Math.max(sw / 2, Math.min(W - sw / 2, x * W))) < 0.01); assert.ok(Math.abs(sy - Math.max(sh / 2, Math.min(H - sh / 2, y * H))) < 0.01);
    if (kind === 'band') assert.ok(Math.abs(sw - W) < 0.01); if (kind === 'pillar') assert.ok(Math.abs(sh - H) < 0.01);
  }
});
test('it stays with a clip that is split, copied, held still or swapped for another', async () => {
  const C = await lib('waveClips'); const F = await lib('clipFiles'); const mask = { kind: 'box', x: 0.4, y: 0.5, size: 0.7 }; const l = [C.tidy({ a: 0, b: 10, mask })];
  for (const list of [C.splitAt(l, 5), C.doubled(l, 0), C.frozen(l, 5), C.packed(l, 10).clips]) assert.ok(list.length && list.every((c) => c.mask?.kind === 'box'));
  const file = (uri) => ({ uri, type: 'video', width: 9, height: 16, duration: 10 }); assert.deepEqual(F.withMore([file('a')], l, [file('b')], 60, { instead: 0 }).clips[0].mask, mask);
  assert.equal('mask' in C.change(l, 0, { mask: undefined })[0], false);
});
test('the server keeps shapes it knows, inside their limits', () => {
  const kept = (mask) => clipsOf([{ a: 0, b: 5, mask }])[0].mask;
  assert.deepEqual(kept({ kind: 'circle', x: 2, y: 0.25, size: 9, more: 1 }), { kind: 'circle', x: 1, y: 0.25, size: 1 }); assert.deepEqual(kept({ kind: 'band' }), { kind: 'band', x: 0.5, y: 0.5, size: 0.6 });
  for (const bad of [undefined, null, 'x', {}, { kind: 'star' }]) assert.equal(kept(bad), undefined);
});
