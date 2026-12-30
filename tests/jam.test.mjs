import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read = (p) => readFileSync(new URL('../app/src/lib/' + p, import.meta.url), 'utf8');
const { afterTold } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(read('jamNow.ts'))));

test('a Jam you ended doesn’t come back with a late answer, and one ended elsewhere goes', () => {
  const jam = { code: 'AAAAAA', ended: false, position: 1 }; const now = { ...jam, position: 5 };
  assert.equal(afterTold(jam, now), now); assert.equal(afterTold(null, now), null); assert.equal(afterTold(jam, { ...now, ended: true }), null);
  const next = { code: 'BBBBBB', ended: false }; assert.equal(afterTold(next, now), next);
  assert.match(read('jam.tsx'), /method: 'PUT', body: state\(\) \}\)\.then\(\(r\) => setJam\(\(on\) => afterTold\(on, r\.jam\)\)\)/);
});
