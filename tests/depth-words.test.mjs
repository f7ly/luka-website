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
test('Words are written in the middle of the page: the size bar lies over it and pushes nothing', () => {
  const maker = readFileSync(new URL('../app/src/components/StoryMaker.tsx', import.meta.url), 'utf8');
  assert.match(maker, /position: 'absolute', left: 6, zIndex: 1, width: 36, height: 220[^\n]*textSize/);
  const tool = readFileSync(new URL('../app/src/components/WordsTool.tsx', import.meta.url), 'utf8'); assert.match(tool, /paddingRight: sideRoom\(o\)/); assert.match(s, /paddingRight: sideRoom\(o\)/);
});
test('Depth goes white, then black, with nothing behind or round it; the other letters keep their box and line', () => {
  const js = (name) => s.match(new RegExp('(?:export )?const ' + name + ' = (.*);\\n'))[1].replace(/ as const/g, '').replace(/\(([^()]*)\)(?:: [^=]+)? =>/, (_, a) => '(' + a.split(',').map((x) => x.split(/\??:/)[0].trim()).join(', ') + ') =>');
  const { next, inFont } = new Function('FONT_STYLES', `const isDeep = ${js('isDeep')}; return { next: ${js('nextLook')}, inFont: ${js('inFont')} };`)([{ key: 'classic' }, { key: 'depth', deep: true }]);
  const looks = ['plain', 'box', 'outline']; const of = (o) => [o.style, o.color];
  let o = { font: 'depth', style: 'plain', color: '#ffffff' };
  o = next(o, looks); assert.deepEqual(of(o), ['plain', '#000000']); o = next(o, looks); assert.deepEqual(of(o), ['plain', '#ffffff']);
  let c = { font: 'classic', style: 'plain', color: '#ffffff' }; c = next(c, looks); assert.deepEqual(of(c), ['box', '#ffffff']); assert.equal(inFont(c, 'depth').style, 'plain'); c = next(c, looks); assert.equal(c.style, 'outline'); assert.equal(next(c, looks).style, 'plain');
  assert.match(s, /WAVE_FONTS = \['sans', 'depth'\];/); for (const k of ['slant', 'elegance', 'neon', 'retro', 'comic']) assert.ok(s.includes("key: '" + k + "'"), 'a wave written with it keeps it'); assert.doesNotMatch(s, /line = [^;]*!input/, 'the line is there while writing too');
});
