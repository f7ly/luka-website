// Following, Followers and Friends: one question, the server's own numbers, more of one and a search in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
test('follow lists come together with their numbers', async () => {
  const s = setup();
  try {
    const a = await s.person(1); const asked = [];
    s.db.rpcs.set('app_follow_list', (x) => { asked.push(x); return x.p_account === 9 ? null : { counts: { following: 2, followers: 90, friends: 1 }, hidden: { following: false, followers: false }, found: { following: 2, followers: 90 }, lists: { followers: [{ id: 3, artistId: 7, name: 'Nora', avatar: '/media/x.jpg' }, { id: 4, artistId: null, name: 'Omar', avatar: '' }] } }; });
    const all = await s.call('GET', '/api/app/people/1/follows', { token: a });
    assert.deepEqual([all.status, all.data.counts.followers, all.data.lists.following, all.data.more], [200, 90, [], { following: true, followers: true, friends: false }]);
    assert.match(all.data.lists.followers[0].avatar, /^https?:.*x\.jpg$/); assert.equal(all.data.lists.followers[0].artistId, 7); assert.ok(!('artistId' in all.data.lists.followers[1]));
    const some = (await s.call('GET', '/api/app/people/1/follows?kind=followers&skip=88&q=@no', { token: a })).data;
    assert.deepEqual([Object.keys(some.lists), some.more], [['followers'], { followers: false }]); assert.deepEqual(asked[1], { p_account: 1, p_me: 1, p_kind: 'followers', p_q: 'no', p_skip: 88, p_limit: 40 });
    assert.equal((await s.call('GET', '/api/app/people/9/follows', { token: a })).status, 404);
  } finally { s.done(); }
});
test('an order is for your own lists; several follow requests are answered at once, only yours', async () => {
  const s = setup();
  try {
    const a = await s.person(1); await s.person(2); await s.person(3); await s.person(4); const asked = [];
    s.db.rpcs.set('app_follow_list', (x) => { asked.push(x.p_sort); return { counts: { following: 60, followers: 0, friends: 0 }, hidden: { following: false, followers: false }, found: { following: 60 }, lists: {} }; });
    assert.equal((await s.call('GET', '/api/app/people/1/follows?kind=following&sort=least', { token: a })).data.found.following, 60);
    await s.call('GET', '/api/app/people/2/follows?kind=following&sort=least', { token: a }); await s.call('GET', '/api/app/people/1/follows?sort=drop', { token: a });
    assert.deepEqual(asked, ['least', undefined, undefined]);
    s.db.seed('app_follow_requests', [{ requester_id: 2, owner_id: 1, artist_id: null }, { requester_id: 3, owner_id: 1, artist_id: null }, { requester_id: 4, owner_id: 2, artist_id: null }]);
    const say = (ids, accept) => s.call('POST', '/api/app/w/follow-requests', { token: a, body: { ids, accept } });
    assert.deepEqual((await say([2, 4], true)).data.done, [2]);
    assert.deepEqual(s.db.rows('app_people_follows').map((f) => [Number(f.follower_id), Number(f.followee_id)]), [[2, 1]]);
    assert.deepEqual((await say([3, 'x'], false)).data.done, [3]); assert.equal(s.db.rows('app_people_follows').length, 1);
    assert.deepEqual(s.db.rows('app_follow_requests').map((r) => Number(r.requester_id)), [4]);
  } finally { s.done(); }
});
test('your own friends come with who is here, and people with new waves are counted and picked out', async () => {
  const s = setup();
  try {
    const a = await s.person(1); await s.person(2); await s.person(3); const asked = [];
    s.db.rpcs.set('app_follow_list', (x) => { asked.push(x.p_sort); return { counts: { following: 2, followers: 2, friends: 2 }, hidden: {}, found: { friends: 2 }, fresh: 1, lists: { friends: [{ id: 2, name: 'B', username: 'b' }, { id: 3, name: 'C', username: 'c' }] } }; });
    s.db.seed('app_messages', [{ id: 1, from_id: 2, to_id: 1, body: 'hi' }, { id: 2, from_id: 3, to_id: 1, body: 'hi' }]);
    s.db.seed('app_presence', [{ account_id: 2, seen_at: new Date().toISOString() }, { account_id: 3, seen_at: new Date().toISOString() }]);
    s.db.seed('app_wave_settings', [{ account_id: 3, show_active: false }]);
    const mine = (await s.call('GET', '/api/app/people/1/follows?sort=fresh', { token: a })).data;
    assert.equal(mine.fresh, 1); assert.deepEqual(asked, ['fresh']);
    assert.equal(mine.lists.friends[0].active?.now, true); assert.equal(mine.lists.friends[1].active, undefined);
    const theirs = (await s.call('GET', '/api/app/people/2/follows', { token: a })).data;
    assert.equal(theirs.lists.friends[0].active, undefined);
  } finally { s.done(); }
});
