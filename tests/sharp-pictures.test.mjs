// Pictures and videos are shown and sent as sharp as they are: nothing blurred, nothing enlarged from a smaller copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const src = new URL('../app/src/', import.meta.url); const read = (p) => readFileSync(new URL(p, src), 'utf8');
const all = readdirSync(src, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f));

test('no picture is blurred', () => {
  assert.deepEqual(all.filter((f) => /blurRadius=/.test(read(f)) && f !== 'components/ui.tsx'), []);
  assert.equal(all.some((f) => /<PictureGlow/.test(read(f))), false);
});
test('a story fills the screen from a picture made ready for that size', () => {
  const s = read('app/story.tsx');
  assert.match(s, /<SharpImage zoom=\{enlarged\} key=\{again/); assert.match(s, /<SharpImage zoom=\{enlarged\} source=\{\{ uri: story\.poster/);
  assert.match(read('components/SharpImage.tsx'), /scale: 1 \/ z/); assert.match(read('components/PhotoPager.tsx'), /zoom=\{motion \? 1\.16 : 1\}/);
});
test('what is filmed is as sharp as fits, and always goes up', () => {
  const body = read('app/wave-create.tsx').match(/const sharpest = \(seconds: number\) => (.*);/)[1]; const sharpest = new Function('seconds', 'return ' + body);
  for (const s of [10, 15, 30, 60]) { assert.ok(sharpest(s) >= 5_500_000); assert.ok(((sharpest(s) + 128_000) * s) / 8 <= 48 * 1024 * 1024, s + 's'); }
  assert.equal(sharpest(15), 12_000_000);
});
test('covers and photos are kept at a good quality', () => {
  for (const f of ['app/wave-post.tsx', 'app/story-create.tsx', 'lib/videoStill.ts', 'lib/videoShrink.ts']) assert.doesNotMatch(read(f).replace(/toBlob\(.*\)/g, ''), /format: 'jpg', quality: 0\.8\b|compress: 0\.8\d?\b/, f);
});
