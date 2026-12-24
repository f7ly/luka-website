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
    const w = (await s.call('GET', '/api/app/w/profile/artist/5', { token: a })).data.stats; assert.deepEqual(w, { following: 3, followers: 2, likes: 9, posts: 0 });
    assert.deepEqual(asked[0], { p_account: 1, p_artist: 5 });
    const m = (await s.call('GET', '/api/app/people/2', { token: a })).data.person; assert.deepEqual([m.followers, m.following], [2, 3]);
    assert.equal((await s.call('PUT', '/api/app/follows/5', { token: a })).status, 200); assert.equal(s.db.rows('app_follows').length, 0);
  } finally { s.done(); }
});
test('the number of posts on a profile: what whoever is looking finds there, and a locked page still says how many', async () => {
  const s = setup();
  try {
    const a = await s.person(1); const b = await s.person(2);
    const wave = (id, more = {}) => ({ id, kind: 'video', account_id: 1, artist_id: null, video_path: `waves/1/${id}.mp4`, poster_path: '', status: 'live', visibility: 'everyone', explore: true, people: [], likes: 4, created_at: new Date(Date.now() - id * 1000).toISOString(), ...more });
    s.db.seed('app_waves', [wave(1), wave(2), wave(3, { visibility: 'me' }), wave(4, { status: 'review' }), wave(5, { visibility: 'friends' })]);
    const posts = async (token) => (await s.call('GET', '/api/app/w/profile/person/1', { token })).data.stats.posts;
    assert.equal(await posts(b), 2, 'not the closed ones'); assert.equal(await posts(a), 3, 'yours: all but the private');
    s.db.seed('app_wave_settings', [{ account_id: 1, private: true }]);
    assert.equal(await posts(b), 2);
  } finally { s.done(); }
});
