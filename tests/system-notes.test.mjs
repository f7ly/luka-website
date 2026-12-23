// System notifications: what LuKaMusic itself tells an account.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { systemNote } from '../src/worker/system-notes.js';
import { settleWave } from '../src/worker/wave-gate.js';
import { createSupabase } from '../src/worker/supabase-db.js';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });

run('system: kept for its own account, counted in the badge, read once the page is seen', async (s) => {
  const a = await s.person(1); const b = await s.person(2);
  const db = createSupabase(s.env);
  await systemNote(db, 1, 'waveDown', { why: 'nudity' }, { link: '/wave?id=5' });
  await systemNote(db, 1, 'waveDeleted'); await systemNote(db, 1, 'nothing like this');
  const badge = async (token) => (await s.call('GET', '/api/app/w/badge', { token })).data.system;
  assert.equal((await badge(a)).unread, 2); assert.equal((await badge(a)).last.kind, 'waveDeleted'); assert.equal((await badge(b)).unread, 0);
  assert.equal(s.db.rows('app_alerts').length, 1, 'what you did yourself doesn’t ring');
  const list = (await s.call('GET', '/api/app/w/system', { token: a })).data.notes;
  assert.deepEqual(list.map((n) => n.kind), ['waveDeleted', 'waveDown']); assert.equal(list[1].data.why, 'nudity');
  await s.call('DELETE', '/api/app/w/system/' + list[0].id, { token: b });
  assert.equal((await s.call('GET', '/api/app/w/system', { token: a })).data.notes.length, 2, 'only your own');
  await s.call('DELETE', '/api/app/w/system/' + list[0].id, { token: a });
  await s.call('POST', '/api/app/w/system/read', { token: a });
  assert.deepEqual([(await badge(a)).unread, (await badge(a)).last.kind], [0, 'waveDown']);
});

run('system: a wave against the rules is told once, with the reason', async (s) => {
  await s.person(1);
  s.db.seed ? s.db.seed('app_waves', [{ id: 9, kind: 'video', account_id: 1, status: 'checking', check_rules: 'gore' }]) : s.db.rows('app_waves').push({ id: 9, kind: 'video', account_id: 1, status: 'checking', check_rules: 'gore', created_at: new Date().toISOString() });
  const db = createSupabase(s.env);
  assert.equal(await settleWave(db, 9), 'blocked'); await settleWave(db, 9);
  const notes = s.db.rows('app_system_notes');
  assert.equal(notes.length, 1); assert.deepEqual([notes[0].kind, notes[0].data.why, notes[0].link], ['waveDown', 'gore', '/wave-appeal?id=9']);
});

run('rules: doubtful waits for a person, whose answer reaches the maker; bad words in a comment go', async (s) => {
  const a = await s.person(1); const b = await s.person(2); let score = 0.7;
  s.env.AI = { run: async (_, input) => ({ answers: Object.fromEntries(Object.keys(input.questions).map((k) => [k, { noul: k === 'p_danger' ? score : k === 'w_harass' && /كلب/.test(input.state.text) ? 0.95 : 0.01 }])) }) };
  const post = async (n) => (await s.call('POST', '/api/app/w/waves', { token: a, body: { video: `waves/1/p${n}.jpg`, photos: [], caption: 'x', duration: 10 } })).data.wave.id;
  const one = await post(1);
  const row = (id) => s.db.rows('app_waves').find((w) => w.id === id);
  assert.equal(row(one).status, 'review'); assert.equal((await s.call('GET', '/api/app/w/waves/' + one, { token: b })).status, 404);
  assert.equal(s.db.rows('app_system_notes').find((n) => n.kind === 'waveHeld').data.why, 'danger');
  score = 0; const two = await post(2); assert.equal(row(two).status, 'live');
  await s.call('POST', `/api/app/w/waves/${two}/comments`, { token: b, body: { body: 'يا كلب' } });
  await s.call('POST', `/api/app/w/waves/${two}/comments`, { token: b, body: { body: 'حلو' } });
  assert.deepEqual(s.db.rows('app_wave_comments').map((c) => c.body), ['حلو']);
  assert.equal(s.db.rows('app_system_notes').find((n) => n.kind === 'commentDown').account_id, 2);
  score = 0.99; for (const n of [3, 4, 5]) assert.equal(row(await post(n)).status, 'blocked');
  assert.equal((await s.call('POST', '/api/app/w/upload', { token: a, body: { ext: 'mp4' } })).status, 403, 'three in a week: a day’s rest');
  assert.equal(s.db.rows('app_system_notes').filter((n) => n.kind === 'postingRest').length, 1);
});
