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
