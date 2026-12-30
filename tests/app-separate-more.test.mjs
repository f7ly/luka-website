// What one account began doesn't end up with the one you moved to meanwhile.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newDb, newPhone, openApp, until } from './app-lib.mjs';

test('waves being kept for later stay with the account that asked for them', async () => {
  const p = newPhone(); p.db = newDb(); const app = await openApp(p); const O = await app.lib('offlineWaves');
  const wave = (id) => ({ id, kind: 'video', video: `https://x/${id}.mp4`, poster: '', photos: [], trackId: null });
  let moved = false; p.feed = async () => { if (p.fetched?.length && !moved) { moved = true; await O.loadOffline('token-of-second'); } return { waves: [wave(1 + (p.fetched?.length || 0)), wave(50 + (p.fetched?.length || 0))].slice(0, 1) }; };
  await O.loadOffline('token-of-first'); await O.fetchOffline(3, 'token-of-first', () => undefined);
  assert.ok(moved); assert.deepEqual(O.offlineWaves(), []);
  await O.loadOffline('token-of-first'); assert.deepEqual(O.offlineWaves().map((w) => w.id), [1]);
});

test('a note saved by one account isn’t shown as the other’s', async () => {
  const p = newPhone(); let done; const app = await openApp(p); const N = await app.lib('notes');
  p.answer = async (path, o) => (o?.method === 'PUT' ? new Promise((ok) => { done = () => ok({ note: { body: 'A', until: '2999-01-01' } }); }) : { mine: null, notes: [] });
  N.loadNotes('a'); const saving = N.saveNote('a', { body: 'A', trackId: null, audience: 'friends' }); await until(() => done);
  N.loadNotes('b'); done(); await saving; await new Promise((r) => setTimeout(r, 10)); assert.equal(N.useNotes().mine, null);
  N.loadNotes('a'); const again = N.saveNote('a', { body: 'A', trackId: null, audience: 'friends' }); done(); await again; assert.equal(N.useNotes().mine.body, 'A');
});
