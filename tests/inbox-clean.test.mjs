import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL('../app/' + f, import.meta.url), 'utf8');

test('the shadow of a floating face is a thing of its own, under the green dot', () => {
  const sea = read('src/components/InboxSea.tsx');
  assert.match(sea, /<View pointerEvents="none" style=\{\{[^\n]*boxShadow/); assert.doesNotMatch(sea, /<Press[^\n]*boxShadow: colors\.dark \? '0px 10px 18px/);
});
test('a ring at rest is a smooth picture, one for each thickness', () => {
  const face = read('src/components/FaceFrame.tsx'); const files = [...face.matchAll(/assets\/rings\/([a-z]+-\d+\.webp)/g)].map((m) => m[1]);
  assert.equal(files.length, 14); files.forEach((f) => assert.ok(existsSync(new URL('../app/assets/rings/' + f, import.meta.url)), f));
});
test('nothing white behind a picture, and its edge shows on a page of the same colour', () => {
  const ui = read('src/components/ui.tsx'); assert.match(ui, /src \? colors\.raised : colors\.accent/); assert.match(ui, /borderColor: colors\.dark \? 'rgba\(255,255,255,0\.13\)'/);
});
test('a song in the list of chats is said in words, not in a black note on black', () => assert.doesNotMatch(read('src/app/messages.tsx'), /'🎵'/));
