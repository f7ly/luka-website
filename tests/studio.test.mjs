// LuKa Studio: comments answered and hearted, many songs changed at once, songs on a date, and followers told once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { createSupabase } from '../src/worker/supabase-db.js';
import { songsOut } from '../src/worker/studio-room.js';

const run = (name, fn) => test(name, async () => {
  const s = setup(); const token = await s.person(1); const other = await s.person(2); const told = [];
  globalThis.caches = globalThis.caches || { default: { match: async () => null, put: async () => {}, delete: async () => {} } };
  s.db.seed('app_artists', [{ id: 5, name: 'Nour', account_id: 1, username: 'nour', verified: 0, published: 1 }]);
  s.db.seed('app_tracks', [
    { id: 70, artist_id: 5, title: 'Night', published: 1, private: 0, media_url: '/media/a.mp3', artwork_url: '', announced: true, publish_at: null },
    { id: 71, artist_id: 5, title: 'Empty', published: 0, private: 0, media_url: '', artwork_url: '', announced: false, publish_at: null },
    { id: 72, artist_id: 5, title: 'Tube', published: 1, private: 0, media_url: '/media/b.mp3', youtube_id: 'x', artwork_url: '', announced: true, publish_at: null },
    { id: 90, artist_id: 6, title: 'Theirs', published: 1, private: 0, media_url: '/media/c.mp3', artwork_url: '', announced: true, publish_at: null }]);
  s.db.seed('app_comments', [{ id: 1, track_id: 70, listener_id: 2, body: 'حلوة', at_seconds: 12, created_at: '2026-12-20T10:00:00Z', reply: null, hearted: false, seen_by_artist: false }, { id: 2, track_id: 90, listener_id: 2, body: 'no', at_seconds: 0, created_at: '2026-12-20T10:00:00Z', reply: null, hearted: false, seen_by_artist: false }]);
  s.db.rpcs.set('app_alert_followers', (a) => { told.push(a); });
  const x = (m, p, body, t = token) => s.call(m, '/api/app/x/studio/' + p, { token: t, body });
  try { await fn({ ...s, x, other, told, song: (id) => s.db.rows('app_tracks').find((t) => t.id === id), out: () => songsOut(s.env, createSupabase(s.env), async () => {}) }); } finally { s.done(); }
});

run('comments: only on your own songs; an answer and a heart reach the one who wrote it once', async (s) => {
  assert.equal((await s.x('GET', 'todo')).data.comments, 1);
  const list = (await s.x('GET', 'comments')).data.comments; assert.equal(list.length, 1); assert.equal(list[0].song.title, 'Night'); assert.equal(list[0].fresh, true);
  assert.equal((await s.x('GET', 'todo')).data.comments, 0, 'seen');
  assert.equal((await s.x('PATCH', 'comments/1', { reply: 'تسلم' })).status, 200); await s.x('PATCH', 'comments/1', { reply: 'تسلم والله' });
  assert.equal(s.db.rows('app_alerts').filter((a) => a.listener_id === 2).length, 1);
  assert.equal((await s.x('PATCH', 'comments/2', { heart: true })).status, 404);
  assert.equal((await s.call('GET', '/api/app/s/comments/70')).data.comments[0].reply, 'تسلم والله');
  assert.equal((await s.x('GET', 'comments?only=waiting')).data.comments.length, 0);
  assert.equal((await s.x('GET', 'comments', undefined, s.other)).status, 403);
});

run('many at once: no sound stays hidden, YouTube’s can’t be deleted, never someone else’s', async (s) => {
  const r = (await s.x('POST', 'many', { ids: [70, 71, 90], do: 'show' })).data; assert.deepEqual([r.done, r.left], [1, 1]); assert.equal(Number(s.song(71).published), 0);
  await s.x('POST', 'many', { ids: [70, 72, 90], do: 'hide' }); assert.equal(Number(s.song(70).published), 0); assert.equal(Number(s.song(90).published), 1);
  const d = (await s.x('POST', 'many', { ids: [70, 72, 90], do: 'delete' })).data; assert.deepEqual([d.done, d.left], [1, 1]);
  assert.ok(!s.song(70)); assert.ok(s.song(72)); assert.ok(s.song(90));
});

run('a song on a date: hidden till then, then followers hear about it once', async (s) => {
  Object.assign(s.song(71), { media_url: '/media/n.mp3', published: 1, publish_at: new Date(Date.now() + 36e5).toISOString() });
  await s.out(); assert.equal(s.told.length, 0);
  s.song(71).publish_at = new Date(Date.now() - 1000).toISOString();
  await s.out(); await s.out(); assert.equal(s.told.length, 1); assert.equal(s.told[0].p_link, '/track/71'); assert.equal(s.song(71).publish_at, null);
});
