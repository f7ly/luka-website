// A song's video follows the song: moved only when it's really off, and never past its own end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const code = stripTypeScriptTypes(readFileSync(new URL('../app/src/lib/clipTime.ts', import.meta.url), 'utf8'));
const { moveTo, nowAt, paceFor } = await import('data:text/javascript,' + encodeURIComponent(code).replaceAll("'", '%27'));

test('the song is where it was plus the time since, and stands still when paused', () => {
  assert.equal(nowAt(10, 1000, true, 1500), 10.5); assert.equal(nowAt(10, 1000, false, 9000), 10); assert.equal(nowAt(10, 1000, true, 60000), 12);
});
test('close enough is left alone, a skip is followed, and the end is never passed', () => {
  assert.equal(moveTo(60, 60.2, 262, true), null); assert.equal(moveTo(120, 60, 262, true), 120); assert.equal(moveTo(60.15, 60, 262, false), 60.15);
  assert.equal(moveTo(300, 200, 262, true), 261.9); assert.equal(moveTo(5, 0, 0, true), null);
});
test('a little off is caught up without a jump', () => {
  assert.equal(paceFor(60, 59.8, 1), 1.05); assert.equal(paceFor(60, 60.2, 1), 0.95);
  // Left at its own pace while it's close; once catching up, until it's really there.
  assert.equal(paceFor(60, 59.9, 1), 1); assert.equal(paceFor(60, 59.9, 1.05), 1.05); assert.equal(paceFor(60, 59.98, 1.05), 1);
});
test('the cover is not drawn under the video, only when it cannot be played', () => {
  const view = readFileSync(new URL('../app/src/components/SongVideo.tsx', import.meta.url), 'utf8');
  assert.equal(view.split('<WholeCover').length, 2); assert.ok(view.includes('if (broken) return <WholeCover'));
});
test('the dashboard changes the video only when it was asked to', () => {
  const worker = readFileSync(new URL('../src/worker/app-api.js', import.meta.url), 'utf8');
  assert.ok(worker.includes("...(data.canvas_url === undefined ? {} : { canvas_url: safeLink(data.canvas_url) })"));
});
