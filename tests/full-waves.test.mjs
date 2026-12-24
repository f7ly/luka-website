// The app's own account (19) over anyone's waves, stories and comments: refused to everyone else each time, and what's hidden or
// banned stays in its sight only. (The database's own rules: full-waves-sql.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const F = '/api/app/w/full/';
async function everyone(s) {
  s.asked = []; s.noted = []; s.db.rpcs.set('app_full_note', (a) => { s.noted.push(a); return null; }); s.db.rpcs.set('app_full_post', (a) => { s.asked.push(a); return 'ok'; });
  const t = {}; for (const id of [1, 5, 6, 17, 19]) t[id] = await s.person(id, id === 19 ? { username: 'LuKaWaves', verified: 4 } : [1, 6].includes(id) ? { owner_account: true } : {});
  s.db.seed('app_special_access', [1, 6, 17].map((account_id) => ({ account_id, marks: {}, can_ban: true, can_verify: true, can_label: true })));
  const w = (id, more = {}) => ({ id, account_id: 5, artist_id: null, kind: 'video', video_path: `waves/5/v${id}.mp4`, status: 'live', visibility: 'everyone', caption: 'w' + id, title: '', tags: [], comments: 0, allow_comments: true, removed_at: null, pinned_at: null, created_at: `2026-12-0${id % 10}T00:00:00Z`, ...more });
  s.db.seed('app_waves', [w(101), w(102, { status: 'hidden' }), w(103, { status: 'removed' }), w(104, { status: 'hidden' }), w(105, { status: 'removed', removed_at: '2026-12-20T00:00:00Z' }), w(106, { visibility: 'me' }), w(107, { visibility: 'friends' }), w(108, { status: 'blocked' }), w(109, { account_id: 6 })]);
  s.db.seed('app_full_holds', [{ kind: 'wave', ref: 102, was: {} }, { kind: 'wave', ref: 103, was: { ban: true } }, { kind: 'story', ref: 202, was: {} }, { kind: 'comment', ref: 302, was: {} }]);
  const soon = new Date(Date.now() + 36e5).toISOString(); const st = (id, more = {}) => ({ id, account_id: 5, artist_id: null, kind: 'photo', media_path: `waves/5/s${id}.jpg`, status: 'live', audience: 'everyone', caption: '', created_at: '2026-12-01T00:00:00Z', expires_at: soon, stickers: [], ...more });
  s.db.seed('app_stories', [st(201), st(202, { status: 'hidden' }), st(203, { status: 'removed' })]);
  const c = (id, more = {}) => ({ id, wave_id: 101, account_id: 17, body: 'c' + id, parent_id: null, hidden: false, likes: 0, dislikes: 0, created_at: '2026-12-01T00:00:00Z', ...more });
  s.db.seed('app_wave_comments', [c(301), c(302, { hidden: true })]);
  return t;
}

run('waves, stories and comments are refused to every other account', async (s) => {
  const t = await everyone(s);
  for (const who of [undefined, t[1], t[5], t[6], t[17], 'made-up']) for (const p of ['wave/101', 'story/201', 'comment/301']) {
    assert.equal((await s.call('GET', F + p, { token: who })).status, 403); assert.equal((await s.call('PATCH', F + p, { token: who, body: { about: 'x', said: 'x' } })).status, 403);
    for (const act of ['hide', 'show', 'ban', 'unban', 'delete']) assert.equal((await s.call('POST', F + p, { token: who, body: { act, reason: 'spam', sure: true } })).status, 403);
  }
  assert.deepEqual([s.asked.length, s.noted.length], [0, 0]); assert.equal(s.db.rows('app_waves')[0].caption, 'w101');
});

run('what is hidden or banned: only the app’s own account finds it, never what its maker keeps or deleted', async (s) => {
  const t = await everyone(s); const waves = async (who) => (await s.call('GET', '/api/app/w/profile/person/5', { token: t[who] })).data;
  const p = await waves(19); assert.deepEqual(p.waves.map((w) => [w.id, w.state]).sort((a, b) => a[0] - b[0]), [[101, undefined], [102, 'hidden'], [103, 'banned']]); assert.equal(p.stats.posts, 1);
  for (const who of [17, 6]) { assert.deepEqual((await waves(who)).waves.map((w) => w.id), [101]); for (const id of [102, 103]) { assert.equal((await s.call('GET', '/api/app/w/waves/' + id, { token: t[who] })).status, 404); assert.equal((await s.call('GET', `/api/app/w/waves/${id}/comments`, { token: t[who] })).status, 404); } }
  assert.equal((await s.call('GET', '/api/app/w/waves/102', { token: t[19] })).data.wave.state, 'hidden');
  for (const id of [104, 105, 106, 107, 108]) { assert.equal((await s.call('GET', '/api/app/w/waves/' + id, { token: t[19] })).status, 404, String(id)); for (const m of ['GET', 'PATCH', 'POST']) assert.equal((await s.call(m, F + 'wave/' + id, { token: t[19], body: m === 'GET' ? undefined : { act: 'hide', about: 'x' } })).status, 404, m + id); }
  const stories = async (who) => (await s.call('GET', '/api/app/w/stories/of/person/5', { token: t[who] })).data.groups.flatMap((g) => g.stories.map((x) => [x.id, x.hidden]));
  assert.deepEqual(await stories(19), [[201, undefined], [202, true]]); assert.deepEqual(await stories(17), [[201, undefined]]); assert.equal((await s.call('GET', '/api/app/w/stories/one/202', { token: t[17] })).status, 404);
  const said = async (who) => { const r = (await s.call('GET', '/api/app/w/waves/101/comments', { token: t[who] })).data; return [r.comments.map((x) => [x.id, x.hidden]).sort((a, b) => a[0] - b[0]), r.total]; };
  assert.deepEqual(await said(19), [[[301, undefined], [302, true]], 1]); for (const who of [5, 17, 6]) assert.deepEqual(await said(who), [[[301, undefined]], 1]);
});

run('its options, its words, and delete only when confirmed', async (s) => {
  const t = await everyone(s); const full = async (p) => (await s.call('GET', F + p, { token: t[19] })).data.full; const up = { edit: true, hide: 'hide', ban: 'ban', delete: 'delete' };
  for (const p of ['wave/101', 'story/201', 'comment/301']) assert.deepEqual(await full(p), up, p);
  assert.deepEqual(await full('wave/102'), { ...up, hide: 'show' }); assert.deepEqual(await full('wave/103'), { edit: true, ban: 'unban', delete: 'delete' }); assert.deepEqual(await full('wave/109'), { edit: true, hide: 'hide', delete: 'delete' }); assert.equal((await full('comment/302')).hide, 'show');
  assert.equal((await s.call('PATCH', F + 'wave/101', { token: t[19], body: { about: 'new #Tag', headline: 'T', allow_comments: false } })).status, 200);
  const w = s.db.rows('app_waves')[0]; assert.deepEqual([w.caption, w.title, w.tags, w.allow_comments], ['new #Tag', 'T', ['tag'], false]); assert.deepEqual([s.noted[0].p_kind, s.noted[0].p_account, s.noted[0].p_detail.was.caption], ['wave', 5, 'w101']);
  assert.equal((await s.call('PATCH', F + 'comment/301', { token: t[19], body: { said: 'better' } })).status, 200); assert.equal(s.db.rows('app_wave_comments')[0].body, 'better'); assert.equal((await s.call('PATCH', F + 'comment/301', { token: t[19], body: { said: ' ' } })).status, 400);
  assert.equal((await s.call('PATCH', F + 'story/201', { token: t[19], body: { allow_replies: false } })).status, 200); assert.equal(s.db.rows('app_stories')[0].allow_replies, false);
  for (const p of ['wave/101', 'story/201', 'comment/301']) assert.equal((await s.call('POST', F + p, { token: t[19], body: { act: 'delete' } })).status, 400);
  assert.equal(s.asked.length, 0); assert.equal((await s.call('POST', F + 'story/201', { token: t[19], body: { act: 'delete', sure: true } })).status, 200); assert.deepEqual([s.asked[0].p_actor, s.asked[0].p_kind, s.asked[0].p_ref, s.asked[0].p_act], [19, 'story', 201, 'delete']);
  // Banned: its maker is told, and it counts like one taken down in LuKa Studio.
  await s.call('POST', F + 'wave/101', { token: t[19], body: { act: 'ban', reason: 'spam' } }); await s.settle(); assert.ok(s.asked[1].p_reason); assert.equal(s.db.rows('app_safety_log').filter((l) => l.kind === 'wave' && l.ref_id === 101 && l.result === 'down').length, 1);
});
