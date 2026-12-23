// Polls, stars, a photo seen once, messages sent later and messages that go, and who helps run a group.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { chatClock } from '../src/worker/chat-more.js';
import { createSupabase } from '../src/worker/supabase-db.js';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const M = '/api/app/s/more'; const G = '/api/app/s/groups'; const past = () => new Date(Date.now() - 1000).toISOString();
const clock = (s) => chatClock(createSupabase(s.env), s.env, { waitUntil: () => {} });
run('polls and stars in a chat: only for the people in it', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3);
  assert.equal((await s.call('POST', '/api/app/s/messages/2', { token: a, body: { media: { kind: 'poll', question: 'Where?', options: ['Sea'] } } })).status, 400);
  const id = (await s.call('POST', '/api/app/s/messages/2', { token: a, body: { media: { kind: 'poll', question: 'Where?', options: ['Sea', 'Home'] } } })).data.id;
  assert.equal((await s.call('POST', `${M}/chat/1/vote/${id}`, { token: c, body: { option: 1 } })).status, 404);
  assert.equal((await s.call('POST', `${M}/chat/1/vote/${id}`, { token: b, body: { option: 5 } })).status, 400);
  await s.call('POST', `${M}/chat/1/vote/${id}`, { token: b, body: { option: 0 } }); await s.call('POST', `${M}/chat/1/vote/${id}`, { token: b, body: { option: 1 } });
  const m = (await s.call('GET', '/api/app/s/messages/2', { token: a })).data.messages[0]; assert.deepEqual([m.media.results, m.media.voted, m.media.total], [[0, 1], null, 1]);
  await s.call('POST', `${M}/chat/1/star/${id}`, { token: b }); assert.equal((await s.call('GET', '/api/app/s/messages/1', { token: b })).data.messages[0].starred, true);
  assert.equal(m.starred, undefined); assert.equal((await s.call('GET', '/api/app/s/shared/chat/1?kind=stars', { token: b })).data.items.length, 1); assert.equal((await s.call('GET', '/api/app/s/shared/chat/2?kind=stars', { token: a })).data.items.length, 0);
});
run('a photo seen once: its address is given a single time, to the one it was sent to', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const path = 'dm/1/11111111-2222-3333-4444-555555555555.jpg';
  const id = (await s.call('POST', '/api/app/s/messages/2', { token: a, body: { media: { kind: 'photo', path, once: true } } })).data.id;
  const seen = (await s.call('GET', '/api/app/s/messages/1', { token: b })).data.messages[0].media; assert.deepEqual([seen.once, seen.opened, seen.url], [true, false, '']);
  assert.equal((await s.call('GET', '/api/app/s/shared/chat/1?kind=photos', { token: b })).data.items.length, 0);
  assert.equal((await s.call('POST', '/api/app/s/messages/1', { token: b, body: { forward: id } })).status, 404);
  assert.equal((await s.call('POST', `${M}/chat/2/open/${id}`, { token: a })).status, 404);
  assert.match((await s.call('POST', `${M}/chat/1/open/${id}`, { token: b })).data.url, /\.jpg$/); assert.equal((await s.call('POST', `${M}/chat/1/open/${id}`, { token: b })).status, 410);
  assert.equal((await s.call('GET', '/api/app/s/messages/2', { token: a })).data.messages[0].media.opened, true);
  s.db.rows('app_messages')[0].media.opened = new Date(Date.now() - 9 * 60e3).toISOString(); await clock(s); assert.equal(s.db.rows('app_messages')[0].media.path, null);
});
run('later and disappearing: sent once at its time, gone at its end, never past a block', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const at = (min) => new Date(Date.now() + min * 60e3).toISOString();
  assert.equal((await s.call('POST', `${M}/chat/2/later`, { token: a, body: { body: 'x', at: at(-5) } })).status, 400);
  await s.call('PUT', `${M}/chat/2/timer`, { token: b.length ? a : a, body: { hours: 24 } }); assert.equal((await s.call('GET', '/api/app/s/messages/1', { token: b })).data.timer, 24);
  await s.call('POST', `${M}/chat/2/later`, { token: a, body: { body: 'good morning', at: at(30) } }); await clock(s); assert.equal(s.db.rows('app_messages').length, 0);
  s.db.rows('app_messages_later')[0].send_at = past(); await clock(s); await clock(s); assert.equal(s.db.rows('app_messages').length, 1); assert.ok(s.db.rows('app_messages')[0].expires_at);
  s.db.rows('app_messages')[0].expires_at = past(); assert.equal((await s.call('GET', '/api/app/s/messages/1', { token: b })).data.messages.length, 0); await clock(s); assert.equal(s.db.rows('app_messages')[0].body, '');
  await s.call('POST', `${M}/chat/2/later`, { token: a, body: { body: 'again', at: at(30) } }); s.db.seed('app_message_blocks', [{ blocker_id: 2, blocked_id: 1 }]); s.db.rows('app_messages_later')[1].send_at = past(); await clock(s); assert.equal(s.db.rows('app_messages').length, 1);
});
run('groups: an admin takes people out but not the owner; who has read is shown between those who show it', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3); await s.person(4);
  const { id } = (await s.call('POST', G, { token: a, body: { people: [2, 3, 4] } })).data;
  assert.equal((await s.call('PATCH', `${G}/${id}/people/3`, { token: b, body: { admin: true } })).status, 403); await s.call('PATCH', `${G}/${id}/people/2`, { token: a, body: { admin: true } });
  const g = (await s.call('GET', `${G}/${id}`, { token: b })).data; assert.deepEqual([g.group.admins, g.group.runs, g.group.mine], [[2], true, false]);
  assert.equal((await s.call('DELETE', `${G}/${id}/people/1`, { token: b })).status, 403); assert.equal((await s.call('DELETE', `${G}/${id}/people/4`, { token: b })).status, 200); assert.equal((await s.call('DELETE', `${G}/${id}/people/2`, { token: c })).status, 403);
  s.db.seed('app_wave_settings', [{ account_id: 3, read_status: false }]); assert.deepEqual((await s.call('GET', `${G}/${id}`, { token: a })).data.read.map((x) => x.id), [2]);
  await s.call('POST', `${G}/${id}/leave`, { token: a }); assert.equal((await s.call('GET', `${G}/${id}`, { token: b })).data.group.mine, true);
});
