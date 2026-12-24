// What was kept on the phone before each account had its own belongs to the first account added there, and to no other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDb, newPhone, openApp } from './app-lib.mjs';
import { setup } from './helpers.mjs';
import { createHash } from 'node:crypto';

const at = '2026-12-10T10:00:00.000Z';
const draft = (id, extra = {}) => ({ id, media: [{ uri: 'https://x/' + id + '.jpg', type: 'photo', width: 1, height: 1 }], title: '', caption: id, savedAt: at, ...extra });
const FIRST = [6, '2026-12-01T00:00:00Z'];

test('old drafts: the first account only, whichever is open; none is thrown away', async () => {
  const p = newPhone(); p.kv.set('luka.waveDrafts', JSON.stringify([draft('old')]));
  const app = await openApp(p); const D = await app.lib('waveDraft'); const W = await app.lib('who');
  const seen = async () => (await D.listDrafts()).map((d) => d.id);
  app.as(19); assert.deepEqual(await seen(), [], 'not known yet: nobody');
  await W.setFirst(...FIRST);
  assert.deepEqual(await seen(), []); app.as(1); assert.deepEqual(await seen(), []);
  await D.saveDraft(draft('mine')); assert.deepEqual(await seen(), ['mine']);
  app.as(6); assert.deepEqual(await seen(), ['old']);
  // Closed, opened as another, and told something else by the server: it stays as it was.
  const again = await openApp(p); const E = await again.lib('waveDraft'); const X = await again.lib('who');
  await X.setFirst(19, '2026-12-24T00:00:00Z'); again.as(19); assert.deepEqual((await E.listDrafts()).map((d) => d.id), []);
  again.as(6); assert.deepEqual((await E.listDrafts()).map((d) => d.id), ['old']);
  assert.equal(JSON.parse(p.kv.get('luka.waveDrafts')).length, 2);
});
test('never on an account made after the draft', async () => {
  const p = newPhone(); p.kv.set('luka.waveDrafts', JSON.stringify([draft('old')]));
  const app = await openApp(p); const D = await app.lib('waveDraft'); await (await app.lib('who')).setFirst(6, '2026-12-20T00:00:00Z');
  app.as(6); assert.deepEqual(await D.listDrafts(), []); assert.ok(p.kv.get('luka.waveDrafts').includes('old'));
});
test('old story drafts: the first account only', async () => {
  for (const db of [null, newDb()]) {
    const p = newPhone(); p.db = db; const data = { items: [] };
    if (db) { db.execSync('CREATE TABLE IF NOT EXISTS story_drafts (id INTEGER PRIMARY KEY, at INTEGER, cover TEXT, data TEXT)'); db.runSync('INSERT INTO story_drafts (at, cover, data) VALUES (?, ?, ?)', Date.parse(at), '', JSON.stringify(data)); }
    else p.kv.set('luka.storyDrafts', JSON.stringify([{ id: 1, at: Date.parse(at), cover: '', data }]));
    const app = await openApp(p); const L = await app.lib('localData'); await (await app.lib('who')).setFirst(...FIRST);
    app.as(19); assert.equal(L.storyDrafts().length, 0); app.as(6); assert.equal(L.storyDrafts().length, 1);
  }
});
test('the wave left half made: offered to the first account, and left alone by the others', async () => {
  const p = newPhone(); p.kv.set('luka.waveUnsaved', JSON.stringify(draft('left', { savedAt: new Date().toISOString() })));
  const app = await openApp(p); const D = await app.lib('waveDraft'); await (await app.lib('who')).setFirst(...FIRST);
  app.as(19); assert.equal(await D.takeUnsaved(), null); assert.ok(p.kv.get('luka.waveUnsaved'), 'still there');
  app.as(6); assert.equal((await D.takeUnsaved())?.id, 'left');
});
test('a wave and a song on their way, with no owner written: the first account’s', async () => {
  const p = newPhone(); p.files.add('file:///app/wave-keep/a-0.mp4');
  p.kv.set('luka.waveUpload', JSON.stringify({ draft: draft('a'), cover: '', list: '', ext: 'mp4', main: { uri: 'file:///app/wave-keep/a-0.mp4', type: 'video/mp4' }, extra: [], poster: null, body: {}, at: Date.now() }));
  p.kv.set('luka.songUploads', JSON.stringify([{ id: 5, title: 's', uri: 'x', state: 'failed', part: 0 }]));
  const app = await openApp(p); const U = await app.lib('waveUpload'); const S = await app.lib('songUpload'); await (await app.lib('who')).setFirst(...FIRST);
  app.as(19); await U.wakeUpload('t19'); await S.wakeSongs('t19');
  assert.equal(U.useUpload(), null); assert.deepEqual(Object.keys(S.useSongJobs()), []); assert.ok(p.kv.get('luka.waveUpload'));
  app.as(6); await U.wakeUpload('t6'); await S.wakeSongs('t6');
  assert.equal(U.useUpload()?.state, 'failed'); assert.deepEqual(Object.keys(S.useSongJobs()), ['5']);
});
test('the server says which account was first on this phone', async () => {
  const s = setup();
  try {
    const secret = 'd'.repeat(40); const hash = createHash('sha256').update('device:' + secret).digest('base64url');
    for (const id of [1, 6, 19]) await s.person(id, { created_at: '2026-12-0' + (id % 7 + 1) + 'T00:00:00Z' });
    s.db.seed('app_devices', [19, 6, 1].map((id, i) => ({ device_hash: hash, listener_id: id, last_seen: '2026-12-2' + (4 - i) + 'T00:00:00Z' })));
    s.db.seed('app_active_days', [{ day: '2026-12-24', device_hash: hash, listener_id: 19 }, { day: '2026-12-09', device_hash: hash, listener_id: 6 }, { day: '2026-12-23', device_hash: hash, listener_id: 1 }, { day: '2026-12-01', device_hash: 'other', listener_id: 1 }]);
    const ask = async () => (await s.call('GET', '/api/app/device/accounts', { headers: { 'x-luka-device': secret } })).data;
    assert.equal((await ask()).first.id, 6);
    s.db.rows('app_active_days').length = 0; assert.equal((await ask()).first.id, 1, 'unknown: one account, the oldest');
    assert.ok(!('created_at' in (await ask()).accounts[0]));
  } finally { s.done(); }
});
