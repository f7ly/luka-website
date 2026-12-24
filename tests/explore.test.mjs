// Who sees a wave is kept everywhere: one that isn't for everyone is never on the open pages, not even for its maker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
test('Only me, Close friends, followers and private accounts stay off the open pages', async () => {
  const s = setup();
  try {
    const maker = await s.person(1); const fan = await s.person(2); const other = await s.person(3); await s.person(4);
    const say = (id, by, visibility) => s.wave(id, by, { visibility, caption: 'sea #sea', tags: ['sea'], track_id: 9 });
    say(1, 1, 'everyone'); say(2, 1, 'me'); say(3, 1, 'friends'); say(4, 1, 'followers'); say(5, 4, 'everyone');
    s.db.seed('app_wave_settings', [{ account_id: 4, private: true }]);
    s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }, { follower_id: 1, followee_id: 2 }, { follower_id: 2, followee_id: 4 }]); s.db.seed('app_close_friends', [{ owner_id: 1, friend_id: 2 }]);
    s.db.rpcs.set('app_friend_ids', (x) => (x.p_me === 2 ? [{ id: 1 }] : x.p_me === 1 ? [{ id: 2 }] : []));
    const ids = async (token, path) => { const r = await s.call('GET', '/api/app/w/' + path, { token }); assert.equal(r.status, 200, path); return (r.data.waves || r.data.top).map((w) => Number(w.id)).sort(); };
    for (const token of [maker, fan, other]) for (const path of ['feed', 'feed?tab=community', 'explore', 'tag/sea', 'search?q=sea', 'discover', 'sound/9']) assert.deepEqual(await ids(token, path), [1], path);
    // Where they do belong.
    assert.deepEqual(await ids(fan, 'feed?tab=friends'), [1, 3, 4]); assert.deepEqual(await ids(fan, 'feed?tab=following'), [1, 3, 4, 5]); assert.deepEqual(await ids(other, 'feed?tab=friends'), []);
    assert.deepEqual(await ids(maker, 'feed?tab=friends'), []); // your own are never among your friends'
    // Made private, it's off the open pages from then on.
    await s.call('PATCH', '/api/app/w/settings', { token: maker, body: { private: true } }); assert.deepEqual(await ids(other, 'explore'), []);
  } finally { s.done(); }
});
