// A story or wave going up can be let go of at any moment: it stops, leaves the phone, and never shows on the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPhone, openApp, until } from './app-lib.mjs';
import { setup } from './helpers.mjs';

const slots = { video: { url: 'https://up/v', path: 'waves/1/a.mp4' }, poster: { url: 'https://up/p', path: 'waves/1/a-cover.jpg' } };
const story = (id, extra = {}) => ({ main: { uri: 'file:///cache/' + id + '.mp4', type: 'video/mp4' }, ext: 'mp4', poster: null, kind: 'video', duration: 3, trackId: null, soundStart: 0, caption: id, asArtist: false, overlays: [], stickers: [], audience: 'everyone', ...extra });
const face = { id: 1, name: 'P', username: 'p', avatar: '', verified: false };
const phoneWith = (...ids) => { const p = newPhone(); for (const f of ids) p.files.add('file:///cache/' + f + '.mp4'); return p; };
/** A server that remembers what was posted and what was dropped. */
const server = (p) => { const up = []; const drops = []; p.answer = async (path, o) => {
  if (path === '/api/app/w/upload') return slots;
  if (path === '/api/app/w/stories' && o?.method === 'POST') { up.push(o.body); return { story: { id: 100 + up.length, kind: 'video', media: 'm' } }; }
  if (path.startsWith('/api/app/w/posting/')) { drops.push(path.split('/').pop()); return {}; }
  return { groups: [] };
}; return { up, drops }; };
const hang = () => new Promise(() => {});
const kept = (p) => JSON.parse(p.kv.get('luka.storiesWaiting.1') || '{"list":[]}').list.map((x) => x.caption);
const mine = (S) => (S.storiesNow().find((g) => g.mine)?.stories || []).map((s) => [s.caption, s.uploading ? 'up' : s.failed ? 'failed' : 'there']);
const idOf = (S, c) => S.storiesNow().find((g) => g.mine).stories.find((s) => s.caption === c).id;
const copies = (p) => [...p.files].filter((f) => f.includes('/story-keep/'));
const open = async (p, stuck) => { const app = await openApp(p); const S = await app.lib('stories'); const U = await app.lib('waveUpload'); if (stuck) U.pace.stuck = stuck; app.as(1); return { app, S, U }; };

test('deleted while it goes up: it stops at once, the next one goes, and nothing is left behind', async () => {
  const p = phoneWith('a', 'b'); const srv = server(p); const { S } = await open(p);
  p.uploads = async (_u, uri) => (p.busy ? 200 : (p.busy = uri, hang()));
  const all = S.postStories([story('a'), story('b')], 't', face); await until(() => p.busy, 'going');
  const key = JSON.parse(p.kv.get('luka.storiesWaiting.1')).list[0].key;
  await S.deleteStory(idOf(S, 'a'), 't');
  assert.deepEqual(p.cancelled, [p.busy]); assert.deepEqual(mine(S), [['b', 'up']]);
  await all; await until(() => srv.drops.length, 'told');
  assert.deepEqual(srv.up.map((x) => x.caption), ['b']); assert.deepEqual(srv.drops, [key]);
  assert.deepEqual([kept(p), S.storyPostingNow(), p.files.has(p.busy)], [[], null, false]);
});
test('deleted after it failed: gone from the phone, and still gone when the app opens again', async () => {
  const p = phoneWith('a', 'b'); const srv = server(p); const { S } = await open(p);
  p.uploads = async (_u, uri) => { if (!p.first) p.first = uri; return uri === p.first ? 403 : 200; };
  const pause = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => pause(f, Math.min(ms, 5), ...a);
  try { await S.postStories([story('a'), story('b')], 't', face); } finally { globalThis.setTimeout = pause; }
  assert.deepEqual([mine(S), S.storyPostingNow(), srv.up.map((x) => x.caption)], [[['a', 'failed']], 'failed', ['b']], 'the one after it went up');
  await S.deleteStory(idOf(S, 'a'), 't'); assert.deepEqual([mine(S), S.storyPostingNow(), kept(p), p.files.has(p.first)], [[], null, [], false]);
  const again = await open(p); await again.S.wakeStories('t'); assert.deepEqual([mine(again.S), srv.up.length], [[], 1]);
});
test('carried on after the app opened again, then deleted: it does not come back', async () => {
  const p = phoneWith('a'); const srv = server(p); let { S } = await open(p); p.uploads = hang;
  S.postStories([story('a')], 't', face); await until(() => copies(p).length && kept(p).length, 'kept');
  ({ S } = await open(p)); p.busy = 0; p.uploads = async () => { p.busy++; return hang(); };
  S.wakeStories('t'); await until(() => p.busy, 'carried on'); assert.deepEqual(mine(S), [['a', 'up']]);
  await S.deleteStory(idOf(S, 'a'), 't'); await until(() => srv.drops.length, 'told');
  ({ S } = await open(p)); await S.wakeStories('t'); assert.deepEqual([mine(S), kept(p), copies(p), srv.up], [[], [], [], []]);
});
test('deleted at the last moment, with the server already having it: deleted there too, even if telling it failed at first', async () => {
  const p = phoneWith('a'); const srv = server(p); const answer = p.answer; const { S } = await open(p); let reached = false; let down = true;
  p.answer = async (path, o) => { if (path === '/api/app/w/stories' && o?.method === 'POST') { await answer(path, o); reached = true; return hang(); } if (down && path.includes('/posting/')) throw new Error('offline'); return answer(path, o); };
  const all = S.postStories([story('a')], 't', face); await until(() => reached, 'there');
  await S.deleteStory(idOf(S, 'a'), 't'); await all; assert.deepEqual([mine(S), srv.drops], [[], []]);
  // Closed before the server could be told: it's told the next time.
  down = false; const again = await open(p); await again.S.wakeStories('t'); await until(() => srv.drops.length, 'told');
  assert.deepEqual(srv.drops, [srv.up[0].key]); await until(() => !p.kv.get('luka.postDrops.1'), 'cleared');
});
test('it got there while you were being asked: the one on the server is deleted', async () => {
  const p = phoneWith('a'); server(p); const { S } = await open(p); let go; p.uploads = () => new Promise((r) => { go = () => r(200); });
  const all = S.postStories([story('a')], 't', face); await until(() => go, 'going'); const id = idOf(S, 'a'); go(); await all;
  await S.deleteStory(id, 't'); assert.ok(p.asked.some((x) => x.path === '/api/app/w/stories/101' && x.method === 'DELETE'));
});
test('one that does not move for a minute has failed; one that keeps moving, however slowly, has not', async () => {
  const p = phoneWith('a', 'b'); const srv = server(p); const { S } = await open(p, 80); let n = 0;
  p.uploads = async (_u, _f, told) => { if (n++ === 0) return hang(); for (let i = 1; i <= 8; i++) { await new Promise((r) => setTimeout(r, 30)); told(i / 10); } return 200; };
  await S.postStories([story('a'), story('b')], 't', face);
  assert.deepEqual([mine(S), srv.up.map((x) => x.caption), S.storyPostingNow()], [[['a', 'failed']], ['b'], 'failed']);
  S.retryStories(); await until(() => S.storyPostingNow() === null, 'sent'); assert.deepEqual([srv.up.map((x) => x.caption), kept(p)], [['b', 'a'], []]);
});
test('a wave can be cancelled while it goes up: it stops, its draft stays, and the server is told', async () => {
  const p = phoneWith('a'); const srv = server(p); const { app, U } = await open(p); const D = await app.lib('waveDraft'); let busy = false; p.uploads = () => { busy = true; return hang(); };
  const draft = { id: 'a', media: [{ uri: 'file:///cache/a.mp4', type: 'video', width: 1, height: 1, duration: 3 }], title: '', caption: 'a', savedAt: '' };
  U.startUpload({ draft, cover: '', token: 't', list: 'person:1', ext: 'mp4', main: { uri: 'file:///cache/a.mp4', type: 'video/mp4' }, extra: [], poster: null, body: {} });
  await until(() => busy, 'going'); U.uploadToCancel()(); assert.equal(U.useUpload(), null); assert.equal(p.cancelled.length, 1);
  await until(() => srv.drops.length, 'told'); await until(async () => (await D.listDrafts()).length, 'draft');
  const again = await open(p); await again.U.wakeUpload('t'); assert.equal(again.U.useUpload(), null);
});

const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
run('the server: a story sent twice is one; one dropped is removed, or turned away if it comes after; another’s is not touched', async (s) => {
  const me = await s.person(1); const other = await s.person(2); const key = 'abcdefghijkl1234';
  const send = (k, token = me, id = 1) => s.call('POST', '/api/app/w/stories', { token, body: { media: `waves/${id}/abc.jpg`, key: k, audience: 'everyone' } });
  const rows = () => s.db.rows('app_stories').map((x) => [x.account_id, x.status]);
  const a = await send(key); const b = await send(key); assert.deepEqual([a.status, b.status, a.data.story.id], [200, 200, b.data.story.id]);
  assert.equal((await s.call('POST', '/api/app/w/upload', { token: me, body: { ext: 'jpg', what: 'story', key } })).data.postedStory.id, a.data.story.id);
  await send(key, other, 2); assert.equal(rows().length, 2);
  assert.equal((await s.call('DELETE', '/api/app/w/posting/' + key, { token: me })).status, 200);
  assert.deepEqual(rows(), [[1, 'removed'], [2, 'live']]);
  const late = 'zzzzzzzzzzzz9999'; await s.call('DELETE', '/api/app/w/posting/' + late, { token: me });
  assert.equal((await send(late)).status, 410); assert.ok(!rows().some(([id, st]) => id === 1 && st === 'live'));
  const wave = await s.call('POST', '/api/app/w/waves', { token: me, body: { key: late, video: 'waves/1/abc.jpg', poster: '', visibility: 'everyone' } });
  assert.equal(wave.status, 410); assert.ok(!s.db.rows('app_waves').some((w) => w.status !== 'removed'));
});
