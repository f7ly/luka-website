// An artist's sound file: sent straight to storage, made ready by the workflow, and out when it's ready.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import { createSupabase } from '../src/worker/supabase-db.js';
import { songFilesApi, tidySongFiles } from '../src/worker/song-files.js';

const run = (name, fn) => test(name, async () => {
  const s = setup(); const real = globalThis.fetch; const stored = new Set(); const kicked = []; const gone = [];
  globalThis.caches = globalThis.caches || { default: { match: async () => null, put: async () => {}, delete: async () => {} } };
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('/object/info/')) { const p = u.split('/luka-media/')[1]; return stored.has(p) ? new Response('{"size":5000}') : new Response('{}', { status: 404 }); }
    if (init?.method === 'HEAD') return new Response(null, { status: 404 });
    if (u.includes('/object/sign/')) return new Response(JSON.stringify({ signedURL: '/get' }));
    return real(url, init);
  };
  const token = await s.person(1);
  s.db.seed('app_artists', [{ id: 5, name: 'Nour', account_id: 1, username: 'nour', verified: 0 }, { id: 6, name: 'Other', account_id: 9 }]);
  s.db.rows('app_listeners')[0].artist_id = 5;
  s.db.seed('app_tracks', [{ id: 70, artist_id: 5, title: 'Night', published: 0, media_url: null }, { id: 71, artist_id: 6, title: 'Not mine', published: 0, media_url: null }]);
  const wait = []; const help = { env: s.env, ctx: { waitUntil: (p) => wait.push(p) }, db: createSupabase(s.env), body: (r) => r.json(), reply: (x) => x, remover: () => ({ removeMany: async (l) => gone.push(...l) }), bump: async () => {} };
  const flow = (path, body) => songFilesApi('/api/app/songfiles/' + path, body ? 'POST' : 'GET', { json: async () => body }, help);
  const arrive = () => { const t = s.db.rows('app_tracks')[0]; for (let i = 0; i < Math.max(1, t.file_parts); i++) stored.add(t.file_parts > 1 ? t.raw_path + '.part' + i : t.raw_path); };
  try { await fn({ ...s, token, stored, flow, arrive, kicked, gone, help, song: s.db.rows('app_tracks')[0], at: (m, p, body) => s.call(m, '/api/app/artist/studio/tracks/' + p, { token, body }) }); } finally { globalThis.fetch = real; s.done(); }
});

run('a heavy wav: in pieces, waits to be made ready, then it is out and the artist is told', async (s) => {
  const r = await s.at('POST', '70/file', { ext: 'wav', size: 90 * 1024 * 1024, publish: true });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.parts.length, 3);
  assert.equal((await s.at('POST', '70/file/done', { publish: true })).status, 409, 'nothing arrived yet');
  s.arrive();
  assert.equal((await s.at('POST', '70/file/done', { publish: true })).data.state, 'processing');
  assert.equal(Number(s.song.published), 0, 'not out before there is something to hear');
  const job = (await s.flow('pending')).jobs[0]; assert.equal(job.parts.length, 3); assert.match(job.out.path, /-ready\.m4a$/);
  await s.flow('done', { id: 70, ok: true, path: job.out.path });
  assert.equal(s.song.file_state, 'ready'); assert.equal(Number(s.song.published), 1); assert.equal(s.song.media_url, '/media/' + job.out.path);
  assert.equal(s.gone.length, 3); assert.equal(s.db.rows('app_system_notes').at(-1).kind, 'songReady');
  assert.equal((await s.at('GET', '70/file')).data.state, 'ready');
});

run('an mp3 plays as it is, straight away', async (s) => {
  await s.at('POST', '70/file', { ext: 'mp3', size: 4e6, publish: false }); s.arrive();
  assert.equal((await s.at('POST', '70/file/done', { publish: false })).data.state, 'ready');
  assert.ok(s.song.media_url); assert.equal(Number(s.song.published), 0);
});

run('a silent file: the old sound stays, and the artist is told why', async (s) => {
  s.song.media_url = '/media/audio/old.mp3'; s.song.published = 1;
  await s.at('POST', '70/file', { ext: 'wav', size: 4e6, publish: true }); s.arrive(); await s.at('POST', '70/file/done', {});
  await s.flow('done', { id: 70, ok: false, note: 'silent' });
  assert.equal(s.song.media_url, '/media/audio/old.mp3'); assert.equal(s.song.file_note, 'silent');
  assert.equal(s.db.rows('app_system_notes').at(-1).kind, 'songFailed');
});

run('not someone else’s song, not any file, and one left half way is given up', async (s) => {
  assert.equal((await s.at('POST', '71/file', { ext: 'wav', size: 4e6 })).status, 404);
  assert.equal((await s.at('POST', '70/file', { ext: 'exe', size: 4e6 })).status, 415);
  assert.equal((await s.at('POST', '70/file', { ext: 'wav', size: 7e8 })).status, 413);
  await s.at('POST', '70/file', { ext: 'wav', size: 4e6 }); s.song.file_at = new Date(Date.now() - 2 * 864e5).toISOString();
  await tidySongFiles(s.env, s.help.db, async () => {}, s.help.remover);
  assert.equal(s.song.file_state, null); assert.equal(s.gone.length, 1);
});

run('a file swapped for another while it was being made ready: what comes of the first one never lands on the song', async (s) => {
  const send = async () => { await s.at('POST', '70/file', { ext: 'wav', size: 4e6, publish: true }); s.arrive(); await s.at('POST', '70/file/done', {}); return (await s.flow('pending')).jobs[0]; };
  const old = await send(); const now = await send(); const raw = s.song.raw_path; assert.notEqual(old.out.path, now.out.path); s.gone.length = 0;
  await s.flow('done', { id: 70, ok: false, note: 'broken', path: old.out.path }); await s.flow('done', { id: 70, ok: true, path: old.out.path });
  assert.deepEqual([s.song.file_state, s.song.raw_path, s.gone.filter((p) => p === raw).length, s.db.rows('app_system_notes').length], ['processing', raw, 0, 0]); assert.deepEqual(s.gone, [old.out.path], 'the sound nobody plays is not kept');
  await s.flow('done', { id: 70, ok: true, path: now.out.path }); assert.equal(s.song.media_url, '/media/' + now.out.path);
});

test('the tools a song waits for are the ones kept ready by the listening', () => {
  const key = (name) => /key: (content-id-tools-\S+)/.exec(readFileSync(new URL('../.github/workflows/' + name + '.yml', import.meta.url), 'utf8'))?.[1];
  assert.ok(key('content-id')); assert.equal(key('song-file'), key('content-id'));
});
