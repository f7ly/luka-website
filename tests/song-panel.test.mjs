// The panel of a wave's song: a moment of the song, in the clip it plays over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clipMoment } from '../app/src/lib/clipMoment.ts';

test('a moment of the song is found in the clip, and is nowhere outside its part', () => {
  const o = { soundStart: 30, from: 2, speed: 1, length: 10 };
  assert.equal(clipMoment(30, o), 2); assert.equal(clipMoment(34, o), 6);
  assert.equal(clipMoment(29, o), null); assert.equal(clipMoment(40, o), null);
  assert.equal(clipMoment(32, { ...o, speed: 2 }), 6);
});
