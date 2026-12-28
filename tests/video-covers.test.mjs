// A video always has a picture: a draft kept without one, a wave put up without one, and the moment the phone is slow to give it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');

test('pictures out of videos come one at a time, each once, and one that failed is asked for again', async () => {
  let going = 0; let most = 0; const asked = [];
  globalThis.__stillOf = async (uri) => { going++; most = Math.max(most, going); asked.push(uri); await new Promise((ok) => setTimeout(ok, 5)); going--; return uri === 'bad' && asked.filter((x) => x === 'bad').length === 1 ? '' : 'still:' + uri; };
  const src = read('lib/videoCovers.ts').replace(/^import .*$/gm, '');
  const V = await import('data:text/javascript,' + encodeURIComponent('const Platform = { OS: "ios" }; const framesOf = null; const stillOf = (...a) => globalThis.__stillOf(...a);' + stripTypeScriptTypes(src)));
  const got = await Promise.all([V.coverOf('a', 1), V.coverOf('a', 1), V.coverOf('b', 1), V.coverOf('bad', 1)]);
  assert.deepEqual(got, ['still:a', 'still:a', 'still:b', '']); assert.equal(most, 1); assert.deepEqual(asked, ['a', 'b', 'bad']);
  assert.equal(await V.coverOf('bad', 1), 'still:bad'); assert.equal(await V.coverOf('a', 1), 'still:a'); assert.equal(asked.length, 4);
  assert.equal(V.madeCover('a', 1), 'still:a'); assert.equal(V.madeCover('z', 1), '');
});
test('drafts and tiles never hand a video to a picture', () => {
  for (const p of ['app/wave-drafts.tsx', 'app/wave-gallery.tsx']) { const s = read(p); assert.doesNotMatch(s, /cover \|\| \w+\.media\[0\]\?\.uri/, p); assert.match(s, /<DraftCover draft=/, p); }
  assert.match(read('components/WaveGrid.tsx'), /<WavePicture wave=\{x\}/); assert.match(read('components/VideoStill.tsx'), /<VideoStill uri=\{wave\.video\}/);
});
test('a wave goes up with a cover even when the first picture did not come', () => {
  const s = read('app/wave-post.tsx'); const make = s.slice(s.indexOf('const makePoster = '), s.indexOf('const makePoster = ') + 2600);
  assert.match(make, /const kept = await coverOf\(/); assert.doesNotMatch(make, /if \(!thumb \|\| !thumbRef\.current\) return null;/);
});
