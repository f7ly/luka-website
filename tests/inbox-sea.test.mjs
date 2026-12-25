// The Inbox's picture: what the phone draws is the same code as the browser's, everyone sees the same one on the same day in
// Riyadh, and people's faces ride the same waves as the drawing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { pageOf } from '../app/scripts/sea-page.mjs';

const read = (p) => readFileSync(new URL('../app/' + p, import.meta.url), 'utf8');
const waves = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(read('src/lib/seaWaves.ts'))));

test('the page inside the app is made from the drawing as it is now', () => {
  assert.equal(read('src/lib/seaPage.ts'), pageOf(read('src/lib/seaDraw.js')), 'run: node app/scripts/sea-page.mjs');
});
test('one look a day, changing at midnight in Riyadh', () => {
  const night = Date.UTC(2026, 11, 25, 20, 59, 59), after = Date.UTC(2026, 11, 25, 21, 0, 1); // 23:59:59 and 00:00:01 there
  assert.notEqual(waves.lookOf(night), waves.lookOf(after));
  assert.equal(waves.lookOf(after), waves.lookOf(after + 23 * 36e5));
  assert.equal(waves.lookOf(night), waves.lookOf(night + 24 * 36e5 + 2000 + 22 * 36e5));
  assert.equal(waves.untilNext(night), 1000);
});
test('the loop of ten seconds closes without a jump', () => {
  for (const look of ['sea', 'silk']) for (const x of [51, 148, 245, 342]) {
    const a = waves.faceAt(look, x, 2, 0), b = waves.faceAt(look, x, 2, 1);
    assert.ok(Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.turn - b.turn) < 1e-6);
  }
  const a = waves.noteAt(1, 0), b = waves.noteAt(1, 1); assert.ok(Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.scale - b.scale) < 1e-6);
});
test('faces stay near their place, never thrown about', () => {
  for (const look of ['sea', 'silk']) for (let t = 0; t < 1; t += 0.01) for (const x of [51, 148, 245, 342]) {
    const f = waves.faceAt(look, x, 1, t); assert.ok(Math.abs(f.y) <= 15.1 && Math.abs(f.turn) < 20);
  }
});
test('the picture stops when nobody is looking at it', () => {
  const page = read('src/app/messages.tsx'), sea = read('src/components/InboxSea.tsx');
  assert.match(page, /playing=\{here && !away\}/); assert.match(page, /const here = focused && awake && place === 'inbox'/);
  assert.match(sea, /tick\.setActive\(go\)/); assert.match(sea, /calm \|\| !begun \? null/);
});
