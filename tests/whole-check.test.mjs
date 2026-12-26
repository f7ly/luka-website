import test from 'node:test'; import assert from 'node:assert/strict'; import { setup } from './helpers.mjs';

const ago = (m) => new Date(Date.now() - m * 60e3).toISOString();
const msg = (id, from, to, body, m, more = {}) => ({ id, from_id: from, to_id: to, body, track_id: null, read_at: null, created_at: ago(m), story_note: null, media: null, gone_at: null, reply_to: null, edited_at: null, expires_at: null, first_body: null, ...more });

test('an empty answer in place of details is a plain refusal, never a failure of the server', async () => {
  const s = setup(); const t = await s.person(7);
  for (const p of ['/api/app/s/groups', '/api/app/s/messages/8', '/api/app/playlists', '/api/app/w/searched']) { const r = await s.call('POST', p, { token: t, body: null }); assert.ok(r.status < 500, p + ' ' + r.status); }
  assert.ok((await s.call('PUT', '/api/app/w/highlights/order', { token: t, body: { ids: 'x' } })).status < 500);
});

test('a long chat never pushes the others out of the inbox', async () => {
  const s = setup(); const t = await s.person(7); await s.person(8); await s.person(9);
  s.db.seed('app_people_follows', [8, 9].map((x) => ({ follower_id: 7, followee_id: x, created_at: ago(9e4) })));
  s.db.seed('app_messages', [msg(1, 9, 7, 'hello from long ago', 9000), ...Array.from({ length: 640 }, (_, i) => msg(10 + i, i % 2 ? 8 : 7, i % 2 ? 7 : 8, 'm' + i, 700 - i))]);
  const r = await s.call('GET', '/api/app/s/inbox', { token: t });
  assert.deepEqual(r.data.threads.map((x) => x.person.id), [8, 9]);
});

test('the number on the inbox leaves out what blocked people wrote in a group', async () => {
  const s = setup(); const t = await s.person(7); await s.person(8); await s.person(9);
  s.db.seed('app_groups', [{ id: 1, name: 'g', owner_id: 9, last_at: ago(1) }]);
  s.db.seed('app_group_members', [7, 8, 9].map((x) => ({ group_id: 1, account_id: x, joined_at: ago(900), read_at: ago(800), muted: false, admin: false })));
  s.db.seed('app_group_messages', [{ id: 1, group_id: 1, from_id: 8, body: 'x', note: null, gone_at: null, created_at: ago(5), media: null, track_id: null }, { id: 2, group_id: 1, from_id: 9, body: 'seen', note: null, gone_at: null, created_at: ago(9), media: null, track_id: null }]);
  s.db.seed('app_message_blocks', [{ blocker_id: 7, blocked_id: 8 }]);
  assert.equal((await s.call('GET', '/api/app/s/unread', { token: t })).data.unread, 1);
});

test('a message deleted for yourself isn’t the line under its group', async () => {
  const s = setup(); const t = await s.person(7); await s.person(9);
  s.db.seed('app_groups', [{ id: 1, name: 'g', owner_id: 9, last_at: ago(1) }]);
  s.db.seed('app_group_members', [7, 9].map((x) => ({ group_id: 1, account_id: x, joined_at: ago(900), read_at: ago(800), muted: false, admin: false })));
  s.db.seed('app_group_messages', [1, 2].map((id) => ({ id, group_id: 1, from_id: 9, body: 'line ' + id, note: null, gone_at: null, created_at: ago(9 - id), media: null, track_id: null })));
  assert.equal((await s.call('POST', '/api/app/s/groups/1/hide/2', { token: t })).status, 200);
  assert.equal((await s.call('GET', '/api/app/s/groups', { token: t })).data.groups[0].last.body, 'line 1');
});

test('a message taken back leaves nothing of its words, the first ones too', async () => {
  const s = setup(); const t = await s.person(7); await s.person(8);
  s.db.seed('app_messages', [msg(1, 7, 8, 'second', 3, { first_body: 'first' })]);
  await s.call('DELETE', '/api/app/s/message/1', { token: t });
  const m = s.db.rows('app_messages')[0]; assert.equal(m.body, ''); assert.equal(m.first_body, null);
});

test('words sent before a block can’t be changed after it', async () => {
  const s = setup(); const t = await s.person(7); await s.person(8);
  s.db.seed('app_messages', [msg(1, 7, 8, 'hi', 3)]); s.db.seed('app_message_blocks', [{ blocker_id: 8, blocked_id: 7 }]);
  assert.equal((await s.call('PATCH', '/api/app/s/message/1', { token: t, body: { body: 'worse' } })).status, 403);
});

test('a comment or a repost needs a song that is there', async () => {
  const s = setup(); const t = await s.person(7);
  assert.equal((await s.call('POST', '/api/app/s/comments/99', { token: t, body: { body: 'x' } })).status, 404);
  assert.equal((await s.call('POST', '/api/app/s/reposts/99', { token: t })).status, 404);
});

const song = (id, artist, more = {}) => ({ id, artist_id: artist, title: 'song ' + id, kind: 'frequency', published: 1, private: 0, media_url: '/media/audio/' + id + '.m4a', artwork_url: '', created_at: ago(id), released_at: ago(id), sort_order: 0, publish_at: null, early_until: null, allow_comments: 1, from_release: 0, youtube_id: '', ...more });

test('a private or a waiting song is nowhere for others: the artist’s page, the site map, gifts and the song of the day', async () => {
  const { artistSharePage, appSitemap } = await import('../src/worker/app-api.js');
  const s = setup(); const t = await s.person(7); await s.person(8); await s.person(9);
  s.db.seed('app_artists', [{ id: 3, name: 'A', published: 1, account_id: 9, listener_page: 0 }]);
  s.db.seed('app_tracks', [song(1, 3), song(2, 3, { title: 'SECRET', private: 1, private_code: 'x' }), song(4, 3, { title: 'SECRET', publish_at: new Date(Date.now() + 864e5).toISOString() })]);
  s.db.seed('app_track_listens', [2, 2, 4].map((track_id, i) => ({ track_id, device_hash: 'd' + i, day: new Date().toISOString().slice(0, 10) })));
  const url = new URL('https://app.lukahere.com/a/3');
  assert.doesNotMatch(await (await artistSharePage(s.env, url, 3)).text(), /SECRET/);
  assert.doesNotMatch(await (await appSitemap(s.env, url)).text(), /\/f\/[24]</);
  for (const item_id of [2, 4]) assert.equal((await s.call('POST', '/api/app/gifts', { token: t, body: { item_id, to_id: 8 } })).status, 400);
  assert.equal((await s.call('GET', '/api/app/x/widget')).data.id, 1);
});

test('no gift, and no word about a comment, across a block', async () => {
  const s = setup(); const t = await s.person(7); await s.person(8);
  s.db.seed('app_artists', [{ id: 3, name: 'A', published: 1, account_id: 8, listener_page: 0 }]); s.db.seed('app_tracks', [song(1, 3)]);
  s.db.seed('app_message_blocks', [{ blocker_id: 8, blocked_id: 7 }]);
  assert.equal((await s.call('POST', '/api/app/gifts', { token: t, body: { item_id: 1, to_id: 8, note: 'hey' } })).status, 403);
  await s.call('POST', '/api/app/s/comments/1', { token: t, body: { body: 'hey' } });
  assert.equal(s.db.rows('app_alerts').filter((a) => Number(a.listener_id) === 8).length, 0);
});

test('more than a thousand: every song in the studio, every like, every song of every playlist, and old songs in the top', async () => {
  const s = setup(); const t = await s.person(9);
  s.db.seed('app_artists', [{ id: 3, name: 'A', published: 1, account_id: 9, listener_page: 0 }]);
  s.db.seed('app_tracks', Array.from({ length: 1065 }, (_, i) => song(i + 1, 3)));
  s.db.seed('app_likes', Array.from({ length: 1040 }, (_, i) => ({ listener_id: 9, item_id: i + 1, created_at: ago(i) })));
  s.db.seed('app_playlists', [1, 2].map((id) => ({ id, name: 'l' + id, listener_id: 9, on_profile: 1, collab: 0, created_at: ago(id) })));
  s.db.seed('app_playlist_items', [1, 2].flatMap((playlist_id) => Array.from({ length: 600 }, (_, i) => ({ playlist_id, item_id: i + 1, position: i }))));
  s.db.seed('app_track_listens', [{ track_id: 1065, device_hash: 'd', day: '2020-01-01' }]);
  assert.equal((await s.call('GET', '/api/app/artist/studio/tracks', { token: t })).data.tracks.length, 1065);
  assert.equal((await s.call('GET', '/api/app/artist/studio', { token: t })).data.stats.frequencies, 1065);
  assert.equal((await s.call('GET', '/api/app/likes', { token: t })).data.likes.length, 1040);
  assert.deepEqual((await s.call('GET', '/api/app/playlists', { token: t })).data.playlists.map((l) => l.items.length), [600, 600]);
  assert.equal((await s.call('GET', '/api/app/charts/top')).data.tracks[0].id, 1065);
});
