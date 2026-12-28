// Files that aren't for everyone: only opened with the server's own mark, which ends; and kept in the closed room.
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import worker from '../src/worker/index.js';
import { closeOld, closeSongs, fileLink, hmac, mayOpen, openFaces, savedLink, useFileKey } from '../src/worker/closed-files.js';
import { createSupabase, createSupabaseStorage } from '../src/worker/supabase-db.js';

const SECRET = 'x'.repeat(40); const FULL = { ADMIN_PASSWORD: 'a-long-owner-password', SESSION_SECRET: SECRET, ASSETS: { fetch: async () => new Response('', { status: 404 }) } };
const open = (s, at, headers = {}) => worker.fetch(new Request('https://app.lukahere.com' + at, { headers }), { ...s.env, ...FULL }, { waitUntil() {} });

test('the mark is a real HMAC-SHA-256, for one file, and it ends within a day', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 200]) assert.equal(hmac('k'.repeat(n), 'é'.repeat(n)), createHmac('sha256', 'k'.repeat(n)).update('é'.repeat(n)).digest('hex'));
  useFileKey({ SESSION_SECRET: SECRET }); const now = Date.now(); const k = fileLink('dm/1/a.jpg', now).split('?k=')[1];
  assert.equal(mayOpen('dm/1/a.jpg', k, now + 11 * 36e5), true); assert.equal(mayOpen('dm/1/a.jpg', k, now + 25 * 36e5), false);
  assert.equal(mayOpen('dm/1/b.jpg', k), false); assert.equal(mayOpen('dm/1/a.jpg', k.slice(0, -1)), false); assert.equal(mayOpen('dm/1/a.jpg', 'zzz.' + k.split('.')[1]), false); assert.equal(mayOpen('dm/1/a.jpg', ''), false);
  for (const p of ['covers/a.jpg', 'audio/a.m4a', 'faces/a.jpg']) { assert.equal(fileLink(p), '/media/' + p); assert.equal(mayOpen(p, null), true); }
  assert.equal(savedLink('https://app.lukahere.com/media/tickets/a.jpg?k=1.2'), '/media/tickets/a.jpg'); assert.equal(savedLink('/media/covers/a.jpg'), '/media/covers/a.jpg');
});

test('the address alone opens nothing: a message’s picture, a wave, a ticket, a private song', async () => {
  const s = setup(); const had = globalThis.caches; globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  try {
    useFileKey(FULL);
    for (const p of ['dm/1/a.jpg', 'waves/1/a.jpg', 'tickets/a.jpg', 'closed/audio/a.jpg']) {
      assert.equal((await open(s, '/media/' + p)).status, 404, p); assert.equal((await open(s, '/media/' + p.replace('/', '%2F'))).status, 404, p);
      const yes = await open(s, fileLink(p)); assert.equal(yes.status, 200, p); assert.match(yes.headers.get('cache-control'), /^private/);
    }
    assert.equal((await open(s, '/media/covers/a.jpg')).status, 200);
  } finally { globalThis.caches = had; s.done(); }
});

test('a chat gives its picture’s link with a mark; writing an address in a message gives none', async () => {
  const s = setup();
  try {
    useFileKey(FULL); const a = await s.person(1); await s.person(2); const pic = 'dm/2/0f8fad5b-d9cb-469f-a165-70867728950e.jpg';
    s.db.seed('app_messages', [{ id: 1, from_id: 2, to_id: 1, body: 'https://app.lukahere.com/media/' + pic, media: { kind: 'photo', path: pic, w: 1, h: 1 }, created_at: new Date().toISOString() }]);
    const m = (await s.call('GET', '/api/app/s/messages/2', { token: a })).data.messages[0];
    assert.match(m.media.url, /\?k=[\w.]+$/); assert.equal(mayOpen(pic, m.media.url.split('?k=')[1]), true); assert.doesNotMatch(m.body, /\?k=/);
  } finally { s.done(); }
});

test('what was in the open room moves to the closed one, profile pictures get an open copy, songs follow whether they’re private', async () => {
  const s = setup();
  try {
    const db = createSupabase(s.env), store = createSupabaseStorage(s.env); s.db.rpcs.set('app_files_to_close', () => ['dm/1/a.jpg', 'covers/x.jpg', 'waves/1/b.mp4']);
    assert.equal(await closeOld(db, store), 2); assert.deepEqual(s.db.files.map(([k, x]) => [k, x.bucketId, x.sourceKey, x.destinationBucket, x.destinationKey]), [['move', 'luka-media', 'dm/1/a.jpg', 'luka-private', 'dm/1/a.jpg'], ['move', 'luka-media', 'waves/1/b.mp4', 'luka-private', 'waves/1/b.mp4']]);
    s.db.files.length = 0; s.db.seed('app_artists', [{ id: 2, name: 'A', wave_avatar: '/media/waves/6/p-cover.jpg', avatar_url: '/media/artists/2-a.jpg', cover_url: '' }]); s.db.seed('app_listeners', [{ id: 9, name: 'x', avatar_url: '' }]);
    assert.equal(await openFaces(db, store), 1); assert.match(s.db.rows('app_artists')[0].wave_avatar, /^\/media\/faces\//); assert.equal(s.db.files[0][1].destinationBucket, 'luka-media'); assert.equal(await openFaces(db, store), 0);
    s.db.files.length = 0; s.db.seed('app_tracks', [{ id: 1, private: 1, published: 1, media_url: '/media/audio/artist-4-1-abcd1234.mp3' }, { id: 2, private: 0, published: 1, media_url: '/media/audio/b.mp3' }, { id: 3, private: 1, published: 1, media_url: '/media/audio/two.mp3' }, { id: 4, private: 0, published: 1, media_url: '/media/audio/two.mp3' }]);
    assert.equal(await closeSongs(db, store), 1); const song = () => s.db.rows('app_tracks')[0]; const inside = song().media_url; assert.match(inside, /^\/media\/closed\/audio\/artist-4-1-abcd1234-[a-z0-9]{12}\.mp3$/);
    assert.equal(s.db.rows('app_tracks')[2].media_url, '/media/audio/two.mp3', 'another song plays it'); assert.equal(await closeSongs(db, store), 0);
    song().private = 0; assert.equal(await closeSongs(db, store), 1); assert.match(song().media_url, /^\/media\/audio\/artist-4-1-abcd1234-[a-z0-9]{12}\.mp3$/); assert.notEqual(song().media_url.split('/').pop(), inside.split('/').pop());
    s.db.failing.add?.('app_tracks');
  } finally { s.done(); }
});
