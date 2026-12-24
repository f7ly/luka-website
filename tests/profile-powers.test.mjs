// Banning, the blue mark and the Artist label from someone's profile: only Special Access sees and does them, a ban hides
// everything and deletes nothing, and lifting it brings everything back. (The database's own rules: profile-powers-sql.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { createSupabase } from '../src/worker/supabase-db.js';
import { artistSharePage, handleAppAdmin, namePage, personSharePage, sharePage } from '../src/worker/app-api.js';
import { cleanWaves, publishScheduled } from '../src/worker/app-waves.js';
import { undoable } from '../src/worker/powers.js';

globalThis.caches = globalThis.caches || { default: { match: async () => null, put: async () => {}, delete: async () => {} } };
const X = 'Zmarker';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
// The database's step, as far as the server needs it here.
function rules(s) {
  const one = (t, k, v) => s.db.rows(t).find((r) => Number(r[k]) === Number(v));
  const drop = (t, k, v) => { const r = s.db.rows(t); const i = r.findIndex((x) => Number(x[k]) === Number(v)); if (i >= 0) r.splice(i, 1); };
  s.asked = [];
  s.db.rpcs.set('app_power_act', (a) => {
    s.asked.push(a);
    const mine = one('app_special_access', 'account_id', a.p_actor); const them = one('app_listeners', 'id', a.p_target);
    if (!mine || !them || one('app_special_access', 'account_id', a.p_target)) return 'no';
    if (a.p_act === 'ban') { if (!a.p_reason) return 'reason'; them.locked = 'ban'; s.db.seed('app_paused', [{ account_id: a.p_target, paused_at: '2026-01-01' }]); }
    if (a.p_act === 'unban') { them.locked = null; drop('app_paused', 'account_id', a.p_target); }
    if (a.p_act.endsWith('verify')) them.verified = a.p_act === 'verify' ? 1 : 0;
    if (a.p_act.endsWith('label')) { drop('app_artist_labels', 'account_id', a.p_target); s.db.seed('app_artist_labels', [{ account_id: a.p_target, shown: a.p_act === 'label' }]); }
    return 'ok';
  });
}
const give = (s, ...ids) => s.db.seed('app_special_access', ids.map((account_id) => ({ account_id, marks: {}, can_ban: true, can_verify: true, can_label: true })));
const profile = async (s, id, token) => (await s.call('GET', '/api/app/w/profile/person/' + id, { token })).data;
const act = (s, token, account, what, reason) => s.call('POST', '/api/app/w/power', { token, body: { account, act: what, reason } });

run('the options are there for Special Access alone, on accounts they may touch', async (s) => {
  rules(s); const owner = await s.person(1, { owner_account: true }); const g = await s.person(17, { verified: 2 }); const h = await s.person(18); const plain = await s.person(5); await s.person(6, { owner_account: true });
  give(s, 1, 6, 17, 18);
  assert.deepEqual((await profile(s, 5, g)).powers, { ban: 'ban', verify: 'verify', label: 'label' });
  for (const [who, t] of [[5, h], [18, h]]) assert.equal(Boolean((await profile(s, who, t)).powers), who === 5);
  for (const [who, t] of [[18, plain], [5, undefined], [1, g], [6, g], [18, g]]) assert.equal('powers' in (await profile(s, who, t)), false, who + '');
  assert.deepEqual((await profile(s, 18, owner)).powers, { ban: 'ban', verify: 'verify' }, 'no Artist label over Special Access');
  assert.deepEqual((await profile(s, 17, owner)).powers, { ban: 'ban' }, 'the pink mark stays');
  // The number of what a tap does follows how they are now.
  await act(s, g, 5, 'verify'); const said = await act(s, g, 5, 'label');
  assert.deepEqual(said.data.powers, { ban: 'ban', verify: 'unverify', label: 'unlabel' });
  const now = await profile(s, 5, plain); assert.deepEqual([now.author.verified, now.author.labels], [true, ['artist']]);
  // One turned off isn't shown; taken back, none is.
  s.db.rows('app_special_access').find((r) => r.account_id === 17).can_ban = false;
  assert.deepEqual(Object.keys((await profile(s, 5, g)).powers), ['verify', 'label']);
  s.db.rows('app_special_access').splice(s.db.rows('app_special_access').findIndex((r) => r.account_id === 17), 1);
  assert.equal('powers' in (await profile(s, 5, g)), false);
});

run('asking the server directly gives an ordinary account nothing', async (s) => {
  rules(s); const plain = await s.person(5); await s.person(7);
  for (const a of ['ban', 'unban', 'verify', 'unverify', 'label', 'unlabel']) assert.equal((await act(s, plain, 7, a, 'spam')).status, 403, a);
  assert.equal((await act(s, undefined, 7, 'ban', 'spam')).status, 403); assert.equal((await act(s, plain, 7, 'owner')).status, 403);
  assert.ok(s.asked.every((a) => a.p_actor === 5), 'always as who is signed in');
  assert.equal(s.db.rows('app_paused').length, 0);
  // The label is a look: it opens nothing of an artist's.
  s.db.seed('app_artist_labels', [{ account_id: 5, shown: true }]);
  s.db.seed('app_artists', [{ id: 20, account_id: 7, name: 'Real', username: 'real', listener_page: 0, published: 1, verified: 1, owner: 0 }]);
  const me = (await s.call('GET', '/api/app/me', { token: plain })).data; assert.ok(!me.listener?.artist && !me.artist);
  assert.notEqual((await s.call('GET', '/api/app/studio/20', { token: plain })).status, 200);
  assert.deepEqual((await profile(s, 7)).author.labels, ['artist'], 'an artist has it by itself');
});

run('a ban: out at once, nothing of theirs anywhere, the owners told, and all of it back after', async (s) => {
  rules(s); await s.person(1, { owner_account: true }); const g = await s.person(17); await s.person(6, { owner_account: true }); const fan = await s.person(8);
  const them = await s.person(5, { name: X, username: 'zmark', avatar_url: '/media/' + X + '.jpg' }); give(s, 1, 6, 17);
  const day = new Date(Date.now() + 5e7).toISOString(); const now = new Date().toISOString();
  s.db.seed('app_artists', [{ id: 20, account_id: 5, name: X, username: 'zmark2', avatar_url: '', bio: X, listener_page: 0, published: 1, verified: 1, owner: 0, sort_order: 1, created_at: now }]);
  s.db.seed('app_tracks', [{ id: 300, artist_id: 20, title: X + ' song', media_url: '/media/a.mp3', artwork_url: '', published: 1, private: 0, kind: 'song', sort_order: 1, created_at: now }]);
  s.wave(40, 5, { caption: X + ' #hello', tags: ['hello'], likes: 9, views: 90, created_at: now }); s.wave(41, 8, { created_at: now });
  s.wave(42, 5, { caption: X, status: 'scheduled', publish_at: '2026-01-01T00:00:00Z' }); s.wave(43, 5, { status: 'removed', removed_at: '2020-01-01T00:00:00Z' });
  s.db.seed('app_wave_comments', [{ id: 70, wave_id: 41, account_id: 5, body: X, parent_id: null, likes: 0, created_at: now }]);
  s.db.seed('app_stories', [{ id: 80, account_id: 5, artist_id: null, kind: 'photo', media_path: X + '.jpg', status: 'live', audience: 'everyone', created_at: now, expires_at: day }]);
  s.db.seed('app_people_follows', [{ follower_id: 8, followee_id: 5, created_at: now }, { follower_id: 5, followee_id: 8, created_at: now }]);
  s.db.seed('app_follows', [{ listener_id: 8, artist_id: 20, created_at: now }]);
  s.db.seed('app_playlists', [{ id: 90, listener_id: 5, name: X, public: true, tracks: [300], created_at: now, updated_at: now }]);
  const url = new URL('https://app.lukahere.com/'); const page = (r) => r.then((x) => x.text());
  const places = ['w/feed', 'w/feed?tab=following', 'w/feed?tab=friends', 'w/profile/person/5', 'w/profile/artist/20', 'w/profile/person/8', 'w/40', 'w/40/comments', 'w/41', 'w/41/comments', 'w/search?q=zmark', 'w/search?q=' + X, 'w/discover', 'w/explore', 'w/tag/hello', 'w/suggested', 'w/stories', 'w/stories/of/person/5', 'w/activity', 'w/trending', 'w/top', 'w/identity?name=zmark', 'w/at/zmark',
    'people?q=zmark', 'people/5', 'people/5/followers', 'people/8/followers', 'people/8/following', 'catalog', 'charts/top', 'playlists/search?q=' + X, 'posts', 'for-you', 'follows', 's/following', 's/inbox', 'x/day'];
  const look = async () => {
    const seen = {};
    for (const [name, token] of [['out', undefined], ['fan', fan]]) for (const p of places) { const r = await s.call('GET', '/api/app/' + p, { token }); seen[name + ' ' + p] = JSON.stringify(r.data)?.includes(X); assert.ok(r.status < 500, p + ' ' + r.status); }
    seen.name = (await page(namePage(s.env, url, 'zmark', new Request(url)))).includes(X); seen.page = (await page(namePage(s.env, url, 'zmark2', new Request(url)))).includes(X);
    seen.person = (await page(personSharePage(s.env, url, 5))).includes(X); seen.artist = (await page(artistSharePage(s.env, url, 20))).includes(X); seen.song = (await page(sharePage(s.env, url, 300))).includes(X);
    return seen;
  };
  const before = await look(); const kept = () => JSON.stringify(['app_waves', 'app_stories', 'app_wave_comments', 'app_people_follows', 'app_follows', 'app_tracks', 'app_artists', 'app_playlists', 'app_sessions'].map((t) => s.db.rows(t).map(({ expires_at: until, ...r }) => (t === 'app_sessions' ? r : { ...r, until }))));
  assert.ok(Object.values(before).filter(Boolean).length > 15, JSON.stringify(before));
  const was = kept();

  assert.equal((await act(s, g, 5, 'ban')).status, 400, 'a reason is picked');
  const said = await act(s, g, 5, 'ban', 'spam'); assert.deepEqual([said.status, said.data.powers.ban], [200, 'unban']);
  assert.deepEqual(s.asked.at(-1), { p_actor: 17, p_target: 5, p_act: 'ban', p_reason: 'Spam' });
  const notes = s.db.rows('app_system_notes').filter((m) => m.data.body === 'Person 17 بند ' + X + ' (@zmark) · سبام').map((m) => Number(m.account_id)); assert.deepEqual(notes.sort(), [1, 6]);
  assert.deepEqual(Object.entries(await look()).filter(([, v]) => v).map(([k]) => k), [], 'nothing of theirs shows');
  // Their phone: signed out, and nothing goes up.
  for (const [m, p, body] of [['GET', 'me'], ['POST', 'w/40/comments', { body: 'hi' }], ['PUT', 'w/41/like'], ['POST', 's/messages/8', { body: 'hi' }]]) assert.ok((await s.call(m, '/api/app/' + p, { token: them, body })).status >= 400, p);
  const db = createSupabase(s.env); await publishScheduled(db, s.env); await cleanWaves(db, { remove: async () => {} });
  // Still found by who may lift it, by @name, with nothing but the name and picture.
  const stub = await profile(s, 5, g); assert.deepEqual([stub.banned, stub.powers.ban, stub.author.name, stub.waves.length], [true, 'unban', X, 0]);
  assert.equal((await profile(s, 5, fan)).banned, undefined);
  assert.equal((await s.call('GET', '/api/app/w/search?q=zmark', { token: g })).data.people.length, 1);
  assert.ok(kept() === was, 'nothing was deleted or sent');

  assert.equal((await act(s, g, 5, 'unban')).status, 200);
  assert.deepEqual(await look(), before, 'everything is back'); assert.ok(kept() === was);
  assert.equal((await s.call('GET', '/api/app/me', { token: them })).status, 200, 'the same phone, still signed in');
});

run('a banned account can’t sign in with its own password, not even when the lock can’t be read', async (s) => {
  const { webcrypto: c } = await import('node:crypto'); const salt = new Uint8Array(16);
  const key = await c.subtle.importKey('raw', new TextEncoder().encode('right-pass-9'), 'PBKDF2', false, ['deriveBits']);
  const bits = Buffer.from(await c.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256)).toString('base64');
  await s.person(5, { locked: 'ban', password_hash: `pbkdf2$100000$${Buffer.from(salt).toString('base64')}$${bits}` }); s.db.seed('app_paused', [{ account_id: 5, paused_at: '2026-01-01' }]);
  const enter = () => s.call('POST', '/api/app/login', { body: { email: 'p5@luka.test', password: 'right-pass-9' } });
  const no = await enter(); assert.deepEqual([no.status, no.data.error], [403, 'This account is suspended.']);
  // The password was right, and then the database stops answering about them.
  const real = crypto.subtle.deriveBits; crypto.subtle.deriveBits = function (...a) { s.db.failing.set('app_listeners', 9); return real.apply(this, a); };
  const unsure = await enter(); delete crypto.subtle.deriveBits; s.db.failing.clear(); assert.equal(unsure.status, 503, JSON.stringify(unsure));
  assert.deepEqual([s.db.rows('app_paused').length, s.db.rows('app_sessions').length], [1, 1]);
  s.db.rows('app_listeners')[0].locked = null; assert.equal((await enter()).status, 200);
});

run('LuKa Studio: the owner alone turns them off and takes one back', async (s) => {
  const asked = []; s.db.rpcs.set('app_set_power', (a) => { asked.push(a); return a.p_on; }); s.db.rpcs.set('app_power_undo', (a) => { asked.push(a); return a.p_id === 9 ? 'newer' : 'ok'; });
  const studio = (role, method, path, body) => { const u = new URL('https://lukahere.com/api/admin/app/' + path); return handleAppAdmin(new Request(u, { method, body: JSON.stringify(body || {}), headers: { 'content-type': 'application/json' } }), s.env, u, role); };
  for (const role of ['admin', 'editor', 'support', undefined]) { assert.equal((await studio(role, 'PATCH', 'listeners/17/powers', { ban: false })).status, 403); assert.equal((await studio(role, 'POST', 'powers/3/undo')).status, 403); }
  assert.equal(asked.length, 0);
  assert.equal((await studio('owner', 'PATCH', 'listeners/17/powers', { ban: false })).status, 200); assert.deepEqual(asked, [{ p_account: 17, p_power: 'ban', p_on: false }]);
  assert.equal((await studio('owner', 'POST', 'powers/3/undo')).status, 200); assert.equal((await studio('owner', 'POST', 'powers/9/undo')).status, 409);
  s.db.seed('app_power_log', [{ id: 3, actor_id: 17, target_id: 5, act: 'ban', activity_id: 50, undone_at: null }, { id: 4, actor_id: 17, target_id: 5, act: 'label', activity_id: 51, undone_at: '2026-01-01' }]);
  const lines = await undoable(createSupabase(s.env), [50, 51, 52].map((id) => ({ id, entity: 'app account' }))); assert.deepEqual(lines.map((l) => l.undo), [3, undefined, undefined]);
});
