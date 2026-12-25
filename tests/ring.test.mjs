import test from 'node:test'; import assert from 'node:assert/strict'; import { build } from 'esbuild';
const out = await build({ entryPoints: [new URL('../app/src/lib/ring.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm' });
const { dashAt, placesOf, shadeAt, solidOf, RING_TIME, DASHES } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

test('ring: wiped clockwise, dots behind it, closed at the end', () => {
  for (const at of [0.01, 0.5, 0.99]) { assert.equal(dashAt(0, at, false), 1); assert.equal(dashAt(0, at, true), 0); assert.equal(dashAt(RING_TIME, at, false), 1); assert.equal(dashAt(RING_TIME, at, true), 1); }
  const half = [0.1, 0.4, 0.55, 0.9].map((at) => dashAt(360, at, false));
  assert.ok(half[0] > half[1] && half[1] > 0, 'the first ones are longer'); assert.equal(half[2], 0); assert.equal(half[3], 1);
});
test('ring: places run clockwise from the top, on the line, round or square', () => {
  for (const corner of [undefined, 31]) {
    const all = placesOf(120, 4, corner); assert.equal(all.length, DASHES);
    assert.ok(all[0].x > 60 && all[0].y < 10); assert.ok(all[DASHES - 1].x < 60 && all[DASHES - 1].y < 10);
    for (let i = 0; i < all.length; i++) { const a = all[i]; const b = all[(i + 1) % all.length]; const d = Math.hypot(a.x - b.x, a.y - b.y); assert.ok(d <= a.long + 0.01 && d > a.long * 0.85, `${corner} ${i} ${d} ${a.long}`); assert.ok(a.x >= 1.9 && a.x <= 118.1 && a.y >= 1.9 && a.y <= 118.1); }
  }
  for (const p of placesOf(120, 4)) assert.ok(Math.abs(Math.hypot(p.x - 60, p.y - 60) - 58) < 0.01);
});
test('ring: colours', () => {
  assert.equal(shadeAt(['#ffffff', '#000000'], 0, 120, 120), 'rgb(255,255,255)'); assert.equal(shadeAt(['#ffffff', '#000000'], 120, 0, 120), 'rgb(0,0,0)');
  assert.deepEqual(solidOf('rgba(255,255,255,0.38)'), { color: '#ffffff', opacity: 0.38 }); assert.deepEqual(solidOf('#123456'), { color: '#123456', opacity: 1 });
});
