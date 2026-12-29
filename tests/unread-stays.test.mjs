// What couldn't be read isn't empty: nothing kept is cleaned away for it, and no chat looks gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { cleanStories, cleanWaves } from '../src/worker/app-waves.js';
import { extrasRound } from '../src/worker/app-extras.js';
import { createSupabase } from '../src/worker/supabase-db.js';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
const story = (id, more = {}) => ({ id, account_id: 1, status: 'live', media_path: `stories/1/${id}.jpg`, poster_path: '', drawing_path: '', expires_at: ago(40), ...more });

run('a story in a highlight stays, however the read goes; many of them don’t hold up the rest', async (s) => {
  await s.person(1); const gone = []; const bin = { removeMany: async (l) => gone.push(...l) }; const db = createSupabase(s.env);
  s.db.seed('app_stories', [story(1), story(2)]); s.db.seed('app_story_highlight_items', [{ highlight_id: 1, story_id: 1 }]);
  s.db.failing.set('app_story_highlight_items', 9); await cleanStories(db, bin).catch(() => {}); assert.deepEqual([gone.length, s.db.rows('app_stories').length], [0, 2]);
  s.db.failing.delete('app_story_highlight_items'); assert.equal(await cleanStories(db, bin), 1); assert.deepEqual(gone, ['stories/1/2.jpg']);
  for (let i = 10; i < 330; i++) { s.db.rowsOf('app_stories').push(story(i)); s.db.rowsOf('app_story_highlight_items').push({ highlight_id: 1, story_id: i }); }
  s.db.rowsOf('app_stories').push(story(900)); assert.equal(await cleanStories(db, bin), 1); assert.ok(gone.includes('stories/1/900.jpg'));
});

run('a wave being appealed stays when the appeals can’t be read', async (s) => {
  await s.person(1); s.wave(1, 1, { status: 'blocked', created_at: ago(9) }); s.db.seed('app_wave_appeals', [{ wave_id: 1, state: 'waiting' }]);
  s.db.failing.set('app_wave_appeals', 9); await cleanWaves(createSupabase(s.env), { removeMany: async () => {} }).catch(() => {}); assert.equal(s.db.rows('app_waves').length, 1);
});

run('chats: an answer that says try again, never an empty list', async (s) => {
  const one = await s.person(1); const two = await s.person(2); s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
  await s.call('POST', '/api/app/s/messages/2', { token: one, body: { body: 'hello' } });
  for (const path of ['/api/app/s/inbox', '/api/app/s/messages/1']) {
    s.db.failing.set('app_messages', 99); assert.equal((await s.call('GET', path, { token: two })).status, 503, path); s.db.failing.delete('app_messages');
    assert.equal((await s.call('GET', path, { token: two })).status, 200);
  }
});

run('a song that was waited for: who waited is told the next hour when they can’t be read now', async (s) => {
  await s.person(1); const db = createSupabase(s.env);
  s.db.seed('app_presaves', [{ id: 5, artist_id: 1, title: 'New', release_at: ago(5), announced: 0, track_id: null }]); s.db.seed('app_presave_users', [{ presave_id: 5, listener_id: 1 }]); s.db.seed('app_tracks', []); s.db.seed('app_artists', []); s.db.seed('app_alerts', []);
  s.db.failing.set('app_presave_users', 9); await extrasRound(s.env, db); assert.equal(s.db.rows('app_presaves')[0].announced, 0);
  s.db.failing.delete('app_presave_users'); await extrasRound(s.env, db); assert.equal(s.db.rows('app_presaves')[0].announced, 1); assert.equal(s.db.rows('app_alerts').length, 1);
});

run('Waves: a wave, a profile, a sound or the feed that can’t be read says try again, never gone or empty', async (s) => {
  await s.person(1); const two = await s.person(2); s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]); s.wave(4, 1, { track_id: 7 });
  const get = async (path) => (await s.call('GET', '/api/app/w/' + path, { token: two })).status;
  for (const path of ['waves/4', 'waves/4/comments', 'profile/person/1', 'sound/7', 'feed?tab=foryou', 'feed?tab=following', 'feed?tab=community']) {
    s.db.failing.set('app_waves', 99); assert.equal(await get(path), 503, path); s.db.failing.delete('app_waves'); assert.equal(await get(path), 200, path);
  }
  for (const path of ['profile/person/1', 'profile/user/p1']) { s.db.failing.set('app_artists', 99); assert.equal(await get(path), 503, path); s.db.failing.delete('app_artists'); assert.equal(await get(path), 200, path); }
  // One that really isn't there still says so.
  assert.equal(await get('waves/99'), 404); assert.equal(await get('profile/person/99'), 404); assert.equal(await get('profile/user/nobody'), 404);
});
