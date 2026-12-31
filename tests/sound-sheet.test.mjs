// The sound of a wave opens over it, and a page with little in it doesn't scroll into nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');

test("a wave's sound comes up over it, and the page's own is made of the same parts", () => {
  assert.match(read('components/WaveFeed.tsx'), /<SoundSheet key=\{song\.id\} wave=\{song\}/);
  for (const f of ['components/SoundSheet.tsx', 'app/sound.tsx']) assert.match(read(f), /\{sound\.head\}\{sound\.grid\}/, f);
});
test('nothing under the sheet moves while it is on screen, and it is let go when another page opens over it', () => {
  assert.match(read('components/WaveFeed.tsx'), /const held = Boolean\(song\) && focused;[^\n]*setSeeking\(true\); return \(\) => setSeeking\(false\)/);
  assert.match(read('components/SoundSheet.tsx'), /return \(\) => deck\.hold\(false\)/);
});
test('the whole song, the playlist, the save, the story and the wave are all still reached from it', () => {
  const s = read('app/sound.tsx'); for (const w of [/router\.push\('\/player'\)/, /menu\.open\(track, \{ picking: true \}\)/, /saveSound\(/, /'\/story-create', params: \{ song/, /startWave\(router\.push, \{ sound/, /featured-wave/]) assert.match(s, w);
});
test('a profile is as long as what is in it', () => {
  const p = read('app/wave-profile.tsx'); assert.match(p, /minHeight: room \}/); assert.match(p, /const foot = insets\.bottom \+ \(overBar \? 120 : 20\)/); assert.doesNotMatch(p, /Math\.max\(420/);
});
test('someone’s profile goes back with a swipe from anywhere on it', () => {
  assert.doesNotMatch(read('app/_layout.tsx'), /gestureResponseDistance|fullScreenGestureEnabled: false/);
  const p = read('app/wave-profile.tsx'); assert.match(p, /\.enabled\(rowed && \(onLeft \|\| onRight\)\)/); assert.match(p, /onRight \? 30 : 9999/);
});
