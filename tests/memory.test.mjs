import test from 'node:test';
import assert from 'node:assert/strict';
import { Memory, TABLES, tablesOf } from '../src/worker/memory.js';
import { NearDb, nearDb } from '../src/worker/near-db.js';
const { setup } = await import('./helpers.mjs');

test('the same question is asked once, until something it is about is written', async () => {
  let now = 0; const m = new Memory(() => now); let asked = 0;
  const ask = () => m.read(tablesOf('app_waves', 'select=id,app_listeners(id)'), 'q', async () => { asked++; return [{ id: asked }]; });
  const one = await ask(); one[0].id = 99;
  assert.equal((await ask())[0].id, 1, 'what one changes in its rows never shows in another\'s'); assert.equal(asked, 1);
  await m.write('app_messages', 'POST', async () => {}); await ask(); assert.equal(asked, 1);
  await m.write('app_wave_likes', 'POST', async () => {}); await ask(); assert.equal(asked, 2, 'a like changes the count on the wave');
  await m.write('app_listeners', 'PATCH', async () => {}); await ask(); assert.equal(asked, 3, 'joined tables count');
  await m.call('app_something_new', {}, async () => {}); await ask(); assert.equal(asked, 4, 'an unknown function drops all');
  m.forget(); await ask(); assert.equal(asked, 5); now = 46e3; await ask(); assert.equal(asked, 6, 'never kept long');
});

test('an answer that was on its way while something was written is not kept, nor is a failure', async () => {
  const m = new Memory(); let done; const slow = m.read(['app_waves'], 'q', () => new Promise((ok) => { done = ok; }));
  await m.write('app_waves', 'PATCH', async () => {}); done(['old']); await slow;
  assert.deepEqual(await m.read(['app_waves'], 'q', async () => ['new']), ['new']);
  await assert.rejects(m.read(['app_waves'], 'z', async () => { throw new Error('no'); }));
  assert.deepEqual(await m.read(['app_waves'], 'z', async () => ['yes']), ['yes']);
});

test('beside the database: a block, a like and a sign-out show at once, and a page asked again asks nothing', async () => {
  const s = setup();
  try {
    for (const f of ['app_follow_counts', 'app_repost_line']) s.db.rpcs.set(f, () => []);
    const a = await s.person(1); const b = await s.person(2); s.wave(1, 2);
    const waiting = []; const near = new NearDb({ waitUntil(p) { waiting.push(p); } }, s.env);
    const env = { ...s.env, NEAR_DB: { idFromName: (n) => n, get: () => ({ fetch: (r, o) => near.fetch(r instanceof Request ? r : new Request(r, o)) }) } };
    const call = async (method, path, token, body) => {
      const url = new URL('https://app.lukahere.com/api/app/' + path);
      const r = await nearDb(new Request(url, { method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, url, { waitUntil(p) { waiting.push(p); } });
      await Promise.all(waiting.splice(0)); return { status: r.status, data: await r.json().catch(() => null) };
    };
    assert.equal((await call('GET', 'w/profile/person/2', a)).data.waves.length, 1);
    await call('GET', 'w/profile/person/2', a);
    const real = globalThis.fetch; let trips = 0; globalThis.fetch = (...x) => { if (!String(x[0]?.url || x[0]).includes('app_profile_views')) trips++; /* the visit itself is written down */ return real(...x); };
    await call('GET', 'w/profile/person/2', a); assert.equal(trips, 0); globalThis.fetch = real;
    await call('POST', 'w/waves/1/like', a, {});
    assert.equal((await call('GET', 'w/profile/person/2', a)).data.waves[0].liked, true);
    const blocked = await call('POST', 's/messages/1/block', b, {}); assert.ok(blocked.status < 300, JSON.stringify(blocked));
    const seen = await call('GET', 'w/profile/person/2', a); assert.ok(seen.status === 404 || !seen.data.waves?.length);
    const out = await call('POST', 'logout', a, {}); assert.ok(out.status < 300, JSON.stringify(out));
    assert.equal((await call('GET', 'me', a)).status, 401);
  } finally { s.done(); }
});

test('every table the memory speaks of is a real one', async () => {
  const { readFileSync, readdirSync } = await import('node:fs'); const at = new URL('../supabase/migrations/', import.meta.url);
  const sql = readdirSync(at).filter((f) => f.endsWith('.sql')).map((f) => readFileSync(new URL(f, at), 'utf8')).join('\n');
  const lost = [...TABLES].filter((t) => !new RegExp('create table (if not exists )?(public\\.)?"?' + t + '\\b', 'i').test(sql));
  assert.deepEqual(lost, []);
});

test('an opened highlight, and what people do in a story, show at once', async () => {
  const m = new Memory(); let asked = 0; const seen = () => m.read(['app_highlight_seen'], 'h', async () => [++asked]);
  await seen(); await m.call('app_highlight_opened', {}, async () => {}); assert.deepEqual(await seen(), [2]);
  let counted = 0; const numbers = () => m.call('app_story_numbers', { p_story: 1 }, async () => [++counted]);
  await numbers(); await numbers(); assert.equal(counted, 1); await m.call('app_story_stepped', {}, async () => {}); assert.deepEqual(await numbers(), [2]);
  await m.write('app_messages', 'POST', async () => {}); assert.deepEqual(await numbers(), [3], 'a reply to it counts');
});
