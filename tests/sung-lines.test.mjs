import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { stripTypeScriptTypes } from 'node:module';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
const { syncedLines, sungLines, lineAt, changeAfter } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(read('lib/sungLines.ts'))));
const lines = sungLines(syncedLines('[00:06.00] يا ليل وش باقي\n[00:08.00] والبحر يسمع لي\n[00:10.00]\n[00:40.00] كل موجة تنادي'));
test('a line with no times of its own has its words spread over how long it lasts', () => {
  assert.deepEqual(lines[0].words.map((w) => w.at), [6, 6.5, 7, 7.5]); assert.equal(lines.length, 3); assert.ok(lines[2].words.at(-1).at < 44);
});
test('the name for five seconds, then the line being sung, and the name again when nothing is', () => {
  assert.deepEqual([0, 4.9, 5.5, 6, 7.9, 8.1, 10.5, 39, 40.5, 60].map((s) => lineAt(lines, s)), [-1, -1, -1, 0, 0, 1, -1, -1, 2, -1]);
  assert.equal(changeAfter(lines, 6.2), 8); assert.equal(changeAfter(lines, 999), Infinity);
  assert.equal(lineAt(sungLines(syncedLines('[00:01.00] a b\n[00:03.00] c d\n[00:09.00] e')), 4), -1);
});
test("words that say their own times keep them; a repeated line's are spread", () => {
  const own = syncedLines('[00:06.00] <00:06.00> one <00:07.20> two\n[00:09.00] three\n[00:12.00][00:20.00] <00:12.00> four <00:13.00> five');
  assert.equal(own[0].line, 'one two'); assert.deepEqual(sungLines(own)[0].words.map((w) => w.at), [6, 7.2]); assert.equal(own.at(-1).words, undefined);
});
test("a song's signs are never on together, and are drawn", () => {
  const moving = read('components/Moving.tsx'); assert.match(moving, /Math\.max\(0, v\.value\)/); assert.match(moving, /Math\.max\(0, -v\.value\)/);
  for (const n of ['play', 'pause', 'next']) assert.match(readFileSync(new URL(`../app/assets/signs/${n}.svg`, import.meta.url), 'utf8'), /^<svg /);
  for (const p of ['app/player.tsx', 'components/FaceTop.tsx', 'app/sound.tsx', 'components/MiniPlayer.tsx', 'components/ListHeader.tsx', 'components/ArtistMusic.tsx', 'app/(tabs)/index.tsx']) { assert.match(read(p), /<PlayButton /); assert.doesNotMatch(read(p), /w-t-next|w-(t-)?pause/); }
});
test("a song whose artist isn't there never shows another artist's name", () => {
  const c = read('lib/catalog.tsx'); assert.match(c, /const one = \(id: number\) => index\.get\(id\) \?\? met\.get\(id\);/); assert.match(c, /const first = one\(Number\(track\.artistId\)\) \?\? NOBODY;/); assert.match(c, /track \? named\(track\) : main/); assert.match(c, /NOBODY: Artist = \{ \.\.\.FALLBACK_ARTIST, name: '' \}/);
});
