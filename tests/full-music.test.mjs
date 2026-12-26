// The app's own account (19) over songs and artist pages: refused to everyone else each time, and what it writes is what's saved.
// (The database's own rules: full-music-sql.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

// Pictures everyone sees are copies in the open room (closed-files.js).
const FACE = /^\/media\/faces\/[0-9a-f-]{36}\.jpg$/;
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const F = '/api/app/w/full/';
async function everyone(s) {
  s.asked = []; s.noted = [];
  s.db.rpcs.set('app_full_note', (a) => { s.noted.push(a); return null; }); s.db.rpcs.set('app_files_used', () => []);
  s.db.rpcs.set('app_full_music', (a) => { s.asked.push(a); return 'ok'; }); s.db.rpcs.set('app_full_hidden', () => ({ artists: [], tracks: [{ id: 9 }] }));
  const t = {}; for (const id of [1, 5, 6, 17, 19]) t[id] = await s.person(id, id === 19 ? { username: 'LuKaWaves', verified: 4 } : [1, 6].includes(id) ? { owner_account: true } : {});
  s.db.seed('app_special_access', [1, 6, 17].map((account_id) => ({ account_id, marks: {}, can_ban: true, can_verify: true, can_label: true })));
  s.db.seed('app_artists', [{ id: 10, account_id: null, name: 'Alone', username: 'alone', published: 1, owner: 0, listener_page: 0, channel_url: 'https://www.youtube.com/@old', topic_url: 'https://www.youtube.com/channel/UCtopic', spotify_url: '', spotify_id: '' }, { id: 11, account_id: 5, name: 'Singer', username: 'singer', avatar_url: '/a.jpg', published: 1, owner: 0, listener_page: 0 }, { id: 12, account_id: 1, name: 'LuKa', username: 'luka', published: 1, owner: 1, listener_page: 0 }]);
  s.db.seed('app_tracks', [{ id: 100, artist_id: 11, title: 'Song (Live)', lyrics: 'la', published: 1, media_url: '/media/audio/a.mp3', artwork_url: '/media/covers/x.jpg', released_at: '2025-01-02T00:00:00Z', allow_comments: 1, allow_downloads: 1, explicit: 0 }]);
  return t;
}

run('songs, pages and the hidden list are refused to every other account', async (s) => {
  const t = await everyone(s);
  for (const who of [undefined, t[1], t[5], t[6], t[17], 'made-up']) {
    assert.equal((await s.call('GET', F + 'hidden', { token: who })).status, 403);
    for (const p of ['track/100', 'artist/10', 'artist/11']) {
      assert.equal((await s.call('GET', F + p, { token: who })).status, 403); assert.equal((await s.call('PATCH', F + p, { token: who, body: { title: 'x', name: 'x' } })).status, 403);
      for (const act of ['hide', 'show', 'ban', 'delete']) assert.equal((await s.call('POST', F + p, { token: who, body: { act, reason: 'spam', sure: true } })).status, 403);
    }
  }
  assert.deepEqual([s.asked.length, s.noted.length], [0, 0]); assert.equal(s.db.rows('app_tracks')[0].title, 'Song (Live)');
  assert.deepEqual((await s.call('GET', F + 'hidden', { token: t[19] })).data.tracks, [{ id: 9 }]);
});

run('a song: its words and cover, hide, and delete only when confirmed', async (s) => {
  const t = await everyone(s); const pic = 'waves/19/abc-cover.jpg'; const at = F + 'track/100';
  const got = (await s.call('GET', at, { token: t[19] })).data; assert.deepEqual([got.title, got.lyrics, got.released_at, got.allow_comments, got.explicit, got.full], ['Song (Live)', 'la', '2025-01-02', true, false, { edit: true, hide: 'hide', delete: 'delete' }]);
  const r = await s.call('PATCH', at, { token: t[19], body: { title: 'New', lyrics: 'words', genre: 'Pop', released_at: '2026-02-03', allow_comments: false, artwork: pic } }); assert.equal(r.status, 200, JSON.stringify(r.data));
  const now = s.db.rows('app_tracks')[0]; assert.deepEqual([now.title, now.lyrics, now.genre, now.released_at, now.allow_comments, now.artwork_url.replace(FACE, 'face.jpg'), now.artwork_ratio, now.cover_checked], ['New', 'words', 'Pop', '2026-02-03', 0, 'face.jpg', 1, true]);
  assert.deepEqual([s.noted[0].p_kind, s.noted[0].p_act, s.noted[0].p_detail.was.title], ['track', 'edit', 'Song (Live)']);
  for (const body of [{ title: ' ' }, { released_at: 'soon' }, { artwork: 'waves/5/x.jpg' }, {}]) assert.equal((await s.call('PATCH', at, { token: t[19], body })).status, 400, JSON.stringify(body));
  assert.equal((await s.call('POST', at, { token: t[19], body: { act: 'delete' } })).status, 400); assert.equal((await s.call('POST', at, { token: t[19], body: { act: 'ban' } })).status, 403); assert.equal(s.asked.length, 0);
  assert.equal((await s.call('POST', at, { token: t[19], body: { act: 'delete', sure: true } })).status, 200); assert.deepEqual([s.asked[0].p_actor, s.asked[0].p_act, s.asked[0].p_skip], [19, 'delete', ['song:11:new']]);
});

run('an artist page: its options, words and links; the owner’s can’t be hidden, banned or deleted', async (s) => {
  const t = await everyone(s); const full = async (id) => (await s.call('GET', F + 'artist/' + id, { token: t[19] })).data.full;
  assert.deepEqual(await full(10), { edit: true, hide: 'hide', ban: 'ban', alone: true, delete: 'delete' }); assert.deepEqual(await full(11), { edit: true, hide: 'hide', ban: 'ban', delete: 'delete' }); assert.deepEqual(await full(12), { edit: true });
  s.db.rows('app_listeners').find((x) => x.id === 5).locked = 'ban'; assert.equal((await full(11)).ban, 'unban');
  const old = (await s.call('GET', F + 'artist/10', { token: t[19] })).data; assert.deepEqual(old.links, ['https://www.youtube.com/@old', 'https://www.youtube.com/channel/UCtopic']);
  const r = await s.call('PATCH', F + 'artist/10', { token: t[19], body: { name: 'Two', username: 'two', bio: 'b', links: ['https://www.youtube.com/channel/UCtopic'], avatar: 'waves/19/a1.gif', cover: 'waves/19/b-cover.jpg' } });
  if (r.status !== 200) assert.equal(r.data.error, 'Send a photo.'); // (a GIF is looked at in storage)
  assert.equal((await s.call('PATCH', F + 'artist/10', { token: t[19], body: { name: 'Two', username: 'two', bio: 'b', links: ['https://www.youtube.com/channel/UCtopic', 'https://www.deezer.com/artist/27'], cover: 'waves/19/b-cover.jpg' } })).status, 200);
  const a = s.db.rows('app_artists').find((x) => x.id === 10); assert.deepEqual([a.name, a.username, a.bio, a.channel_url, a.topic_url, a.spotify_id, a.cover_url.replace(FACE, 'face.jpg')], ['Two', 'two', 'b', '', 'https://www.youtube.com/channel/UCtopic', 'dz:27', 'face.jpg']);
  for (const [body, status] of [[{ username: 'singer' }, 409], [{ username: 'a b' }, 400], [{ name: '' }, 400], [{ links: ['https://x.com/me'] }, 400]]) assert.equal((await s.call('PATCH', F + 'artist/10', { token: t[19], body })).status, status, JSON.stringify(body));
  // The music page's name is its own: the Waves side stays as it was.
  assert.equal((await s.call('PATCH', F + 'artist/11', { token: t[19], body: { name: 'Stage' } })).status, 200); const b = s.db.rows('app_artists').find((x) => x.id === 11); assert.deepEqual([b.name, b.wave_name], ['Stage', 'Singer']);
});
