// The song of the day is always one that's there, and a song's words can be timed by its owner and from the dashboard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { setup } from './helpers.mjs';
import { handleExtras } from '../src/worker/app-extras.js';
import { handleAppAdmin } from '../src/worker/app-api.js';
import { createSupabase } from '../src/worker/supabase-db.js';
import * as web from '../public/assets/admin/core/time-words.js';
const lib = (f) => import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(readFileSync(new URL('../app/src/lib/' + f, import.meta.url), 'utf8'))));
const { dayFor, pickOf } = await lib('daySong.ts'); const app = await lib('timeWords.ts'); const { syncedLines } = await lib('sungLines.ts');

const song = (id, more = {}) => ({ id, artist_id: 1, title: 's' + id, kind: 'audio', published: 1, private: 0, publish_at: null, early_until: null, media_url: '/media/' + id + '.mp3', words_timed: false, released_at: '2026-01-0' + id, ...more });
const page = (id, more = {}) => ({ id, name: 'A' + id, published: 1, account_id: null, ...more });
async function asking(s, me = 0) {
  const kept = new Map(); const waits = [];
  globalThis.caches = { default: { match: async (r) => kept.get(r.url)?.clone(), put: async (r, a) => { kept.set(r.url, a); } } };
  const ask = async (q = '') => { const u = new URL('https://app.lukahere.com/api/app/x/day' + q); const r = await (await handleExtras(new Request(u), s.env, u, { waitUntil: (p) => waits.push(p) }, { db: createSupabase(s.env), listenerFrom: async () => ({ id: me }), mediaUrl: (e, x, v) => v })).json(); await Promise.all(waits); return r.trackId; };
  return { ask, kept };
}

test('the server never answers a song that is hidden or has no file, kept or not', async () => {
  const s = setup();
  try {
    s.db.seed('app_artists', [page(1), page(2, { published: 0 })]);
    s.db.seed('app_tracks', [song(1), song(2, { published: 0 }), song(3, { media_url: '' }), song(4, { artist_id: 2 }), song(5, { private: 1 }), song(6, { early_until: '2099-01-01T00:00:00Z' }), song(7, { kind: 'video' })]);
    s.db.seed('app_track_listens', [2, 3, 4, 5, 6, 7].map((track_id) => ({ track_id, day: new Date().toISOString().slice(0, 10) })));
    const { ask, kept } = await asking(s);
    assert.equal(await ask(), 1); assert.equal(kept.size, 1);
    // The one kept for the day is hidden now: another one, and that's the one kept.
    s.db.rowsOf('app_tracks').find((x) => x.id === 1).published = 0; s.db.rowsOf('app_tracks').push(song(8));
    assert.equal(await ask(), 8); assert.equal(await ask(), 8);
    // The phone doesn't have it: never that one again.
    s.db.rowsOf('app_tracks').push(song(9));
    assert.equal(await ask('?not=8'), 9); assert.equal(await ask(), 9);
  } finally { delete globalThis.caches; s.done(); }
});

test('songs whose words have times come first', async () => {
  const s = setup();
  try {
    s.db.seed('app_artists', [page(1)]); s.db.seed('app_tracks', [song(1), song(2), song(3, { words_timed: true }), song(4, { words_timed: true, published: 0 })]);
    s.db.seed('app_track_listens', [1, 1, 2].map((track_id) => ({ track_id, day: new Date().toISOString().slice(0, 10) })));
    assert.equal(await (await asking(s)).ask(), 3);
  } finally { delete globalThis.caches; s.done(); }
});

test('the phone: a kept song that is gone is let go of, and there is always one while there are songs', async () => {
  const here = [{ id: 1, audioUrl: 'a' }, { id: 2, audioUrl: '' }, { id: 3, audioUrl: 'c', hidden: 'song' }, { id: 4, audioUrl: 'd' }];
  const run = (o) => { const asked = []; return dayFor({ kept: 0, loaded: () => true, find: (n) => here.find((x) => x.id === n), list: () => here, seed: 'x', ...o, ask: async (not) => { asked.push(not); return o.ask(not); } }).then((r) => ({ ...r, asked })); };
  assert.deepEqual(await run({ kept: 4, ask: () => 1 }), { id: 4, keep: 4, asked: [] });
  assert.deepEqual(await run({ kept: 99, ask: () => 1 }), { id: 1, keep: 1, asked: [99] });
  assert.deepEqual(await run({ kept: 99, loaded: () => false, ask: () => 1 }), { id: 0, keep: 99, asked: [] });
  assert.deepEqual(await run({ ask: (not) => (not === 2 ? 4 : 2) }), { id: 4, keep: 4, asked: [0, 2] });
  for (const ask of [() => 0, () => { throw new Error('off'); }, () => 99]) { const r = await run({ kept: 77, ask }); assert.ok([1, 4].includes(r.id)); assert.equal(r.keep, 0); }
  assert.equal(pickOf([], 'x'), 0); assert.equal(pickOf(here, 'd'), pickOf(here, 'd'));
  const home = readFileSync(new URL('../app/src/app/(tabs)/index.tsx', import.meta.url), 'utf8');
  assert.match(home, /!catalog\.tracks\.length && !catalog\.loading \? <Big>/);
});

test('a tap a line, going back, and what is written moves with the song (app and dashboard alike)', () => {
  for (const x of [app, web]) {
    let l = x.linesOf('[Chorus]\nيا ليل\n\n  one   two \nثالث'); assert.deepEqual(l.map((r) => r.text), ['يا ليل', 'one two', 'ثالث']);
    [1.234, 61.5, 599.999].forEach((at, i) => { l = x.tapped(l, i, at); });
    const text = x.written(l); assert.equal(text, '[00:01.23] يا ليل\n[01:01.50] one two\n[10:00.00] ثالث');
    assert.deepEqual(syncedLines(text).map((r) => r.at), [1.23, 61.5, 600]); assert.deepEqual(x.linesOf(text).map((r) => r.text), ['يا ليل', 'one two', 'ثالث']);
    const early = x.backTo(l, 1); assert.equal(x.tapped(early, 1, 1), early); assert.equal(x.tapped(early, 1, 1.3)[1].at, 1.3);
    assert.equal(x.before(l, 1), 58.5); assert.deepEqual(x.backTo(l, 1).map((r) => r.at), [1.234, null, null]);
  }
});

test('words are saved from the dashboard for any song, and by its owner only in the app', async () => {
  const s = setup();
  try {
    s.db.seed('app_artists', [page(1, { account_id: 5 }), page(2, { account_id: 6 })]); s.db.seed('app_tracks', [song(1), song(2, { artist_id: 2 })]);
    const u = new URL('https://lukahere.com/api/admin/app/tracks/2/words');
    const send = (b) => handleAppAdmin(new Request(u, { method: 'PATCH', body: JSON.stringify(b) }), s.env, u, 'owner');
    assert.equal((await send({ lyrics: '[00:01.00] a' })).status, 200); assert.equal((await send({})).status, 400);
    const at = (id) => s.db.rowsOf('app_tracks').find((x) => x.id === id); assert.equal(at(2).lyrics, '[00:01.00] a'); assert.equal(at(2).title, 's2');
    const mine = async (id, method, b) => { const w = new URL('https://app.lukahere.com/api/app/x/studio/track/' + id); return handleExtras(new Request(w, { method, headers: { authorization: 'Bearer x' }, ...(b ? { body: JSON.stringify(b) } : {}) }), s.env, w, { waitUntil() {} }, { db: createSupabase(s.env), listenerFrom: async () => ({ id: 5 }), mediaUrl: (e, x, v) => v }); };
    assert.equal((await mine(1, 'PATCH', { lyrics: 'mine' })).status, 200); assert.equal((await mine(2, 'PATCH', { lyrics: 'no' })).status, 404);
    const got = await (await mine(1, 'GET')).json(); assert.equal(got.audio, '/media/1.mp3'); assert.equal(got.lyrics, 'mine'); assert.equal(at(2).lyrics, '[00:01.00] a');
  } finally { s.done(); }
});
