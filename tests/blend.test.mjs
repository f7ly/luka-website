// A mix for two: nothing before both agree, then songs from both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { blend } from '../src/worker/blend.js';
test('blend: shared songs first, then turns; closeness goes up with what is shared', () => {
  const s = (id, artist, v = 1) => ({ id, artist, v });
  const r = blend([s(1, 1), s(2, 1), s(3, 2)], [s(1, 1), s(9, 3), s(8, 3)]);
  assert.equal(r.tracks[0].by, 'both'); assert.deepEqual(new Set(r.tracks.map((t) => t.id)), new Set([1, 2, 3, 8, 9]));
  assert.ok(blend([s(1, 1), s(2, 1)], [s(1, 1), s(2, 1)]).match > r.match); assert.equal(blend([], [s(1, 1)]).match, 0);
});
test('blend: asked, agreed, made, left; nothing shows before the other agrees', async () => {
  const s = setup();
  try {
    const a = await s.person(1); const b = await s.person(2); const c = await s.person(3);
    s.db.seed('app_tracks', [{ id: 1, published: 1, private: 0, artist_id: 9 }, { id: 2, published: 1, private: 0, artist_id: 9 }, { id: 3, published: 1, private: 1, artist_id: 9 }]);
    s.db.seed('app_listener_plays', [{ listener_id: 1, track_id: 1, artist_id: 9, plays: 5, last_at: new Date().toISOString() }, { listener_id: 1, track_id: 3, artist_id: 9, plays: 50, last_at: new Date().toISOString() }, { listener_id: 2, track_id: 2, artist_id: 9, plays: 5, last_at: new Date().toISOString() }]);
    const get = (t, id) => s.call('GET', '/api/app/x/blend/' + id, { token: t });
    assert.equal((await get(a, 2)).data.state, 'none');
    await s.call('POST', '/api/app/x/blend/2', { token: a });
    assert.deepEqual([(await get(a, 2)).data.state, (await get(b, 1)).data.state], ['asked', 'asks']); assert.equal((await get(a, 2)).data.tracks, undefined);
    await s.call('POST', '/api/app/x/blend/2', { token: a }); assert.equal((await get(a, 2)).data.state, 'asked', 'asking twice is not agreeing');
    await s.call('POST', '/api/app/x/blend/1', { token: b });
    const mix = (await get(a, 2)).data; assert.equal(mix.state, 'on'); assert.deepEqual(new Set(mix.tracks.map((t) => t.id)), new Set([1, 2]), 'private songs stay out'); assert.deepEqual(mix.artists, [9]);
    assert.equal((await get(c, 1)).data.state, 'none');
    assert.equal((await s.call('GET', '/api/app/x/blends', { token: b })).data.blends.length, 1);
    await s.call('DELETE', '/api/app/x/blend/1', { token: b }); assert.equal((await get(a, 2)).data.state, 'none');
  } finally { s.done(); }
});
