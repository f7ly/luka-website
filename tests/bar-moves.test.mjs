// The bottom bar steps back on the way down, comes back whole on the way up, and a finger along it picks a page.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { sized, nearest, onBar, under, MEANT } from '../app/src/lib/barMath.ts';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
const run = (ys, max = 5000) => { let s = { small: false, from: -1 }; return ys.map((y) => (s = sized(s.small, s.from, y, max)).small); };

test('down makes it small, up makes it whole, and a tremble does neither', () => {
  assert.deepEqual(run([0, 8, 30, 400]), [false, false, true, true]);
  assert.deepEqual(run([800, 860, 855, 852, 800]), [false, true, true, true, false]);
  assert.deepEqual(run([800, 800 + MEANT]), [false, false]);
});
test('it is whole at the top, and the bounce at either end is no turn', () => {
  assert.deepEqual(run([0, 60, 0, -80, -20, 0]), [false, true, false, false, false, false]);
  assert.deepEqual(run([4900, 5000, 5090, 5040, 5000]), [false, true, true, true, true]);
});
test('a new page starts from where it is', () => { assert.deepEqual(run([3000, 3005]), [false, false]); });
test('the finger is over the nearest place, and the oval stays inside the bar', () => {
  const spots = [{ left: 6, wide: 70 }, { left: 76, wide: 70 }, { left: 219, wide: 70 }, { left: 289, wide: 70 }, { left: 152, wide: 56 }];
  assert.deepEqual([-20, 41, 110, 180, 250, 900].map((x) => nearest(spots, x)), [0, 0, 1, 4, 2, 3]);
  assert.equal(under(-30, 70, 365, 6), 6); assert.equal(under(900, 70, 365, 6), 289); assert.equal(under(180, 70, 365, 6), 145);
});
test('Waves and the music have it, and each page behind the bar tells it where it is', () => {
  for (const f of ['WavesBar', 'TabBar']) assert.match(read(`components/${f}.tsx`), /<BottomBar live /, f);
  for (const f of ['components/Page.tsx', 'app/messages.tsx', 'app/wave-profile.tsx']) assert.match(read(f), /barFollows\(e\.contentOffset\.y/, f);
  assert.match(read('components/WaveFeed.tsx'), /barFollowsList\(e\)/); assert.match(read('app/(tabs)/_layout.tsx'), /<BehindBar\.Provider value>/);
});
test('letting go elsewhere presses only where it was let go', () => { const bar = read('components/BottomBar.tsx'); assert.match(bar, /onPress=\{pressed\(i\.onPress\)\}/); assert.match(bar, /onPress=\{pressed\(plus\.onPress\)\}/); });
test('small or whole, the finger is where it looks', () => { assert.equal(onBar(182.5, 365, 0.82), 182.5); assert.ok(Math.abs(onBar(182.5 + 82, 365, 0.82) - 282.5) < 1e-9); assert.equal(onBar(40, 365, 1), 40); });
test('the size is a value of its own, so the bar is drawn again when the page moves', () => { assert.match(read('components/BottomBar.tsx'), /const size = useDerivedValue\(\(\) => [^;]*barSmall\.value[^;]*held\.value/); });
