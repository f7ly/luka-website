// The dashboard's artists: removed ones are left out everywhere, and links are taken however they were pasted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { handleAppAdmin } from '../src/worker/app-api.js';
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
  assert.equal(at({ channel_url: 'https://youtu.be/abcdefghijk' }).bad, 'channel');
  assert.equal(at({ spotify_url: 'hello' }).bad, 'music');
});
