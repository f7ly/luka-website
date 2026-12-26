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
