// Group chats: who may be added, what each person sees, leaving, and who runs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const G = '/api/app/s/groups';
run('groups: only people who take your messages; the rest is said, not hidden', async (s) => {
  const a = await s.person(1); await s.person(2); await s.person(3); await s.person(4); await s.person(5);
  s.db.seed('app_message_blocks', [{ blocker_id: 4, blocked_id: 1 }]); s.db.seed('app_wave_settings', [{ account_id: 5, messages: 'none' }]);
  assert.equal((await s.call('POST', G, { token: a, body: { people: [2] } })).status, 400);
  assert.equal((await s.call('POST', G, { token: a, body: { people: [2, 4, 5] } })).status, 403);
  const r = (await s.call('POST', G, { token: a, body: { name: 'Crew', people: [2, 3, 4, 5, 1] } })).data; assert.equal(r.left, 2);
  const g = (await s.call('GET', `${G}/${r.id}`, { token: a })).data; assert.deepEqual(g.group.people.map((p) => p.id), [1, 2, 3]); assert.equal(g.group.mine, true);
  assert.deepEqual(s.db.rows('app_alerts').filter((x) => /group/.test(x.link || '')).map((x) => x.listener_id).sort(), [2, 3]);
});
run('groups: messages, unread, blocked people unseen, muted people not told, outsiders out', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3); const d = await s.person(4);
  const { id } = (await s.call('POST', G, { token: a, body: { people: [2, 3] } })).data; const say = (t, body) => s.call('POST', `${G}/${id}`, { token: t, body });
  assert.equal((await say(d, { body: 'x' })).status, 404); assert.equal((await s.call('GET', `${G}/${id}`, { token: d })).status, 404);
  await s.call('POST', `${G}/${id}/mute`, { token: c }); s.db.seed('app_alerts', []); const before = s.db.rows('app_alerts').length;
  await new Promise((r) => setTimeout(r, 5));
  const first = (await say(a, { body: 'hello' })).data.id; await say(b, { body: 'hi', reply_to: first });
  assert.equal((await s.call('GET', '/api/app/s/unread', { token: b })).data.unread, 0, 'writing reads it');
  assert.equal((await s.call('GET', '/api/app/s/unread', { token: a })).data.unread, 1); assert.equal((await s.call('GET', '/api/app/s/unread', { token: c })).data.unread, 0, 'muted');
  assert.equal((await s.call('GET', G, { token: a })).data.groups[0].last.body, 'hi');
  const seen = (await s.call('GET', `${G}/${id}`, { token: a })).data.messages; assert.equal(seen.at(-1).replyTo.body, 'hello'); assert.equal((await s.call('GET', '/api/app/s/unread', { token: a })).data.unread, 0);
  assert.deepEqual([...new Set(s.db.rows('app_alerts').slice(before).map((x) => x.listener_id))].sort(), [1, 2], 'the muted one is not told');
  s.db.seed('app_message_blocks', [{ blocker_id: 3, blocked_id: 2 }]);
  assert.deepEqual((await s.call('GET', `${G}/${id}`, { token: c })).data.messages.filter((m) => !m.note).map((m) => m.body), ['hello']);
  assert.equal((await s.call('DELETE', `${G}/${id}/message/${first}`, { token: b })).status, 403); await s.call('DELETE', `${G}/${id}/message/${first}`, { token: a });
  assert.equal((await s.call('GET', `${G}/${id}`, { token: a })).data.messages.find((m) => m.body === 'hi').replyTo.gone, true);
});
run('groups: only its owner takes people out; leaving hands it over; new people don’t see what was said before', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3); const d = await s.person(4);
  const { id } = (await s.call('POST', G, { token: a, body: { people: [2, 3] } })).data;
  await s.call('POST', `${G}/${id}`, { token: a, body: { body: 'old' } }); await new Promise((r) => setTimeout(r, 5));
  assert.equal((await s.call('DELETE', `${G}/${id}/people/3`, { token: b })).status, 403);
  await s.call('POST', `${G}/${id}/people`, { token: b, body: { people: [4] } });
  assert.deepEqual((await s.call('GET', `${G}/${id}`, { token: d })).data.messages.map((m) => m.note), ['added']);
  await s.call('DELETE', `${G}/${id}/people/3`, { token: a }); assert.equal((await s.call('GET', `${G}/${id}`, { token: c })).status, 404);
  await s.call('POST', `${G}/${id}/leave`, { token: a }); assert.equal((await s.call('GET', `${G}/${id}`, { token: b })).data.group.mine, true);
});
run('groups: reactions, one each; a message taken back leaves no words behind', async (s) => {
  const a = await s.person(1); const b = await s.person(2); await s.person(3); const d = await s.person(4);
  const { id } = (await s.call('POST', G, { token: a, body: { people: [2, 3] } })).data;
  const m = (await s.call('POST', `${G}/${id}`, { token: a, body: { body: 'secret' } })).data.id;
  const react = (t, emoji) => s.call('POST', `${G}/${id}/react/${m}`, { token: t, body: { emoji } });
  assert.equal((await react(d, '🔥')).status, 404); assert.equal((await react(b, 'no')).status, 400);
  await react(b, '🔥'); await react(b, '❤️');
  assert.deepEqual((await s.call('GET', `${G}/${id}`, { token: a })).data.messages.at(-1).reactions, [{ emoji: '❤️', mine: false }]);
  await s.call('DELETE', `${G}/${id}/message/${m}`, { token: a }); assert.equal(s.db.rows('app_group_messages').find((x) => x.id === m).body, '');
  assert.equal((await react(b, '🔥')).status, 404);
});
