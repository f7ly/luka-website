// What's deleted takes its files with it: the list the database keeps, and accounts deleted from LuKa Studio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import { handleAppAdmin } from '../src/worker/app-api.js';
import { dropLeft } from '../src/worker/closed-files.js';
import { createSupabase, createSupabaseStorage } from '../src/worker/supabase-db.js';

test('files nobody uses any more are deleted, from the room each is in', async () => {
  const s = setup();
  try {
    s.db.rpcs.set('app_files_to_drop', () => ['dm/5/a.jpg', 'audio/x.m4a']);
    assert.equal(await dropLeft(createSupabase(s.env), createSupabaseStorage(s.env)), 2);
    const said = JSON.stringify(s.db.files); assert.match(said, /dm\/5\/a\.jpg/); assert.match(said, /audio\/x\.m4a/);
    s.db.rpcs.set('app_files_to_drop', () => []); const n = s.db.files.length;
    assert.equal(await dropLeft(createSupabase(s.env), createSupabaseStorage(s.env)), 0); assert.equal(s.db.files.length, n);
  } finally { s.done(); }
});

test('an account deleted from LuKa Studio goes whole, and an owner’s can’t be', async () => {
  const s = setup();
  try {
    await s.person(5); await s.person(6); s.wave(1, 5); s.db.rowsOf('app_listeners').find((l) => l.id === 6).owner_account = true;
    const go = (id, role = 'owner') => { const u = new URL('https://lukahere.com/api/admin/app/listeners/' + id); return handleAppAdmin(new Request(u, { method: 'DELETE' }), s.env, u, role, { waitUntil() {} }); };
    assert.equal((await go(5, 'support')).status, 403); assert.equal((await go(6)).status, 403); assert.equal((await go(19)).status, 404);
    assert.equal((await go(5)).status, 200);
    assert.ok(s.db.calls.some((c) => c.path.includes('/rpc/app_delete_account'))); assert.equal(s.db.rowsOf('app_waves').length, 0); assert.ok(s.db.rowsOf('app_listeners').some((l) => l.id === 6));
  } finally { s.done(); }
});

test('every place a file is saved puts it on the list, and is looked at before anything is deleted', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20270121_files_left.sql', import.meta.url), 'utf8');
  const used = sql.slice(sql.indexOf('function public.app_files_used'), sql.indexOf('-- The next ones to delete'));
  for (const m of sql.matchAll(/create trigger files_left after delete or update of ([\w, ]+) on (\w+)/g)) for (const col of m[1].split(', ')) assert.match(used, new RegExp('from ' + m[2] + ' t where[^\\n]*t\\.' + col + '\\b'), m[2] + '.' + col);
});
