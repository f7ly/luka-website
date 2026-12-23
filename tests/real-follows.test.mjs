// Followers and following on a profile are what the database really counts; your own page can't be followed by you.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
test('profile numbers come from the real count, in Waves and in the music side; no following yourself', async () => {
  const s = setup();
  try {
    const a = await s.person(1, { name: 'LuKa' }); await s.person(2, { name: 'Omar', username: 'omar' });
    s.db.seed('app_artists', [{ id: 5, account_id: 1, name: 'LuKa', listener_page: 0, published: 1 }]);
    const asked = []; s.db.rpcs.set('app_follow_counts', (x) => { asked.push(x); return [{ followers: 2, following: 3, likes: 9 }]; });
    const w = (await s.call('GET', '/api/app/w/profile/artist/5', { token: a })).data.stats; assert.deepEqual(w, { following: 3, followers: 2, likes: 9 });
    assert.deepEqual(asked[0], { p_account: 1, p_artist: 5 });
    const m = (await s.call('GET', '/api/app/people/2', { token: a })).data.person; assert.deepEqual([m.followers, m.following], [2, 3]);
    assert.equal((await s.call('PUT', '/api/app/follows/5', { token: a })).status, 200); assert.equal(s.db.rows('app_follows').length, 0);
  } finally { s.done(); }
});
