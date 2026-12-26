// Someone who blocks you can't be found: their page, their name, Messages, comments. Yours to undo only when it's your block.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
test('blocked: nobody there for the one blocked; the blocker still sees who it was', async () => {
  const s = setup();
  try {
    const a = await s.person(1, { name: 'Sara', username: 'sara' }); const b = await s.person(2, { name: 'Omar', username: 'omar' });
    s.db.seed('app_messages', [{ id: 1, from_id: 1, to_id: 2, body: 'هلا', gone_at: null, created_at: new Date().toISOString() }, { id: 2, from_id: 2, to_id: 1, body: 'هلا فيك', gone_at: null, created_at: new Date().toISOString() }]);
    s.db.seed('app_tracks', [{ id: 9, artist_id: null, published: 1, private: 0 }]);
    s.db.seed('app_comments', [{ id: 1, track_id: 9, listener_id: 1, body: 'x', created_at: new Date().toISOString() }]);
    const get = (p, token) => s.call('GET', p, { token });
    assert.equal((await get('/api/app/w/profile/user/sara', b)).status, 200);
    await s.call('POST', '/api/app/s/messages/2/block', { token: a });
    const prof = (await get('/api/app/w/profile/person/1', b)).data; assert.equal(prof.author.gone, true); assert.equal(prof.author.name, ''); assert.equal(prof.author.username, 'sara'); assert.equal(prof.youBlocked, false);
    assert.equal((await get('/api/app/w/profile/user/sara', b)).status, 404); assert.equal((await get('/api/app/people/1', b)).status, 404); assert.equal((await get('/api/app/people/1/followers', b)).status, 404);
    assert.equal((await get('/api/app/people?q=sara', b)).data.people.length, 0);
    const inbox = (await get('/api/app/s/inbox', b)).data.threads; assert.equal(inbox.length, 1); assert.equal(inbox[0].person.gone, true); assert.equal(inbox[0].active, undefined);
    const chat = (await get('/api/app/s/messages/1', b)).data; assert.equal(chat.person.gone, true); assert.equal(chat.messages.length, 2);
    assert.equal((await get('/api/app/s/comments/9', b)).data.comments.length, 0); assert.equal((await get('/api/app/s/comments/9', a)).data.comments.length, 1);
    // The one who blocked: still knows who, and can undo it.
    const mine = (await get('/api/app/w/profile/person/2', a)).data; assert.equal(mine.author.name, 'Omar'); assert.equal(mine.youBlocked, true);
    await s.call('DELETE', '/api/app/s/messages/2/block', { token: a });
    assert.equal((await get('/api/app/w/profile/person/1', b)).data.author.name, 'Sara');
  } finally { s.done(); }
});

test('blocking ends following an artist page too, both ways, and unblocking brings nothing back', async () => {
  const s = setup();
  try {
    const a = await s.person(1, { name: 'Sara', username: 'sara' }); await s.person(2, { name: 'Omar', username: 'omar' }); await s.person(3, { name: 'Lina', username: 'lina' });
    s.db.seed('app_artists', [{ id: 7, account_id: 2, name: 'Omar', listener_page: 0, published: 1 }, { id: 8, account_id: 1, name: 'Sara', listener_page: 0, published: 1 }]);
    s.db.seed('app_follows', [{ listener_id: 1, artist_id: 7 }, { listener_id: 2, artist_id: 8 }, { listener_id: 3, artist_id: 7 }]);
    s.db.seed('app_people_follows', [{ follower_id: 1, followee_id: 2 }, { follower_id: 2, followee_id: 1 }, { follower_id: 3, followee_id: 1 }]);
    await s.call('POST', '/api/app/s/messages/2/block', { token: a }); await s.call('DELETE', '/api/app/s/messages/2/block', { token: a });
    assert.deepEqual(s.db.rows('app_follows').map((r) => [r.listener_id, r.artist_id]), [[3, 7]]);
    assert.deepEqual(s.db.rows('app_people_follows').map((r) => [r.follower_id, r.followee_id]), [[3, 1]]);
  } finally { s.done(); }
});
