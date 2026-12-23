// An artist's Waves profile and their artist page part ways: a change to one never reaches the other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
test('an artist in Waves: its own name, @username and bio; LuKa Studio changes only the artist page', async () => {
  const s = setup();
  try {
    const a = await s.person(1, { name: 'Acc' }); const b = await s.person(2, { name: 'Omar', username: 'omar' });
    s.db.seed('app_artists', [{ id: 5, account_id: 1, name: 'LuKa', username: 'luka', avatar_url: '/media/artists/5.jpg', bio: 'music', listener_page: 0, published: 1, verified: 1, owner: 0, wave_name: null, wave_username: null, wave_avatar: null, wave_bio: null }]);
    const page = () => s.db.rows('app_artists')[0];
    // The page changed in LuKa Studio first: Waves keeps what it showed.
    assert.equal((await s.call('PATCH', '/api/app/artist/studio', { token: a, body: { username: 'lukamusic', bio: 'new songs' } })).status, 200);
    assert.deepEqual([page().username, page().bio, page().wave_username, page().wave_bio], ['lukamusic', 'new songs', 'luka', 'music']);
    // And changed in Waves: the page keeps its own.
    const r = await s.call('PATCH', '/api/app/w/identity', { token: a, body: { name: 'LuKa here', username: 'lukahere', bio: 'hi' } });
    assert.equal(r.status, 200); assert.equal(r.data.waves.username, 'lukahere');
    assert.deepEqual([page().name, page().username, page().bio, page().avatar_url], ['LuKa', 'lukamusic', 'new songs', '/media/artists/5.jpg']);
    const seen = (await s.call('GET', '/api/app/w/profile/artist/5', { token: b })).data.author;
    assert.deepEqual([seen.name, seen.username, seen.bio], ['LuKa here', 'lukahere', 'hi']);
    const me = (await s.call('GET', '/api/app/me', { token: a })).data.listener.artist;
    assert.deepEqual([me.name, me.username, me.waves.name, me.waves.username], ['LuKa', 'lukamusic', 'LuKa here', 'lukahere']);
    assert.equal((await s.call('PATCH', '/api/app/w/identity', { token: a, body: { username: 'omar' } })).status, 409);
    assert.equal((await s.call('PATCH', '/api/app/w/identity', { token: b, body: { name: 'x' } })).status, 403);
    assert.equal((await s.call('PATCH', '/api/app/w/identity', { token: a, body: { avatar: 'waves/2/x.jpg' } })).status, 400);
    // Nobody else takes either name.
    assert.equal((await s.call('PATCH', '/api/app/me', { token: b, body: { username: 'lukahere' } })).status, 409);
    assert.equal((await s.call('GET', '/api/app/w/profile/user/lukahere', { token: b })).status, 200);
  } finally { s.done(); }
});
