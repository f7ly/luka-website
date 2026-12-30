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
  s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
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
  s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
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
  s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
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
run('made in the chat’s camera: its look, words and song go with it; one that may be replayed opens twice', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const f = (n, ext) => `dm/1/${String(n).repeat(8)}-2222-3333-4444-555555555555.${ext}`;
  s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
  const video = { kind: 'video', path: f(1, 'mp4'), poster: f(2, 'jpg'), over: f(3, 'png'), filter: 'gold', track: 7, muted: true, w: 1080, h: 1920, seconds: 9, layout: { fit: 'cover', ratio: 0.56, x: 9, y: 0, scale: 1, rotate: 0, trim: { from: 2, to: 11 }, back: { type: 'color', colors: ['#000000', 'red'] } } };
  await s.call('POST', '/api/app/s/messages/2', { token: a, body: { media: video } });
  const kept = (await s.call('GET', '/api/app/s/messages/1', { token: b })).data.messages[0].media;
  assert.match(kept.over, /\.png$/); assert.deepEqual([kept.filter, kept.track, kept.muted, kept.layout.x, kept.layout.trim, kept.layout.back], ['gold', 7, true, 1, { from: 2, to: 11 }, { type: 'color', colors: ['#000000'] }]);
  // Asked again because the answer was lost: still one message.
  await s.call('POST', '/api/app/s/messages/2', { token: a, body: { media: video } }); assert.equal(s.db.rows('app_messages').length, 1);
  // Someone else's file, or a look that isn't one, isn't taken.
  await s.call('POST', '/api/app/s/messages/2', { token: a, body: { media: { ...video, path: f(4, 'mp4'), over: f(3, 'png').replace('dm/1/', 'dm/2/'), filter: 'x' } } });
  const other = (await s.call('GET', '/api/app/s/messages/1', { token: b })).data.messages[1].media; assert.deepEqual([other.over, other.filter], [undefined, undefined]);
  const id = (await s.call('POST', '/api/app/s/messages/2', { token: a, body: { media: { ...video, path: f(5, 'mp4'), once: true, again: true } } })).data.id; const see = async () => (await s.call('GET', '/api/app/s/messages/1', { token: b })).data.messages[2].media;
  assert.deepEqual(await see(), { kind: 'video', url: '', w: 1080, h: 1920, seconds: 0, once: true, opened: false, again: true, first: false });
  const one = (await s.call('POST', `${M}/chat/1/open/${id}`, { token: b })).data; assert.match(one.url, /\.mp4$/); assert.match(one.over, /\.png$/); assert.deepEqual([one.kind, one.filter, one.track], ['video', 'gold', 7]);
  assert.deepEqual([(await see()).first, (await see()).opened], [true, false]);
  assert.equal((await s.call('POST', `${M}/chat/1/open/${id}`, { token: b })).status, 200); assert.equal((await s.call('POST', `${M}/chat/1/open/${id}`, { token: b })).status, 410);
  const row = s.db.rows('app_messages').find((r) => Number(r.id) === id); row.media.opened = new Date(Date.now() - 9 * 60e3).toISOString(); await clock(s);
  const gone = s.db.rows('app_messages').find((r) => Number(r.id) === id).media; assert.deepEqual([gone.path, gone.poster, gone.over], [null, null, null]);
});
run('made in the camera and not looked at yet: the list of chats has them in order, none after they are opened or read', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const f = (n, ext) => `dm/1/${String(n).repeat(8)}-2222-3333-4444-555555555555.${ext}`; s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
  const put = async (media) => (await s.call('POST', '/api/app/s/messages/2', { token: a, body: { media } })).data.id; const box = async (token) => (await s.call('GET', '/api/app/s/inbox', { token })).data.threads[0].moments;
  await put({ kind: 'photo', path: f(1, 'jpg'), w: 1, h: 1 }); assert.equal(await box(b), undefined, 'a plain photo is only a message');
  const one = await put({ kind: 'photo', path: f(2, 'jpg'), once: true }); const kept = await put({ kind: 'video', path: f(3, 'mp4'), muted: true });
  for (const [i, m] of s.db.rows('app_messages').entries()) m.created_at = new Date(Date.now() - 60e3 + i * 1000).toISOString();
  const list = await box(b); assert.deepEqual(list.map((x) => x.id), [one, kept]); assert.equal(list[0].media.url, '', 'its address waits until it is opened'); assert.match(list[1].media.url, /\.mp4$/);
  assert.equal(await box(a), undefined, 'not on the side of who sent them');
  await s.call('POST', `${M}/chat/1/open/${one}`, { token: b }); assert.deepEqual((await box(b)).map((x) => x.id), [kept]);
  await s.call('GET', '/api/app/s/messages/1', { token: b }); assert.equal(await box(b), undefined);
});
run('brought to the phone ahead of time: the files are given without it counting as opened, and never after the last look', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3); const f = (n, ext) => `dm/1/${String(n).repeat(8)}-2222-3333-4444-555555555555.${ext}`; s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
  const media = { kind: 'video', path: f(1, 'mp4'), poster: f(2, 'jpg'), over: f(3, 'png'), w: 1080, h: 1920, seconds: 9, once: true, again: true };
  const id = (await s.call('POST', '/api/app/s/messages/2', { token: a, body: { media } })).data.id; const door = `${M}/chat/1/open/${id}`; const row = () => s.db.rows('app_messages').find((r) => Number(r.id) === id).media;
  const early = await s.call('GET', door, { token: b }); assert.equal(early.status, 200); assert.match(early.data.url, /\.mp4$/); assert.match(early.data.poster, /\.jpg$/); assert.match(early.data.over, /\.png$/); assert.equal(early.data.first, false);
  assert.deepEqual([row().first, row().opened], [undefined, undefined], 'the one who sent it is told nothing yet');
  assert.equal((await s.call('GET', `${M}/chat/2/open/${id}`, { token: a })).status, 404); assert.equal((await s.call('GET', door, { token: c })).status, 404); assert.notEqual((await s.call('GET', door, {})).status, 200);
  // The first look told twice because its answer was lost: the second look is still there.
  assert.equal((await s.call('POST', door, { token: b, body: { first: true } })).data.last, false); assert.equal((await s.call('POST', door, { token: b, body: { first: true } })).data.last, false); assert.equal(row().opened, undefined);
  assert.equal((await s.call('GET', door, { token: b })).data.first, true); assert.equal((await s.call('POST', door, { token: b, body: {} })).data.last, true);
  assert.equal((await s.call('GET', door, { token: b })).status, 410); assert.equal((await s.call('POST', door, { token: b, body: { first: true } })).status, 410);
  // Someone who isn't accepted yet: nothing is brought.
  const asks = (await s.call('POST', '/api/app/s/messages/3', { token: a, body: { media: { ...media, path: f(4, 'mp4') } } })).data.id; if (asks) assert.equal((await s.call('GET', `${M}/chat/1/open/${asks}`, { token: c })).status, 403);
});
run('later: one that couldn’t go because the database was busy goes the next time, once, and doesn’t hold the rest', async (s) => {
  const a = await s.person(1); await s.person(2); await s.person(3); const at = new Date(Date.now() + 30 * 60e3).toISOString();
  s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }, { follower_id: 3, followee_id: 1 }]);
  for (const [to, body] of [[2, 'first'], [3, 'second']]) assert.equal((await s.call('POST', `${M}/chat/${to}/later`, { token: a, body: { body, at } })).status, 200);
  s.db.rows('app_messages_later').forEach((r, i) => { r.send_at = new Date(Date.now() - 5000 + i * 1000).toISOString(); }); const said = () => s.db.rows('app_messages').map((m) => m.body);
  s.db.failing.set('app_message_blocks', 1); await clock(s); assert.deepEqual(said(), ['second']);
  await clock(s); await clock(s); assert.deepEqual(said(), ['second', 'first']);
});
run('a voice note sent again after its answer was lost is one voice note, and another one is another', async (s) => {
  const a = await s.person(1); await s.person(2); s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
  const say = (n) => s.call('POST', '/api/app/s/messages/2', { token: a, body: { media: { kind: 'voice', path: `dm/1/${String(n).repeat(8)}-2222-3333-4444-555555555555.m4a`, seconds: 4 } } });
  const first = (await say(1)).data.id; assert.ok(first); assert.equal((await say(1)).data.id, first); assert.equal(s.db.rows('app_messages').length, 1);
  assert.notEqual((await say(2)).data.id, first); assert.equal(s.db.rows('app_messages').length, 2);
});
