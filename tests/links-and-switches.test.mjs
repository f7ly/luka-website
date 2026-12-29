// Songs from a Spotify, Apple Music or Deezer link, the page a shared song opens, and the switches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { artistSharePage, handleAppAdmin, sharePage, syncSpotify } from '../src/worker/app-api.js';
import { forgetConfig, readConfig, saveConfig } from '../src/worker/app-config.js';
import { createSupabase } from '../src/worker/supabase-db.js';

const answers = (json) => { const was = globalThis.fetch; globalThis.fetch = (u, o) => { const a = json(String(u?.url || u)); return a ? Promise.resolve(Response.json(a)) : was(u, o); }; return () => { globalThis.fetch = was; }; };

test('an album from a link: every song comes in, with no video yet (never an empty one: only one could have that)', async () => {
  const s = setup(); let back = () => {};
  try {
    s.db.seed('app_artists', [{ id: 1, name: 'A', published: 1, audio_ok: 0, spotify_id: 'dz:9', auto_publish: 1 }]); s.db.seed('app_tracks', []);
    const song = (n) => ({ id: n, title: 'song ' + n, duration: 100, artist: { id: 9 } });
    back = answers((u) => (/deezer.com\/album\/7/.test(u) ? { id: 7, title: 'Album', release_date: '2026-01-01', tracks: { data: [song(1), song(2), song(3)] } } : /deezer.com\/artist\/9\/albums/.test(u) ? { data: [{ id: 8, record_type: 'album' }] } : /deezer.com\/album\/8/.test(u) ? { id: 8, title: 'Next', release_date: '2026-02-01', tracks: { data: [song(4), song(5)] } } : null));
    const u = new URL('https://lukahere.com/api/admin/app/artists/1/link');
    const got = await (await handleAppAdmin(new Request(u, { method: 'POST', body: JSON.stringify({ url: 'https://www.deezer.com/album/7' }) }), s.env, u, 'owner')).json();
    assert.equal(got.added, 3); assert.deepEqual(s.db.rows('app_tracks').map((t) => t.youtube_id), [null, null, null]);
    assert.equal((await syncSpotify(s.env, createSupabase(s.env), s.db.rows('app_artists')[0])).added, 2); assert.deepEqual(s.db.rows('app_tracks').map((t) => t.youtube_id), [null, null, null, null, null]);
  } finally { back(); s.done(); }
});

test('a shared song: a hidden artist’s isn’t there, and one early for followers opens in the app without playing on the page', async () => {
  const s = setup();
  try {
    s.db.seed('app_artists', [{ id: 1, name: 'A', published: 1 }, { id: 2, name: 'B', published: 0 }]);
    const song = (id, artist, more = {}) => ({ id, artist_id: artist, title: 'song' + id, published: 1, private: 0, publish_at: null, media_url: '/media/audio/' + id + '.m4a', early_until: null, ...more });
    s.db.seed('app_tracks', [song(1, 1), song(2, 1, { early_until: new Date(Date.now() + 864e5).toISOString() }), song(3, 1, { early_until: new Date(Date.now() - 864e5).toISOString() }), song(4, 2)]);
    const at = (id) => sharePage(s.env, new URL('https://app.lukahere.com/f/' + id), id);
    assert.match(await (await at(1)).text(), /<audio/); assert.match(await (await at(3)).text(), /<audio/);
    const early = await at(2); const page = await early.text(); assert.equal(early.status, 200); assert.doesNotMatch(page, /<audio|audio\/2/); assert.match(page, /luka:\/\/track\/2/);
    assert.equal((await at(4)).status, 404);
    const list = await (await artistSharePage(s.env, new URL('https://app.lukahere.com/a/1'), 1)).text(); assert.match(list, /song1/); assert.match(list, /song3/); assert.doesNotMatch(list, /song2/);
  } finally { s.done(); }
});

test('a switch: saved over what is there now, not over what this machine read before', async () => {
  const s = setup();
  try {
    const db = createSupabase(s.env); s.db.seed('settings', []); forgetConfig(); await readConfig(db);
    s.db.rowsOf('settings').push({ key: 'app_config', value: JSON.stringify({ flags: { live: false } }) }); // from another machine
    const now = await saveConfig(db, { flags: { messages: false } }); assert.equal(now.flags.live, false); assert.equal(now.flags.messages, false);
  } finally { forgetConfig(); s.done(); }
});
