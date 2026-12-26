// A song kept private is only its artist's and whoever has its link; a block holds wherever two people can meet; numbers aren't free to make up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const now = () => new Date().toISOString();
const song = (id, more = {}) => ({ id, artist_id: 3, title: 'song ' + id, kind: 'frequency', published: 1, private: 0, private_code: null, media_url: '/media/audio/' + id + '.m4a', artwork_url: '', created_at: now(), released_at: now(), sort_order: 0, publish_at: null, early_until: null, allow_comments: 1, ...more });
async function room() {
  const s = setup(); const t = {}; for (const [id, name] of [[7, 'guest'], [8, 'friend'], [9, 'maker']]) t[id] = await s.person(id, { name, username: name });
  s.db.seed('app_artists', [{ id: 3, name: 'A', published: 1, removed: false, account_id: 9, listener_page: 0, team_code: 'TEAM2345', invite_code: null }]);
  s.db.seed('app_tracks', [song(1), song(2, { private: 1, private_code: 'code' }), song(4, { published: 0 })]);
  s.db.seed('app_comments', [1, 2, 4].map((id) => ({ id, track_id: id, listener_id: 8, body: 'c' + id, created_at: now() })));
  const get = (p, who) => s.call('GET', p, who ? { token: t[who] } : {}); const send = (m, p, who, body = {}) => s.call(m, p, { token: t[who], body });
  return { s, t, get, send };
}

test('a private or taken down song by its number: no comments, numbers or likes, but its maker and its link have them', async () => {
  const { s, get, send } = await room();
  try {
    for (const id of [2, 4]) {
      assert.equal((await get('/api/app/s/comments/' + id, 7)).data.comments.length, 0); assert.equal((await get('/api/app/s/track/' + id, 7)).data.comments, 0);
      for (const [m, p, b] of [['POST', 's/comments/' + id, { body: 'x' }], ['POST', 's/reposts/' + id], ['PUT', 'likes/' + id], ['PUT', 'tracks/' + id + '/reaction', { emoji: '🔥' }], ['POST', 'x/later/' + id]]) assert.equal((await send(m, '/api/app/' + p, 7, b)).status, 404, m + ' ' + p);
      assert.equal((await get('/api/app/s/comments/' + id, 9)).data.comments.length, 1, 'its maker');
    }
    assert.equal((await get('/api/app/s/comments/2?k=code', 7)).data.comments.length, 1); assert.equal((await send('PUT', '/api/app/likes/2?k=code', 7)).status, 200);
    assert.equal((await get('/api/app/s/comments/2?k=nope', 7)).data.comments.length, 0); assert.equal((await send('PUT', '/api/app/likes/4?k=code', 7)).status, 404);
    assert.equal((await send('PUT', '/api/app/likes/1', 7)).status, 200); assert.equal((await send('DELETE', '/api/app/likes/4', 7)).status, 200, 'taking a like back always works');
    assert.equal((await send('POST', '/api/app/w/sounds/2/save', 7)).status, 404); assert.equal((await send('PUT', '/api/app/w/notes', 7, { trackId: 2 })).data.note?.trackId || null, null);
  } finally { s.done(); }
});

test('a block holds on songs’ comments, questions, a Jam, and lists made together', async () => {
  const { s, get, send } = await room();
  try {
    const code = (await send('POST', '/api/app/jam', 9, { track_id: 1 })).data.jam.code; s.db.rowsOf('app_jams')[0].ended = 0; // (as the database fills it in)
    s.db.seed('app_playlists', [{ id: 5, name: 'l', listener_id: 9, collab: 1, invite_code: 'abcd', on_profile: 1, created_at: now() }]);
    assert.equal((await get('/api/app/jam/' + code, 7)).status, 200); assert.equal((await send('POST', '/api/app/playlists/join', 7, { code: 'abcd' })).status, 200);
    assert.equal((await get('/api/app/playlists/invite?code=abcd')).status, 200, 'signed out too'); assert.equal((await get('/api/app/playlists/invite?code=abcd', 7)).status, 200);
    s.db.seed('app_blends', [{ asker_id: 7, other_id: 9, accepted_at: now(), created_at: now() }]);
    assert.equal((await send('POST', '/api/app/s/messages/7/block', 9)).status, 200);
    assert.equal(s.db.rows('app_playlist_members').length, 0); assert.equal(s.db.rows('app_jam_members').length, 0); assert.equal(s.db.rows('app_blends').length, 0);
    assert.equal((await get('/api/app/jam/' + code, 7)).status, 404); assert.equal((await get('/api/app/jam/mine', 7)).data.jam, null); assert.equal((await send('POST', '/api/app/playlists/join', 7, { code: 'abcd' })).status, 404);
    assert.equal((await send('POST', '/api/app/s/comments/1', 7, { body: 'x' })).status, 403); assert.equal((await send('POST', '/api/app/x/questions', 7, { artist_id: 3, body: 'why?' })).status, 403);
    assert.equal((await send('PUT', '/api/app/w/close-friends', 9, { id: 7 })).status, 403); assert.equal((await send('PUT', '/api/app/w/close-friends', 9, { id: 8 })).status, 200);
    assert.equal((await get('/api/app/playlists/invite?code=abcd', 7)).status, 404);
    // Whoever blocks doesn't see the other's comments either.
    await send('POST', '/api/app/s/messages/8/block', 7); assert.equal((await get('/api/app/s/comments/1', 7)).data.comments.length, 0);
  } finally { s.done(); }
});

test('someone whose message is still a request can’t set when messages delete themselves', async () => {
  const { s, send } = await room();
  try {
    s.db.seed('app_messages', [{ id: 1, from_id: 7, to_id: 8, body: 'hi', gone_at: null, created_at: now() }]);
    assert.equal((await send('PUT', '/api/app/s/more/chat/8/timer', 7, { hours: 24 })).status, 403);
    s.db.rowsOf('app_messages').push({ id: 2, from_id: 8, to_id: 7, body: 'hey', gone_at: null, created_at: now() });
    assert.equal((await send('PUT', '/api/app/s/more/chat/8/timer', 7, { hours: 24 })).status, 200);
  } finally { s.done(); }
});

test('Top 50 has only songs that play, and made for you only what is there', async () => {
  const { s, get } = await room();
  try {
    const day = now().slice(0, 10); s.db.seed('app_track_listens', [2, 2, 4, 1].map((track_id, i) => ({ track_id, device_hash: 'd' + i, day })));
    assert.deepEqual((await get('/api/app/charts/top')).data.tracks.map((x) => x.id), [1]);
    s.db.seed('app_listener_plays', [1, 2, 4].map((track_id) => ({ listener_id: 7, track_id, artist_id: 3, plays: 5, last_at: now() })));
    const mine = (await get('/api/app/for-you', 7)).data; assert.deepEqual(mine.recent, [1]); assert.deepEqual(mine.mixes[0].tracks, [1]);
    s.db.rowsOf('app_artists')[0].published = 0; const gone = (await get('/api/app/for-you', 7)).data; assert.deepEqual([gone.recent, gone.artists, gone.mixes], [[], [], []]);
  } finally { s.done(); }
});

test('an artist who was taken out: no posts, no page extras, no profile by name', async () => {
  const { s, get } = await room();
  try {
    s.db.seed('app_posts', [{ id: 1, artist_id: 3, body: 'hello', image_url: '', created_at: now() }]); s.db.rowsOf('app_artists')[0].username = 'theartist';
    assert.equal((await get('/api/app/posts?artist=3')).data.posts.length, 1); assert.equal((await get('/api/app/w/profile/user/theartist', 7)).status, 200);
    Object.assign(s.db.rowsOf('app_artists')[0], { published: 0, removed: true });
    assert.equal((await get('/api/app/posts?artist=3')).data.posts.length, 0); assert.equal((await get('/api/app/x/artist/3')).status, 404);
    assert.equal((await get('/api/app/w/profile/user/theartist', 7)).status, 404); assert.equal((await get('/api/app/w/profile/artist/3', 7)).status, 404);
  } finally { s.done(); }
});

test('listens can’t be made up without end, and codes can’t be guessed without end', async () => {
  const { s, t } = await room(); const had = globalThis.caches; const kept = new Map();
  globalThis.caches = { default: { match: async (k) => kept.get(k.url || k)?.clone(), put: async (k, r) => { kept.set(k.url || k, r); } } };
  try {
    const { handleAppApi } = await import('../src/worker/app-api.js');
    const go = async (path, body, more = {}) => { const u = new URL('https://app.lukahere.com/api/app/' + path); return handleAppApi(new Request(u, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '9.9.9.9', ...more }, body: JSON.stringify(body) }), s.env, u, { waitUntil() {} }); };
    for (let i = 0; i < 80; i++) await go('plays', { track_id: 1 }, { 'x-luka-device': 'x'.repeat(40) + i });
    assert.ok(s.db.rows('app_track_listens').length <= 40, String(s.db.rows('app_track_listens').length));
    await go('plays', { track_id: 2 }, { 'x-luka-device': 'y'.repeat(40) }); assert.equal(s.db.rows('app_track_listens').some((r) => Number(r.track_id) === 2), false, 'a private one isn’t counted');
    let last; for (let i = 0; i < 40; i++) last = await go('artist/claim', { code: 'WRONG' + i }, { authorization: 'Bearer ' + t[7] }); assert.equal(last.status, 429);
    for (let i = 0; i < 40; i++) last = await go('x/team/join', { code: 'WRONG' + i }, { authorization: 'Bearer ' + t[7] }); assert.equal(last.status, 429);
  } finally { globalThis.caches = had; s.done(); }
});
