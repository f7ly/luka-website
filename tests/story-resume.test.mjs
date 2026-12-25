// The network drops while a story goes up: it carries on from the last piece that arrived, by itself, once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newPhone, openApp, storage, until } from './app-lib.mjs';
import { setup } from './helpers.mjs';
import { createSupabase } from '../src/worker/supabase-db.js';
import { watchErrors } from '../src/worker/watch-errors.js';

const MB = 1024 * 1024; const face = { id: 1, name: 'P', username: 'p', avatar: '', verified: false };
const at = (n) => ({ url: 'https://up/storage/v1/object/upload/sign/luka-media/waves/1/' + n + '?token=KEY', path: 'waves/1/' + n });
const story = () => ({ main: { uri: 'file:///cache/big.mp4', type: 'video/mp4' }, ext: 'mp4', poster: null, kind: 'video', duration: 3, trackId: null, soundStart: 0, caption: 'a', asArtist: false, overlays: [], stickers: [], audience: 'everyone' });
const phone = (mb) => { const p = newPhone(); p.files.add('file:///cache/big.mp4'); p.sizes['big.mp4'] = mb * MB; p.sizes['file:///cache/big.mp4'] = mb * MB; p.up = []; let n = 0;
  p.answer = async (path, o) => { if (p.offline) throw new TypeError('fetch failed: The network connection was lost.');
    if (path === '/api/app/w/upload') { n++; p.slots = n; const parts = o.body.parts; return { video: at(n + 'a.mp4'), poster: at(n + 'a-cover.jpg'), parts: Array.from({ length: parts }, (_, i) => at(n + 'a.mp4.part' + i)) }; }
    if (path === '/api/app/w/stories' && o?.method === 'POST') { p.up.push(o.body.key); return { story: { id: 9, kind: 'video', media: 'm' } }; } return { groups: [] }; };
  return p; };
const open = async (p, stuck = 60e3) => { const app = await openApp(p); const file = [...p.files].find((f) => f.includes('/story-keep/')); if (file) p.sizes[file] = p.sizes['big.mp4']; const S = await app.lib('stories'); (await app.lib('waveUpload')).pace.stuck = stuck; app.as(1); return S; };
/** Waiting is quick here; the clock that calls it stuck is not. */
const quick = async (fn) => { const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms >= 1000 ? ms / 1000 : ms, ...a); try { await fn(); } finally { globalThis.setTimeout = real; } };
const sizes = (p) => { const list = p.moved.map((x) => x / MB); return list; };
// (The copy that goes is the app's own: as big as the one picked.)
const grown = (p) => { p.sizes = new Proxy(p.sizes, { get: (o, k) => (k in o ? o[k] : /story-keep|^\d+-\w+\.mp4$/.test(String(k)) ? o['big.mp4'] : undefined) }); return p; };

test('a drop in the middle: only the piece that was cut is sent again', () => quick(async () => {
  const p = grown(phone(20)); storage(p); let cut = 3; p.drop = (n) => n === 2 && cut-- > 0; const S = await open(p);
  await S.postStories([story()], 't', face); assert.deepEqual([sizes(p), p.up.length, p.slots], [[6, 6, 6, 2], 1, 1]); assert.equal(S.storyPostingNow(), null);
}));
test('no network for longer than a minute: it says so, then carries on by itself where it stopped', () => quick(async () => {
  const p = grown(phone(20)); storage(p); p.drop = (n) => { if (n === 2) p.offline = true; return p.offline; }; const S = await open(p, 60);
  await S.postStories([story()], 't', face); assert.equal(S.storyPostingNow(), 'failed'); p.offline = false; p.drop = null; p.woke?.('active');
  await until(() => p.up.length, 'carried on'); assert.deepEqual([sizes(p), p.slots, p.up.length], [[6, 6, 6, 2], 1, 1]);
}));
test('the app closed in the middle: opened again, it carries on from the last piece', () => quick(async () => {
  const p = grown(phone(20)); storage(p); p.drop = (n) => { if (n === 2) p.offline = true; return p.offline; }; let S = await open(p, 60);
  await S.postStories([story()], 't', face); p.offline = false; p.drop = null;
  S = await open(p); await S.wakeStories('t'); await until(() => p.up.length, 'up'); assert.deepEqual([sizes(p), p.slots, new Set(p.up).size], [[6, 6, 6, 2], 1, 1]);
}));
test('one over 48 MB: parts that are up are not sent again', () => quick(async () => {
  const p = grown(phone(90)); storage(p); p.drop = (n) => { if (n === 9) p.offline = true; return p.offline; }; let S = await open(p, 60);
  await S.postStories([story()], 't', face); p.offline = false; p.drop = null; p.woke?.('active'); await until(() => p.up.length, 'up');
  assert.equal(sizes(p).reduce((a, b) => a + b, 0), 90);
}));
test('its answer lost at the very end: the same number is sent again, never a second story', () => quick(async () => {
  const p = grown(phone(8)); storage(p); const real = p.answer; let lose = 2; p.answer = async (path, o) => { const r = await real(path, o); if (path === '/api/app/w/stories' && o?.method === 'POST' && lose-- > 0) throw new TypeError('fetch failed: The network connection was lost.'); return r; };
  const S = await open(p); await S.postStories([story()], 't', face); assert.deepEqual([p.up.length, new Set(p.up).size, sizes(p)], [3, 1, [6, 2]]);
}));
test('a storage that does not take pieces still gets the file', () => quick(async () => {
  const p = grown(phone(20)); storage(p); const f = globalThis.fetch; globalThis.fetch = async (u, o) => (o?.method === 'POST' ? { status: 404, headers: { get: () => null } } : f(u, o));
  const S = await open(p); await S.postStories([story()], 't', face); assert.deepEqual([sizes(p), p.up.length], [[20], 1]);
}));
test('pieces that never get through (a browser refusing them): the plain way takes over', () => quick(async () => {
  const p = grown(phone(20)); storage(p); const f = globalThis.fetch; globalThis.fetch = async (u, o) => { if (o?.method === 'POST') throw new TypeError('Failed to fetch'); return f(u, o); };
  const S = await open(p); await S.postStories([story()], 't', face); assert.deepEqual([sizes(p), p.up.length], [[20], 1]);
}));
test('addresses that ran out: new ones, once', () => quick(async () => {
  const p = grown(phone(3)); storage(p); const real = p.uploads; let no = true; p.uploads = async (...a) => { if (no) { no = false; return 400; } return real(...a); };
  const S = await open(p); await S.postStories([story()], 't', face); assert.deepEqual([p.slots, p.up.length], [2, 1]);
}));

const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
run('errors: no upload keys are kept, and a dropped network is one quiet kind', async (s) => {
  const me = await s.person(1); const said = []; s.db.rpcs.set('app_error_log', (a) => { said.push(a); return null; });
  const link = 'https://x.supabase.co/storage/v1/object/upload/sign/luka-media/waves/6/a.mp4?token=eyJhbGciOiJIUzI1NiJ9.abc.def';
  await s.call('POST', '/api/app/errors', { token: me, body: { errors: [{ message: 'Bad file ' + link + ', more', stack: 'at ' + link, place: 'story upload' }, { message: "Unable to upload: 'Error Domain=NSURLErrorDomain Code=-1 " + link, place: 'story upload' }, { message: 'fetch failed: The network connection was lost.', place: 'story upload' }] } }); await s.settle();
  // (They are written down side by side, so in any order.)
  said.sort((x, y) => x.p_source.localeCompare(y.p_source));
  assert.ok(!/eyJ|abc\.def/.test(JSON.stringify(said)), JSON.stringify(said)); assert.match(said[0].p_message, /a\.mp4\?token=…, more/);
  assert.deepEqual(said.map((x) => x.p_source), ['app', 'network', 'network']); assert.equal(said[1].p_fingerprint, said[2].p_fingerprint);
});
run('a dropped network tells the owners only when it happens to more than one person', async (s) => {
  await s.person(1); s.db.rows('app_listeners').find((x) => x.id === 1).owner_account = true;
  const now = new Date().toISOString(); const old = new Date(Date.now() - 5 * 36e5).toISOString(); const told = () => s.db.rows('app_system_notes').length;
  s.db.seed('app_errors', [{ id: 1, fingerprint: 'n', source: 'network', message: 'Network dropped', place: 'story upload', count: 40, first_at: now, last_at: now, people: { a6: now, a7: old } }]);
  await watchErrors(s.env); assert.equal(told(), 0);
  s.db.rows('app_errors')[0].people = { a6: now, a7: now }; await watchErrors(s.env); assert.ok(told() > 0);
});
test('the phone cleans what it reports too', () => { assert.match(readFileSync(new URL('../app/src/lib/errors.ts', import.meta.url), 'utf8'), /clean\(String\(error\?\.message[\s\S]*clean\(String\(error\.stack/); });
