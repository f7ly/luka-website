// The copies put aside: everything is in them, they open again, they're where no address leads, and only old ones go.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filesFor, keepDue, keepOn, shelf, unpack } from '../src/worker/keep.js';
import { isClosed } from '../src/worker/closed-files.js';
const box = () => { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async (k) => m.delete(k) }; };
const T = Date.parse('2026-12-29T06:00:00Z');
const rows = { app_waves: [{ id: 1, caption: 'موجة' }], app_tracks: Array.from({ length: 4500 }, (_, id) => ({ id })) };
const db = { rpc: async (n, a) => (n === 'app_keep_plan' ? Object.entries(rows).map(([name, r]) => ({ name, rows: r.length })) : Object.fromEntries(a.p_pages.map(([t, from, many]) => [t, rows[t].slice(from, from + many)]))) };
const store = (files = new Map()) => ({ files, put: async (n, b) => { files.set(n, b); }, get: async (n) => files.get(n), drop: async (l) => l.forEach((n) => files.delete(n)), list: async (p) => [...new Set([...files.keys()].filter((n) => n.startsWith(p)).map((n) => n.slice(p.length).split('/')[0]))] });

test('a whole copy: every row, in files that open again', async () => {
  const b = box(), s = store(new Map([['kept/2026-12-21T06-00/000.gz', 1], ['kept/2026-12-23T06-00/000.gz', 1]])); assert.equal(await keepDue(b, T), true); let n = 0; while (await keepOn({}, b, db, s)) assert.ok(++n < 20);
  const back = {}; for (const [name, bytes] of s.files) if (/12-29.*\/\d+\.gz$/.test(name)) for (const [t, r] of Object.entries(await unpack(bytes))) (back[t] ||= []).push(...r);
  assert.deepEqual(back, rows); assert.deepEqual((await unpack(s.files.get('kept/2026-12-29T06-00/whole.gz'))).rows, { app_waves: 1, app_tracks: 4500 });
  assert.ok(!s.files.has('kept/2026-12-21T06-00/000.gz')); assert.ok(s.files.has('kept/2026-12-23T06-00/000.gz'));
  assert.equal(await keepDue(b, T + 3600e3), false); assert.equal(await keepDue(b, T + 6 * 3600e3), true);
});
test('a file that doesn’t come back the same isn’t counted; it goes on from there', async () => {
  const b = box(), s = store(); await keepDue(b, T); await keepOn({}, b, db, s); const real = s.get; s.get = async () => { throw new Error('gone'); };
  await assert.rejects(keepOn({}, b, db, s)); assert.equal(b.m.get('keep').at, 0); assert.equal(b.m.get('kept'), undefined); s.get = real; assert.equal(await keepDue(b, T + 1000), true); while (await keepOn({}, b, db, s)); assert.equal(b.m.get('kept'), T);
});
test('small ones together, big ones in parts', () => assert.deepEqual(filesFor([{ name: 'a', rows: 5 }, { name: 'big', rows: 4500 }, { name: 'c', rows: 7 }]), [[['big', 0, 2000]], [['big', 2000, 2000]], [['big', 4000, 2000]], [['a', 0, 505], ['c', 0, 507]]]));
test('kept in the closed room only, and nothing else there can be touched', async () => {
  const real = globalThis.fetch; const calls = []; globalThis.fetch = async (u) => { calls.push(String(u)); return new Response('[]'); };
  try { const s = shelf({ SUPABASE_URL: 'https://one.test', SUPABASE_SERVICE_ROLE_KEY: 'k', DB_HOME: 'second' }); await s.put('kept/a/0.gz', new Uint8Array(1)); assert.match(calls[0], /one\.test\/storage\/v1\/object\/luka-private\/kept\//); await assert.rejects(s.drop(['waves/1/a.mp4'])); await assert.rejects(s.get('kept/../dm/1')); assert.equal(calls.length, 1); } finally { globalThis.fetch = real; }
  // Asked for through the site it's looked for among the open files, where it isn't.
  assert.equal(isClosed('kept/a/0.gz'), false);
});
