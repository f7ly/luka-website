// A paused video never gets iOS's "copy the text" button over it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
test('every video in the app turns the text button off', () => {
  const at = new URL('../app/src/', import.meta.url);
  const bad = readdirSync(at, { recursive: true }).filter((f) => /\.tsx$/.test(f)).filter((f) => (readFileSync(new URL(String(f).replaceAll('\\', '/').split('/').map(encodeURIComponent).join('/'), at), 'utf8').match(/<VideoView\b(?! allowsVideoFrameAnalysis=\{false\})/g) || []).length);
  assert.deepEqual(bad, []);
});
