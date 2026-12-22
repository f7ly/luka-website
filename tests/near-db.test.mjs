import test from 'node:test';
import assert from 'node:assert/strict';
import { NearDb, nearDb, runsNearDb } from '../src/worker/near-db.js';

const ask = (path, init) => { const url = new URL('https://app.lukahere.com' + path); return [new Request(url, init), url]; };
const room = (answer) => { const seen = []; return { seen, idFromName: (n) => n, get: (id, o) => ({ fetch: async (r) => { seen.push({ id, o, r }); return answer(r); } }) }; };

test('data calls run beside the database; files, live and updates stay near the listener', () => {
  for (const p of ['/api/app/w/feed', '/api/app/w/waves/3/like', '/api/app/me', '/api/app/people/4', '/api/app/s/inbox', '/api/app/alerts']) assert.ok(runsNearDb(p), p);
  for (const p of ['/api/app/ping', '/api/app/config', '/api/app/catalog', '/api/app/live', '/api/app/w/upload', '/api/app/w/comment-upload', '/api/app/updates']) assert.ok(!runsNearDb(p), p);
});

test('the call goes over whole, always to the same place for one account', async () => {
  const NEAR_DB = room(async (r) => new Response(await r.text(), { status: 201 }));
  for (let i = 0; i < 2; i++) {
    const [r, url] = ask('/api/app/w/waves/3/comments', { method: 'POST', body: '{"body":"hi"}', headers: { authorization: 'Bearer abc' } });
    const answer = await nearDb(r, { NEAR_DB }, url, {});
    assert.equal(answer.status, 201); assert.equal(await answer.text(), '{"body":"hi"}');
  }
  assert.equal(NEAR_DB.seen[0].id, NEAR_DB.seen[1].id);
  assert.equal(NEAR_DB.seen[0].o.locationHint, 'oc');
  assert.equal(NEAR_DB.seen[0].r.headers.get('authorization'), 'Bearer abc');
});

test('a write that failed on the way is not done twice; a read is done here instead', async () => {
  const env = { NEAR_DB: room(() => { throw new Error('network lost'); }), SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k' };
  const real = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response('[]', { status: 200 }); };
  try {
    const [w, wu] = ask('/api/app/w/waves/3/like', { method: 'POST', body: '{}' });
    assert.equal((await nearDb(w, env, wu, {})).status, 503); assert.equal(calls, 0);
    const [r, ru] = ask('/api/app/w/feed?tab=foryou');
    assert.equal((await nearDb(r, env, ru, { waitUntil() {} })).status, 200); assert.ok(calls > 0);
  } finally { globalThis.fetch = real; }
});

test('the room answers and says how long it took', async () => {
  const real = globalThis.fetch; globalThis.fetch = async () => new Response('[]', { status: 200 });
  try {
    const [r] = ask('/api/app/w/feed?tab=foryou');
    const answer = await new NearDb({ waitUntil() {} }, { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k' }).fetch(r);
    assert.equal(answer.status, 200); assert.match(answer.headers.get('server-timing'), /near;dur=\d+/);
  } finally { globalThis.fetch = real; }
});
