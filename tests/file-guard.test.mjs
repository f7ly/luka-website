// Everything uploaded is looked at from the inside: at the moment it's used, and again by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAKE_URL } from './fake-supabase.mjs';
import { setup } from './helpers.mjs';
import { createSupabase, createSupabaseStorage } from '../src/worker/supabase-db.js';
import { WATCH, protectionReport, watchFiles } from '../src/worker/file-check.js';
import { fetchSound } from '../src/worker/audio-import.js';
import { wrongWith } from '../src/worker/file-kinds.js';

const bin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
const pad = (s, n = 400) => { const b = new Uint8Array(s.length + n); b.set(bin(s)); for (let i = s.length; i < b.length; i += 1) b[i] = (i * 73 + 129) % 251 | 128; return b; };
const JPG = pad('\xff\xd8\xff\xe0\0\x10JFIF\0'); const MP4 = pad('\0\0\0\x20ftypisom'); const M4A = pad('\0\0\0\x20ftypM4A '); const HEIC = pad('\0\0\0\x18ftypheic'); const MP3 = pad('ID3\x03\0');
const PAGE = pad('<!doctype html><script>steal()</script>'); const EXE = pad('MZ\x90\0\x03'); const ZIP = pad('PK\x03\x04\x14');
const HIDDEN = (() => { const b = new Uint8Array(JPG.length + 60); b.set(JPG); b.set(bin('<script>steal()</script>'), JPG.length); return b; })();

/** Storage with these files in it. */
function stored(s, files) {
  const real = globalThis.fetch; const gone = []; const put = [];
  globalThis.fetch = async (u, o = {}) => {
    const url = String(u.url || u); const at = decodeURIComponent(url.split(/\/object\/luka-(?:media|private)\//)[1] || '');
    if (url.startsWith(FAKE_URL + '/storage/v1/object') && (o.method || 'GET') === 'DELETE') { for (const p of JSON.parse(o.body).prefixes) { gone.push(p); delete files[p]; } return Response.json(JSON.parse(o.body).prefixes.map((name) => ({ name }))); }
    if (at && o.method === 'POST') { put.push(at); return Response.json({ Key: at }); }
    if (at) {
      const b = files[at]; if (!b) return new Response('{}', { status: 400 });
      const range = new Headers(o.headers).get('range') || ''; const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
      if (!b.length) return new Response('{}', { status: 416 });
      const part = m[1] ? b.slice(Number(m[1]), Number(m[2] || b.length) + 1) : m[2] ? b.slice(-Number(m[2])) : b;
      return new Response(part, { status: 206, headers: { 'content-range': `bytes 0-${part.length - 1}/${b.length}` } });
    }
    return real(u, o);
  };
  return { gone, put, back: () => { globalThis.fetch = real; } };
}

test('what a file is, from its bytes', () => {
  for (const [name, b] of [['a.jpg', JPG], ['a.jpg', HEIC], ['a.png', pad('\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\x04\0\0\0\x04\0')], ['a.gif', pad('GIF89a\x10\0\x10\0')], ['a.webp', pad('RIFF\x10\0\0\0WEBPVP8 ')], ['a.mp4', MP4], ['a.mov', pad('\0\0\0\x14ftypqt  ')], ['a.mov', pad('\0\0\0\x08wide')], ['a.webm', pad('\x1a\x45\xdf\xa3')], ['a.m4a', M4A], ['a.m4a', pad('\x1a\x45\xdf\xa3')], ['a.mp3', MP3], ['a.mp3', pad('\xff\xfb\x90\x64')], ['a.aac', pad('\xff\xf1\x50')], ['a.wav', pad('RIFF\x10\0\0\0WAVEfmt ')], ['a.flac', pad('fLaC\0')], ['x.mp4.part0', MP4], ['a.mp3', pad('\0\0\0\0\0')]]) assert.equal(wrongWith(name, b), '', name);
  assert.equal(wrongWith('a.jpg', PAGE), 'page'); assert.equal(wrongWith('a.jpg', HIDDEN), 'page'); assert.equal(wrongWith('a.jpg', JPG, bin('<?php x')), 'page');
  assert.equal(wrongWith('a.mp4', EXE), 'danger'); assert.equal(wrongWith('a.mp3', ZIP), 'danger'); assert.equal(wrongWith('a.jpg', pad('%PDF-1.7')), 'danger'); assert.equal(wrongWith('a.m4a', bin('just some words and nothing more')), 'danger');
  assert.equal(wrongWith('a.jpg', MP4), 'other'); assert.equal(wrongWith('a.mp4', JPG), 'other'); assert.equal(wrongWith('a.jpg', pad('\0\x01\x02')), 'other');
  assert.equal(wrongWith('a.png', pad('\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\xff\xff\0\0\xff\xff')), 'huge');
});

test('a wave, a story, a comment, a chat and a song: a file that lies is refused, deleted and told to the owner', async () => {
  const s = setup(); const files = { 'waves/2/good.mp4': MP4, 'waves/2/good-cover.jpg': JPG };
  for (const p of ['bad.mp4', 'badb.mp4']) files['waves/2/' + p] = PAGE;
  files['waves/2/badc.jpg'] = HIDDEN; files['waves/2/cbad.jpg'] = ZIP; files['waves/2/big.mp4.part0'] = EXE; files['audio/artist-5-9-aa.mp3'] = PAGE;
  const dm = 'dm/2/11111111-1111-4111-8111-111111111111.jpg'; files[dm] = PAGE;
  const st = stored(s, files);
  try {
    await s.person(1, { username: 'luka', owner_account: true }); await s.person(6, { owner_account: true }); const me = await s.person(2, { username: 'sam' }); s.wave(50, 1);
    s.db.seed('app_artists', [{ id: 5, account_id: 2, name: 'A', username: 'a', published: 1, listener_page: 0 }]);
    s.db.seed('app_tracks', [{ id: 9, artist_id: 5, title: 't', published: 0, file_state: 'uploading', raw_path: 'audio/artist-5-9-aa.mp3', file_parts: 1 }]);
    const send = (path, body) => s.call('POST', '/api/app/' + path, { token: me, body });
    assert.equal((await send('w/waves', { video: 'waves/2/good.mp4', poster: 'waves/2/good-cover.jpg', caption: 'x' })).status, 200);
    assert.equal((await send('w/waves', { video: 'waves/2/bad.mp4' })).status, 415);
    assert.equal((await send('w/waves', { video: 'waves/2/big.mp4', parts: 3 })).status, 415);
    assert.equal((await send('w/stories', { media: 'waves/2/badb.mp4' })).status, 415);
    assert.equal((await send('w/waves/50/comments', { media: { kind: 'image', path: 'waves/2/cbad.jpg' } })).status, 415);
    assert.equal(s.db.rows('app_waves').length, 2); assert.equal(s.db.rows('app_stories').length, 0); assert.equal(s.db.rows('app_wave_comments').length, 0);
    assert.ok(!files['waves/2/bad.mp4'] && !files['waves/2/cbad.jpg'] && files['waves/2/good.mp4']);
    const notes = s.db.rows('app_system_notes').filter((n) => JSON.stringify(n).includes('@sam')); assert.ok(notes.length >= 1, 'the owner hears'); assert.equal(new Set(notes.map((n) => n.account_id)).size, notes.length, 'once each');
    assert.equal((await send('artist/studio/tracks/9/file/done', {})).status, 415);
    assert.equal(s.db.rows('app_tracks')[0].file_state, 'failed'); assert.ok(!s.db.rows('app_tracks')[0].media_url);
    // Five in a day: nothing more of theirs is taken until tomorrow.
    assert.equal((await send('w/upload', { ext: 'jpg' })).status, 403); assert.equal((await send('s/message-upload', { ext: 'jpg' })).status, 403);
    assert.equal((await protectionReport(createSupabase(s.env))).files, 5);
  } finally { st.back(); s.done(); }
});

test('what goes through the server: pictures and files are held to the same', async () => {
  const s = setup(); const st = stored(s, {});
  try {
    const me = await s.person(2);
    const send = (type, b, path = '/api/app/support/upload') => s.call('POST', path, { token: me, headers: { 'content-type': type }, raw: b });
    assert.equal((await send('image/jpeg', JPG)).status, 200); assert.equal((await send('image/jpeg', PAGE)).status, 415); assert.equal((await send('video/mp4', EXE)).status, 415);
    assert.equal(st.put.length, 1);
    await assert.rejects(createSupabaseStorage(s.env).upload('uploads/a.jpg', new Blob([HIDDEN]), { contentType: 'image/jpeg' }), (e) => e.badFile === 'page');
    await createSupabaseStorage(s.env).upload('uploads/a.mp3', new Blob([MP3]), { contentType: 'audio/mpeg' });
  } finally { st.back(); s.done(); }
});

test('a link that ends somewhere else is not followed into the house', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => { const r = new Response(new Uint8Array(20000).fill(1)); Object.defineProperty(r, 'url', { value: 'http://10.0.0.1/a.mp3' }); return r; };
  try { assert.match((await fetchSound('https://files.example.com/a.mp3')).error, /lead to a file/); } finally { globalThis.fetch = real; }
});

test('every few minutes the new files are looked at again: a swapped one comes down, an old one is only reported', async () => {
  const s = setup(); const files = { 'waves/2/v7.mp4': PAGE, 'waves/2/ok.mp4': MP4, 'uploads/old.jpg': PAGE }; const st = stored(s, files);
  try {
    await s.person(1); await s.person(6); await s.person(2); s.wave(7, 2);
    const all = [{ name: 'uploads/old.jpg', at: '2026-11-07 09:58:37.363455+00' }, { name: 'waves/2/ok.mp4', at: '2026-12-26 10:00:00.1+00' }, { name: 'waves/2/v7.mp4', at: '2026-12-26 10:00:01.2+00' }];
    s.db.rpcs.set('app_new_files', (x) => all.filter((f) => !x.p_after || f.at > x.p_after).slice(0, x.p_limit));
    const db = createSupabase(s.env);
    assert.deepEqual(await watchFiles(db, s.env), { looked: 3, caught: 2 });
    assert.deepEqual(st.gone, ['waves/2/v7.mp4']); assert.ok(files['uploads/old.jpg'], 'nothing old is deleted');
    assert.equal(s.db.rows('app_waves')[0].status, 'blocked');
    assert.deepEqual(await watchFiles(db, s.env), { looked: 0, caught: 0 }, 'each once');
  } finally { st.back(); s.done(); }
});

test('an empty file doesn’t stop the look at the ones after it', async () => {
  const s = setup(); const files = { 'waves/2/none.mp4': new Uint8Array(0), 'waves/2/v7.mp4': PAGE }; const st = stored(s, files);
  try {
    await s.person(1); await s.person(6); await s.person(2);
    const all = [{ name: 'waves/2/none.mp4', at: '2026-12-26 10:00:00.1+00' }, { name: 'waves/2/v7.mp4', at: '2026-12-26 10:00:01.2+00' }];
    s.db.rpcs.set('app_new_files', (x) => all.filter((f) => !x.p_after || f.at > x.p_after).slice(0, x.p_limit));
    assert.deepEqual(await watchFiles(createSupabase(s.env), s.env), { looked: 2, caught: 1 }); assert.deepEqual(st.gone, ['waves/2/v7.mp4']);
  } finally { st.back(); s.done(); }
});

test('the watch has a round of its own, and one round never makes more calls than allowed', async () => {
  const { readFileSync } = await import('node:fs'); const { default: worker } = await import('../src/worker/index.js');
  assert.ok(readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8').includes(`"${WATCH}"`));
  const s = setup(); const files = {}; const all = [];
  for (let i = 10; i < 40; i += 1) { const name = `waves/2/f${i}.mp4`; files[name] = i < 14 ? PAGE : MP4; all.push({ name, at: `2026-12-26 10:00:${i}.1+00` }); }
  const st = stored(s, files); const inner = globalThis.fetch; let calls = 0; globalThis.fetch = (...a) => { calls += 1; return inner(...a); };
  try {
    await s.person(1, { owner_account: true }); await s.person(6, { owner_account: true }); await s.person(2);
    s.db.rpcs.set('app_new_files', (x) => all.filter((f) => !x.p_after || f.at > x.p_after).slice(0, x.p_limit));
    for (let round = 0; round < 4; round += 1) {
      calls = 0; const jobs = []; await worker.scheduled({ cron: WATCH, scheduledTime: Date.parse('2026-12-26T10:07:00Z') }, s.env, { waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs);
      assert.ok(calls <= 45, 'calls: ' + calls);
    }
    assert.equal(st.gone.length, 4); assert.equal(s.db.rows('app_private').find((r) => r.key === 'files_checked').value, all.at(-1).at, 'it got to the end');
  } finally { globalThis.fetch = inner; st.back(); s.done(); }
});
