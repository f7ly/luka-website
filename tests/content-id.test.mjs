// Content ID: what it's given to listen to, and what happens with what it heard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { contentIdApi, soundsWaiting } from '../src/worker/content-id.js';
import { createSupabase } from '../src/worker/supabase-db.js';

test('stories and waves: the song in the video is found, shown, and never guessed at twice', async () => {
  const s = setup();
  try {
    const me = await s.person(10); await s.person(11);
    s.wave(1, 10); s.wave(2, 10, { visibility: 'me' }); s.wave(3, 10, { kind: 'photo' });
    s.db.seed('app_artists', [{ id: 5, name: 'A', account_id: 11 }]);
    s.db.seed('app_tracks', [{ id: 70, artist_id: 5, title: 'Song', published: 1, private: 0, media_url: '/media/audio/a.m4a' }, { id: 71, artist_id: 5, title: 'Hidden', published: 0, private: 0, media_url: '/media/audio/b.m4a' }]);
    s.db.rpcs.set('app_heard_songs', () => ({ songs: [{ id: 70, media_url: '/media/audio/a.m4a' }], printed: [], left: 1, newest: null }));
    const day = new Date(Date.now() + 864e5).toISOString(); const now = new Date().toISOString();
    const story = (id, extra) => ({ id, account_id: 10, artist_id: null, kind: 'video', media_path: `waves/10/s${id}.mp4`, poster_path: '', duration: 9, track_id: null, matched_track_id: null, sound_start: 0, caption: '', status: 'live', created_at: now, expires_at: day, overlays: [], stickers: [], audience: 'everyone', video_muted: false, big_parts: null, content_checked_at: null, ...extra });
    s.db.seed('app_stories', [story(1, { layout: { trim: { from: 4, to: 9 } } }), story(2, { video_muted: true }), story(3, { track_id: 70 }), story(4)]);
    const db = createSupabase(s.env); const url = new URL('https://lukahere.com/api/app/contentid/x');
    const ask = async (method, path, data) => (await contentIdApi('/api/app/contentid/' + path, method, null, url, { db, env: s.env, body: async () => data, reply: (x) => ({ json: x }), mediaUrl: (e, u, v) => 'x' + v })).json;
    const todo = await ask('GET', 'pending');
    assert.deepEqual(todo.videos.map((v) => v.kind + v.id).sort(), ['story1', 'story2', 'story3', 'story4', 'wave1', 'wave2']);
    assert.deepEqual(todo.videos.filter((v) => v.look).map((v) => v.id).sort(), [2, 3], 'a chosen song or sound off: only its pictures');
    const cut = todo.videos.find((v) => v.kind === 'story' && v.id === 1);
    assert.equal(cut.from, 4); assert.equal(cut.to, 9);
    assert.equal(await soundsWaiting(db), true);
    await ask('POST', 'results', { items: [{ kind: 'story', id: 1, trackId: 70, offset: 3, score: 0.9 }, { kind: 'story', id: 4, trackId: 71 }, { kind: 'wave', id: 1, trackId: 70 }, { kind: 'wave', id: 2, trackId: 70 }, { kind: 'story', id: 2 }, { kind: 'story', id: 3 }] });
    const shown = (await s.call('GET', '/api/app/w/stories', { token: me })).data.groups.flatMap((g) => g.stories);
    assert.equal(shown.find((x) => x.id === 1).matchedTrackId, 70);
    assert.equal(shown.find((x) => x.id === 4).matchedTrackId, undefined, 'a hidden song is not linked');
    assert.equal(shown.find((x) => x.id === 3).matchedTrackId, undefined, 'it has its own song');
    assert.deepEqual(s.db.rows('app_system_notes').filter((a) => a.kind === 'soundFound').map((a) => a.link), ['/wave?id=1'], 'the artist hears about public waves only');
    assert.equal((await ask('GET', 'pending')).videos.length, 0);
  } finally { s.done(); }
});
