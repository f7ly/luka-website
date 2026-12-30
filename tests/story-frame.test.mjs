import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
const { storyBar } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(read('lib/storyBar.ts'))));

test('put right half way, the bar goes on from there, not from where it was', () => {
  let t = 0; const bar = storyBar(() => t); bar.go(20); t = 20000; assert.equal(bar.where(), 1);
  assert.ok(bar.off(0.75, 20)); bar.put(0.75); const { from, left } = bar.go(20); assert.equal(from, 0.75); assert.equal(Math.round(left), 5000);
  // The video goes on: no more putting right.
  for (let i = 1; i <= 40; i++) { t = 20000 + i * 100; assert.ok(!bar.off(0.75 + (i * 0.1) / 20, 20), 'at ' + i); }
  assert.equal(Math.round(bar.where() * 100), 95);
});
test('held, it stays; let go, it carries on', () => {
  let t = 0; const bar = storyBar(() => t); bar.go(10); t = 4000; bar.hold(); t = 9000; assert.equal(bar.where(), 0.4); const { from, left } = bar.go(10); assert.equal(from, 0.4); assert.equal(Math.round(left), 6000);
  bar.put(0); assert.equal(bar.where(), 0);
});
test('a story is watched in the frame it was made in, whole, and the bar never asks the other thread where it is', () => {
  const s = read('app/story.tsx'); assert.doesNotMatch(s, /storyZoom|1 - progress\.value|progress\.value - at/);
  assert.match(s, /style=\{framed\(frame\)\}/); assert.match(s, /top: f\.top, left: 0, width: f\.w, height: f\.h, borderRadius: 10/);
  // As tall as 9:16 on the phones of today.
  const l = read('components/StoryLayers.tsx'); const fn = stripTypeScriptTypes('const STORY_REF_H = 1; const STORY_BAR = ' + l.match(/STORY_BAR = (\d+)/)[1] + ';' + l.match(/export function storyFrame[\s\S]*?\n\}/)[0].replace('export ', '') + '; globalThis.__f = storyFrame;'); (0, eval)(fn);
  for (const [w, h, top] of [[402, 874, 62], [430, 932, 59], [393, 852, 59]]) { const f = globalThis.__f(w, h, { top, bottom: 34 }); assert.equal(f.top, top); assert.ok(Math.abs(f.h / f.w - 16 / 9) < 0.02, w + ' ' + f.h); }
});
test('words held move alone: the picture under them stays, and both have a middle to stop at', () => {
  const c = read('app/story-create.tsx'), l = read('components/StoryLayers.tsx'), w = read('components/WordSpot.tsx');
  assert.match(c, /if \(!held\.value && hand\.value\) return false/); assert.match(l, /if \(!held\.value && hand\?\.value\) return false/);
  assert.match(c, /const movingWords = \{ top: frame\.top, hand, guide: 'both'/); assert.match(w, /wasHalf \? h \/ 2/);
});

test('words and stickers keep their size while they’re moved: no growing when picked up, no bounce when let go', () => {
  const l = read('components/StoryLayers.tsx'); const m = l.slice(l.indexOf('function Movable('), l.indexOf('export function StoryWord('));
  assert.ok(m.length > 1000); assert.doesNotMatch(m, /withSpring|withSequence/);
  assert.match(m, /scale: sc\.value \* small\.value \}/); assert.match(m, /small\.value = withTiming\(near \? 0\.6 : 1/);
});
