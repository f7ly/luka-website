// A song tapped on a profile's ♫ tab or a sound's page starts from the phone when it's there, and its file takes the open road.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSupabaseStorage } from '../src/worker/supabase-db.js';

const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_x', SUPABASE_SERVICE_ROLE_KEY: 'x' };
async function asked(key, answers, how = { play: true }) {
  const was = globalThis.fetch; const calls = [];
  globalThis.fetch = async (u, o = {}) => { const h = new Headers(o.headers); calls.push([new URL(u).pathname.split('/object/')[1], h.has('authorization') || h.has('apikey'), h.get('range')]); return new Response('x', { status: answers[calls.length - 1] || 200 }); };
  try { const r = await createSupabaseStorage(env).download(key, 'bytes=0-1', how); return { calls, status: r.status }; } finally { globalThis.fetch = was; }
}
test('a song’s file comes by the open road, with no key, and by the old one if that fails', async () => {
  assert.deepEqual((await asked('audio/a.m4a', [206])).calls, [['public/luka-media/audio/a.m4a', false, 'bytes=0-1']]);
  const r = await asked('audio/a.m4a', [400, 206]); assert.equal(r.status, 206); assert.deepEqual(r.calls[1], ['luka-media/audio/a.m4a', true, 'bytes=0-1']);
});
test('closed files never take the open road, nor does looking a file over', async () => {
  assert.deepEqual((await asked('audio/a.m4a', [206], undefined)).calls.length, 1); assert.equal((await asked('audio/a.m4a', [206], {})).calls[0][0], 'luka-media/audio/a.m4a');
  for (const key of ['chat/7/a.jpg', 'waves/7/a.mp4', 'covers/a.jpg']) assert.ok((await asked(key, [200])).calls.every(([p, k]) => !p.startsWith('public/') && k), key);
});
test('heard in a list: the phone’s own copy first, kept for next time, and ready before the tap', () => {
  const hear = read('lib/hear.ts'); assert.match(hear, /localSong\(track\.audioUrl\)/); assert.match(hear, /keepSong\(track\.audioUrl\)/);
  const list = read('components/ArtistMusic.tsx'); assert.match(list, /onPressIn=\{\(\) => warmTrack\(track\)\}/); assert.match(list, /slice\(0, 5\)\.forEach\(warmTrack\)/);
  assert.match(read('app/sound.tsx'), /warmTrack\(track\)/);
});
