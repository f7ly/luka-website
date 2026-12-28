// The phone's clock: every page tells the iPhone its colour, so it's never white on white; and what covers the screen says its own.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const src = new URL('../app/src/', import.meta.url).pathname;
const read = (f) => readFileSync(join(src, f), 'utf8');

test('the pages themselves carry the colour of the clock', () => {
  const layout = read('app/_layout.tsx');
  assert.match(layout, /<Stack id=\{undefined\}[^>]*screenOptions=\{\{[^}]*statusBarStyle: clock/);
  assert.match(layout, /const clock = \(clear \? over : colors\.dark\) \? 'light' as const : 'dark' as const;/);
});

test('a window with a black or full page of its own says what the clock stands on', () => {
  const files = readdirSync(join(src, 'components')).filter((f) => f.endsWith('.tsx'));
  const silent = files.filter((f) => {
    const s = read('components/' + f);
    const full = [...s.matchAll(/<Modal [^\n]*\n?[^\n]*/g)].some((m) => /backgroundColor: '#000'/.test(m[0]));
    return full && !s.includes('<ClockOver');
  });
  assert.deepEqual(silent, []);
});

test('what is written over the first page stands on its own ground, by night too', () => {
  const s = read('app/welcome.tsx');
  assert.match(s, /locations=\{dark \? night : white\}/);
  assert.match(s, /const night = at\([^;]*stands \+ disc \* 0\.3\)/);
});

test('switching accounts: solid words, the right place in the bar, numbers that are there at once', () => {
  const slide = read('components/AccountSlide.tsx');
  assert.doesNotMatch(slide, /<Glass/);
  assert.match(slide, /<WavesBar inset=\{insets\.bottom\} on="profile" \/>/);
  assert.match(read('app/wave-profile.tsx'), /<Count known value=\{n\}/);
});
