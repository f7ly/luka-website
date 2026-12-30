// A story's song opens its page over the story, which waits; a page opened from there that would be under the story takes
// the story away and leaves the sound's page behind it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newPhone, openApp } from './app-lib.mjs';

test('what stands behind a page opened from a story’s song', async () => {
  const { instead } = await (await openApp(newPhone())).lib('instead');
  const state = (...names) => ({ key: 's', index: names.length - 1, routes: names.map((name, i) => ({ key: 'k' + i, name })) });
  assert.equal(instead(state('(tabs)', 'story'), { id: '5' }), null); assert.equal(instead(state('(tabs)', 'story', 'player'), { id: '5' }), null, 'the player comes over it');
  assert.equal(instead(state('(tabs)', 'sound', 'wave'), { id: '5' }), null); assert.equal(instead(undefined, {}), null);
  const next = instead(state('(tabs)', 'chat', 'story', 'wave'), { id: '5' });
  assert.deepEqual(next.routes.map((r) => r.name), ['(tabs)', 'chat', 'sound', 'wave']); assert.deepEqual(next.routes[2], { name: 'sound', params: { id: '5' } });
  assert.deepEqual([next.index, next.key, next.routes[3].key], [3, 's', 'k3']);
});
test('the story keeps still under its song’s page', () => {
  const story = readFileSync(new URL('../app/src/app/story.tsx', import.meta.url), 'utf8');
  assert.match(story, /const paused = .*Boolean\(songPage\)/); assert.doesNotMatch(story, /\/track\/\[id\]/);
});
