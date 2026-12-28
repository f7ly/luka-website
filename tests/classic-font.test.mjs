import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('Classic is the same letters on a story as on a wave', () => {
  const s = read('app/src/components/WaveOverlays.tsx');
  assert.match(s, /if \(key === 'sans' \|\| key === 'classic'\) return classicFor\(words\);/); assert.match(s, /classicFor = [^\n]*fontFamily: 'GeezaPro' \} : \{ fontFamily: SANS \}/); assert.doesNotMatch(s, /Didot-Bold/);
  assert.match(s, /SANS = [^\n]*'TikTokSans_600SemiBold'/); assert.match(read('app/src/app/_layout.tsx'), /useFonts\(\{ TikTokSans_600SemiBold/);
});
