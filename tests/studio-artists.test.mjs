// The dashboard's artists: removed ones are left out everywhere, and links are taken however they were pasted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { handleAppAdmin } from '../src/worker/app-api.js';
import { videoOf } from '../src/worker/artist-add.js';
import { sortArtistLinks } from '../public/assets/admin/core/artist-links.js';

test('removed artists and their songs are not in the dashboard; hidden ones still are', async () => {
  const s = setup();
  try {
    s.db.seed('app_artists', [{ id: 1, name: 'A', published: 1, removed: false }, { id: 2, name: 'Hidden', published: 0, removed: false }, { id: 3, name: 'Gone', published: 0, removed: true }]);
    s.db.seed('app_tracks', [1, 2, 3, null].map((a, i) => ({ id: 10 + i, artist_id: a, title: 't' + i, published: 1, kind: 'audio', media_url: '/media/a.mp3' })));
    const get = async (p) => { const u = new URL('https://lukahere.com/api/admin/app/' + p); return (await handleAppAdmin(new Request(u), s.env, u, 'owner')).json(); };
    assert.deepEqual((await get('artists')).artists.map((a) => a.id), [1, 2]);
    assert.deepEqual((await get('audio')).artists.map((a) => a.id), [1, 2]);
    assert.deepEqual((await get('tracks')).tracks.map((t) => t.artist_id).sort(), [1, 2, null].sort());
    assert.equal((await get('tracks?artist=1')).tracks.length, 1);
  } finally { s.done(); }
});

test('artist links: short, bare, marked or in the wrong box', () => {
  const at = (x) => sortArtistLinks(x);
  for (const x of ['https://www.youtube.com/@abc', 'youtube.com/@abc', 'www.youtube.com/@abc', 'http://www.youtube.com/@abc', '@abc', '\u200e@abc\u200f', '\u2066https://www.youtube.com/@abc\u2069']) {
    const r = at({ channel_url: x }); assert.equal(r.bad, '', x); assert.match(r.channel[0], /^https:\/\/(www\.)?youtube\.com\/@abc$/);
  }
  assert.equal(at({ channel_url: '@عبود' }).channel[0], 'https://www.youtube.com/@عبود');
  const two = at({ channel_url: 'https://youtube.com/@abc?si=1 ، https://youtube.com/@d.e?si=2 ،' }); assert.equal(two.bad, ''); assert.equal(two.channel.length, 2);
  assert.equal(at({ topic_url: 'UCabcdefghijklmnopqrstuv' }).topic[0], 'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv');
  const sp = 'open.spotify.com/artist/1234567890123456789012?si=x';
  assert.deepEqual(at({ channel_url: sp }).music, ['https://' + sp]);
  assert.deepEqual(at({ spotify_url: '@abc' }).channel, ['https://www.youtube.com/@abc']);
  assert.deepEqual(at({ channel_url: 'youtu.be/abcdefghijk?si=1' }).channel, ['https://www.youtube.com/watch?v=abcdefghijk']);
  assert.equal(at({ channel_url: 'https://example.com/@abc' }).bad, 'channel');
  assert.equal(at({ spotify_url: 'hello' }).bad, 'music');
});

// A YouTube with one channel (@singer, UC…1), its video, and a channel nobody has.
const UC = 'UC' + '1'.repeat(22);
function youtube(s, { down = false } = {}) {
  const inner = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (!/youtube\.com$/.test(url.hostname)) return inner(input, init);
    if (down) return new Response('busy', { status: 429 });
    if (url.pathname === '/oembed') return url.searchParams.get('url').endsWith('vvvvvvvvvvv') ? Response.json({ author_url: 'https://www.youtube.com/@singer' }) : new Response('no', { status: 404 });
    if (/^\/(@singer|channel\/UC1+)$/i.test(url.pathname)) return new Response('<meta property="og:title" content="Singer"><meta property="og:image" content="https://yt3.test/a=s88-c">"externalId":"' + UC + '"');
    return new Response('not found', { status: 404 });
  };
}
const ask = async (s, method, p, data) => { const u = new URL('https://lukahere.com/api/admin/app/' + p); const res = await handleAppAdmin(new Request(u, { method, headers: { 'content-type': 'application/json' }, ...(data ? { body: JSON.stringify(data) } : {}) }), s.env, u, 'owner'); return { status: res.status, data: await res.json() }; };

test('a link that cannot be read saves nothing', async () => {
  const s = setup();
  try {
    youtube(s);
    for (const link of ['https://www.youtube.com/@nobody', 'https://www.youtube.com/watch?v=xxxxxxxxxxx']) assert.equal((await ask(s, 'POST', 'artists', { channel_url: link })).status, 400);
    assert.equal(s.db.rows('app_artists').length, 0);
  } finally { s.done(); }
  const b = setup();
  try { youtube(b, { down: true }); const r = await ask(b, 'POST', 'artists', { channel_url: 'https://www.youtube.com/@singer' }); assert.equal(r.status, 400); assert.match(r.data.error, /didn’t answer/); assert.equal(b.db.rows('app_artists').length, 0); } finally { b.done(); }
});

test('a new artist has its name at once, a video asks about its channel', async () => {
  const s = setup();
  try {
    youtube(s);
    const video = await ask(s, 'POST', 'artists', { channel_url: 'https://www.youtube.com/watch?v=vvvvvvvvvvv' });
    assert.equal(video.data.confirm.name, 'Singer'); assert.match(video.data.confirm.channel_url, new RegExp(UC)); assert.equal(s.db.rows('app_artists').length, 0);
    const made = await ask(s, 'POST', 'artists', { channel_url: 'https://youtube.com/@singer?si=abc', audio_ok: 1 });
    assert.equal(made.status, 200); assert.equal(made.data.artist.name, 'Singer'); assert.equal(made.data.artist.audio_ok, 1);
    const again = await ask(s, 'POST', 'artists', { channel_url: 'https://www.youtube.com/channel/' + UC });
    assert.equal(again.data.exists.name, 'Singer'); assert.equal(s.db.rows('app_artists').length, 1);
  } finally { s.done(); }
});

test('a removed artist is offered back instead of a second, empty page', async () => {
  const s = setup();
  try {
    youtube(s);
    s.db.seed('app_artists', [{ id: 5, name: 'Old', removed: true, published: 0, channel_id: '', channel_url: '', topic_url: 'https://music.youtube.com/channel/' + UC, spotify_id: '' }, { id: 6, name: 'Other', removed: false, published: 1, audio_ok: 0, channel_id: '', channel_url: 'https://www.youtube.com/@other', topic_url: '', spotify_id: '' }]);
    assert.deepEqual((await ask(s, 'POST', 'artists', { channel_url: 'https://www.youtube.com/@singer' })).data, { gone: { id: 5, name: 'Old' } });
    const moved = await ask(s, 'PUT', 'artists/6', { name: 'Other', channel_url: 'https://www.youtube.com/@singer' });
    assert.equal(moved.status, 400); assert.equal(s.db.rows('app_artists').find((a) => a.id === 6).channel_url, 'https://www.youtube.com/@other');
    // Saved again with nothing changed: YouTube isn't asked.
    assert.equal((await ask(s, 'PUT', 'artists/6', { name: 'Other 2', channel_url: 'https://www.youtube.com/@other' })).status, 200);
  } finally { s.done(); }
});

test('an artist shows in the app once a song can be played', async () => {
  const s = setup();
  try {
    s.db.seed('app_artists', [{ id: 1, name: 'Ready', published: 1 }, { id: 2, name: 'Waiting', published: 1 }, { id: 3, name: 'A listener', published: 1, account_id: 9 }]);
    s.db.seed('app_tracks', [{ id: 1, artist_id: 1, title: 'a', kind: 'frequency', published: 1, media_url: '/media/audio/a.m4a' }, { id: 2, artist_id: 2, title: 'b', kind: 'frequency', published: 1, media_url: '', youtube_id: 'vvvvvvvvvvv' }]);
    const r = await s.call('GET', '/api/app/catalog');
    assert.deepEqual(r.data.artists.map((a) => a.id), [1, 3]);
    const sound = (await ask(s, 'GET', 'artists')).data.artists.find((a) => a.id === 2).sound; assert.deepEqual(sound, { ready: 0, waiting: 1, failed: 0 });
  } finally { s.done(); }
});

test('which video a link opens', () => {
  for (const x of ['https://www.youtube.com/watch?v=abcdefghijk&t=3', 'https://youtu.be/abcdefghijk?si=1', 'https://m.youtube.com/shorts/abcdefghijk']) assert.equal(videoOf(x), 'abcdefghijk');
  for (const x of ['https://www.youtube.com/@abc', 'https://www.youtube.com/watch?v=abcdefghijk&list=PL1', 'nonsense']) assert.equal(videoOf(x), '');
});

test('an artist called @Artist does not stop the next ones from being added', async () => {
  const s = setup();
  try {
    youtube(s);
    s.db.seed('app_artists', [{ id: 42, name: 'Rakan', username: 'Artist', published: 1, removed: false, channel_id: '', channel_url: '', topic_url: '', spotify_id: '' }]);
    const real = globalThis.fetch; let asked = 0; globalThis.fetch = (...a) => { asked++; return real(...a); };
    // A name with no Latin letters has nothing to make an @name from.
    const inner = globalThis.fetch; globalThis.fetch = async (input, init) => { const res = await inner(input, init); const u = String(input?.url || input); return /youtube\.com\/(@|channel)/.test(u) ? new Response((await res.text()).replace('Singer', 'ӠӀට')) : res; };
    const made = await ask(s, 'POST', 'artists', { channel_url: 'https://youtube.com/channel/' + UC + '?si=abc' });
    assert.equal(made.status, 200); assert.ok(made.data.artist.username); assert.notEqual(made.data.artist.username.toLowerCase(), 'artist');
    assert.ok(asked < 45, 'asked ' + asked + ' times');
  } finally { s.done(); }
});

test('users who sent up a song are not among the artists whose sound is pulled', async () => {
  const s = setup();
  try {
    s.db.seed('app_artists', [{ id: 1, name: 'Artist', published: 1, removed: false, listener_page: 0 }, { id: 2, name: 'A user', published: 1, removed: false, listener_page: 1, account_id: 9 }]);
    s.db.seed('app_tracks', [1, 2].map((a) => ({ id: a, artist_id: a, title: 't', kind: 'audio', published: 1, media_url: '/media/a.m4a' })));
    const r = (await ask(s, 'GET', 'audio')).data;
    assert.deepEqual(r.artists.map((a) => a.id), [1]); assert.equal(r.total, 1);
    // Still known to the forms, so their songs keep their owner when edited.
    assert.equal((await ask(s, 'GET', 'artists')).data.artists.length, 2);
  } finally { s.done(); }
});

test('studio: the first page’s numbers, what’s missing its sound, and the newest songs', async () => {
  const s = setup(); const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  s.db.seed('app_artists', [{ id: 1, name: 'Nour', published: 1, listener_page: 0 }, { id: 2, name: 'Gone', published: 1, removed: true, listener_page: 0 }]);
  s.db.seed('app_tracks', [{ id: 1, artist_id: 1, title: 'A', published: 1, media_url: '/media/a.mp3', youtube_id: 'a', audio_tries: 0 }, { id: 2, artist_id: 1, title: 'B', published: 1, media_url: '', youtube_id: 'b', audio_tries: 3 }, { id: 3, artist_id: 1, title: 'C', published: 0, media_url: '', youtube_id: '', audio_tries: 0 }, { id: 4, artist_id: 2, title: 'D', published: 1, media_url: '', youtube_id: 'd', audio_tries: 0 }]);
  s.db.seed('app_track_listens', [{ device_hash: 'x', track_id: 1, day: day(1) }, { device_hash: 'y', track_id: 1, day: day(2) }, { device_hash: 'x', track_id: 1, day: day(40) }]);
  try {
    const u = new URL('https://lukahere.com/api/admin/app/overview'); const d = await (await handleAppAdmin(new Request(u), s.env, u, 'owner')).json();
    assert.deepEqual([d.songs, d.artists, d.listens, d.before, d.waiting, d.failed], [2, 1, 2, 1, 0, 1]); assert.deepEqual(d.latest.map((x) => [x.title, x.artist, x.state, x.heard]), [['C', 'Nour', 'draft', 0], ['B', 'Nour', 'file', 0], ['A', 'Nour', 'published', 3]]);
  } finally { s.done(); }
});
