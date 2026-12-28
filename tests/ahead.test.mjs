import test from 'node:test';
import assert from 'node:assert/strict';
import { Ahead, moved } from '../src/worker/ahead.js';
import { NearDb, runsNearDb } from '../src/worker/near-db.js';
const { setup } = await import('./helpers.mjs');
const box = () => { const kept = new Map(); return { kept, get: async (k) => kept.get(k), put: async (k, v) => { kept.set(k, structuredClone(v)); }, list: async () => new Map(kept), delete: async (l) => { l.forEach((k) => kept.delete(k)); } }; };

test('a page opened after a quiet while asks its questions together, and answers the same', async () => {
  const s = setup();
  try {
    for (const f of ['app_follow_counts', 'app_repost_line']) s.db.rpcs.set(f, () => []);
    const a = await s.person(1); await s.person(2); s.wave(1, 2); const storage = box();
    const open = async (path, token = a) => {
      const near = new NearDb({ waitUntil() {}, storage }, s.env); // (a new one: nothing in its memory)
      const real = globalThis.fetch; let deep = 0; let at = 0; let going = 0;
      globalThis.fetch = async (...x) => { if (!going++) { deep++; } at++; try { await new Promise((z) => setTimeout(z, 12)); return await real(...x); } finally { going--; } };
      try { const r = await near.fetch(new Request('https://app.lukahere.com/api/app/' + path, { headers: { authorization: 'Bearer ' + token } })); return { status: r.status, text: await r.text(), deep, at }; } finally { globalThis.fetch = real; }
    };
    const first = await open('w/profile/person/2'); assert.equal(first.status, 200);
    const again = await open('w/profile/person/2'); assert.equal(again.text, first.text); assert.ok(again.deep < first.deep, again.deep + ' waits, was ' + first.deep);
    // What changed since shows.
    s.wave(2, 2, { caption: 'new' }); assert.equal(JSON.parse((await open('w/profile/person/2')).text).waves.length, 2);
    // Only the questions are written down: no way in, no answers, nobody's token.
    const said = JSON.stringify([...storage.kept]); assert.ok(storage.kept.size); assert.ok(!said.includes(a)); assert.doesNotMatch(said, /token_hash|app_sessions|@/);
    // Someone else, or no one, gets nothing by it.
    assert.equal((await open('me', 'not-a-token')).status, 401);
  } finally { s.done(); }
});
test('an hour ago moves with the clock; when something was made does not', () => {
  const then = Date.parse('2026-12-28T10:00:00.500Z'); const now = then + 2 * 36e5;
  assert.equal(moved('at=gt.2026-12-28T09:00:00.400Z', then, now), 'at=gt.2026-12-28T11:00:00.500Z');
  assert.equal(moved('at=gt.2026-12-28T09%3A00%3A00.400Z', then, now), 'at=gt.2026-12-28T11%3A00%3A00.500Z');
  assert.equal(moved('at=lt.2026-12-28T08:13:27.000Z', then, now), 'at=lt.2026-12-28T08:13:27.000Z');
});
test('searches are not remembered, and old pages are forgotten', async () => {
  let now = 1e12; const storage = box(); const ahead = new Ahead(storage, () => now); const ask = (p, method = 'GET') => ahead.key(new Request('https://x.test' + p, { method }), new URL('https://x.test' + p));
  assert.equal(await ask('/api/app/w/search?q=a'), null); assert.equal(await ask('/api/app/w/feed', 'POST'), null); const key = await ask('/api/app/w/feed'); assert.match(key, /^page:[0-9a-f]{28}$/);
  ahead.learn(key, [{ kind: 'get', name: 'app_waves', said: 'id=eq.1' }, { kind: 'get', name: 'app_follows', said: 'id=eq.1' }]); assert.equal(storage.kept.size, 1);
  now += 15 * 864e5; await ahead.clean(); assert.equal(storage.kept.size, 0);
});
test('the security page and the theme run beside the database too', () => { for (const p of ['me/security', 'me/theme', 'version']) assert.ok(runsNearDb('/api/app/' + p), p); assert.ok(!runsNearDb('/api/app/me/password')); });
