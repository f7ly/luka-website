// A new update: the owners' phones first, everyone an hour later; stopped, let out, taken back, and stopped by itself when it breaks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { release, stageOf, stopIfBroken, updateFor } from '../src/worker/app-releases.js';
const ago = (m) => new Date(Date.now() - m * 60e3).toISOString();
const up = (id, m) => ({ id, createdAt: ago(m), load: async () => ({ id, createdAt: ago(m), code: id }) });
const got = async (list, rollout, early) => (await updateFor(list, rollout, '6', { early })).code;

test('the owners get it at once, the others an hour later, however fast updates follow each other', async () => {
  const list = [up('c', 5), up('b', 40), up('a', 90)];
  assert.equal(await got(list, {}, true), 'c'); assert.equal(await got(list, {}, false), 'a');
  assert.equal(await got([up('c', 61), up('b', 100)], {}, false), 'c');
  assert.equal(await got([up('b', 5), up('a', 10)], {}, false), 'a', 'with nothing old enough: the oldest there is');
});
test('let out now, or stopped at the owners', async () => {
  const list = [up('b', 5), up('a', 90)];
  assert.equal(await got(list, release({}, '6', list[0], 'open'), false), 'b');
  const old = [up('b', 300), up('a', 900)]; const stopped = release({}, '6', old[0], 'stop');
  assert.equal(await got(old, stopped, false), 'a'); assert.equal(await got(old, stopped, true), 'b'); assert.equal(stageOf(stopped, '6', old[0]), 'stopped');
  assert.equal(await got(old, release(stopped, '6', old[0], 'open'), false), 'b');
});
test('taken back: everyone moves to the one before, as a new one; and never to one taken back earlier', async () => {
  const b = up('b', 200); const c = up('c', 100); const a = up('a', 900);
  let r = release({}, '6', b, 'back'); const first = await updateFor([b, a], r, '6', { early: true });
  assert.equal(first.code, 'a'); assert.notEqual(first.id, 'a'); assert.ok(Date.parse(first.createdAt) > Date.parse(b.createdAt));
  r = release(r, '6', c, 'back'); assert.equal(await got([c, b, a], r, false), 'a'); assert.equal(await got([c, b, a], r, true), 'a');
  assert.equal(await got([up('d', 1), c, b, a], r, true), 'd'); assert.equal(await got([up('d', 1), c, b, a], r, false), 'a');
});
test('it breaks on an owner’s phone while only they have it: it goes no further; what anybody else says stops nothing', async () => {
  const id = 'abcdef12-0000'; const files = { '/app-updates/6/manifest.json': { id, createdAt: ago(5) } };
  const env = { ASSETS: { fetch: async (q) => { const f = files[new URL(q.url).pathname]; return f ? new Response(JSON.stringify(f)) : new Response('', { status: 404 }); } } };
  const notes = []; const db = { select: async () => [{ id: 1 }, { id: 6 }], insert: async (table, row) => { notes.push(table); return [{ id: 1 }]; } };
  let saved = null; const run = (account, errors) => stopIfBroken({ db, env, url: new URL('https://app.lukahere.com/'), account, errors, read: async () => ({}), save: async (_d, r) => { saved = r; } });
  assert.equal(await run(7, [{ fatal: true, version: '1.0 · abcdef12' }]), false); assert.equal(await run(6, [{ version: '1.0 · abcdef12' }]), false); assert.equal(await run(6, [{ fatal: true, version: '1.0 · 99999999' }]), false); assert.equal(saved, null);
  assert.equal(await run(6, [{ screen: true, version: '1.0 · abcdef12' }]), true); assert.deepEqual(saved.gates[6].stopped, [id]); assert.ok(notes.length);
});
test('publishing keeps the last updates with their code, and drops older ones', () => {
  const root = mkdtempSync(join(tmpdir(), 'upd-')); mkdirSync(join(root, 'app/scripts'), { recursive: true }); mkdirSync(join(root, 'ota'));
  cpSync(new URL('../app/scripts/make-update.mjs', import.meta.url), join(root, 'app/scripts/make-update.mjs')); writeFileSync(join(root, 'config.json'), JSON.stringify({ runtimeVersion: '6' }));
  writeFileSync(join(root, 'ota/metadata.json'), JSON.stringify({ fileMetadata: { ios: { bundle: 'main.hbc', assets: [] } } })); const dir = join(root, 'public/app-updates/6'); const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const ids = []; for (let i = 0; i < 8; i++) { writeFileSync(join(root, 'ota/main.hbc'), 'code ' + i); execFileSync(process.execPath, [join(root, 'app/scripts/make-update.mjs'), join(root, 'ota'), join(root, 'config.json')]); ids.unshift(read('manifest.json').id); }
  assert.deepEqual(read('history.json').map((x) => x.id), ids.slice(0, 6)); assert.equal(read('previous.json').id, ids[1]);
  const bundles = readdirSync(dir).filter((f) => f.endsWith('.bundle')); assert.equal(bundles.length, 6); for (const id of ids.slice(1, 6)) { assert.ok(bundles.includes(id + '.bundle')); assert.equal(read(id + '.json').id, id); }
});
test('the phone asks: with its mark it gets the new one, without it the one before; the Studio lets it out for all', async () => {
  const { setup } = await import('./helpers.mjs'); const { handleAppApi } = await import('../src/worker/app-api.js'); const s = setup();
  try {
    const m = (id, min) => ({ id, createdAt: ago(min), runtimeVersion: '6', launchAsset: { url: `/app-updates/6/${id}.bundle` }, assets: [] });
    const files = { '/app-updates/6/manifest.json': m('new', 5), '/app-updates/6/previous.json': m('old', 90) };
    s.env.ASSETS = { fetch: async (q) => { const f = files[new URL(q.url).pathname]; return f ? new Response(JSON.stringify(f)) : new Response('', { status: 404 }); } };
    const ask = async (more = {}) => { const url = new URL('https://app.lukahere.com/api/app/updates/manifest'); const r = await handleAppApi(new Request(url, { headers: { 'expo-runtime-version': '6', 'expo-platform': 'ios', 'eas-client-id': 'p', ...more } }), s.env, url, { waitUntil() {} }); return (await r.text()).match(/\/6\/(\w+)\.bundle/)[1]; };
    assert.equal(await ask({ 'expo-extra-params': 'luka-first="1"' }), 'new'); assert.equal(await ask(), 'old');
    s.db.rowsOf('settings').length = 0; s.db.seed('settings', [{ key: 'app_rollout', value: JSON.stringify(release({}, '6', { id: 'new' }, 'open')) }]); assert.equal(await ask(), 'new');
  } finally { s.done(); }
});
