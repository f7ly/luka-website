import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const s = readFileSync(new URL('../app/src/components/WaveOverlays.tsx', import.meta.url), 'utf8');
test('Depth: heavy leaning letters with two more under them, half the colour and then its opposite', () => {
  assert.match(s, /key: 'depth', word: 'wordsDepth', ios: 'AvenirNext-HeavyItalic', lean: true, deep: true \}/);
  const between = new Function('return ' + s.match(/export const between = \(a: string, b: string\) => (.*);/)[1].replace(/^/, '(a, b) => '))();
  assert.equal(between('#ffffff', '#000000'), '#808080'); assert.equal(between('#000000', '#ffffff'), '#808080'); assert.equal(between('#ff0000', '#ffffff'), '#ff8080');
  assert.match(s, /\[2, 1, \.\.\.\(input \? \[0\] : \[\]\)\]/); assert.match(s, /\{ \.\.\.text, paddingTop: 0, color: 'transparent' \}/);
});
test('A story offers two styles, begins with Classic, and what was written with the others still shows as it was', () => {
  assert.match(s, /STORY_FONTS = \['classic', 'depth'\]/); for (const k of ['modern', 'signature', 'typewriter', 'strong', 'squeeze', 'deco', 'poster']) assert.ok(s.includes("key: '" + k + "'"));
  const maker = readFileSync(new URL('../app/src/components/StoryMaker.tsx', import.meta.url), 'utf8'); assert.match(maker, /NEW_WORDS: Overlay = \{[^}]*font: 'classic'/); assert.match(maker, /STORY_FONTS\.includes\(f\.key\)/);
  const line = s.split('\n').find((l) => l.includes("key: 'depth'")); assert.doesNotMatch(line, /wave: true/);
  assert.match(readFileSync(new URL('../src/worker/app-waves.js', import.meta.url), 'utf8'), /font: text\(o\?\.font, 30\)/);
});
