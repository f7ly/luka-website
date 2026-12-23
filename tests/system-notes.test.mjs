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
  assert.equal(notes.length, 1); assert.deepEqual([notes[0].kind, notes[0].data.why, notes[0].link], ['waveDown', 'gore', '/wave?id=9']);
});
