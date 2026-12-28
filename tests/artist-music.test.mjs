// The ♫ tab on an artist's profile, and tabs that show only when there's something in them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { lengthOf, readLengths } from '../src/worker/artist-music.js';
const wave = (id, account_id, track_id, more = {}) => ({ id, kind: 'video', account_id, artist_id: null, track_id, matched_track_id: null, video_path: `waves/${account_id}/k${id}.mp4`, poster_path: '', status: 'live', visibility: 'everyone', explore: true, people: [], views: id, created_at: new Date().toISOString(), ...more });
const world = async () => {
  const s = setup(); const artist = await s.person(1); const fan = await s.person(2); const other = await s.person(3);
  s.db.seed('app_artists', [{ id: 5, name: 'Art', username: 'art', account_id: 1, published: 1, listener_page: 0 }]);
  s.db.seed('app_tracks', [1, 2, 3, 4].map((id) => ({ id, artist_id: 5, published: 1, title: 't' + id, duration_ms: id === 1 ? 61000 : null })).concat([{ id: 9, artist_id: 7, published: 1, title: 'x' }]));
  s.db.seed('app_waves', [wave(10, 2, 1), wave(11, 3, 1), wave(12, 1, 2), wave(13, 2, 9), wave(14, 3, 1, { visibility: 'me', explore: false })]);
  return { s, artist, fan, other };
};
test('an artist’s trdds: how many waves use each, its length, and pins only the artist sets', async () => {
  const { s, artist, fan } = await world();
  try {
    const seen = (await s.call('GET', '/api/app/w/music/5', { token: fan })).data;
    assert.deepEqual(seen.uses, { 1: 2, 2: 1 }); assert.deepEqual(seen.seconds, { 1: 61 }); assert.equal(seen.mine, false); assert.deepEqual(seen.made, []);
    assert.deepEqual((await s.call('GET', '/api/app/w/music/5', { token: artist })).data.made, [2]);
    const pin = (trackId, on = true, token = artist) => s.call('PUT', '/api/app/w/music/5/pin', { token, body: { trackId, on } });
    assert.equal((await pin(1, true, fan)).status, 404); assert.equal((await pin(9)).status, 404, 'someone else’s trdd');
    for (const n of [1, 2, 3]) assert.equal((await pin(n)).status, 200);
    assert.equal((await pin(4)).status, 409); await pin(1, false); assert.equal((await pin(4)).status, 200);
    assert.deepEqual((await s.call('GET', '/api/app/w/music/5')).data.pinned.sort(), [2, 3, 4]);
  } finally { s.done(); }
});
test('fan spotlight: only others’ open waves with the artist’s trdds, and gone once they close', async () => {
  const { s, artist, fan } = await world();
  try {
    assert.deepEqual((await s.call('GET', '/api/app/w/music/5/fans', { token: artist })).data.waves.map((w) => w.id).sort(), [10, 11]);
    assert.equal((await s.call('GET', '/api/app/w/music/5/fans', { token: fan })).status, 404);
    const put = (waves) => s.call('PUT', '/api/app/w/music/5/spotlight', { token: artist, body: { waves } });
    assert.deepEqual((await put([11, 10, 12, 13, 14])).data.waves, [11, 10], 'not their own, another artist’s, or a closed one');
    assert.equal((await put([1, 2, 3, 4, 5, 6])).status, 409);
    assert.deepEqual((await s.call('GET', '/api/app/w/music/5')).data.fans.map((w) => w.id), [11, 10]);
    Object.assign(s.db.rows('app_waves').find((w) => w.id === 11), { visibility: 'me', explore: false });
    assert.deepEqual((await s.call('GET', '/api/app/w/music/5')).data.fans.map((w) => w.id), [10]);
    await put([]); assert.deepEqual((await s.call('GET', '/api/app/w/music/5')).data.fans, []);
  } finally { s.done(); }
});
test('the featured wave: the artist’s own with that trdd, first on its sound page', async () => {
  const { s, artist, fan } = await world();
  try {
    s.db.seed('app_waves', [wave(30, 1, 1, { created_at: '2020-01-01T00:00:00Z' }), wave(31, 1, 1, { visibility: 'me', explore: false })]);
    const own = (token = artist, track = 1) => s.call('GET', '/api/app/w/music/5/own?track=' + track, { token });
    assert.deepEqual((await own()).data.waves.map((w) => w.id), [30]); assert.equal((await own(fan)).status, 404); assert.equal((await own(artist, 9)).status, 404);
    const put = (waveId, token = artist, trackId = 1) => s.call('PUT', '/api/app/w/music/5/featured', { token, body: { trackId, waveId } });
    for (const no of [put(30, fan), put(10), put(31), put(12), put(30, artist, 9)]) assert.equal((await no).status, 404, 'not someone else’s, a closed one, or another trdd’s');
    const page = async (token) => { const d = (await s.call('GET', '/api/app/w/sound/1', { token })).data; return [d.waves.map((w) => w.id)[0], d.featured, d.mine, d.count]; };
    assert.deepEqual((await page(artist)).slice(1), [0, true, 3]);
    assert.equal((await s.call('GET', '/api/app/w/sound/1', {})).data.seconds, 61); assert.equal((await s.call('GET', '/api/app/w/sound/2', {})).data.seconds, 0, 'not measured yet');
    assert.equal((await put(30)).status, 200);
    assert.deepEqual(await page(fan), [30, 30, false, 3]); assert.deepEqual(await page(), [30, 30, false, 3]); assert.equal((await own()).data.featured, 30); assert.deepEqual((await s.call('GET', '/api/app/w/music/5', { token: artist })).data.featured, [1]);
    // A private account: its waves are in nobody's feed, but its followers have the featured one first.
    const its = s.db.rows('app_waves').find((w) => w.id === 30); its.explore = false; s.db.seed('app_wave_settings', [{ account_id: 1, private: true }]);
    assert.equal((await page(fan))[1], 0); assert.equal((await page(artist))[0], 30); assert.deepEqual((await own()).data.waves.map((w) => w.id), [30]);
    s.db.seed('app_follows', [{ listener_id: 2, artist_id: 5 }]); s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]); assert.equal((await page(fan))[0], 30);
    Object.assign(its, { visibility: 'me' });
    assert.equal((await page(fan))[1], 0, 'closed since');
    await put(0); assert.equal(s.db.rows('app_sound_featured').length, 0);
  } finally { s.done(); }
});
test('a private artist’s trdds tab is for followers', async () => {
  const { s, artist, fan } = await world();
  try {
    s.db.seed('app_wave_settings', [{ account_id: 1, private: true }]);
    assert.equal((await s.call('GET', '/api/app/w/music/5', { token: fan })).status, 404); assert.equal((await s.call('GET', '/api/app/w/music/5', { token: artist })).status, 200);
    s.db.seed('app_follows', [{ listener_id: 2, artist_id: 5 }]);
    assert.equal((await s.call('GET', '/api/app/w/music/5', { token: fan })).status, 200);
  } finally { s.done(); }
});
test('the profile says whether anyone tagged them in a wave you may see', async () => {
  const { s, fan } = await world();
  try {
    const tagged = async (id) => (await s.call('GET', '/api/app/w/profile/person/' + id, { token: fan })).data.tagged;
    assert.equal(await tagged(3), false);
    s.db.seed('app_waves', [wave(20, 1, null, { people: [3], visibility: 'me', explore: false })]); assert.equal(await tagged(3), false, 'one nobody else sees');
    s.db.seed('app_waves', [wave(21, 2, null, { people: [3] })]); assert.equal(await tagged(3), true);
  } finally { s.done(); }
});
test('a trdd’s length is read from the start of its file, once', async () => {
  const head = new Uint8Array(200); const v = new DataView(head.buffer); v.setUint32(40, 0x6d766864); v.setUint32(56, 1000); v.setUint32(60, 185500);
  assert.equal(lengthOf(head), 185500); assert.equal(lengthOf(new Uint8Array(100)), 0);
  const s = setup();
  try {
    s.db.seed('app_artists', [{ id: 5, account_id: 1, published: 1 }]);
    s.db.seed('app_tracks', [1, 2, 3].map((id) => ({ id, artist_id: 5, published: 1, media_url: `/media/audio/yt-${id}.m4a`, duration_ms: null })));
    const { createSupabase } = await import('../src/worker/supabase-db.js'); const db = createSupabase(s.env);
    const files = { download: async (key, range) => { assert.equal(range, 'bytes=0-4095'); return key.includes('-1') ? new Response(head) : new Response('x', { status: key.includes('-2') ? 404 : 503 }); } };
    assert.equal(await readLengths(db, files), 2);
    assert.deepEqual(s.db.rows('app_tracks').map((x) => x.duration_ms), [185500, 0, null], 'storage busy: asked again later');
  } finally { s.done(); }
});
test('an artist’s profile has its four tabs, with something in them or not; others’ show what they have', async () => {
  const { readFileSync } = await import('node:fs'); const src = readFileSync(new URL('../app/src/app/wave-profile.tsx', import.meta.url), 'utf8');
  for (const x of ["data?.mine || songs || data?.waves.length", "(songs || data?.reposts?.length ? [{ key: 'reposts'", "(songs || data?.tagged ? [{ key: 'tagged'", "data && !tagId) setTagged([])", "if (lost || bare)"]) assert.ok(src.includes(x), x);
});
test('an artist nobody runs from an account has the same tab: lengths and uses, and nothing to change', async () => {
  const { s, fan } = await world();
  try {
    s.db.seed('app_artists', [{ id: 8, name: 'Pk', username: 'pk', account_id: null, published: 1, listener_page: 0 }]);
    s.db.seed('app_tracks', [{ id: 80, artist_id: 8, published: 1, title: 'p', duration_ms: 268191 }]); s.db.seed('app_waves', [wave(40, 2, 80)]);
    for (const token of [fan, undefined]) { const r = await s.call('GET', '/api/app/w/music/8', { token }); assert.equal(r.status, 200); assert.deepEqual([r.data.seconds, r.data.uses, r.data.mine, r.data.fans], [{ 80: 268 }, { 80: 1 }, false, []]); }
    assert.equal((await s.call('PUT', '/api/app/w/music/8/pin', { token: fan, body: { trackId: 80, on: true } })).status, 404); assert.equal((await s.call('PUT', '/api/app/w/music/8/pin', { body: { trackId: 80, on: true } })).status, 401);
    assert.equal((await s.call('GET', '/api/app/w/sound/80', {})).data.mine, false);
  } finally { s.done(); }
});
test('covers on an artist’s tab and a sound’s page are whole, and a long name stays readable', async () => {
  const { readFileSync } = await import('node:fs'); const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
  const tab = read('components/ArtistMusic.tsx'); assert.doesNotMatch(tab, /<Cover |adjustsFontSizeToFit/); assert.match(tab, /<WholeCover track=\{track\} room=\{ROOM\}/); assert.match(tab, /<RowPlace/);
  assert.match(read('app/sound.tsx'), /const TALL = Math\.min\(width, Math\.round\(width \/ shape\)\);/);
});
