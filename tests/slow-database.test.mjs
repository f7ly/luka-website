import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leanCatalog } from '../src/worker/app-api.js';
const rowsOf = (table, title) => (table === 'settings' ? [{ value: title, key: 'catalog_version' }] : table === 'app_artists' ? [{ id: 1, name: 'A', account_id: null }] : []);
const dbWith = (title, wait = 0, fail = false) => { const say = async (v) => { if (wait) await new Promise((r) => setTimeout(r, wait)); if (fail) throw new Error('down'); return v; };
  return { select: (t) => say(rowsOf(t, title)), rpc: () => say([{ id: 1, artist_id: 1, title, kind: 'song', media_url: 'x' }]), count: () => say(0) }; };
test('a database that is slow or down never holds the songs: the last list is given, and the new one comes behind it', async () => {
  const jobs = []; const ctx = { waitUntil: (j) => jobs.push(j) };
  assert.match((await leanCatalog({}, dbWith('one'), ctx)).text, /"title":"one"/);
  const began = Date.now(); assert.match((await leanCatalog({}, dbWith('two', 300), ctx, 40)).text, /"title":"one"/); assert.ok(Date.now() - began < 250);
  assert.match((await leanCatalog({}, dbWith('three', 0, true), ctx, 40)).text, /"title":"one"/);
  await Promise.all(jobs); await new Promise((r) => setTimeout(r, 700));
  assert.match((await leanCatalog({}, dbWith('two'), ctx)).text, /"title":"two"/);
});
test('the rounds read only what is new', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20270201_lighter_rounds.sql', import.meta.url), 'utf8');
  assert.match(sql, /fresh as materialized/); assert.match(sql, /except select x\.track_id/); assert.equal(sql.match(/from public, anon, authenticated/g).length, 2);
});
