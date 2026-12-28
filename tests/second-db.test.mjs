// Trying a second place for the database: pages go over once each, keys and sign-ins never do, and without its key nothing runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyOn, timeBoth } from '../src/worker/second-db.js';
const env = { SUPABASE_URL: 'https://one.test', SUPABASE_SERVICE_ROLE_KEY: 'k1', SUPABASE_PARIS_KEY: 'k2' };
const fakeDb = (plan) => { const box = { plan }; return { box, select: async () => [{ value: JSON.stringify(box.plan) }], upsert: async (_t, [r]) => { box.plan = JSON.parse(r.value); }, rpc: async (_n, x) => { (box.said ||= []).push(x); } }; };
const web = async (fn, say) => { const real = globalThis.fetch; const calls = []; globalThis.fetch = async (u, i = {}) => { calls.push([i.method || 'GET', String(u), i.headers]); return say?.(String(u), i) || new Response('[]', { status: 200 }); }; try { await fn(calls); } finally { globalThis.fetch = real; } };

test('each page goes over once, from one to the other with its own key; what’s secret stays', () => web(async (calls) => {
  const db = fakeDb({ pages: [['app_waves', '', 'id', 0], ['app_sessions', '', '', 0], ['app_private', '', '', 0], ['app_tracks', 'id,title', 'id', 1000]] });
  assert.equal(await copyOn(env, db), 4); assert.equal(calls.length, 4);
  // (They go side by side: found by what they are, not by their turn.)
  const reads = calls.filter((c) => c[0] === 'GET'); const puts = calls.filter((c) => c[0] === 'POST'); assert.equal(reads.length, 2); assert.equal(puts.length, 2);
  assert.match(reads[0][1], /^https:\/\/one\.test\/rest\/v1\/app_waves\?select=\*&order=id&limit=1000&offset=0$/); assert.match(reads[1][1], /select=id,title.*offset=1000/); for (const c of reads) assert.equal(c[2].apikey, 'k1');
  for (const c of puts) { assert.doesNotMatch(c[1], /one\.test/); assert.equal(c[2].apikey, 'k2'); }
  assert.equal(db.box.plan.at, 4); assert.equal(await copyOn(env, db), 0); assert.equal(calls.length, 4);
}));
test('one that fails is noted without what was in it; no key or no plan: nothing', () => web(async (calls) => {
  const db = fakeDb({ pages: [['app_waves', '', '', 0]] }); await copyOn(env, db); assert.deepEqual(db.box.plan.failed, [['app_waves', 0, 'write 409 23505']]); const n = calls.length;
  assert.equal(await copyOn({ ...env, SUPABASE_PARIS_KEY: '' }, fakeDb({ pages: [['app_waves', '', '', 0]] })), 0); assert.equal(await copyOn(env, fakeDb(null)), 0); assert.equal(calls.length, n);
}, (u, i) => (i.method === 'POST' ? new Response(JSON.stringify({ code: '23505', details: 'secret words' }), { status: 409 }) : null)));
test('both are timed only when asked', async () => {
  const NEAR_DB = { idFromName: (n) => n, get: () => ({ fetch: async () => new Response('') }) }; const db = fakeDb({ measure: true });
  const out = await timeBoth({ ...env, NEAR_DB }, 'KWI', db); assert.deepEqual(Object.keys(out).sort(), ['first', 'second']); assert.equal(db.box.said.length, 2); assert.equal(await timeBoth({ ...env, NEAR_DB }, 'KWI', fakeDb({})), null);
});
