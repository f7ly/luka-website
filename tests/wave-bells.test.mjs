// The bell on a profile: a new wave of theirs is said to whoever turned it on, and only to who may see it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { settleWave } from '../src/worker/wave-gate.js';
import { createSupabase } from '../src/worker/supabase-db.js';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
let next = 900;
const out = async (s, over = {}) => { const id = next++; s.db.rows('app_waves').push({ id, kind: 'photo', account_id: 1, status: 'checking', check_rules: 'ok', visibility: 'everyone', people: [], caption: '', created_at: new Date().toISOString(), ...over }); const db = createSupabase(s.env); assert.equal(await settleWave(db, id), 'live'); await settleWave(db, id); return s.db.rows('app_alerts').filter((a) => a.link === '/wave?id=' + id); };

run('bell: on and off, and the profile says so', async (s) => {
  await s.person(1); const b = await s.person(2);
  const bell = async () => (await s.call('GET', '/api/app/w/profile/person/1', { token: b })).data.bell;
  assert.equal(await bell(), false);
  assert.equal((await s.call('PUT', '/api/app/w/bell/1', { token: b })).data.on, true); await s.call('PUT', '/api/app/w/bell/1', { token: b });
  assert.equal(await bell(), true); assert.equal(s.db.rows('app_wave_bells').length, 1);
  const said = await out(s); assert.deepEqual(said.map((a) => [a.listener_id, a.note.kind]), [[2, 'newWave']]);
  await s.call('DELETE', '/api/app/w/bell/1', { token: b });
  assert.equal(await bell(), false); assert.equal((await out(s)).length, 0);
  assert.equal((await s.call('PUT', '/api/app/w/bell/2', { token: b })).status, 400);
});

run('bell: only what they may see rings, once', async (s) => {
  await s.person(1); const b = await s.person(2); const c = await s.person(3);
  await s.call('PUT', '/api/app/w/bell/1', { token: b }); await s.call('PUT', '/api/app/w/bell/1', { token: c });
  await s.call('PUT', '/api/app/people/1/follow', { token: b });
  const who = async (over) => (await out(s, over)).map((a) => a.listener_id).sort();
  assert.deepEqual(await who(), [2, 3]); assert.deepEqual(await who({ visibility: 'followers' }), [2]); assert.deepEqual(await who({ visibility: 'me' }), []);
  assert.deepEqual(await who({ visibility: 'friends' }), []);
  s.db.rows('app_close_friends').push({ owner_id: 1, friend_id: 3 }); assert.deepEqual(await who({ visibility: 'friends' }), [3]);
  const tagged = await out(s, { people: [3] }); assert.deepEqual(tagged.map((a) => [a.listener_id, a.title]).sort(), [[2, 'New wave'], [3, 'You were tagged']]);
  s.db.rows('app_wave_settings').push({ account_id: 1, private: true }); assert.deepEqual(await who(), [2]);
});

run('bell: not for a private account you don’t follow, nor across a block', async (s) => {
  const a = await s.person(1); const b = await s.person(2);
  s.db.rows('app_wave_settings').push({ account_id: 1, private: true });
  assert.equal('bell' in (await s.call('GET', '/api/app/w/profile/person/1', { token: b })).data, false);
  assert.equal((await s.call('PUT', '/api/app/w/bell/1', { token: b })).status, 403);
  s.db.rows('app_wave_settings')[0].private = false;
  await s.call('PUT', '/api/app/w/bell/1', { token: b });
  await s.call('POST', '/api/app/s/messages/2/block', { token: a });
  assert.equal((await out(s)).length, 0); assert.equal((await s.call('PUT', '/api/app/w/bell/1', { token: b })).status, 404);
});
