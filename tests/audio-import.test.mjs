// Bringing in your own files, and what happens when the YouTube sign-in runs out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchSound, fileAddress, handleAudioImport, needsSignIn, signInRefused, signInState, signInWorks, soundKind } from '../src/worker/audio-import.js';
import { matchFiles, plain } from '../public/assets/admin/pages/shared/song-match.js';
import { createSupabase } from '../src/worker/supabase-db.js';
import { setup } from './helpers.mjs';
test('links: shared files become downloads; anything else is refused', () => {
  assert.match(fileAddress('https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view?usp=sharing'), /download\?id=1AbCdEfGhIjKlMn&/);
  assert.match(fileAddress('https://www.dropbox.com/scl/fi/x/a.mp3?rlkey=1&dl=0'), /dl=1/); assert.match(fileAddress('https://1drv.ms/u/s!abc'), /^https:\/\/api\.onedrive\.com\/v1\.0\/shares\/u!/);
  assert.equal(fileAddress('https://cdn.site.com/a.mp3'), 'https://cdn.site.com/a.mp3');
  for (const bad of ['http://site.com/a.mp3', 'https://127.0.0.1/a.mp3', 'https://localhost/a', 'https://db.internal/a', 'https://a:b@site.com/x.mp3', 'https://site.com:8080/x.mp3', 'https://youtu.be/abc', 'https://open.spotify.com/track/1', 'x']) assert.equal(fileAddress(bad), null, bad);
});
test('links: a sign-in page is never kept as a song', async () => {
  const real = globalThis.fetch; const serve = (bytes, headers = {}) => { globalThis.fetch = async () => new Response(bytes, { headers }); };
  try {
    serve('<!doctype html><title>Sign in</title>' + 'x'.repeat(20000), { 'content-type': 'audio/mpeg' }); assert.match((await fetchSound('https://a.com/x.mp3')).error, /isn’t a sound file/);
    const mp3 = new Uint8Array(20000); mp3.set([0x49, 0x44, 0x33]); serve(mp3, { 'content-disposition': "attachment; filename*=UTF-8''%D8%B2%D9%85%D8%A7%D9%86%D9%8A.mp3" });
    const got = await fetchSound('https://a.com/x'); assert.equal(got.ext, 'mp3'); assert.equal(got.name, 'زماني.mp3'); assert.equal(got.bytes.length, 20000);
    serve(mp3, { 'content-length': String(90e6) }); assert.match((await fetchSound('https://a.com/x')).error, /too big/);
  } finally { globalThis.fetch = real; }
  assert.equal(soundKind(new Uint8Array([0, 0, 0, 32, 0x66, 0x74, 0x79, 0x70, 0, 0, 0, 0])), 'm4a');
});
test('names: files find their songs, and doubtful ones ask', () => {
  const songs = [{ id: 1, title: 'زماني قاسي', artist: 'لـوكا | LuKa' }, { id: 2, title: 'صراحه وضعك يحير', artist: 'لـوكا | LuKa' }, { id: 3, title: 'Qal Eesh', artist: 'LuKa' }, { id: 4, title: 'Ta3abni 7abibi', artist: 'LuKa' }, { id: 5, title: 'خليجي طرب ، لا نجيك ولا تجينا', artist: 'LuKa' }];
  const r = matchFiles(['01 - زمانى قاسى.mp3', 'LuKa - Qal Eesh (Official Audio).wav', 'صراحة وضعك يحيّر master.m4a', 'IMG_2231.m4a', 'خليجي طرب.mp3'], songs);
  assert.deepEqual(r.slice(0, 4).map((x) => [x.id, x.sure]), [[1, true], [3, true], [2, true], [null, false]]); assert.equal(new Set(r.map((x) => x.id).filter(Boolean)).size, r.filter((x) => x.id).length);
  assert.equal(plain('  أُغنيَة_جديدة (Official).MP3'), 'اغنيه جديده');
});
test('sign-in: three refusals stop the pulling once and tell the owner once; a pulled song clears it', async () => {
  const s = setup();
  try {
    const db = createSupabase(s.env); s.db.seed('app_artists', [{ id: 2, owner: 1, account_id: 9 }]);
    assert.ok(needsSignIn('Sign in to confirm you’re not a bot.')); assert.ok(!needsSignIn('Video unavailable')); assert.ok(!needsSignIn('Sign in to confirm your age'));
    assert.deepEqual([await signInRefused(db), await signInRefused(db), await signInRefused(db), await signInRefused(db)], [false, false, true, true]);
    assert.equal(s.db.rows('app_alerts').length, 1); assert.ok((await signInState(db)).expiredAt);
    await signInWorks(db); assert.deepEqual(await signInState(db), { misses: 0, expiredAt: null });
  } finally { s.done(); }
});
test('attach: only an empty song, only a file uploaded here, only managers', async () => {
  const s = setup();
  try {
    const db = createSupabase(s.env); s.db.seed('app_tracks', [{ id: 1, media_url: '', published: 1 }, { id: 2, media_url: '/media/audio/x.m4a', published: 1 }]);
    const send = (data, manager = true) => handleAudioImport({ path: '/api/admin/app/audio/attach', method: 'POST', request: {}, db, manager, body: async () => data, json: (d, status = 200) => ({ status, ...d }) });
    const url = '/media/uploads/ab-1.mp3';
    assert.equal((await send({ id: 1, url }, false)).status, 403); assert.equal((await send({ id: 1, url: 'https://x.com/a.mp3' })).status, 400); assert.equal((await send({ id: 2, url })).status, 409);
    assert.equal((await send({ id: 1, url })).status, 200); assert.equal(s.db.rows('app_tracks')[0].media_url, url);
  } finally { s.done(); }
});
