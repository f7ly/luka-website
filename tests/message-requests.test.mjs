// Message requests: what waits apart, what stays quiet, and who may write at all.
import assert from 'node:assert/strict';
import test from 'node:test';
import { setup } from './helpers.mjs';

const S = '/api/app/s';
const run = (name, fn) => test(name, async () => {
  const s = setup(); const token = {}; for (const id of [1, 2, 3, 4, 5]) token[id] = await s.person(id);
  const write = (from, to, body) => s.call('POST', `${S}/messages/${to}`, { token: token[from], body: { body } });
  const get = async (id, path) => (await s.call('GET', S + path, { token: token[id] })).data;
  const post = (id, path, body) => s.call('POST', S + path, { token: token[id], body });
  try { await fn({ s, token, write, get, post, alerts: (id) => s.db.rows('app_alerts').filter((a) => Number(a.listener_id) === id) }); } finally { s.done(); }
});

run('a stranger waits in requests, unread and unseen, until taken in', async ({ s, write, get, post, alerts }) => {
 
  assert.equal((await write(2, 1, 'hello there')).status, 200);
  let box = await get(1, '/inbox'); assert.equal(box.threads.length, 0); assert.equal(box.requests, 1);
  assert.equal((await get(1, '/unread')).unread, 0, 'a request is no number on the inbox');
  const r = await get(1, '/requests'); assert.deepEqual(r.known.map((x) => x.person.id), [2]); assert.equal(r.spam.length, 0); assert.equal(r.who, 'everyone');
  assert.equal(alerts(1).at(-1).body, 'Wants to send you a message'); assert.equal(alerts(1).at(-1).link, '/message-requests');
  const c = await get(1, '/messages/2'); assert.equal(c.request, true); assert.equal(c.messages.length, 1);
  assert.equal(s.db.rows('app_messages')[0].read_at ?? null, null, 'reading it tells nobody');
  assert.equal((await get(2, '/inbox')).threads.length, 1, 'the writer has it among their own');
  await post(1, '/requests', { ids: [2], accept: true });
  box = await get(1, '/inbox'); assert.equal(box.threads.length, 1); assert.equal(box.requests, 0); assert.equal((await get(1, '/unread')).unread, 1);
  assert.equal((await get(1, '/messages/2')).request, undefined); assert.ok(s.db.rows('app_messages')[0].read_at);
  await write(2, 1, 'again'); assert.equal(alerts(1).at(-1).link, '/chat?id=2');
});

run('someone followed, or written to, is never a request', async ({ s, write, get }) => {
 
  s.db.seed('app_people_follows', [{ follower_id: 1, followee_id: 2, created_at: new Date().toISOString() }]);
  await write(2, 1, 'hi'); await write(1, 3, 'hey'); await write(3, 1, 'yes?');
  const box = await get(1, '/inbox'); assert.deepEqual(box.threads.map((x) => x.person.id).sort(), [2, 3]); assert.equal(box.requests, 0);
  // Writing back takes it in.
  await write(4, 1, 'me too'); assert.equal((await get(1, '/inbox')).requests, 1); await write(1, 4, 'ok'); assert.equal((await get(1, '/inbox')).threads.length, 3);
});

run('unwanted ones go to spam without a sound, all cleared at once', async ({ s, token, write, get, post, alerts }) => {
 
  await write(2, 1, 'win money https://x.example/1'); await write(3, 1, 'مرحبا'); await write(4, 1, 'aaaaaaaaaaaaaaaaaaaa');
  assert.equal(alerts(1).length, 1); let r = await get(1, '/requests'); assert.deepEqual(r.spam.map((x) => x.person.id).sort(), [2, 4]); assert.deepEqual(r.known.map((x) => x.person.id), [3]);
  assert.equal((await get(1, '/inbox')).requests, 1);
  await post(1, '/requests', { all: 'spam' }); r = await get(1, '/requests'); assert.equal(r.spam.length, 0); assert.equal(r.known.length, 1);
  assert.equal(s.db.rows('app_messages').length, 3, 'nothing of theirs is deleted');
  await s.call('PATCH', '/api/app/w/settings', { token: token[1], body: { hide_unwanted: false } });
  await write(5, 1, 'see www.x.example'); r = await get(1, '/requests'); assert.deepEqual(r.known.map((x) => x.person.id).sort(), [3, 5]);
});

run('who can send requests, and who can add to groups', async ({ s, token, write, post }) => {
  const set = (body) => s.call('PATCH', '/api/app/w/settings', { token: token[1], body });
  s.db.seed('app_people_follows', [{ follower_id: 3, followee_id: 1 }, { follower_id: 1, followee_id: 4 }]);
  await set({ messages: 'fans' }); assert.equal((await write(2, 1, 'a')).status, 403); assert.equal((await write(3, 1, 'a')).status, 200); assert.equal((await write(4, 1, 'a')).status, 200);
  await set({ messages: 'followers' }); assert.equal((await write(2, 1, 'a')).status, 403); assert.equal((await write(3, 1, 'b')).status, 403, 'a follower not written to'); assert.equal((await write(4, 1, 'b')).status, 200);
  assert.equal((await post(2, '/more/chat/1/later', { body: 'x', at: new Date(Date.now() + 36e5).toISOString() })).status, 403);
  await set({ group_adds: 'known' });
  assert.equal((await post(2, '/groups', { people: [1, 5] })).status, 403); assert.equal((await post(4, '/groups', { people: [1, 5] })).status, 200);
  await set({ group_adds: 'everyone' }); assert.equal((await post(2, '/groups', { people: [1, 5] })).status, 200);
  await set({ group_adds: 'nobody', messages: 'x' }); const { settings } = (await s.call('GET', '/api/app/w/settings', { token: token[1] })).data; assert.equal(settings.group_adds, 'everyone'); assert.equal(settings.messages, 'followers');
});

run('nothing tells the writer a request was seen before it is accepted', async ({ s, token, write, post, alerts }) => {
  const id = (await write(2, 1, 'hi')).data.id; const react = () => s.call('POST', `${S}/message/${id}/react`, { token: token[1], body: { emoji: '❤️' } });
  assert.equal((await react()).status, 403); assert.equal(alerts(2).length, 0);
  const path = 'dm/2/0f8fad5b-d9cb-469f-a165-70867728950e.jpg'; const pic = (await s.call('POST', `${S}/messages/1`, { token: token[2], body: { media: { kind: 'photo', path, w: 8, h: 8, once: true } } })).data.id;
  assert.equal((await post(1, `/more/chat/2/open/${pic}`)).status, 403); assert.ok(!s.db.rows('app_messages').find((m) => m.id === pic).media.opened);
  await post(1, '/requests', { ids: [2], accept: true }); assert.equal((await react()).status, 200); assert.equal((await post(1, `/more/chat/2/open/${pic}`)).status, 200);
});
run('sixty chats cost the inbox no more questions than three', async ({ s, get }) => {
  const at = (n) => new Date(Date.now() - n * 1000).toISOString(); const people = Array.from({ length: 60 }, (_, i) => 100 + i);
  s.db.seed('app_listeners', people.map((id) => ({ id, username: 'p' + id, name: 'P' + id, email: id + '@x.co' }))); s.db.seed('app_messages', people.map((id, i) => ({ from_id: id, to_id: 1, body: 'hi', created_at: at(i), read_at: null, gone_at: null })));
  let asked = 0; const real = globalThis.fetch; globalThis.fetch = (...x) => { asked += 1; return real(...x); };
  try { const box = await get(1, '/inbox'); assert.equal(box.requests, 60); assert.ok(asked < 40, asked + ' questions'); asked = 0; await get(1, '/unread'); assert.ok(asked < 25, asked + ' questions'); } finally { globalThis.fetch = real; }
});
