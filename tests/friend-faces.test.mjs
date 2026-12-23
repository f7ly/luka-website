// The faces over a wave: people you follow who liked or reposted it, and your own note with your repost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
test('faces on a wave: who you follow only, never someone who turned it off; your note is yours to change and empty', async () => {
  const s = setup();
  try {
    const me = await s.person(1, { name: 'Me', username: 'me1' }); await s.person(2, { name: 'Sara', username: 'sara' }); await s.person(3, { name: 'Omar', username: 'omar' }); await s.person(4, { name: 'Nobody', username: 'nobody' }); await s.person(5, { name: 'Maker', username: 'maker' });
    const at = new Date().toISOString();
    s.db.seed('app_waves', [{ id: 9, kind: 'video', account_id: 5, artist_id: null, video_path: 'waves/5/a.mp4', poster_path: '', caption: '', status: 'live', visibility: 'everyone', likes: 3, comments: 0, saves: 0, shares: 0, views: 0, allow_comments: true, tags: [], created_at: at }]);
    s.db.seed('app_people_follows', [{ follower_id: 1, followee_id: 2, created_at: at }, { follower_id: 1, followee_id: 3, created_at: at }]);
    s.db.seed('app_wave_likes', [2, 3, 4].map((x) => ({ account_id: x, wave_id: 9, created_at: at })));
    s.db.seed('app_wave_settings', [{ account_id: 3, show_likes: false }]);
    const wave = async () => (await s.call('GET', '/api/app/w/waves/9', { token: me })).data.wave;
    assert.deepEqual((await wave()).likedBy.map((p) => p.name), ['Sara']);
    const re = (body) => s.call('POST', '/api/app/w/waves/9/repost', { token: me, body });
    await re({}); assert.equal((await wave()).reposted, true); assert.equal((await wave()).myNote, undefined);
    await re({ note: 'hi' }); assert.equal((await wave()).myNote, 'hi');
    await re({}); assert.equal((await wave()).myNote, 'hi', 'reposting again keeps the note');
    await re({ note: '' }); assert.equal((await wave()).myNote, undefined);
    await s.call('DELETE', '/api/app/w/waves/9/repost', { token: me }); assert.equal((await wave()).reposted, false);
  } finally { s.done(); }
});
