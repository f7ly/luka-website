// A company's songs get their timed words by themselves: only of the very same recording, never over what was written by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wordsOf, findWords, hearSong } from '../src/worker/song-words.js';
import { handleExtras } from '../src/worker/app-extras.js';
import { createSupabase } from '../src/worker/supabase-db.js';
import { setup } from './helpers.mjs';

const TIMED = '[00:10.00] يا هلا\n[00:14.00] يا مرحبا\n[00:18.00] نورتنا';
const found = (more = {}) => ({ trackName: 'أغنية', artistName: 'x', duration: 266, syncedLyrics: TIMED, ...more });

test('only the same recording: its name, and as long', () => {
  const me = { title: 'فنان - أغنيه', ms: 266101 };
  assert.equal(wordsOf([found()], me), TIMED);
  assert.equal(wordsOf([found({ duration: 240 })], me), '', 'another cut of it: the times would be off');
  assert.equal(wordsOf([found({ trackName: 'أغنية ثانية' })], me), '');
  assert.equal(wordsOf([found({ syncedLyrics: null, plainLyrics: 'words' })], me), '', 'words without times');
  assert.equal(wordsOf(null, me), '');
  const latin = TIMED.replace(/[\u0621-\u064a]+/g, 'la');
  assert.equal(wordsOf([found({ syncedLyrics: latin }), found({ duration: 267 })], me), TIMED, 'an Arabic song: Arabic words first');
});

test('found words are kept, hand-written ones stay, no answer is asked again', async () => {
  const s = setup(); const real = globalThis.fetch; let answer = () => new Response(JSON.stringify([found()]));
  globalThis.fetch = async (u, i) => (String(u?.url || u).startsWith('https://lrclib.net/') ? answer() : real(u, i));
  try {
    const row = (id, more = {}) => ({ id, artist_id: 1, title: 'فنان - أغنية', published: 1, media_url: '/a.m4a', lyrics: '', duration_ms: 266000, words_at: null, ...more });
    s.db.seed('app_artists', [{ id: 1, verified: 5, published: 1 }, { id: 2, verified: 0, published: 1 }]);
    s.db.seed('app_tracks', [row(1), row(2, { lyrics: 'mine' }), row(3, { artist_id: 2 })]);
    const db = createSupabase(s.env); const at = (id) => s.db.rowsOf('app_tracks').find((x) => x.id === id);
    answer = () => new Response('', { status: 503 }); await findWords(db); assert.equal(at(1).words_at, null);
    answer = () => new Response(JSON.stringify([found()])); assert.equal(await findWords(db), 1);
    assert.equal(at(1).lyrics, TIMED); assert.equal(at(2).lyrics, 'mine'); assert.equal(at(3).lyrics, '');
  } finally { globalThis.fetch = real; s.done(); }
});

test('while it is tried, only the owner gets a song that sings', async () => {
  const s = setup();
  try {
    s.db.seed('app_artists', [{ id: 1, published: 1, account_id: null }]); s.db.seed('settings', [{ key: 'day_words', value: 'try' }]);
    s.db.seed('app_listeners', [{ id: 6, owner_account: true }, { id: 50, owner_account: false }]);
    s.db.seed('app_tracks', [1, 2].map((id) => ({ id, artist_id: 1, title: 's' + id, kind: 'frequency', published: 1, private: 0, publish_at: null, early_until: null, media_url: '/' + id, words_timed: id === 2 })));
    s.db.seed('app_track_listens', [{ track_id: 1, day: new Date().toISOString().slice(0, 10) }]);
    const ask = async (id) => { const u = new URL('https://app.lukahere.com/api/app/x/day'); return (await (await handleExtras(new Request(u, { headers: { authorization: 'Bearer x' } }), s.env, u, {}, { db: createSupabase(s.env), listenerFrom: async () => ({ id }), mediaUrl: (v) => v })).json()).trackId; };
    assert.equal(await ask(6), 2); assert.equal(await ask(50), 1);
  } finally { s.done(); }
});

test('it runs every five minutes', () => assert.match(readFileSync(new URL('../src/worker/index.js', import.meta.url), 'utf8'), /findWords\(createSupabase\(env\)\)/));

test('a song listened to: once, and only a draft', async () => {
  const s = setup();
  try {
    s.db.seed('app_private', [{ key: 'words_hear', value: '1' }]); s.db.seed('app_tracks', [{ id: 1, media_url: '/media/audio/1.m4a', lyrics: '' }]);
    const db = createSupabase(s.env); let runs = 0; const env = { AI: { run: async () => { runs++; return { segments: [{ start: 1, end: 2, text: 'يا هلا', words: [] }] }; } } };
    const files = { download: async () => new Response(new Uint8Array(9)) };
    assert.equal(await hearSong(env, db, files), true); assert.equal(await hearSong(env, db, files), false); assert.equal(runs, 1);
    assert.match(s.db.rowsOf('app_private').find((r) => r.key === 'words_heard').value, /يا هلا/); assert.equal(s.db.rowsOf('app_tracks')[0].lyrics, '');
  } finally { s.done(); }
});

test('a song set for one account is its song that day, and nobody else’s', async () => {
  const s = setup();
  try {
    const today = new Date().toISOString().slice(0, 10); const set = (day, id = 2) => { s.db.rowsOf('settings').length = 0; s.db.seed('settings', [{ key: 'day_song', value: JSON.stringify({ 6: { id, day } }) }]); };
    s.db.seed('app_artists', [{ id: 1, published: 1, account_id: null }]); s.db.seed('app_listeners', [{ id: 6 }, { id: 50 }]); s.db.seed('settings', []);
    s.db.seed('app_tracks', [1, 2, 3].map((id) => ({ id, artist_id: 1, title: 's' + id, kind: 'frequency', published: id === 3 ? 0 : 1, private: 0, publish_at: null, early_until: null, media_url: '/' + id, words_timed: false })));
    s.db.seed('app_track_listens', [{ track_id: 1, day: today }]);
    const ask = async (id) => { const u = new URL('https://app.lukahere.com/api/app/x/day'); return (await handleExtras(new Request(u, { headers: { authorization: 'Bearer x' } }), s.env, u, {}, { db: createSupabase(s.env), listenerFrom: async () => ({ id }), mediaUrl: (v) => v })).json(); };
    set(today); assert.deepEqual(await ask(6), { trackId: 2, day: today, set: true }); assert.equal((await ask(50)).trackId, 1);
    set('2020-01-01'); assert.equal((await ask(6)).trackId, 1); set(today, 3); assert.equal((await ask(6)).trackId, 1, 'hidden: not that one');
  } finally { s.done(); }
});
