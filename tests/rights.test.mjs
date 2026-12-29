// A song heard in a post: written down, linked, disputed; and off until it's turned on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import { heardIn, handlePanelRights, originalOf, songRights } from '../src/worker/rights.js';
import { contentIdApi } from '../src/worker/content-id.js';
import { createSupabase } from '../src/worker/supabase-db.js';

const run = (name, fn) => test(name, async () => { const s = setup(); try {
  s.me = await s.person(10); s.artist = await s.person(11); s.other = await s.person(12); s.wave(1, 10); s.sb = createSupabase(s.env);
  s.db.seed('settings', []); s.db.seed('app_artists', [{ id: 5, name: 'A', account_id: 11, verified: 0, listener_page: 0 }, { id: 6, name: 'FM', account_id: null, verified: 0 }]);
  s.db.seed('app_tracks', [{ id: 70, artist_id: 5, title: 'Song | x', published: 1, private: 0, media_url: '/media/audio/a.m4a', artwork_url: '', released_at: '2024-01-01' }, { id: 71, artist_id: 6, title: 'Same', published: 1, private: 0, media_url: '/media/audio/b.m4a', artwork_url: '', released_at: '2025-01-01' }]);
  for (const t of ['app_track_rights', 'app_sound_matches', 'app_sound_disputes', 'app_rights_log', 'app_system_notes', 'app_alerts']) s.db.seed(t, []);
  s.acts = []; s.db.rpcs.set('app_sound_act', (p) => { s.acts.push(p.p_do); const m = s.db.rows('app_sound_matches').find((x) => x.id === p.p_match); m.state = { policy: s.policy || 'linked', link: 'linked', mute: 'muted', block: 'blocked', dismiss: 'dismissed' }[p.p_do]; return { ...m }; });
  s.mode = (v) => { s.db.rowsOf('settings').length = 0; s.db.seed('settings', [{ key: 'sound_rights', value: v }]); };
  s.hear = async (mode, more = {}) => { s.mode(mode); return heardIn(s.sb, { kind: 'wave', id: 1, mode, heard: { id: 70, score: 20, share: 0.5, strength: 'strong', at: 4, ...more } }); };
  await fn(s);
} finally { s.done(); } });

run('off: nothing is even written down; watching: written down, and nobody’s post is touched or told', async (s) => {
  await s.hear('off'); assert.equal(s.db.rows('app_sound_matches').length, 0);
  await s.hear('watch'); assert.deepEqual([s.db.rows('app_sound_matches')[0].state, s.acts, s.db.rows('app_system_notes').length], ['seen', [], 0]);
});
run('on: a sure one is linked and its maker told; an unsure one, or another performance, only waits for a person', async (s) => {
  await s.hear('on'); assert.deepEqual(s.acts, ['policy']); assert.deepEqual(s.db.rows('app_system_notes').map((n) => [n.account_id, n.kind]), [[10, 'soundLinked'], [11, 'soundFound']]);
  await s.hear('on', { id: 71, strength: 'weak' }); await s.hear('on', { id: 71, strength: 'cover' }); await s.hear('on', { id: 71, strength: '' });
  assert.deepEqual(s.acts, ['policy']); assert.equal(s.db.rows('app_sound_matches').find((m) => m.track_id === 71).state, 'review');
  await s.hear('on'); assert.deepEqual(s.acts, ['policy'], 'decided once');
});
run('the same recording on two pages: the confirmed owner’s, then a verified page’s, then the first one out', async (s) => {
  const first = async () => Number((await originalOf(s.sb, [70, 71])).id); assert.equal(await first(), 70);
  s.db.rows('app_artists').find((a) => a.id === 6).verified = 1; assert.equal(await first(), 71);
  s.db.seed('app_track_rights', [{ track_id: 70, status: 'confirmed' }]); assert.equal(await first(), 70);
});
run('its maker says it’s wrong, once; nobody else can; LuKa Studio decides', async (s) => {
  await s.hear('on'); const at = '/api/app/w/sound-matches/' + s.db.rows('app_sound_matches')[0].id;
  assert.equal((await s.call('GET', at, { token: s.other })).status, 404); const seen = (await s.call('GET', at, { token: s.me })).data; assert.deepEqual([seen.did, seen.song.title, seen.can], ['linked', 'Song', true]);
  assert.equal((await s.call('POST', at, { token: s.me, body: { words: 'mine' } })).data.dispute, 'waiting'); assert.equal((await s.call('POST', at, { token: s.me, body: { words: 'again' } })).status, 409);
  // From the wave's own menu: only its maker finds it.
  assert.equal((await s.call('GET', '/api/app/w/waves/1/sound-match', { token: s.me })).data.id, Number(at.split('/').pop())); assert.equal((await s.call('GET', '/api/app/w/waves/1/sound-match', { token: s.other })).data.id, 0);
  const panel = (method, rest, body, chief = true) => handlePanelRights({ rest, method, request: { json: async () => body }, url: new URL('https://x/y?tab=disputes'), db: s.sb, who: { id: 1, chief }, json: (d, c = 200) => ({ status: c, data: d }), faces: async () => new Map(), file: (x) => x, picture: (x) => x, log: async () => {} });
  assert.equal((await panel('GET', 'rights', null, false)).status, 403, 'partners don’t'); const row = (await panel('GET', 'rights')).data.rows[0]; assert.equal(row.words, 'mine');
  await panel('POST', 'rights/dispute/' + row.id, { accept: true }); assert.deepEqual(s.acts, ['policy', 'dismiss']); assert.equal(s.db.rows('app_sound_disputes')[0].state, 'accepted'); assert.equal(s.db.rows('app_system_notes').at(-1).kind, 'soundYes');
  assert.equal((await panel('POST', 'rights/dispute/' + row.id, { accept: false })).status, 404, 'decided once');
  s.mode('watch'); assert.equal((await panel('POST', 'rights/match/' + row.id, { act: 'block' })).status, 409, 'nothing is done to a post before it’s turned on');
});
run('an artist reaches their own songs’ rights only, and never as staff', async (s) => {
  const asked = []; s.db.rpcs.set('app_rights_mine', (p) => p.p_account === 11 && p.p_track === 70); s.db.rpcs.set('app_rights_save', (p) => { asked.push(p); return { error: 'staff-only' }; });
  for (const m of ['off', 'watch']) { s.mode(m); assert.equal((await s.call('GET', '/api/app/artist/studio/tracks/70/rights', { token: s.artist })).status, 404, 'nothing of it before it’s on'); } s.mode('on');
  assert.equal((await s.call('GET', '/api/app/artist/studio/tracks/70/rights', { token: s.artist })).data.status, 'unconfirmed'); assert.equal((await s.call('GET', '/api/app/artist/studio/tracks/71/rights', { token: s.artist })).status, 404);
  assert.equal((await s.call('PUT', '/api/app/artist/studio/tracks/70/rights', { token: s.artist, body: { status: 'confirmed', staff: true } })).status, 403); assert.deepEqual([asked[0].p_staff, asked[0].p_actor], [false, 11]);
  assert.equal((await songRights({ method: 'GET', db: s.sb, id: 70, actor: 12, staff: false, reply: (d, c = 200) => ({ c }) })).c, 403);
});
run('turned on, the older listening doesn’t link; points go to the listening and nowhere else', async (s) => {
  const url = new URL('https://lukahere.com/api/app/contentid/x'); const ask = async (method, path, data) => (await contentIdApi('/api/app/contentid/' + path, method, null, url, { db: s.sb, env: s.env, body: async () => data, reply: (x) => x, mediaUrl: (e, u, v) => v }));
  s.mode('on'); await ask('POST', 'results', { items: [{ kind: 'wave', id: 1, trackId: 70 }] }); assert.equal(s.db.rows('app_waves')[0].matched_track_id ?? null, null);
  // Another performance of it: waits for a person, whatever else it says, and nothing when it's off.
  const heard = { id: 71, score: 4, strength: 'cover' }; s.db.rowsOf('app_sound_matches').length = 0;
  await ask('POST', 'heard', { items: [{ kind: 'wave', id: 1, heard: { ...heard, strength: 'nothing' } }] }); assert.equal(s.db.rows('app_sound_matches').length, 0);
  await ask('POST', 'heard', { items: [{ kind: 'wave', id: 1, heard }] }); assert.deepEqual([s.db.rows('app_sound_matches')[0].state, s.acts], ['review', []]);
  await ask('POST', 'heard', { items: [{ kind: 'wave', id: 1, heard: { id: 70, score: 20, strength: 'strong' } }] }); assert.deepEqual(s.acts, ['policy'], 'a sure one is linked, after the post is out');
  s.mode('off'); s.db.rowsOf('app_sound_matches').length = 0; await ask('POST', 'heard', { items: [{ kind: 'wave', id: 1, heard }] }); assert.equal(s.db.rows('app_sound_matches').length, 0);
  assert.equal((await s.call('GET', '/api/app/contentid/peaks?ids=70', { token: s.me })).status, 403);
  const wf = readFileSync(new URL('../.github/workflows/content-id.yml', import.meta.url), 'utf8'); assert.doesNotMatch(wf, /path: prints/, 'kept locked between runs');
});

test('every word the rights pages and notes say is there, in both languages', () => {
  const words = readFileSync(new URL('../app/src/lib/i18n.ts', import.meta.url), 'utf8');
  for (const k of ['soundLinked', 'soundMuted', 'soundBlocked', 'soundYes', 'soundNo']) for (const p of ['sys_', 'sysSaid_']) assert.match(words, new RegExp('  ' + p + k + ": \\['.+', '.+'\\]"), p + k);
  const notes = readFileSync(new URL('../app/src/lib/systemNotes.ts', import.meta.url), 'utf8'); for (const k of ['soundMuted', 'soundBlocked', 'soundYes', 'soundNo']) assert.match(notes, new RegExp(k + ':'));
});

let py = true; try { execFileSync('python3', ['-c', 'import numpy, scipy']); } catch { py = false; }
test('points: the same song through noise and at another speed, and not another song', { skip: !py && 'no numpy/scipy here' }, () => {
  const said = execFileSync('python3', ['-c', String.raw`
import sys; sys.path.insert(0, 'scripts'); import numpy as np, song_peaks as sp
from scipy.signal import resample
def tune(seed, secs=40):
    r = np.random.default_rng(seed); x = np.zeros(secs * 8000); t = 0.0; beat = r.uniform(.2, .35); root = r.uniform(150, 300)
    while t < secs - 1:
        for _ in range(r.integers(1, 4)):
            f = root * 2 ** ((r.choice([0, 2, 3, 5, 7, 8, 10]) + 12 * r.integers(0, 3)) / 12); tt = np.arange(int(8000 * r.uniform(.15, .8))) / 8000; a = int(t * 8000)
            s = sum(np.sin(2 * np.pi * f * h * tt) / h ** 1.2 for h in (1, 2, 3, 4)) * np.exp(-3 * tt); s = s[:len(x) - a]; x[a:a + len(s)] += s
        t += beat * r.choice([1, 1, 2])
    return (x / np.abs(x).max() * .7).astype(np.float32)
songs = {i: sp.unpack(sp.pack(sp.points(tune(i)))) for i in range(6)}; songs[9] = songs[3]; shelf = sp.Shelf(songs); r = np.random.default_rng(1)
cut = lambda i, a=12: tune(i)[a * 8000:(a + 15) * 8000]
def ask(y): g = shelf.listen(sp.points(y.astype(np.float32), 30)); return (g['id'], g['strength'], g['same']) if g else None
y = cut(2); print(ask(y)); print(ask(y + r.normal(size=len(y)) * y.std() * 1.5)); print(ask(resample(y, int(len(y) / 1.2))));
print(ask(np.r_[r.normal(size=80000) * .05, cut(4), r.normal(size=40000) * .05]))
g = ask(cut(3)); print({g[0], *g[2]} == {3, 9}); print((ask(cut(50)) or ('', ''))[1] or 'nothing')`], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(said, ["(2, 'strong', [])", "(2, 'strong', [])", "(2, 'strong', [])", "(4, 'strong', [])", 'True', 'nothing']);
});
test('tunes: played again in another key, faster and on another instrument; another tune is nothing', { skip: !py && 'no numpy/scipy here' }, () => {
  const said = execFileSync('python3', ['-c', String.raw`
import sys; sys.path.insert(0, 'scripts'); import numpy as np, song_tune as st
def play(notes, key=0, tempo=1, bright=3, seed=0):
    r = np.random.default_rng(seed); out = []
    for f, d in notes:
        t = np.arange(int(8000 * d / tempo * (1 + r.normal() * .04))) / 8000; out.append(sum(np.sin(2 * np.pi * 220 * 2 ** ((f + key) / 12) * h * t) / h ** (1 + bright / 3) for h in range(1, bright + 3)) * np.exp(-1.5 * t))
    x = np.concatenate(out); return (x / np.abs(x).max() + r.normal(size=len(x)) * .03).astype(np.float32)
def song(s): r = np.random.default_rng(s); p = [[(int(r.choice([0, 2, 3, 5, 7, 8, 10, 12])), float(r.choice([.25, .5, .5, 1]))) for _ in range(24)] for _ in range(4)]; return [n for i in (0, 1, 0, 1, 2, 3) for n in p[i]]
tunes = st.Tunes({i: st.unpack(st.pack(st.tune(play(song(i), seed=i)))) for i in range(16)})
cut = lambda x: st.tune(x[16 * 8000:50 * 8000])
for i in (3, 11): print(st.nearest(tunes, cut(play(song(i), 3, 1.07, 1, 99)))[0])
print(st.nearest(tunes, cut(play(song(77), seed=5))), st.nearest(tunes, st.tune(np.random.default_rng(1).normal(size=240000).astype(np.float32) * .1)))`], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(said, ['3', '11', 'None None']);
});
