// What rises in search: named after your city when there's enough from it, with how many waves and a picture; everyone's otherwise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { handleAppApi } from '../src/worker/app-api.js';

test('trending says how many waves each hashtag has and shows one of them', async () => {
  const s = setup(); await s.person(7, { name: 'a', username: 'a' });
  for (const [id, tags] of [[1, ['sea', 'night']], [2, ['sea']]]) { s.wave(id, 7, { tags, poster_path: `waves/7/${id}.jpg` }); }
  for (const w of s.db.rows('app_waves')) { w.explore = true; w.created_at = new Date().toISOString(); }
  const url = new URL('https://app.lukahere.com/api/app/w/trending');
  const r = await (await handleAppApi(new Request(url), s.env, url, { waitUntil() {} })).json();
  const sea = r.words.find((w) => w.tag === 'sea');
  assert.equal(sea.count, 2); assert.match(sea.cover, /waves\/7\/\d\.jpg/);
  assert.equal(r.words.find((w) => w.tag === 'night').count, 1); assert.equal(r.city, undefined);
});
