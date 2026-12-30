// The control panel inside the app: open to @LuKaWaves, the owner's accounts and the partners tied to it, asked again on every
// request; only the routes on its list are reachable; every change is written down with who made it.
import { deviceOf } from '../src/worker/app-api.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import worker from '../src/worker/index.js';
import { mayOpen } from '../src/worker/closed-files.js';
import { NearDb, panelNear } from '../src/worker/near-db.js';
import { openTo } from '../src/worker/partner-panel.js';

const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const ask = async (s, method, path, token, body) => {
  const jobs = []; const r = await worker.fetch(new Request('https://app.lukahere.com/api/app/panel' + path, { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), s.env, { waitUntil: (p) => jobs.push(Promise.resolve(p).catch(() => {})) });
  for (let i = 0; i < 6; i++) await Promise.all(jobs); const text = await r.text(); let data = null; try { data = JSON.parse(text); } catch { /* not JSON */ } return { status: r.status, data, headers: r.headers };
};
async function everyone(s) {
  s.did = []; s.db.rpcs.set('app_power_do', (a) => { s.did.push([a.p_actor, a.p_target, a.p_act, a.p_reason]); return 'ok'; });
  s.db.rpcs.set('app_delete_account', (a) => { s.did.push(['delete', a.p_id]); return null; }); s.db.rpcs.set('app_panel_pulse', () => ({ days: [], before: { listens: 0, people: 0, visits: 0 }, top: [] }));
  s.db.rpcs.set('app_ticket_say', () => null); s.db.rpcs.set('app_full_let_go', () => null);
  const t = {}; for (const id of [1, 5, 7, 8, 9, 19]) t[id] = await s.person(id, id === 19 ? { username: 'LuKaWaves', verified: 4 } : id === 1 ? { owner_account: true } : {});
  s.db.seed('app_affiliates', [{ account_id: 5, main_id: 19 }, { account_id: 7, main_id: 19 }, { account_id: 8, main_id: 7 }]);
  return t;
}

run('open to the owner, LuKaWaves and its partners; closed the moment one is untied or locked', async (s) => {
  const t = await everyone(s);
  for (const [who, yes] of [[1, true], [5, true], [19, true], [8, false], [9, false]]) assert.equal((await ask(s, 'GET', '', t[who])).data.ok, yes, String(who));
  for (const who of [undefined, 'made-up', t[8], t[9]]) for (const [m, p] of [['GET', '/home'], ['GET', '/people'], ['GET', '/x/tickets'], ['POST', '/people/9'], ['PUT', '/site'], ['DELETE', '/x/app/tracks/1']]) assert.equal((await ask(s, m, p, who, m === 'GET' ? null : { act: 'ban', reason: 'spam' })).status, 403, m + p);
  assert.equal((await ask(s, 'GET', '/people', t[5])).status, 200);
  s.db.rows('app_affiliates').splice(0, 1); assert.equal((await ask(s, 'GET', '/people', t[5])).status, 403);
  s.db.rows('app_listeners').find((x) => x.id === 7).locked = 'ban'; assert.equal((await ask(s, 'GET', '/people', t[7])).status, 403);
  assert.equal(s.did.length, 0);
});

run('the dashboard itself stays shut to an app sign-in, and what is not on the list is not reachable', async (s) => {
  const t = await everyone(s);
  const direct = await worker.fetch(new Request('https://lukahere.com/api/admin/app/tracks', { headers: { authorization: 'Bearer ' + t[19] } }), s.env, { waitUntil() {} }); assert.equal(direct.status, 401);
  for (const [m, p] of [['GET', 'team'], ['POST', 'team/invite'], ['PUT', 'app/audio/cookies'], ['PUT', 'settings'], ['GET', 'settings'], ['GET', 'whatsapp'], ['GET', 'app/listeners'], ['PUT', 'app/listeners/9/special'], ['PATCH', 'app/updates'], ['GET', 'diagnostics'], ['DELETE', 'app/tracks/1/../../team/1'], ['GET', 'app/tracks/../../settings']]) {
    assert.equal(openTo(m, p), null, p); assert.equal((await ask(s, m, '/x/' + p, t[5], m === 'GET' ? null : {})).status, 404, p);
  }
});

run('a partner edits a song and answers a ticket, and the log says who', async (s) => {
  const t = await everyone(s);
  s.db.seed('app_tracks', [{ id: 3, title: 'a', artist_id: null, published: 1, kind: 'frequency', media_url: '/media/a.mp3' }]); s.db.seed('tickets', [{ id: 9, name: 'x', message: 'hi', status: 'open', user_replies: '[]', created_at: '2026-12-28', updated_at: '2026-12-28' }]);
  assert.equal((await ask(s, 'PUT', '/x/app/tracks/3', t[5], { title: 'b', kind: 'frequency', media_url: '/media/a.mp3', published: 1 })).status, 200);
  assert.equal(s.db.rows('app_tracks')[0].title, 'b');
  assert.equal((await ask(s, 'PUT', '/x/tickets/9', t[5], { status: 'closed' })).status, 200); assert.equal(s.db.rows('tickets')[0].status, 'closed');
  const lines = s.db.rows('studio_activity').map((x) => [x.action, x.entity, x.detail]);
  assert.ok(lines.some((l) => l[1] === 'song' && l[2].startsWith('@p5'))); assert.ok(lines.some((l) => l[1] === 'ticket' && l[2].startsWith('@p5')));
  const home = await ask(s, 'GET', '/home', t[5]); assert.equal(home.status, 200); assert.match(home.headers.get('cache-control'), /no-store/); assert.equal(home.data.counts.tickets, 0);
});

run('people: no e-mails; nobody bans the owner, LuKaWaves, themselves or another partner; a delete is confirmed', async (s) => {
  const t = await everyone(s); const all = await ask(s, 'GET', '/people', t[5]);
  assert.ok(!JSON.stringify(all.data).includes('@luka.test')); assert.equal(all.data.people.length, 6);
  const act = (who, id, body) => ask(s, 'POST', '/people/' + id, t[who], body);
  for (const id of [1, 5, 7, 19]) for (const a of ['ban', 'delete']) assert.equal((await act(5, id, { act: a, reason: 'spam', sure: true })).status, 403, a + id);
  assert.equal(s.did.length, 0);
  assert.equal((await act(5, 9, { act: 'ban' })).status, 400); assert.equal((await act(5, 9, { act: 'delete' })).status, 400); assert.equal((await act(5, 9, { act: 'unban' })).status, 403);
  assert.equal((await act(5, 9, { act: 'ban', reason: 'spam' })).data.can.ban, 'unban'); assert.equal((await act(5, 9, { act: 'verify' })).data.can.verify, 'unverify');
  assert.equal((await act(1, 7, { act: 'ban', reason: 'spam' })).status, 200, 'the owner may');
  assert.equal((await act(5, 9, { act: 'delete', sure: true })).status, 200);
  assert.deepEqual(s.did, [[5, 9, 'ban', 'Spam'], [5, 9, 'verify', ''], [1, 7, 'ban', 'Spam'], ['delete', 9]]);
});

run('songs are looked for on the server, and only what is sent changes', async (s) => {
  const t = await everyone(s); s.db.seed('app_artists', [{ id: 1, name: 'A', published: 1, removed: false }, { id: 2, name: 'Gone', removed: true }]);
  s.db.seed('app_tracks', [{ id: 1, title: 'Night drive', artist_id: 1, published: 1, kind: 'frequency', media_url: '/media/a.mp3', artwork_url: '/media/x.jpg', description: 'd', lyrics: 'words' }, { id: 2, title: 'Night two', artist_id: 2, published: 1, media_url: '/media/b.mp3' }, { id: 3, title: 'Draft', artist_id: 1, published: 0, media_url: '/media/c.mp3' }]);
  const titles = async (q) => (await ask(s, 'GET', '/songs' + q, t[5])).data.songs.map((x) => x.id);
  assert.deepEqual(await titles('?q=night'), [1]); assert.deepEqual(await titles('?state=draft'), [3]); assert.deepEqual(await titles(''), [3, 1]);
  assert.equal((await ask(s, 'PATCH', '/songs/1', t[5], { title: 'New name' })).status, 200);
  const row = s.db.rows('app_tracks')[0]; assert.deepEqual([row.title, row.media_url, row.artwork_url, row.description, row.published, row.lyrics, row.artist_id], ['New name', '/media/a.mp3', '/media/x.jpg', 'd', 1, 'words', 1]);
  assert.equal((await ask(s, 'PATCH', '/songs/1', t[5], { id: 9 })).status, 400); assert.equal((await ask(s, 'PATCH', '/songs/1', t[9], { title: 'x' })).status, 403);
});

run('a ticket opened from the app: its pictures open there, and nothing private comes with it', async (s) => {
  s.env.SESSION_SECRET = 'x'.repeat(40); const t = await everyone(s); const pic = '/media/tickets/adea1ee0-e9c4-4f7d-8f95-014ce935cc28.png';
  s.db.seed('tickets', [{ id: 6, name: 'x', email: 'someone@mail.test', device_hash: 'secret', message: 'hi', status: 'open', listener_id: 9, user_replies: JSON.stringify([{ sender: 'visitor', message: '', image_url: pic, at: '2026-12-02' }]), created_at: '2026-12-01', updated_at: '2026-12-02' }, { id: 7, name: 'y', message: 'done', status: 'closed', user_replies: '[]', created_at: '2026-12-01', updated_at: '2026-12-03' }]);
  const one = await ask(s, 'GET', '/tickets/6', t[5]); assert.equal(one.data.ticket.listener.id, 9); assert.doesNotMatch(JSON.stringify(one.data), /someone@mail|secret/);
  const link = JSON.parse(one.data.ticket.user_replies)[0].image_url; assert.ok(link.startsWith('https://app.lukahere.com' + pic + '?k='), 'the whole link, with the mark that opens it'); assert.ok(mayOpen(pic.slice(7), link.split('?k=')[1])); assert.ok(!mayOpen(pic.slice(7), ''));
  const old = await ask(s, 'GET', '/x/tickets', t[5]); assert.match(JSON.parse(old.data.tickets.find((x) => x.id === 6).user_replies)[0].image_url, /\?k=/, 'and for an app not updated yet');
  const waiting = await ask(s, 'GET', '/tickets', t[5]); assert.deepEqual([waiting.data.tickets.map((x) => x.id), waiting.data.waiting, waiting.data.more], [[6], 1, false]); assert.ok(!('user_replies' in waiting.data.tickets[0]));
  assert.deepEqual((await ask(s, 'GET', '/tickets?kind=closed', t[5])).data.tickets.map((x) => x.id), [7]);
  assert.equal((await ask(s, 'GET', '/tickets/99', t[5])).status, 404); for (const p of ['/tickets', '/tickets/6']) assert.equal((await ask(s, 'GET', p, t[9])).status, 403);
});

run('the panel is made beside the database in one trip; files and long work are not', async (s) => {
  const t = await everyone(s); const seen = []; let near; s.env.NEAR_DB = { idFromName: (n) => n, get: () => ({ fetch: (r, o) => { const q = r instanceof Request ? r : new Request(r, o); seen.push(q.method + ' ' + new URL(q.url).pathname); return near.fetch(q); } }) };
  const kept = new Map(); near = new NearDb({ storage: { get: async (k) => kept.get(k), put: async (k, v) => { kept.set(k, v); }, getAlarm: async () => null, setAlarm: async () => {} }, waitUntil() {} }, s.env);
  for (const p of ['', '/home', '/people', '/songs', '/tickets', '/x/app/artists', '/x/activity']) { seen.length = 0; const r = await ask(s, 'GET', p, t[5]); assert.equal(r.status, 200, p); assert.match(r.headers.get('cache-control'), /no-store/); assert.deepEqual(seen, ['GET /api/app/panel' + p]); }
  assert.equal((await ask(s, 'GET', '/home', t[9])).status, 403);
  assert.ok(panelNear('/api/app/panel/x/tickets/6', 'PUT')); for (const [m, p] of [['POST', 'x/upload'], ['POST', 'x/app/artists/1/sync'], ['GET', 'x/verify/photo/3'], ['POST', 'people/9']]) assert.ok(!panelNear('/api/app/panel/' + p, m), p);
});

const songs = (s) => { s.db.rpcs.set('app_files_used', () => []); s.db.seed('app_artists', [{ id: 1, name: 'A', published: 1, removed: false, audio_ok: 1 }, { id: 3, name: 'B', published: 1, removed: false, audio_ok: 0 }, { id: 2, name: 'Gone', removed: true }]);
  s.db.seed('app_tracks', [{ id: 1, title: 'One', artist_id: 1, published: 1, kind: 'frequency', media_url: '/media/audio/a.mp3', youtube_id: 'aaaaaaaaaaa', description: 'x'.repeat(3000), audio_tries: 0, private: 0 }, { id: 2, title: 'Two', artist_id: 1, published: 0, media_url: '', youtube_id: 'bbbbbbbbbbb', audio_tries: 3 }, { id: 3, title: 'Three', artist_id: 3, published: 0, media_url: '', youtube_id: null }]); };
const song = (s, id) => s.db.rows('app_tracks').find((x) => x.id === id);

run('one song: everything about it changes, and nothing else does', async (s) => {
  const t = await everyone(s); songs(s); const go = (m, p, b, who = 5) => ask(s, m, '/songs' + p, t[who], b);
  const got = (await go('GET', '/1')).data; assert.deepEqual([got.artist.name, got.file, got.published, got.description.length], ['A', true, true, 3000]);
  assert.equal((await go('PATCH', '/1', { published: false, private: true, genre: 'Pop', lyrics: 'la la', explicit: true, released_at: '2026-01-02', artist_id: 3, artwork_url: '/media/uploads/x.jpg', artwork_ratio: 1.5, publish_at: '2099-01-01T00:00:00Z' })).status, 200);
  const row = song(s, 1); assert.deepEqual([row.published, row.private, row.genre, row.lyrics, row.explicit, row.released_at, row.artist_id, row.artwork_url, row.artwork_ratio, row.media_url, row.description.length], [0, 1, 'Pop', 'la la', 1, '2026-01-02', 3, '/media/uploads/x.jpg', 1.5, '/media/audio/a.mp3', 3000]); assert.ok(row.private_code); assert.match(row.publish_at, /^2099/);
  for (const [b, why] of [[{ title: ' ' }, 400], [{ artist_id: 2 }, 400], [{ artwork_url: 'https://elsewhere.test/x.jpg' }, 400], [{ released_at: 'soon' }, 400], [{ youtube_url: 'https://youtu.be/bbbbbbbbbbb' }, 409], [{ id: 9 }, 400]]) assert.equal((await go('PATCH', '/1', b)).status, why, JSON.stringify(b));
  assert.equal((await go('PATCH', '/3', { published: true })).status, 400, 'nothing to play'); assert.equal((await go('PATCH', '/1', { title: 'x' }, 9)).status, 403);
  const made = await go('POST', '', { title: 'New', artist_id: 1 }); const n = song(s, made.data.id); assert.deepEqual([n.published, n.announced, n.artist_id], [0, false, 1]); assert.equal((await go('POST', '', { title: 'New' })).status, 400);
});

run('its sound: taken off it is hidden and not pulled again by itself, until it is asked for', async (s) => {
  const t = await everyone(s); songs(s); const go = (m, p, b) => ask(s, m, '/songs' + p, t[5], b);
  assert.equal((await go('DELETE', '/1/sound')).status, 200); let row = song(s, 1); assert.deepEqual([row.media_url, row.published, row.audio_tries, row.audio_error], ['', 0, 9, 'removed']);
  assert.equal((await go('POST', '/1/pull', {})).status, 200); row = song(s, 1); assert.deepEqual([row.audio_tries, row.audio_error], [0, '']);
  assert.equal((await go('POST', '/3/pull', {})).status, 400); song(s, 1).file_state = 'processing'; assert.equal((await go('DELETE', '/1/sound')).status, 409); assert.equal((await go('PATCH', '/1', { artist_id: 3 })).status, 409);
  assert.equal((await go('POST', '/3/file', { ext: 'exe', size: 90000 })).status, 415); assert.equal((await go('GET', '/3/file')).status, 200);
  assert.equal((await ask(s, 'POST', '/songs/3/file', t[9], { ext: 'mp3', size: 90000 })).status, 403);
});

run('deleted: only when sure, and it never comes in again; several at once', async (s) => {
  const t = await everyone(s); songs(s); s.db.seed('app_skipped_videos', []); const go = (m, p, b) => ask(s, m, '/songs' + p, t[5], b);
  assert.equal((await go('DELETE', '/1', {})).status, 400); assert.ok(song(s, 1)); assert.equal((await go('DELETE', '/1', { sure: true })).status, 200); assert.ok(!song(s, 1));
  assert.ok(s.db.rows('app_skipped_videos').some((x) => x.youtube_id === 'aaaaaaaaaaa'));
  assert.equal((await go('POST', '/many', { ids: [2, 3], act: 'show' })).data.done, 1, 'only what has something to play'); assert.deepEqual([song(s, 2).published, song(s, 3).published], [1, 0]);
  await go('POST', '/many', { ids: [2, 3], act: 'hide' }); assert.equal(song(s, 2).published, 0); await go('POST', '/many', { ids: [2], act: 'move', artist_id: 3 }); assert.equal(song(s, 2).artist_id, 3);
  assert.equal((await go('POST', '/many', { ids: [2, 3], act: 'delete' })).status, 400); assert.equal((await go('POST', '/many', { ids: [2, 3], act: 'delete', sure: true })).data.done, 2); assert.equal(s.db.rows('app_tracks').length, 0);
  assert.equal((await ask(s, 'POST', '/songs/many', t[9], { ids: [1], act: 'hide' })).status, 403);
});

run('one artist: what is written on the page is saved as it is, and its badge stays', async (s) => {
  const t = await everyone(s); songs(s); s.db.rpcs.set('app_full_let_go', () => null); const a = s.db.rows('app_artists')[0]; Object.assign(a, { verified: 2, bio: 'old', channel_url: '', account_id: 9, invite_code: '' });
  const got = (await ask(s, 'GET', '/artists/1', t[5])).data; assert.deepEqual([got.name, got.account.id, got.songs.tracks, got.songs.ready], ['A', 9, 2, 1]);
  assert.equal((await ask(s, 'PATCH', '/artists/1', t[5], { name: 'New', bio: 'b', published: false, cover_url: '/media/uploads/c.jpg' })).status, 200); assert.deepEqual([a.name, a.bio, a.published, a.cover_url, a.verified, a.account_id], ['New', 'b', 0, '/media/uploads/c.jpg', 2, 9]);
  assert.equal((await ask(s, 'PATCH', '/artists/1', t[5], { name: ' ' })).status, 400); assert.equal((await ask(s, 'PATCH', '/artists/1', t[5], { avatar_url: 'https://elsewhere.test/a.jpg' })).status, 400); assert.equal((await ask(s, 'PATCH', '/artists/1', t[9], { name: 'x' })).status, 403);
});

run('waves: found, hidden, shown and deleted, one or several; the owner\'s only by the owner', async (s) => {
  const t = await everyone(s); s.db.seed('app_full_holds', []); s.db.seed('app_wave_reports', [{ id: 1, wave_id: 1, reporter_id: 8, reason: 'spam', handled: false }]);
  s.wave(1, 9, { caption: 'sea' }); s.wave(2, 9, { caption: 'b', visibility: 'me' }); s.wave(3, 1, { caption: 'c' }); s.wave(4, 9, { caption: 'd', status: 'removed' }); const w = (id) => s.db.rows('app_waves').find((x) => x.id === id);
  const go = (b, who = 5) => ask(s, 'POST', '/waves', t[who], b); const list = async (q = '') => (await ask(s, 'GET', '/waves?x=1' + q, t[5])).data.waves.map((x) => x.id).sort();
  assert.deepEqual(await list(), [1, 3, 4]); assert.deepEqual(await list('&q=sea'), [1]); assert.deepEqual(await list('&state=off'), [4]); assert.deepEqual(await list('&account=1'), [3]); assert.equal((await ask(s, 'GET', '/waves', t[9])).status, 403);
  assert.deepEqual((await go({ ids: [1, 2, 3], act: 'hide' })).data.done, [1]); assert.equal(w(1).status, 'hidden'); assert.equal((await go({ ids: [3], act: 'hide' })).status, 403); assert.equal((await go({ ids: [3], act: 'hide' }, 1)).status, 200);
  assert.deepEqual((await go({ ids: [1, 4], act: 'show' })).data.done, [1, 4]); assert.equal((await go({ ids: [1], act: 'delete' })).status, 400); assert.equal((await go({ ids: [1], act: 'delete', sure: true })).status, 200); assert.ok(w(1).removed_at); assert.equal((await go({ ids: [], act: 'hide' })).status, 400); assert.equal((await go({ ids: [4], act: 'hide' }, 9)).status, 403);
});

run('one account\'s details: the owner and LuKaWaves have them, a partner does not', async (s) => {
  const t = await everyone(s); const l = s.db.rows('app_listeners').find((x) => x.id === 9); l.email = 'nine@example.test'; l.password_hash = 'secret-hash'; s.db.seed('app_sign_ins', [{ way: 'phone', sub: '96555550000', listener_id: 9, created_at: '2026-12-01T00:00:00Z' }, { way: 'google', sub: '123', listener_id: 9, created_at: '2026-12-02T00:00:00Z' }]);
  for (const who of [1, 19]) { const got = (await ask(s, 'GET', '/people/9', t[who])).data; assert.deepEqual([got.info.email, got.info.phone, got.info.password, got.info.ways.map((w) => w.way)], ['nine@example.test', '+96555550000', true, ['phone', 'google']]); assert.doesNotMatch(JSON.stringify(got), /secret-hash|"123"/); }
  const less = await ask(s, 'GET', '/people/9', t[5]); assert.equal(less.status, 200); assert.equal(less.data.info, undefined); assert.doesNotMatch(JSON.stringify(less.data), /example\.test|5555/); assert.equal((await ask(s, 'GET', '/people/1', t[9])).status, 403);
  l.email = 'abc@telegram.lukahere'; assert.equal((await ask(s, 'GET', '/people/9', t[1])).data.info.email, '', 'one made up for a sign-in without an email');
});

run('what is behind an account\'s numbers: the owner and LuKaWaves alone', async (s) => {
  const t = await everyone(s); s.db.seed('app_people_follows', [{ follower_id: 9, followee_id: 5, created_at: '2026-12-01T00:00:00Z' }]); s.db.seed('tickets', [{ id: 70, listener_id: 9, status: 'open', message: 'help', user_replies: '[]', created_at: '2026-12-01T00:00:00Z' }]);
  for (const who of [1, 19]) { const got = (await ask(s, 'GET', '/people/9/following', t[who])).data; assert.deepEqual(got.rows.map((r) => [r.kind, r.ref, r.who.id]), [['person', 5, 5]]); assert.equal(got.more, false); }
  assert.deepEqual((await ask(s, 'GET', '/people/9/tickets', t[1])).data.rows.map((r) => [r.ref, r.text, r.status]), [[70, 'help', 'open']]);
  for (const who of [5, 9]) assert.equal((await ask(s, 'GET', '/people/9/following', t[who])).status, 403); assert.equal((await ask(s, 'GET', '/people/9/messages', t[1])).status, 403);
});

test('a sign-in from a browser is told from one in the app', () => {
  const at = (agent) => { const d = deviceOf(new Request('https://x.test/', { headers: { 'user-agent': agent } })); return d && [d.phone, d.web]; };
  assert.deepEqual(at('LuKaWaves/6 CFNetwork/3826.400.120 Darwin/24.3.0'), ['iPhone', false]); assert.deepEqual(at('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Safari/604.1'), ['iPhone', true]);
  assert.deepEqual(at('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130'), ['Browser', true]); assert.deepEqual(at('Mozilla/5.0 (Linux; Android 15) Chrome/130'), ['Android', true]); assert.deepEqual(at('okhttp/4.12.0'), ['Android', false]); assert.equal(at(''), null);
});

run('a reported comment on a story is shown with the others, and is kept or taken down from the app', async (s) => {
  const t = await everyone(s); s.db.seed('app_stories', [{ id: 1, account_id: 7, kind: 'photo', media_path: 'a.jpg', status: 'live' }]);
  s.db.seed('app_story_comments', [{ id: 4, story_id: 1, account_id: 9, body: 'bad' }, { id: 5, story_id: 1, account_id: 9, body: 'fine' }]);
  s.db.seed('app_story_comment_reports', [{ comment_id: 4, reporter_id: 8, reason: 'abuse' }, { comment_id: 5, reporter_id: 8, reason: 'spam' }]);
  assert.deepEqual((await ask(s, 'GET', '/x/app/safety', t[5])).data.storyComments.map((x) => [x.id, x.why]), [[4, 'abuse'], [5, 'spam']]);
  assert.equal((await ask(s, 'PATCH', '/x/app/safety/story-comment/4', t[9], { remove: true })).status, 403);
  assert.equal((await ask(s, 'PATCH', '/x/app/safety/story-comment/4', t[5], { remove: true })).status, 200);
  assert.equal((await ask(s, 'PATCH', '/x/app/safety/story-comment/5', t[5], { remove: false })).status, 200);
  assert.deepEqual(s.db.rows('app_story_comments').map((x) => x.id), [5]); assert.equal(s.db.rows('app_story_comment_reports').length, 0);
  // Every list the server gives for a look has its cards on the app's page.
  const page = readFileSync(new URL('../app/src/components/panel/More.tsx', import.meta.url), 'utf8'); for (const k of ['appeals', 'stories', 'comments', 'storyComments']) assert.match(page, new RegExp('s\\.data\\.' + k + '\\b'), k);
});
