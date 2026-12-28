import test from 'node:test';
import assert from 'node:assert/strict';
import { NearDb, nearDb, runsNearDb } from '../src/worker/near-db.js';

const ask = (path, init) => { const url = new URL('https://app.lukahere.com' + path); return [new Request(url, init), url]; };
const room = (answer) => { const seen = []; return { seen, idFromName: (n) => n, get: (id, o) => ({ fetch: async (r) => { seen.push({ id, o, r }); return answer(r); } }) }; };

test('data calls run beside the database; files, live and updates stay near the listener', () => {
  for (const p of ['/api/app/w/feed', '/api/app/w/waves/3/like', '/api/app/me', '/api/app/people/4', '/api/app/s/inbox', '/api/app/alerts', '/api/app/catalog', '/api/app/for-you', '/api/app/batch', '/api/app/plays', '/api/app/w/upload', '/api/app/w/comment-upload', '/api/app/artist/studio', '/api/app/artist/studio/tracks/5', '/api/app/username/check']) assert.ok(runsNearDb(p), p);
  for (const p of ['/api/app/ping', '/api/app/config', '/api/app/live', '/api/app/w/upload/part', '/api/app/artist/studio/avatar', '/api/app/artist/studio/tracks/5/canvas', '/api/app/artist/studio/tracks/5/file', '/api/app/updates']) assert.ok(!runsNearDb(p), p);
});

test('support and the page about the mark run there too; a photo of an ID and proving who you are do not', () => {
  for (const p of ['/api/app/support', '/api/app/support/4', '/api/app/support/4/reply', '/api/app/support/4/typing', '/api/app/verify', '/api/app/verify/of/4', '/api/app/artists/3/related', '/api/app/tracks/3/alike']) assert.ok(runsNearDb(p), p);
  assert.ok(!runsNearDb('/api/app/verify', 'POST')); for (const p of ['/api/app/support/upload', '/api/app/login', '/api/app/me/email', '/api/app/me/prove-code', '/api/app/artists/3/audience/x']) assert.ok(!runsNearDb(p), p);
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

const { setup } = await import('./helpers.mjs');
test('a batch answers each page as if asked alone, as the same account, and asks the database less', async () => {
  const s = setup();
  try {
    const token = await s.person(10); await s.person(11);
    s.wave(1, 11, { caption: 'jeddah' });
    const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
    const paths = ['/api/app/me', '/api/app/likes', '/api/app/follows', '/api/app/w/profile/person/11', '/api/app/w/settings', '/api/app/w/search?q=jeddah'];
    const real = globalThis.fetch; let trips = 0;
    globalThis.fetch = (...a) => { trips++; return real(...a); };
    const alone = [];
    for (const p of paths) { const [r, url] = ask(p, { headers }); alone.push(await (await nearDb(r, s.env, url, { waitUntil() {} })).json()); }
    const many = trips; trips = 0;
    const [r, url] = ask('/api/app/batch', { method: 'POST', headers, body: JSON.stringify({ paths: [...paths, '/api/app/batch', 'https://evil.test/x', '/api/app/config', '/api/app/w/upload'] }) });
    const { answers } = await (await nearDb(r, s.env, url, { waitUntil() {} })).json();
    globalThis.fetch = real;
    paths.forEach((p, i) => { assert.equal(answers[i].status, 200, p); assert.deepEqual(answers[i].data, alone[i], p); });
    assert.deepEqual(answers.slice(paths.length).map((x) => x.status), [404, 404, 404, 404]);
    assert.ok(trips < many, `${trips} trips together, ${many} apart`);
  } finally { s.done(); }
});
test('a batch without an account gets no one\'s private things', async () => {
  const s = setup();
  try {
    await s.person(10);
    const [r, url] = ask('/api/app/batch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paths: ['/api/app/me', '/api/app/likes'] }) });
    const { answers } = await (await nearDb(r, s.env, url, { waitUntil() {} })).json();
    assert.deepEqual(answers.map((x) => x.status), [401, 401]);
  } finally { s.done(); }
});
test('the catalog: whole the first time, "same" while nothing changed, new after a change', async () => {
  const s = setup();
  try {
    s.db.seed('app_artists', [{ id: 9, name: 'LuKa', published: 1, listener_page: 0 }]);
    s.db.seed('app_tracks', [{ id: 1, artist_id: 9, kind: 'frequency', title: 'One', description: 'long words', media_url: 'https://m/a.m4a', published: 1 }]);
    s.db.seed('settings', [{ key: 'catalog_version', value: '1' }]);
    const get = async (extra) => { const [r, url] = ask('/api/app/catalog?lean=1' + extra); return (await nearDb(r, s.env, url, { waitUntil() {} })).json(); };
    const first = await get('');
    assert.equal(first.tracks.length, 1); assert.equal(first.tracks[0].description, undefined);
    assert.equal((await get('&have=' + first.mark)).same, true);
    s.db.rows('app_tracks')[0].title = 'Two'; s.db.rows('settings')[0].value = '2';
    const next = await get('&have=' + first.mark);
    assert.equal(next.tracks[0].title, 'Two'); assert.notEqual(next.mark, first.mark);
    const [r, url] = ask('/api/app/catalog'); const old = await (await nearDb(r, s.env, url, { waitUntil() {} })).json();
    assert.equal(old.tracks[0].description, 'long words', 'older apps get what they always got');
  } finally { s.done(); }
});
