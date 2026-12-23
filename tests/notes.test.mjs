// Notes (who sees them), videos in a chat, and a group's invite link.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const N = '/api/app/w/notes'; const G = '/api/app/s/groups';
run('notes: followers, close friends, private and blocked; one each, and a day long', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3);
  s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
  const put = (body, audience = 'everyone') => s.call('PUT', N, { token: a, body: { body, audience } });
  const of = async (t) => (await s.call('GET', N + '/of/1', { token: t })).data.note?.body || '';
  assert.equal((await put('')).status, 400); assert.equal((await put('hello')).status, 200);
  assert.deepEqual((await s.call('GET', N, { token: b })).data.notes.map((n) => [n.body, n.person.id]), [['hello', 1]]);
  assert.equal((await s.call('GET', N, { token: c })).data.notes.length, 0); assert.equal(await of(c), 'hello');
  await put('mine', 'followers'); assert.equal(await of(b), 'mine'); assert.equal(await of(c), ''); assert.equal(s.db.rows('app_notes').length, 1);
  await put('few', 'close'); assert.equal(await of(b), '');
  s.db.seed('app_close_friends', [{ owner_id: 1, friend_id: 2 }]); assert.equal(await of(b), 'few');
  await put('all'); s.db.seed('app_message_blocks', [{ blocker_id: 1, blocked_id: 2 }]); assert.equal(await of(b), '');
  s.db.rows('app_notes')[0].expires_at = new Date(Date.now() - 1000).toISOString(); assert.equal(await of(c), '');
  await s.call('DELETE', N, { token: a }); assert.equal((await s.call('GET', N, { token: a })).data.mine, null);
});
run('chat: a video goes with its picture; another person’s file does not', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const id = '11111111-2222-3333-4444-555555555555';
  const send = (media) => s.call('POST', '/api/app/s/messages/2', { token: a, body: { body: '', media } });
  assert.equal((await send({ kind: 'video', path: `dm/2/${id}.mp4` })).status, 400);
  assert.equal((await send({ kind: 'video', path: `dm/1/${id}.mp4`, poster: `dm/1/${id}.jpg`, w: 720, h: 1280, seconds: 9 })).status, 200);
  const m = (await s.call('GET', '/api/app/s/messages/1', { token: b })).data.messages[0].media;
  assert.equal(m.kind, 'video'); assert.match(m.url, /\.mp4$/); assert.match(m.poster, /\.jpg$/); assert.equal(m.seconds, 9);
});
run('groups: the invite link lets people in; taking someone out or turning it off stops it', async (s) => {
  const a = await s.person(1); const b = await s.person(2); await s.person(3); const d = await s.person(4); const e = await s.person(5);
  const { id } = (await s.call('POST', G, { token: a, body: { people: [2, 3] } })).data;
  assert.equal((await s.call('POST', `${G}/${id}/invite`, { token: d })).status, 404);
  const { code } = (await s.call('POST', `${G}/${id}/invite`, { token: b })).data; assert.equal(code.length, 14);
  assert.equal((await s.call('POST', `${G}/${id}/invite`, { token: a })).data.code, code);
  const seen = (await s.call('GET', `${G}/invite/${code}`, { token: d })).data.group; assert.equal(seen.count, 3); assert.equal(seen.inside, false);
  assert.equal((await s.call('POST', `${G}/invite/${code}`, { token: d })).status, 200);
  assert.deepEqual((await s.call('GET', `${G}/${id}`, { token: d })).data.messages.map((m) => m.note), ['joined']);
  assert.equal((await s.call('DELETE', `${G}/${id}/invite`, { token: b })).status, 403);
  await s.call('DELETE', `${G}/${id}/people/4`, { token: a }); assert.equal((await s.call('POST', `${G}/invite/${code}`, { token: d })).status, 404);
  const next = (await s.call('POST', `${G}/${id}/invite`, { token: a })).data.code; assert.notEqual(next, code);
  s.db.seed('app_message_blocks', [{ blocker_id: 1, blocked_id: 5 }]); assert.equal((await s.call('POST', `${G}/invite/${next}`, { token: e })).status, 404);
});
run('appeal: once, only for your own taken-down wave; a person decides', async (s) => {
  const a = await s.person(1); const b = await s.person(2); s.wave(5, 1, { status: 'blocked', check_rules: 'gore' }); s.wave(6, 1); s.wave(7, 1, { status: 'removed', removed_at: new Date().toISOString() });
  const go = (id, t, words = 'It is a game') => s.call('POST', `/api/app/w/waves/${id}/appeal`, { token: t, body: { words } });
  assert.equal((await go(5, b)).status, 403); assert.equal((await go(6, a)).status, 400); assert.equal((await go(7, a)).status, 400, 'deleted by you');
  assert.equal((await go(5, a)).status, 200); assert.equal((await go(5, a)).status, 409);
  const seen = (await s.call('GET', '/api/app/w/waves/5/appeal', { token: a })).data; assert.equal(seen.state, 'waiting'); assert.equal(seen.words, 'It is a game');
  const { closeAppeal, waitingAppeals } = await import('../src/worker/wave-appeals.js'); const { createSupabase } = await import('../src/worker/supabase-db.js');
  const db = createSupabase(s.env); assert.equal((await waitingAppeals(db, 'x/')).length, 1); assert.equal(await closeAppeal(db, 5, 'refused'), true); assert.equal(await closeAppeal(db, 5, 'accepted'), false);
});
