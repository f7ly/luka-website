// The database in one place and the files in another: each thing is asked where it is, nothing is written while it moves, and rows are never in two places.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSupabase, createSupabaseStorage } from '../src/worker/supabase-db.js';
import { dropLeft, leaveFiles } from '../src/worker/closed-files.js';
import { copyOn, keepCopying } from '../src/worker/second-db.js';
import { nearOf } from '../src/worker/db-home.js';
const base = { SUPABASE_URL: 'https://one.test', SUPABASE_SERVICE_ROLE_KEY: 'k1', SUPABASE_PARIS_KEY: 'k2' };
const web = async (say, fn) => { const real = globalThis.fetch; const calls = []; globalThis.fetch = async (u, i = {}) => { const c = { url: String(u), method: i.method || 'GET', key: i.headers?.apikey, body: i.body }; calls.push(c); return new Response(JSON.stringify(say?.(c) ?? []), { status: 200 }); }; try { await fn(calls); } finally { globalThis.fetch = real; } };

test('in its second place: rows there with that key, files and sign-ins where they were', () => web(null, async (calls) => {
  const env = { ...base, DB_HOME: 'second' }; const db = createSupabase(env);
  await db.select('app_waves', 'select=id'); await db.insert('app_likes', [{ a: 1 }]); await db.rpc('app_reads', {}); for (const c of calls) { assert.doesNotMatch(c.url, /one\.test/); assert.equal(c.key, 'k2'); }
  calls.length = 0; await db.rpc('app_auth_person', {}); await db.rpc('app_new_files', {}); await createSupabaseStorage(env).list('waves/'); for (const c of calls) { assert.match(c.url, /one\.test/); assert.equal(c.key, 'k1'); }
  assert.equal(nearOf(env).hint, 'weur'); assert.notEqual(nearOf(env).one, nearOf(base).one); assert.equal(nearOf(base).hint, 'oc');
}));
test('without its key it stops, and never goes back to the first', () => { assert.throws(() => createSupabase({ ...base, SUPABASE_PARIS_KEY: '', DB_HOME: 'second' })); });
test('on its way: read, not written; the copying takes everything and goes on', () => web((c) => (c.url.includes('/settings?') && c.method === 'GET' ? [{ value: JSON.stringify({ pages: [['app_sessions', '', 'id', 0], ['app_track_prints', '', 'id', 200, 200]] }) }] : []), async (calls) => {
  const env = { ...base, DB_HOME: 'moving' }; const db = createSupabase(env);
  await db.select('app_waves', 'select=id'); await db.rpc('app_reads', {}); const n = calls.length;
  for (const write of [() => db.insert('app_likes', [{}]), () => db.update('app_likes', 'id=eq.1', {}), () => db.remove('app_likes', 'id=eq.1'), () => db.rpc('app_delete_account', {})]) await assert.rejects(write(), (e) => e.unsure && e.status === 503);
  assert.equal(calls.length, n); assert.equal(await copyOn(env), 2);
  const puts = calls.filter((c) => c.key === 'k2'); assert.equal(puts.length, 2); assert.ok(puts[0].url.endsWith('/app_sessions')); assert.ok(calls.some((c) => /app_track_prints.*limit=200&offset=200/.test(c.url)));
  assert.equal(await copyOn({ ...env, DB_HOME: 'second' }), 0); assert.equal(keepCopying({ ...env, DB_HOME: 'second', NEAR_DB: {} }), null);
}));
test('files nothing uses: this one says which, that one what is there, and only that goes', () => web((c) => (c.url.endsWith('/app_files_due') ? ['dm/1/a.jpg', 'dm/1/b.jpg'] : c.url.endsWith('/app_files_inside') ? ['dm/1/a.jpg'] : c.url.endsWith('/app_files_of') ? ['waves/5/x.mp4'] : []), async (calls) => {
  const env = { ...base, DB_HOME: 'second' }; const db = createSupabase(env); assert.equal(await dropLeft(db, createSupabaseStorage(env)), 1);
  const at = (n) => calls.find((c) => c.url.endsWith(n)); assert.equal(at('app_files_due').key, 'k2'); assert.equal(at('app_files_inside').key, 'k1'); assert.deepEqual(JSON.parse(at('app_files_gone').body), { p_paths: ['dm/1/a.jpg', 'dm/1/b.jpg'], p_inside: ['dm/1/a.jpg'] });
  assert.ok(!calls.some((c) => c.method === 'DELETE' && /b\.jpg/.test(c.body))); assert.ok(!calls.some((c) => c.url.endsWith('app_files_to_drop')));
  await leaveFiles(db, 5); assert.deepEqual(JSON.parse(calls.at(-1).body), [{ path: 'waves/5/x.mp4' }]); assert.equal(calls.at(-1).key, 'k2');
  const n = calls.length; await leaveFiles(createSupabase(base), 5); assert.equal(calls.length, n);
}));
