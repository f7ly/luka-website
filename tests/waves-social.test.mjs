// Following private accounts, reposts, collections, feed preferences and the rest of Waves' social side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });

run('a private account is asked first: request, accept, then its waves open', async (s) => {
  const owner = await s.person(10); const fan = await s.person(11);
  s.wave(1, 10);
  s.db.seed('app_wave_settings', [{ account_id: 10, private: true }]);
  assert.equal((await s.call('PUT', '/api/app/people/10/follow', { token: fan })).data.requested, true);
  assert.equal(s.db.rows('app_people_follows').length, 0, 'not following yet');
  let p = (await s.call('GET', '/api/app/w/profile/person/10', { token: fan })).data;
  assert.equal(p.requested, true); assert.equal(p.locked, true); assert.equal(p.waves.length, 0);
  const list = await s.call('GET', '/api/app/w/follow-requests', { token: owner });
  assert.deepEqual(list.data.people.map((x) => x.id), [11]);
  assert.equal((await s.call('GET', '/api/app/w/badge', { token: owner })).data.requests, 1);
  await s.call('POST', '/api/app/w/follow-requests/11', { token: owner });
  p = (await s.call('GET', '/api/app/w/profile/person/10', { token: fan })).data;
  assert.equal(p.author.following, true); assert.equal(p.waves.length, 1);
  assert.equal(s.db.rows('app_follow_requests').length, 0);
});

run('nobody can accept a request that was never made, or one for someone else', async (s) => {
  const owner = await s.person(10); await s.person(11); const other = await s.person(12);
  s.db.seed('app_follow_requests', [{ requester_id: 11, owner_id: 10 }]);
  await s.call('POST', '/api/app/w/follow-requests/11', { token: other });
  await s.call('POST', '/api/app/w/follow-requests/12', { token: owner });
  assert.equal(s.db.rows('app_people_follows').length, 0);
  assert.equal(s.db.rows('app_follow_requests').length, 1);
});

run('taking a request back, declining it, and going public again', async (s) => {
  const owner = await s.person(10); const a = await s.person(11); const b = await s.person(12); const c = await s.person(13);
  s.db.seed('app_wave_settings', [{ account_id: 10, private: true }]);
  for (const t of [a, b, c]) await s.call('PUT', '/api/app/people/10/follow', { token: t });
  await s.call('DELETE', '/api/app/people/10/follow', { token: a });
  await s.call('DELETE', '/api/app/w/follow-requests/12', { token: owner });
  assert.deepEqual(s.db.rows('app_follow_requests').map((r) => Number(r.requester_id)), [13]);
  await s.call('PATCH', '/api/app/w/settings', { token: owner, body: { private: false } });
  assert.deepEqual(s.db.rows('app_people_follows').map((r) => Number(r.follower_id)), [13]);
  assert.equal(s.db.rows('app_follow_requests').length, 0);
});

run('a private artist page asks too, and the artist hears about new followers', async (s) => {
  await s.person(10); const fan = await s.person(11);
  s.db.seed('app_artists', [{ id: 9, account_id: 10, name: 'Star', username: 'star', listener_page: 0, published: 1 }]);
  await s.call('PUT', '/api/app/follows/9', { token: fan });
  assert.equal(s.db.rows('app_follows').length, 1);
  assert.equal(s.db.rows('app_alerts').filter((x) => x.listener_id === 10).length, 1);
  await s.call('DELETE', '/api/app/follows/9', { token: fan });
  s.db.seed('app_wave_settings', [{ account_id: 10, private: true }]);
  assert.equal((await s.call('PUT', '/api/app/follows/9', { token: fan })).data.requested, true);
  assert.equal(s.db.rows('app_follows').length, 0);
});

run('friends feed: only people who follow each other', async (s) => {
  const me = await s.person(10); await s.person(11); await s.person(12);
  s.wave(1, 11); s.wave(2, 12);
  s.db.seed('app_people_follows', [{ follower_id: 10, followee_id: 11 }, { follower_id: 11, followee_id: 10 }, { follower_id: 10, followee_id: 12 }]);
  s.db.rpcs.set('app_friend_ids', () => [{ id: 11 }]);
  assert.deepEqual((await s.call('GET', '/api/app/w/feed?tab=friends', { token: me })).data.waves.map((w) => w.id), [1]);
  assert.deepEqual((await s.call('GET', '/api/app/w/feed?tab=following', { token: me })).data.waves.map((w) => w.id).sort(), [1, 2]);
});

run('following reads past waves you may not see, instead of stopping', async (s) => {
  const me = await s.person(10); await s.person(11);
  s.db.seed('app_people_follows', [{ follower_id: 10, followee_id: 11 }]);
  const at = (n) => new Date(Date.now() - n * 60000).toISOString();
  for (let i = 1; i <= 20; i++) s.wave(i, 11, { visibility: 'me', created_at: at(i) });
  s.wave(30, 11, { created_at: at(100) });
  assert.deepEqual((await s.call('GET', '/api/app/w/feed?tab=following', { token: me })).data.waves.map((w) => w.id), [30]);
});

run('a repost shows who did it to their followers, and tells the maker once', async (s) => {
  await s.person(10); const friend = await s.person(11); const me = await s.person(12);
  s.wave(1, 10);
  s.db.seed('app_people_follows', [{ follower_id: 12, followee_id: 11 }]);
  for (let i = 0; i < 2; i++) { await s.call('POST', '/api/app/w/waves/1/repost', { token: friend }); if (!i) await s.call('DELETE', '/api/app/w/waves/1/repost', { token: friend }); }
  const w = (await s.call('GET', '/api/app/w/feed?tab=foryou', { token: me })).data.waves[0];
  assert.equal(w.repostedBy[0].id, 11);
  assert.equal(s.db.rows('app_alerts').filter((x) => x.listener_id === 10).length, 1);
});

run('words you asked not to see stay out of For You', async (s) => {
  const me = await s.person(10); await s.person(11);
  s.wave(1, 11, { caption: 'big Spoiler here' }); s.wave(2, 11, { caption: 'fine' });
  await s.call('PATCH', '/api/app/w/settings', { token: me, body: { feed_words: ['spoiler'] } });
  assert.deepEqual((await s.call('GET', '/api/app/w/feed?tab=foryou', { token: me })).data.waves.map((w) => w.id), [2]);
});

run('collections: made, filled, private to you, and emptied when the wave is unsaved', async (s) => {
  const me = await s.person(10); const other = await s.person(11);
  s.wave(1, 11);
  const c = (await s.call('POST', '/api/app/w/collections', { token: me, body: { name: 'Cars', waves: [1] } })).data.collection;
  assert.equal(s.db.rows('app_wave_saves').length, 1, 'in a collection means saved');
  assert.equal((await s.call('GET', '/api/app/w/collections?wave=1', { token: me })).data.collections[0].has, true);
  assert.equal((await s.call('GET', '/api/app/w/collections/' + c.id, { token: other })).status, 404);
  assert.equal((await s.call('DELETE', '/api/app/w/collections/' + c.id, { token: other })).status, 404);
  await s.call('PATCH', '/api/app/w/collections/' + c.id, { token: me, body: { public: true } });
  assert.equal((await s.call('GET', '/api/app/w/collections/' + c.id, { token: other })).data.waves.length, 1);
  assert.equal((await s.call('PATCH', '/api/app/w/collections/' + c.id, { token: other, body: { name: 'mine' } })).status, 403);
  await s.call('DELETE', '/api/app/w/waves/1/save', { token: me });
  assert.equal(s.db.rows('app_wave_collection_items').length, 0);
});

run('someone else’s numbers stay closed', async (s) => {
  const owner = await s.person(10); const other = await s.person(11);
  s.wave(1, 10);
  assert.equal((await s.call('GET', '/api/app/w/waves/1/insights', { token: other })).status, 403);
  assert.equal((await s.call('GET', '/api/app/w/waves/1/insights', { token: owner })).status, 200);
});

run('answering a comment with a wave: only comments on your own waves', async (s) => {
  const owner = await s.person(10); const fan = await s.person(11);
  s.wave(1, 10); s.wave(2, 11);
  s.db.seed('app_wave_comments', [{ id: 5, wave_id: 1, account_id: 11, body: 'show us more' }, { id: 6, wave_id: 2, account_id: 11, body: 'x' }]);
  const post = (token, id, replyTo) => s.call('POST', '/api/app/w/waves', { token, body: { video: `waves/${id}/abc.mp4`, duration: 5, replyTo } });
  const good = await post(owner, 10, 5);
  assert.equal(good.data.wave.replyTo.text, 'show us more');
  await s.passGate();
  assert.equal(s.db.rows('app_alerts').filter((x) => x.listener_id === 11).length, 1);
  assert.equal((await post(owner, 10, 6)).data.wave.replyTo, null);
  void fan;
});

run('removing a follower, and suggestions leave out people you follow or blocked', async (s) => {
  const me = await s.person(10); await s.person(11); await s.person(12); await s.person(13);
  s.db.seed('app_people_follows', [{ follower_id: 11, followee_id: 10 }, { follower_id: 12, followee_id: 10 }, { follower_id: 13, followee_id: 10 }, { follower_id: 10, followee_id: 12 }]);
  s.db.seed('app_message_blocks', [{ blocker_id: 13, blocked_id: 10 }]);
  assert.deepEqual((await s.call('GET', '/api/app/w/suggested', { token: me })).data.people.map((p) => p.id), [11]);
  await s.call('DELETE', '/api/app/w/followers/11', { token: me });
  assert.ok(!s.db.rows('app_people_follows').some((r) => r.follower_id === 11));
});

run('activity: comment likes and reposts are there, and looking clears the dot', async (s) => {
  const me = await s.person(10); const fan = await s.person(11);
  s.wave(1, 10); s.db.seed('app_wave_comments', [{ id: 5, wave_id: 1, account_id: 10, body: 'hi' }]);
  await s.call('POST', '/api/app/w/comments/5/like', { token: fan });
  await s.call('POST', '/api/app/w/waves/1/repost', { token: fan });
  assert.deepEqual((await s.call('GET', '/api/app/w/activity', { token: me })).data.items.map((x) => x.kind).sort(), ['commentLike', 'repost']);
  assert.equal((await s.call('GET', '/api/app/w/badge', { token: me })).data.activity, 2);
  await new Promise((r) => setTimeout(r, 5));
  await s.call('POST', '/api/app/w/activity/seen', { token: me });
  assert.equal((await s.call('GET', '/api/app/w/badge', { token: me })).data.activity, 0);
});

run('For You versions: a watch is kept with its version, and the best one is picked only with enough watches', async (s) => {
  const { chooseFeed } = await import('../src/worker/app-waves.js');
  const { createSupabaseDb } = await import('../src/worker/supabase-db.js').then((m) => ({ createSupabaseDb: m.createSupabaseDb || m.supabaseDb || Object.values(m)[0] }));
  const me = await s.person(10); await s.person(11); s.wave(1, 11);
  const v = (await s.call('GET', '/api/app/w/feed?tab=foryou', { token: me })).data.version;
  assert.match(v, /^v[123]$/);
  await s.call('POST', '/api/app/w/waves/1/view', { token: me, body: { seconds: 5, done: true, feed: v } });
  assert.equal(s.db.rows('app_wave_views')[0].algo, v);
  const row = (algo, views, watched) => ({ algo, views, watched, finished: 0.3 });
  const db = createSupabaseDb(s.env);
  s.db.rpcs.set('app_wave_algo_stats', () => [row('v1', 900, 0.4), row('v2', 20, 0.9), row('v3', 900, 0.5)]);
  assert.equal(await chooseFeed(db), null);
  s.db.rpcs.set('app_wave_algo_stats', () => [row('v1', 900, 0.4), row('v2', 900, 0.9), row('v3', 900, 0.5)]);
  assert.equal(await chooseFeed(db), 'v2');
});

run('search filters: the order and how long ago', async (s) => {
  const me = await s.person(10); await s.person(11);
  const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
  s.wave(1, 11, { caption: 'jeddah night', views: 900, likes: 1, created_at: ago(20) });
  s.wave(2, 11, { caption: 'jeddah sea', views: 10, likes: 50, created_at: ago(3) });
  s.wave(3, 11, { caption: 'jeddah cars', views: 100, likes: 5, created_at: ago(0.2) });
  const ids = async (extra) => (await s.call('GET', '/api/app/w/search?q=jeddah' + extra, { token: me })).data.waves.map((w) => w.id);
  assert.deepEqual(await ids(''), [1, 3, 2]);
  assert.deepEqual(await ids('&sort=likes'), [2, 3, 1]);
  assert.deepEqual(await ids('&sort=new'), [3, 2, 1]);
  assert.deepEqual(await ids('&days=7&sort=new'), [3, 2]);
  assert.deepEqual(await ids('&days=1'), [3]);
});

run('mixes: one for each artist you play, yours through it, close artists in it, nothing twice', async (s) => {
  const me = await s.person(10); await s.person(11);
  s.db.seed('app_artists', [1, 2].map((id) => ({ id, name: 'a' + id, published: 1 })));
  s.db.seed('app_tracks', Array.from({ length: 60 }, (_, i) => ({ id: i + 1, artist_id: i < 30 ? 1 : 2, published: 1, private: 0, media_url: 'x', title: 't' + i })));
  s.db.seed('app_listener_plays', [{ listener_id: 10, track_id: 3, artist_id: 1, plays: 9, last_at: new Date().toISOString() }, { listener_id: 10, track_id: 4, artist_id: 1, plays: 2, last_at: new Date().toISOString() }]);
  s.db.seed('app_follows', [{ listener_id: 11, artist_id: 1 }, { listener_id: 11, artist_id: 2 }]);
  const r = (await s.call('GET', '/api/app/for-you', { token: me })).data;
  assert.equal(r.mixes.length, 1);
  const m = r.mixes[0];
  assert.equal(m.artist_id, 1); assert.deepEqual(m.close, [2]); assert.equal(m.tracks[0], 3); assert.equal(m.tracks.length, 50);
  assert.equal(new Set(m.tracks).size, 50); assert.ok(m.tracks.some((x) => x > 30) && m.tracks.includes(4));
});
