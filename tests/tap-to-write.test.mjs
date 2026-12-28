// A tap on the picture where a wave is made writes on it: it doesn't stop what's playing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('a tap on a video or a photo opens the writing', () => {
  const s = read('app/src/app/wave-post.tsx');
  const look = s.slice(s.indexOf('<FilterSwipe '), s.indexOf('/>', s.indexOf('<FilterSwipe ')));
  assert.match(look, /onTap=\{tapped\}/); assert.doesNotMatch(look, /setHeld/);
  const photos = s.slice(s.indexOf('photos.map((p, i) => <Pressable'), s.indexOf('<View', s.indexOf('photos.map((p, i) => <Pressable')));
  assert.match(photos, /last \? .* : tapped\(\)/);
  assert.match(s, /const tapped = \(\) => \{ setHeld\(false\);.*write\(\); \};/);
});
test('the songs without a file are asked for by the one link between songs and artists', () => {
  const s = read('src/worker/index.js'); const f = s.slice(s.indexOf('async function startAudioPuller'), s.indexOf('export default'));
  assert.match(f, /app_artists!app_tracks_artist_id_fkey!inner\(audio_ok\)/);
});
