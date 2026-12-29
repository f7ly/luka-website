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

test('a song goes before a wave with the same sound, and one asked for goes before its turn', async () => {
  const s = setup();
  try {
    await s.person(10); s.wave(1, 10, { own_sound_path: 'waves/10/a-sound.m4a', sound_print: 'AAAA', content_checked_at: '2026-01-01T00:00:00Z' });
    s.db.seed('app_artists', [{ id: 5, name: 'A', account_id: null }]);
    const song = (id, extra) => ({ id, artist_id: 5, title: 'Song', published: 1, private: 0, media_url: `/media/audio/${id}.m4a`, ...extra });
    s.db.seed('app_tracks', [song(70), song(71, { published: 0 }), song(72), song(73, { early_until: new Date(Date.now() + 864e5).toISOString() })]);
    s.db.rpcs.set('app_heard_songs', () => ({ songs: [], printed: [72], left: 1, newest: '2026-02-01T00:00:00Z' }));
    s.db.rpcs.set('app_peaks_todo', () => ({ songs: [], made: [], left: 2 }));
    s.db.seed('app_stories', [{ id: 1, account_id: 10, kind: 'video', media_path: 'waves/10/s.mp4', status: 'live', big_parts: null, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 864e5).toISOString(), track_id: null, matched_track_id: null, matched_wave_id: 1, sound_print: 'AAAA', content_checked_at: '2026-01-01T00:00:00Z' }]);
    const db = createSupabase(s.env);
    const ask = async (method, path, data) => { const url = new URL('https://lukahere.com/api/app/contentid/' + path); return (await contentIdApi(url.pathname, method, null, url, { db, env: s.env, body: async () => data, reply: (x) => ({ json: x }), mediaUrl: (e, u, v) => 'x' + v })).json; };
    const todo = await ask('GET', 'pending?more=0&songs=70,71,72,73');
    assert.deepEqual(todo.songs.map((x) => x.id), [70], 'only one people can open, and not printed yet');
    assert.deepEqual(todo.peaks.map((x) => x.id), [70, 72]);
    assert.ok(todo.again.some((x) => x.kind === 'story' && x.id === 1), 'tied to a wave only: looked up again when there are new songs');
    await ask('POST', 'results', { items: [{ kind: 'story', id: 1, trackId: 70, score: 0.9 }] });
    const row = s.db.rows('app_stories')[0];
    assert.equal(row.matched_track_id, 70); assert.equal(row.matched_wave_id, null);
    // The wave turns out to be the song: what was tied to its sound goes with it, and so does what is heard in it later.
    s.wave(2, 10, { matched_wave_id: 1 }); s.wave(3, 10);
    await ask('POST', 'results', { items: [{ kind: 'wave', id: 1, trackId: 70, score: 0.9 }, { kind: 'wave', id: 3, waveId: 1 }] });
    for (const id of [1, 2, 3]) { const w = s.db.rows('app_waves').find((x) => x.id === id); assert.equal(w.matched_track_id, 70, 'wave ' + id); assert.ok(!w.matched_wave_id, 'wave ' + id); }
  } finally { s.done(); }
});
