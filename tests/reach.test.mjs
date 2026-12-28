// Who may reach whom, and what is told to whom, in the corners: gifts, posts, polls, presaves, groups, LuKa Studio's roles.
import test from 'node:test'; import assert from 'node:assert/strict'; import { setup } from './helpers.mjs';

const ago = (m) => new Date(Date.now() - m * 60e3).toISOString(); const ahead = (m) => ago(-m);
const song = (id, artist, more = {}) => ({ id, artist_id: artist, title: 'song ' + id, kind: 'frequency', published: 1, private: 0, media_url: '/media/audio/' + id + '.m4a', artwork_url: '', created_at: ago(id), publish_at: null, early_until: null, ...more });
const page = (id, account, more = {}) => ({ id, name: 'A' + id, published: 1, account_id: account, listener_page: 0, ...more });
const post = (id, artist, more = {}) => ({ id, artist_id: artist, body: 'post ' + id, image_url: '', track_id: null, created_at: ago(id), poll: { options: ['a', 'b'] }, ...more });
const told = (s, id) => s.db.rows('app_alerts').filter((a) => Number(a.listener_id) === id).length;

test('a gift goes only to someone who takes messages from you', async () => {
  const s = setup(); const t = await s.person(7); await s.person(8); await s.person(9);
  s.db.seed('app_artists', [page(3, 20)]); s.db.seed('app_tracks', [song(1, 3)]);
  s.db.seed('app_wave_settings', [{ account_id: 8, messages: 'none' }, { account_id: 9, messages: 'followers' }]);
  const give = (to_id) => s.call('POST', '/api/app/gifts', { token: t, body: { item_id: 1, to_id, note: 'hey' } });
  assert.equal((await give(8)).status, 403); assert.equal((await give(9)).status, 403);
  assert.equal(s.db.rows('app_gifts').length, 0); assert.equal(told(s, 8) + told(s, 9), 0);
  s.db.seed('app_people_follows', [{ follower_id: 9, followee_id: 7, created_at: ago(9) }]);
  assert.equal((await give(9)).status, 200); assert.equal(told(s, 9), 1);
});

test('a gift from someone you limited comes in quietly', async () => {
  const s = setup(); const t = await s.person(7); await s.person(8);
  s.db.seed('app_artists', [page(3, 20)]); s.db.seed('app_tracks', [song(1, 3)]); s.db.seed('app_restricts', [{ account_id: 8, other_id: 7 }]);
  assert.equal((await s.call('POST', '/api/app/gifts', { token: t, body: { item_id: 1, to_id: 8, note: 'hey' } })).status, 200);
  assert.equal(told(s, 8), 0);
});

test('Home’s posts leave out artists who are gone, banned, or across a block', async () => {
  const s = setup(); const t = await s.person(7); await s.person(20); await s.person(21, { locked: 'ban' }); await s.person(22); await s.person(23);
  s.db.seed('app_artists', [page(1, 20), page(2, 21), page(3, 22, { published: 0 }), page(4, 23)]); s.db.seed('app_posts', [1, 2, 3, 4].map((n) => post(n, n)));
  s.db.seed('app_follows', [1, 2, 3, 4].map((artist_id) => ({ listener_id: 7, artist_id, created_at: ago(9) }))); s.db.seed('app_message_blocks', [{ blocker_id: 23, blocked_id: 7 }]);
  assert.deepEqual((await s.call('GET', '/api/app/posts/feed', { token: t })).data.posts.map((p) => p.id), [1]);
  assert.equal((await s.call('GET', '/api/app/posts?artist=1', { token: t })).data.posts.length, 1);
  assert.equal((await s.call('GET', '/api/app/posts?artist=4', { token: t })).data.posts.length, 0);
  assert.equal((await s.call('GET', '/api/app/x/artist/4', { token: t })).status, 404);
});

test('a poll is answered, and its count seen, only where its post is', async () => {
  const s = setup(); const t = await s.person(7); await s.person(20); await s.person(22);
  s.db.seed('app_artists', [page(1, 20), page(3, 22, { published: 0 })]); s.db.seed('app_posts', [post(1, 1), post(3, 3)]);
  assert.equal((await s.call('POST', '/api/app/x/polls/1', { token: t, body: { choice: 1 } })).status, 200);
  for (const id of [3, 99]) { assert.equal((await s.call('GET', '/api/app/x/polls/' + id, { token: t })).status, 404); assert.equal((await s.call('POST', '/api/app/x/polls/' + id, { token: t, body: { choice: 0 } })).status, 404); }
  s.db.seed('app_message_blocks', [{ blocker_id: 20, blocked_id: 7 }]);
  assert.equal((await s.call('POST', '/api/app/x/polls/1', { token: t, body: { choice: 0 } })).status, 404);
  assert.deepEqual(s.db.rows('app_poll_votes').map((v) => [v.post_id, v.choice]), [[1, 1]]);
});

test('a countdown is waited for only when it’s there', async () => {
  const s = setup(); const t = await s.person(7); await s.person(20);
  s.db.seed('app_artists', [page(1, 20), page(2, 20, { published: 0 })]); s.db.seed('app_presaves', [1, 2].map((id) => ({ id, artist_id: id, title: 'x', release_at: ahead(999), announced: 0 })));
  assert.equal((await s.call('POST', '/api/app/x/presave/1', { token: t })).status, 200);
  for (const id of [2, 99]) assert.equal((await s.call('POST', '/api/app/x/presave/' + id, { token: t })).status, 404);
  assert.equal(s.db.rows('app_presave_users').length, 1);
});

test('posts and countdowns that tell every follower have an end to them in a day', async () => {
  const s = setup(); const t = await s.person(20); s.db.seed('app_artists', [page(1, 20)]);
  const many = async (path, body) => { const got = []; for (let i = 0; i < 25; i++) got.push((await s.call('POST', path, { token: t, body })).status); return got; };
  const posts = await many('/api/app/artist/studio/posts', { body: 'x' }); assert.equal(posts[0], 200); assert.equal(posts.at(-1), 429);
  const waits = await many('/api/app/x/studio/presaves', { title: 'x', release_at: ahead(9999) }); assert.equal(waits[0], 200); assert.equal(waits.at(-1), 429);
});

test('somebody’s likes, reposts and spotlight name only songs everyone can hear; your own show whole', async () => {
  const s = setup(); const t = await s.person(7); const u = await s.person(8, { spotlight: [1, 2] }); s.db.seed('app_artists', [page(3, 20)]);
  s.db.seed('app_tracks', [song(1, 3), song(2, 3, { private: 1 }), song(4, 3, { published: 0 })]);
  s.db.seed('app_likes', [1, 2, 4].map((item_id) => ({ listener_id: 8, item_id, created_at: ago(item_id) }))); s.db.seed('app_reposts', [1, 2].map((track_id) => ({ listener_id: 8, track_id, created_at: ago(1) })));
  const d = (await s.call('GET', '/api/app/s/person/8', { token: t })).data;
  assert.deepEqual([d.likes, d.reposts, d.spotlight], [[1], [1], [1]]);
  assert.equal((await s.call('GET', '/api/app/s/person/8', { token: u })).data.likes.length, 3);
});

test('a song that isn’t out yet can’t go under a wave or a story', async () => {
  const s = setup(); const t = await s.person(7); await s.person(20);
  s.db.seed('app_artists', [page(3, 20), page(4, 20, { published: 0 })]); s.db.seed('app_tracks', [song(1, 3), song(2, 3, { publish_at: ahead(999) }), song(5, 4)]);
  for (const trackId of [2, 5]) {
    assert.equal((await s.call('POST', '/api/app/w/waves', { token: t, body: { video: 'waves/7/abc.mp4', trackId } })).status, 400);
    assert.equal((await s.call('POST', '/api/app/w/stories', { token: t, body: { media: 'waves/7/abc.jpg', trackId } })).status, 400);
  }
  assert.equal((await s.call('POST', '/api/app/w/stories', { token: t, body: { media: 'waves/7/abc.jpg', trackId: 1 } })).status, 200);
});

test('a group whose owner’s account is gone is run by who has been there longest', async () => {
  const s = setup(); const t = await s.person(7); const u = await s.person(8); await s.person(9);
  s.db.seed('app_groups', [{ id: 1, name: 'g', owner_id: null, last_at: ago(1) }]);
  s.db.seed('app_group_members', [[7, 900, false], [8, 500, true], [9, 100, false]].map(([account_id, m, admin]) => ({ group_id: 1, account_id, joined_at: ago(m), read_at: ago(1), muted: false, admin })));
  assert.equal((await s.call('DELETE', '/api/app/s/groups/1/people/9', { token: t })).status, 403);
  assert.equal((await s.call('DELETE', '/api/app/s/groups/1/people/9', { token: u })).status, 200);
  assert.equal(Number(s.db.rows('app_groups')[0].owner_id), 8);
});

test('LuKa Studio: emails and waves that aren’t for everyone are for the owner and admins', async () => {
  const { handleAppAdmin } = await import('../src/worker/app-api.js');
  const s = setup(); await s.person(8);
  s.db.seed('app_waves', ['everyone', 'me', 'friends'].map((visibility, i) => ({ id: i + 1, account_id: 8, artist_id: null, status: 'live', visibility, video_path: 'v', poster_path: 'p', caption: '', created_at: ago(1) })));
  const ask = async (what, role) => { const u = new URL('https://lukahere.com/api/admin/app/' + what); return (await handleAppAdmin(new Request(u), s.env, u, role, { waitUntil() {} })).json(); };
  for (const role of ['analyst', 'editor']) {
    assert.equal((await ask('listeners', role)).listeners[0].email, '');
    assert.deepEqual((await ask('waves', role)).waves.map((w) => w.id), [1]);
  }
  assert.ok((await ask('listeners', 'owner')).listeners[0].email); assert.equal((await ask('waves', 'admin')).waves.length, 3);
});

test('a phone signed out from another one stops hearing at once', async () => {
  const s = setup(); const t = await s.person(7); s.db.seed('app_sessions', [{ token_hash: 'o'.repeat(43), listener_id: 7, expires_at: ahead(9999), created_at: ago(99) }]);
  const shut = []; s.env.LIVE = { idFromName: (n) => n, get: (n) => ({ fetch: async (u) => { if (String(u).endsWith('/shut')) shut.push(n); return new Response('ok'); } }) };
  assert.equal((await s.call('DELETE', '/api/app/w/history/account', { token: t })).status, 200);
  assert.deepEqual(shut, ['a7']);
});
