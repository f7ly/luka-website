// What makes the app quick: nothing is sent twice, nothing is asked one after another without a reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { ringCatalog } from '../src/worker/live-notes.js';
import { nearDb } from '../src/worker/near-db.js';

const go = async (s, path, headers = {}, body) => {
  const url = new URL('https://app.lukahere.com' + path);
  return nearDb(new Request(url, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }), s.env, url, { waitUntil() {} });
};
const world = async () => {
  const s = setup(); const me = await s.person(1); const other = await s.person(2);
  s.wave(5, 2, { caption: 'hi' });
  s.db.seed('app_wave_comments', [{ id: 1, wave_id: 5, account_id: 2, body: 'one', likes: 0, created_at: '2026-12-24T10:00:00.000Z' }]);
  return { s, me: { authorization: 'Bearer ' + me }, other: { authorization: 'Bearer ' + other } };
};

test('asked again with nothing new: a word comes back; something new: the whole of it', async () => {
  const { s, me } = await world();
  try {
    const path = '/api/app/w/waves/5/comments';
    const plain = await go(s, path, me); assert.equal(plain.headers.get('x-mark'), null); // an older app: as before
    const first = await go(s, path, { ...me, 'x-have': '0' }); const mark = first.headers.get('x-mark');
    assert.deepEqual(await first.json(), await plain.json()); assert.ok(mark);
    const again = await go(s, path, { ...me, 'x-have': mark });
    assert.equal(again.headers.get('x-same'), '1'); assert.deepEqual(await again.json(), { same: true });
    s.db.seed('app_wave_comments', [{ id: 2, wave_id: 5, account_id: 2, body: 'two', likes: 0, created_at: '2026-12-24T10:01:00.000Z' }]);
    const next = await go(s, path, { ...me, 'x-have': mark });
    assert.equal(next.headers.get('x-same'), null); assert.equal((await next.json()).comments.length, 2); assert.notEqual(next.headers.get('x-mark'), mark);
  } finally { s.done(); }
});

test('someone else with your mark still gets their own answer', async () => {
  const { s, me, other } = await world();
  try {
    const mark = (await go(s, '/api/app/me', { ...me, 'x-have': '0' })).headers.get('x-mark');
    const theirs = await go(s, '/api/app/me', { ...other, 'x-have': mark });
    assert.equal(theirs.headers.get('x-same'), null);
    assert.equal((await go(s, '/api/app/me', { 'x-have': mark })).status, 401);
  } finally { s.done(); }
});

test('in a batch too, each with its own mark', async () => {
  const { s, me } = await world();
  try {
    const paths = ['/api/app/me', '/api/app/w/waves/5/comments'];
    const { answers } = await (await go(s, '/api/app/batch', me, { paths, have: ['0', '0'] })).json();
    assert.ok(answers.every((a) => a.mark && a.data));
    s.db.rows('app_wave_comments')[0].body = 'changed';
    const later = (await (await go(s, '/api/app/batch', me, { paths, have: answers.map((a) => a.mark) })).json()).answers;
    assert.equal(later[0].same, true); assert.equal(later[0].data, undefined);
    assert.equal(later[1].same, undefined); assert.equal(later[1].data.comments[0].body, 'changed');
  } finally { s.done(); }
});

test('the songs changed: only the phones that are open now are told', async () => {
  const s = setup();
  try {
    s.db.seed('app_presence', [{ account_id: 1, seen_at: new Date().toISOString() }, { account_id: 2, seen_at: new Date(Date.now() - 3600e3).toISOString() }]);
    const told = []; const env = { ...s.env, LIVE: { idFromName: (n) => n, get: (n) => ({ fetch: async (_u, o) => { told.push([n, JSON.parse(o.body).t, JSON.parse(o.body).v]); } }) } };
    const { createSupabase } = await import('../src/worker/supabase-db.js');
    await ringCatalog(createSupabase(s.env), env, '77');
    assert.deepEqual(told, [['a1', 'catalog', '77']]);
  } finally { s.done(); }
});

test('the catalog comes in one trip, and page by page when that is not there', async () => {
  const s = setup();
  try {
    s.db.seed('app_artists', [{ id: 9, name: 'LuKa', published: 1, listener_page: 0 }]);
    s.db.seed('settings', [{ key: 'catalog_version', value: 'speed-1' }]);
    const song = { id: 1, artist_id: 9, kind: 'frequency', title: 'One', media_url: 'https://m/a.m4a', published: 1 };
    s.db.seed('app_tracks', [song]);
    const pages = () => s.db.calls.filter((c) => c.path === '/rest/v1/app_tracks').length;
    assert.equal((await (await go(s, '/api/app/catalog?lean=1')).json()).tracks.length, 1); assert.ok(pages() > 0);
    s.db.rpcs.set('app_catalog_songs', () => [song, { ...song, id: 2, private: 1 }, { ...song, id: 3, early_until: '2999-01-01' }]);
    s.db.rows('settings')[0].value = 'speed-2'; const was = pages();
    const got = await (await go(s, '/api/app/catalog?lean=1')).json();
    assert.deepEqual(got.tracks.map((x) => x.id), [1]); assert.equal(pages(), was);
  } finally { s.done(); }
});

test('Activity is asked in a few steps, not a dozen', async () => {
  const { s, me } = await world();
  try {
    const real = globalThis.fetch; let steps = 0, open = 0;
    globalThis.fetch = async (...a) => { if (!open++) steps++; const r = await real(...a); await new Promise((ok) => setTimeout(ok, 15)); open--; return r; };
    const { OneTrip } = await import('../src/worker/one-trip.js'); const { handleAppApi } = await import('../src/worker/app-api.js');
    const url = new URL('https://app.lukahere.com/api/app/w/activity');
    const r = await handleAppApi(new Request(url, { headers: me }), { ...s.env, TRIP: new OneTrip() }, url, { waitUntil() {} });
    globalThis.fetch = real;
    assert.equal(r.status, 200); assert.ok(steps <= 7, steps + ' steps');
  } finally { s.done(); }
});
