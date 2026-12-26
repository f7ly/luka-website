// What's posted is looked at once, whatever it is and however old, and what came out is kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { createSupabase } from '../src/worker/supabase-db.js';
import { contentIdApi } from '../src/worker/content-id.js';
import { lookAgain } from '../src/worker/judge.js';
import { settleWave } from '../src/worker/wave-gate.js';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const says = (n) => ({ AI: { run: async (_m, o) => ({ answers: Object.fromEntries(Object.keys(o.questions).map((k) => [k, { value: n, score: n, probability: n, likelihood: n, noul: n }])) }) } });
const results = (s, env, items) => contentIdApi('/api/app/contentid/results', 'POST', null, null, { db: createSupabase(s.env), env: { ...s.env, ...env }, reply: (x) => x, body: async () => ({ items }) });

run('a story video is looked at as a story: written on it, not on a wave, and one against the rules comes down', async (s) => {
  await s.person(1); const rows = () => s.db.rows('app_stories');
  s.db.seed('app_stories', [{ id: 11, account_id: 1, kind: 'video', status: 'live', poster_path: 'p' }, { id: 12, account_id: 1, kind: 'video', status: 'live', poster_path: 'p' }]);
  await results(s, says(0), [{ kind: 'story', id: 11, frames: ['AAAA'] }]); await results(s, says(1), [{ kind: 'story', id: 12, frames: ['AAAA'] }]);
  assert.deepEqual(rows().map((r) => [r.status, Boolean(r.content_checked_at), 'check_rules' in r]), [['live', true, false], ['removed', true, false]]);
  assert.deepEqual(s.db.rows('app_safety_log').map((r) => [r.kind, r.ref_id, r.result]), [['story', 11, 'ok'], ['story', 12, 'down']]);
});
run('a wave from before the looks began is looked at too', async (s) => {
  await s.person(1); s.wave(5, 1, { kind: 'photo', check_rules: null, created_at: '2026-01-01T00:00:00Z' }); const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => (/\/object\/luka-(media|private)\//.test(String(u)) ? new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'image/jpeg' } }) : real(u, o));
  try { await lookAgain({ ...s.env, ...says(0) }, createSupabase(s.env), settleWave); } finally { globalThis.fetch = real; }
  assert.equal(s.db.rows('app_waves')[0].check_rules, 'ok');
});
