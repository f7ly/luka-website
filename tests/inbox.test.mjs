// The Inbox: its number is what can be found in it; groups are read from the list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
run('unread: not from muted, archived or blocked chats', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3); const d = await s.person(4);
  const n = async () => (await s.call('GET', '/api/app/s/unread', { token: a })).data.unread; const box = async () => (await s.call('GET', '/api/app/s/inbox', { token: a })).data;
  s.db.seed('app_people_follows', [{ follower_id: 1, followee_id: 2 }, { follower_id: 1, followee_id: 3 }, { follower_id: 1, followee_id: 4 }]);
  for (const token of [b, c, d]) await s.call('POST', '/api/app/s/messages/1', { token, body: { body: 'hi' } });
  assert.equal(await n(), 3); await s.call('POST', '/api/app/s/messages/2/mute', { token: a }); assert.equal(await n(), 2);
  await new Promise((r) => setTimeout(r, 5)); await s.call('POST', '/api/app/s/messages/3/archive', { token: a }); assert.equal(await n(), 1);
  assert.deepEqual((await box()).threads.map((x) => x.person.id).sort(), [2, 4]);
  await new Promise((r) => setTimeout(r, 5)); await s.call('POST', '/api/app/s/messages/1', { token: c, body: { body: 'again' } }); assert.equal((await box()).threads.length, 3); assert.equal(await n(), 2);
  s.db.seed('app_message_blocks', [{ blocker_id: 4, blocked_id: 1 }]); assert.equal(await n(), 1);
});
run('groups: read without opening', async (s) => {
  const a = await s.person(1); const b = await s.person(2); await s.person(3); const { id } = (await s.call('POST', '/api/app/s/groups', { token: b, body: { people: [1, 3] } })).data;
  await new Promise((r) => setTimeout(r, 5)); await s.call('POST', `/api/app/s/groups/${id}`, { token: b, body: { body: 'hello' } }); const g = async () => (await s.call('GET', '/api/app/s/groups', { token: a })).data.groups[0];
  assert.equal((await g()).unread, 1); await new Promise((r) => setTimeout(r, 5)); await s.call('POST', `/api/app/s/groups/${id}/read`, { token: a });
  assert.equal((await g()).unread, 0);
});
