// Small places in Waves: a wave with no cover still shows a picture, the sheet never offers the same thing twice,
// a sound that's gone stops being asked for, and the way back stands on the reading side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const src = new URL('../app/src/', import.meta.url);
const read = (f) => readFileSync(new URL(f, src), 'utf8');

test('a wave without a cover is never an empty box', () => {
  const still = read('components/VideoStill.tsx');
  assert.match(still, /function WavePicture[\s\S]*?wave\.poster \|\|[\s\S]*?<VideoStill uri=\{wave\.video\}/);
  const pages = ['components/WaveColumns.tsx', 'components/WaveGrid.tsx', 'components/ArtistMusic.tsx', 'components/WavePlaylists.tsx', 'components/Challenge.tsx',
    ...readdirSync(new URL('app/', src)).filter((f) => /^(wave-(top|search|insights|playlist|scheduled|settings)|fan-spotlight|featured-wave)\.tsx$/.test(f)).map((f) => 'app/' + f)];
  assert.equal(pages.length, 13);
  for (const f of pages) {
    const text = read(f); assert.match(text, /<WavePicture /, f);
    assert.doesNotMatch(text, /source=\{\{ uri: (w|x|b\.wave)\.poster/, f + ' draws the cover by itself');
  }
});

test('More leaves out what the page before it has shown', () => {
  const more = read('components/WaveMore.tsx');
  assert.match(more, /root === 'main' \? quick : root === 'hold' \? held : \[\]/);
  assert.match(more, /once\(apps\)\.map\(tile\)/); assert.match(more, /once\(actions\)\.map/);
  assert.doesNotMatch(more, /'share-outline', t\('moreOptions'\)/, 'two buttons with one name');
});

test('a sound that is gone says so, and one with no number is never asked for', () => {
  const page = read('app/sound.tsx');
  assert.match(page, /e\.status === 404\) setData/); assert.match(page, /if \(Number\(id\)\) ask\(\)/);
});

test('words to a picture: the way back follows the language', () => {
  for (const line of read('app/wave-text.tsx').split('\n').filter((l) => /label=\{t\('back'\)\}|accessibilityLabel=\{t\('back'\)\}/.test(l))) assert.match(line, /\bflip\b/);
});

test('sharing: another app opens only once the sheet is gone, and the sheet always goes', () => {
  const more = read('components/WaveMore.tsx');
  assert.doesNotMatch(more, /close\(\);\s*(setTimeout\(\(\) => )?(Linking|Share|router|startWave)/, 'opened while it is still closing');
  assert.doesNotMatch(more, /withTiming\(600[^\n]*runOnJS/, 'closing waits for its own movement');
  assert.match(more, /setTimeout\(finish, 210\)/); assert.match(more, /onDismiss=\{next\.gone\}/);
  for (const f of ['components/WaveSheets.tsx', 'components/BigPicture.tsx']) assert.match(read(f), f.includes('Big') ? /setTimeout\(end, 230\)/ : /setTimeout\(gone, 210\)/, f);
});

test('an app that is not on the phone still leads somewhere', () => {
  for (const f of ['components/WaveMore.tsx', 'components/BigPicture.tsx', 'components/PostedCard.tsx']) assert.doesNotMatch(read(f), /openURL\(`(whatsapp|tg|sms):/, f);
  const out = read('lib/sendOut.ts'); assert.match(out, /wa\.me/); assert.match(out, /t\.me\/share\/url/); assert.match(out, /Share\.share/);
});
