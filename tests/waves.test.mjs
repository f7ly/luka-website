// What must never break in LuKa Waves: privacy, blocking, sign-in limits, counters and errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

test('signing in is required to comment', async () => {
  const s = setup();
  try {
    s.wave(1, 10);
    const r = await s.call('POST', '/api/app/w/waves/1/comments', { body: { body: 'hi' } });
    assert.equal(r.status, 401);
  } finally { s.done(); }
});

test('a wave only you can see stays closed to others: comments, likes, saves', async () => {
  const s = setup();
  try {
    const owner = await s.person(10); const other = await s.person(11);
    s.wave(1, 10, { visibility: 'me' });
    assert.equal((await s.call('GET', '/api/app/w/waves/1/comments', { token: other })).status, 404);
    assert.equal((await s.call('POST', '/api/app/w/waves/1/comments', { token: other, body: { body: 'sneaky' } })).status, 404);
    assert.equal((await s.call('POST', '/api/app/w/waves/1/like', { token: other })).status, 404);
    assert.equal((await s.call('POST', '/api/app/w/waves/1/save', { token: other })).status, 404);
    assert.equal(s.db.rows('app_wave_likes').length, 0);
    // The owner still can.
    assert.equal((await s.call('POST', '/api/app/w/waves/1/comments', { token: owner, body: { body: 'mine' } })).status, 200);
  } finally { s.done(); }
});

test('followers-only waves open to followers only', async () => {
  const s = setup();
  try {
    await s.person(10); const fan = await s.person(11); const stranger = await s.person(12);
    s.wave(1, 10, { visibility: 'followers' });
    s.db.seed('app_people_follows', [{ follower_id: 11, followee_id: 10 }]);
    assert.equal((await s.call('GET', '/api/app/w/waves/1/comments', { token: fan })).status, 200);
    assert.equal((await s.call('GET', '/api/app/w/waves/1/comments', { token: stranger })).status, 404);
  } finally { s.done(); }
});

test('blocking works both ways: feed, comments, profile and following', async () => {
  const s = setup();
  try {
    const a = await s.person(10); const b = await s.person(11);
    s.wave(1, 10); s.wave(2, 12);
    await s.person(12);
    s.db.seed('app_people_follows', [{ follower_id: 11, followee_id: 10 }, { follower_id: 10, followee_id: 11 }]);
    // A blocks B: the follows both ways end.
    assert.equal((await s.call('POST', '/api/app/s/messages/11/block', { token: a })).status, 200);
    assert.equal(s.db.rows('app_people_follows').filter((f) => [10, 11].includes(f.follower_id) && [10, 11].includes(f.followee_id)).length, 0);
    // B can't see A's waves, comment on them, or follow A again.
    const feed = await s.call('GET', '/api/app/w/feed?tab=foryou', { token: b });
    assert.ok(!feed.data.waves.some((w) => w.id === 1), 'blocked author left out of the feed');
    assert.equal((await s.call('POST', '/api/app/w/waves/1/comments', { token: b, body: { body: 'hey' } })).status, 404);
    assert.equal((await s.call('PUT', '/api/app/people/10/follow', { token: b })).status, 403);
    const profile = await s.call('GET', '/api/app/w/profile/person/10', { token: b });
    assert.equal(profile.data.blocked, true);
    assert.equal(profile.data.youBlocked, false);
    assert.equal(profile.data.waves.length, 0);
    // And A sees B's profile as blocked by A, with the way to unblock.
    const mine = await s.call('GET', '/api/app/w/profile/person/11', { token: a });
    assert.equal(mine.data.youBlocked, true);
  } finally { s.done(); }
});

test('a view counts once per person in a short time; a share once in ten minutes', async () => {
  const s = setup();
  try {
    const viewer = await s.person(11); await s.person(10);
    s.wave(1, 10);
    await s.call('POST', '/api/app/w/waves/1/view', { token: viewer, body: { seconds: 5, done: true } });
    await s.call('POST', '/api/app/w/waves/1/view', { token: viewer, body: { seconds: 5, done: true } });
    const w = s.db.rows('app_waves').find((x) => x.id === 1);
    assert.equal(w.views, 1);
    await s.call('POST', '/api/app/w/waves/1/share', { token: viewer });
    await s.call('POST', '/api/app/w/waves/1/share', { token: viewer });
    assert.equal(w.shares, 1);
  } finally { s.done(); }
});

test('up to three waves can be pinned', async () => {
  const s = setup();
  try {
    const me = await s.person(10);
    for (const id of [1, 2, 3, 4]) s.wave(id, 10);
    for (const id of [1, 2, 3]) assert.equal((await s.call('PATCH', `/api/app/w/waves/${id}`, { token: me, body: { pinned: true } })).status, 200);
    assert.equal((await s.call('PATCH', '/api/app/w/waves/4', { token: me, body: { pinned: true } })).status, 400);
    const profile = await s.call('GET', '/api/app/w/profile/person/10', { token: me });
    assert.deepEqual(profile.data.waves.slice(0, 3).map((w) => w.pinned), [true, true, true]);
  } finally { s.done(); }
});

test('someone else can’t pin, edit or delete your wave', async () => {
  const s = setup();
  try {
    await s.person(10); const other = await s.person(11);
    s.wave(1, 10);
    assert.equal((await s.call('PATCH', '/api/app/w/waves/1', { token: other, body: { pinned: true, caption: 'hacked' } })).status, 403);
    assert.equal((await s.call('DELETE', '/api/app/w/waves/1', { token: other })).status, 403);
    assert.notEqual(s.db.rows('app_waves')[0].status, 'review');
    assert.equal(s.db.rows('app_wave_reports').length, 0);
  } finally { s.done(); }
});

test('guessing passwords stops after eight wrong tries', async () => {
  const s = setup();
  try {
    await s.person(10, { password_hash: 'pbkdf2$1$c2FsdA$aGFzaA' });
    let last;
    for (let i = 0; i < 9; i++) last = await s.call('POST', '/api/app/login', { body: { email: 'p10@luka.test', password: 'wrong' + i }, headers: { 'cf-connecting-ip': '203.0.113.7' } });
    assert.equal(last.status, 429);
    // The owner, from their own phone, isn't locked out by a stranger's tries.
    assert.equal((await s.call('POST', '/api/app/login', { body: { email: 'p10@luka.test', password: 'x' }, headers: { 'cf-connecting-ip': '198.51.100.4' } })).status, 401);
    assert.equal(s.db.rows('app_system_notes').filter((n) => n.kind === 'signInTries').length, 1);
  } finally { s.done(); }
});

test('comment files: forty an hour, then a wait', async () => {
  const s = setup();
  try {
    const me = await s.person(10);
    let last;
    for (let i = 0; i < 41; i++) last = await s.call('POST', '/api/app/w/comment-upload', { token: me, body: { ext: 'jpg' } });
    assert.equal(last.status, 429);
  } finally { s.done(); }
});

test('a private account’s followers stay hidden from strangers', async () => {
  const s = setup();
  try {
    await s.person(10); const stranger = await s.person(11); const fan = await s.person(12);
    s.db.seed('app_wave_settings', [{ account_id: 10, private: true }]);
    s.db.seed('app_people_follows', [{ follower_id: 12, followee_id: 10 }]);
    assert.equal((await s.call('GET', '/api/app/people/10/followers', { token: stranger })).data.hidden, true);
    assert.notEqual((await s.call('GET', '/api/app/people/10/followers', { token: fan })).data.hidden, true);
  } finally { s.done(); }
});

test('errors from phones are kept once per kind and counted', async () => {
  const s = setup();
  try {
    const e = { message: 'Cannot read properties of undefined', stack: 'TypeError: x\n    at Feed (index-abc123def456.js:1:2)', place: '/waves', version: '1.7.1' };
    await s.call('POST', '/api/app/errors', { body: { errors: [e] } });
    await s.call('POST', '/api/app/errors', { body: { errors: [e] } });
    const rows = s.db.rows('app_errors');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].count, 2);
    assert.equal(rows[0].source, 'app');
  } finally { s.done(); }
});

test('a server failure is recorded with the route it happened on', async () => {
  const s = setup();
  try {
    const me = await s.person(10);
    s.wave(1, 10);
    // The database refuses the change: the route fails, and the failure is logged (not shown in detail).
    const realHandle = s.db.handle;
    globalThis.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/rest/v1/app_waves?') && init?.method === 'PATCH') return new Response('{"message":"kaput"}', { status: 500 });
      return realHandle(url, init);
    };
    const r = await s.call('PATCH', '/api/app/w/waves/1', { token: me, body: { caption: 'new words' } });
    assert.equal(r.status, 500);
    assert.ok(s.db.rows('app_errors').some((x) => x.source === 'server' && x.place === 'PATCH /api/app/w/waves/:id'));
  } finally { s.done(); }
});

test('a picture that breaks the rules is taken down by itself: the maker sees it, and can only delete it', async () => {
  const s = setup();
  try {
    const me = await s.person(10);
    let asked = null;
    s.env.AI = { run: async (model, input) => { asked = { model, input }; return { answers: { p_nudity: { noul: 0.97 }, p_gore: { noul: 0.01 }, p_hate: { noul: 0.02 } } }; } };
    const r = await s.call('POST', '/api/app/w/waves', { token: me, body: { video: 'waves/10/abc.jpg', poster: '', photos: [], caption: 'x', duration: 10, width: 720, height: 1280 } });
    assert.equal(r.status, 200);
    assert.equal(asked.model, '@cf/cloudflare/clef-2');
    assert.equal(asked.input.images.length, 1);
    const w = s.db.rows('app_waves')[0];
    assert.equal(w.status, 'blocked');
    const seen = (await s.call('GET', '/api/app/w/waves/' + w.id, { token: me })).data.wave;
    assert.equal(seen.state, 'blocked');
    assert.equal((await s.call('GET', '/api/app/w/waves/' + w.id, { token: await s.person(11) })).status, 404);
    assert.equal((await s.call('PATCH', '/api/app/w/waves/' + w.id, { token: me, body: { caption: 'y' } })).status, 403);
    assert.equal((await s.call('DELETE', '/api/app/w/waves/' + w.id, { token: me })).status, 200);
    await s.call('POST', '/api/app/w/waves/' + w.id + '/restore', { token: me });
    assert.notEqual(w.status, 'live', 'and it does not come back');
    assert.ok(s.db.rows('app_wave_reports').some((x) => x.reason.startsWith('auto:')));
    assert.ok(s.db.rows('app_alerts').some((x) => x.listener_id === 10));
  } finally { s.done(); }
});

test('a video waits at the gate for its own pictures and sound; found against the rules, it never goes out', async () => {
  const s = setup();
  try {
    const me = await s.person(10); const other = await s.person(11); let bad = false;
    s.env.AI = { run: async () => ({ answers: { p_nudity: { noul: bad ? 0.99 : 0.01 } } }) };
    const { contentIdApi } = await import('../src/worker/content-id.js'); const { createSupabase } = await import('../src/worker/supabase-db.js');
    const result = (items) => contentIdApi('/api/app/contentid/results', 'POST', null, null, { db: createSupabase(s.env), env: s.env, body: async () => ({ items }), reply: (x) => x });
    const post = async (n) => (await s.call('POST', '/api/app/w/waves', { token: me, body: { video: `waves/10/v${n}.mp4`, poster: `waves/10/v${n}-cover.jpg`, duration: 5 } })).data.wave;
    const one = await post(1); assert.equal(one.state, 'checking');
    assert.equal((await s.call('GET', '/api/app/w/waves/' + one.id, { token: other })).status, 404, 'nobody else yet');
    assert.equal((await s.call('GET', `/api/app/w/waves/${one.id}/checks`, { token: me })).data.state, 'checking');
    await result([{ kind: 'wave', id: one.id, file: 'ok', sound: 'none', frames: ['QUJD'] }]);
    assert.equal((await s.call('GET', '/api/app/w/waves/' + one.id, { token: other })).status, 200);
    const two = await post(2); bad = true;
    await result([{ kind: 'wave', id: two.id, file: 'ok', sound: 'none', frames: ['QUJD'] }]);
    assert.equal((await s.call('GET', `/api/app/w/waves/${two.id}/checks`, { token: me })).data.state, 'blocked');
    const three = await post(3); await result([{ kind: 'wave', id: three.id, file: 'bad' }]);
    assert.equal(s.db.rows('app_waves').find((w) => w.id === three.id).status, 'blocked');
  } finally { s.done(); }
});

test('a clean picture stays up', async () => {
  const s = setup();
  try {
    const me = await s.person(10);
    s.env.AI = { run: async () => ({ answers: { p_nudity: { noul: 0.02 }, p_gore: { noul: 0.01 }, p_hate: { noul: 0.01 } } }) };
    await s.call('POST', '/api/app/w/waves', { token: me, body: { video: 'waves/10/abc.jpg', poster: '', photos: [], caption: 'x', duration: 10, width: 720, height: 1280 } });
    assert.notEqual(s.db.rows('app_waves')[0].status, 'review');
    assert.equal(s.db.rows('app_wave_reports').length, 0);
  } finally { s.done(); }
});

// ---- App updates: gradual release and rolling back ----
function assetsWith(files) {
  return { fetch: async (req) => { const p = new URL(req.url).pathname; return p in files ? new Response(JSON.stringify(files[p]), { status: 200 }) : new Response('', { status: 404 }); } };
}
const manifestOf = async (r) => { const text = await r.text(); return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); };
const asset = (id) => ({ id, createdAt: id === 'new' ? '2026-12-10T00:00:00Z' : '2026-12-01T00:00:00Z', runtimeVersion: '6', launchAsset: { url: `/app-updates/6/${id}.bundle`, hash: 'h', key: 'k' }, assets: [] });

test('a new update reaches everyone by default', async () => {
  const s = setup();
  try {
    s.env.ASSETS = assetsWith({ '/app-updates/6/manifest.json': asset('new'), '/app-updates/6/previous.json': asset('old') });
    const { handleAppApi } = await import('../src/worker/app-api.js');
    const url = new URL('https://app.lukahere.com/api/app/updates/manifest');
    const r = await handleAppApi(new Request(url, { headers: { 'expo-runtime-version': '6', 'expo-platform': 'ios', 'eas-client-id': 'phone-1' } }), s.env, url, { waitUntil() {} });
    assert.equal((await manifestOf(r)).id, 'new');
  } finally { s.done(); }
});

test('new code out: every account is told once, by the first phone that finds it', async () => {
  const { ringUpdate } = await import('../src/worker/live-notes.js');
  const told = [];
  await ringUpdate({ select: async () => [{ id: 1 }, { id: 17 }] }, {}, async (_e, _c, id, note) => { told.push(id + note.t); });
  assert.deepEqual(told, ['1update', '17update']);
});

test('at 10% most phones keep the previous update; a rollback hands everyone the previous one as new', async () => {
  const s = setup();
  try {
    s.env.ASSETS = assetsWith({ '/app-updates/6/manifest.json': asset('new'), '/app-updates/6/previous.json': asset('old') });
    s.db.seed('settings', [{ key: 'app_rollout', value: JSON.stringify({ start: 10 }) }]);
    const { handleAppApi } = await import('../src/worker/app-api.js');
    const ask = async (client) => { const url = new URL('https://app.lukahere.com/api/app/updates/manifest'); return manifestOf(await handleAppApi(new Request(url, { headers: { 'expo-runtime-version': '6', 'expo-platform': 'ios', 'eas-client-id': client } }), s.env, url, { waitUntil() {} })); };
    let gotNew = 0;
    for (let i = 0; i < 200; i++) if ((await ask('phone-' + i)).id === 'new') gotNew++;
    assert.ok(gotNew > 5 && gotNew < 45, 'about one phone in ten gets it, got ' + gotNew);
    // The same phone gets the same answer each time.
    assert.equal((await ask('phone-7')).id, (await ask('phone-7')).id);
    // Roll back: everyone gets the previous code, under a new id and a newer date (so phones switch to it).
    s.db.rows('settings')[0].value = JSON.stringify({ start: 10, rollback: { 6: { of: 'new', id: 'rb-1', at: '2026-12-10T01:00:00Z' } } });
    const m = await ask('phone-1');
    assert.equal(m.id, 'rb-1');
    assert.equal(m.launchAsset.url.endsWith('/old.bundle'), true);
  } finally { s.done(); }
});

test('deleting an account takes its waves and fixes the counts it added', async () => {
  const s = setup();
  try {
    const leaving = await s.person(10); await s.person(11);
    s.wave(1, 10); s.wave(2, 11, { likes: 1, comments: 1 });
    s.db.seed('app_wave_likes', [{ account_id: 10, wave_id: 2 }]);
    s.db.seed('app_wave_comments', [{ wave_id: 2, account_id: 10, body: 'hi', likes: 0 }]);
    assert.equal((await s.call('DELETE', '/api/app/account', { token: leaving })).status, 403, 'not without showing who it is');
    const net = globalThis.fetch; globalThis.fetch = async (u, init) => (String(u).includes('/auth/v1/verify') ? new Response('{}') : net(u, init));
    assert.equal((await s.call('DELETE', '/api/app/account', { token: leaving, body: { code: '123456' } })).status, 200);
    globalThis.fetch = net;
    assert.equal(s.db.rows('app_waves').some((w) => w.account_id === 10), false);
    const other = s.db.rows('app_waves').find((w) => w.id === 2);
    assert.equal(other.likes, 0);
    assert.equal(other.comments, 0);
    assert.ok(s.db.calls.some((c) => c.path.includes('/rpc/app_delete_account')));
  } finally { s.done(); }
});

test('For You ranks ahead of time: a loved older wave beyond the newest 500 still comes up, and a new one shows at once', async () => {
  const s = setup();
  try {
    const viewer = await s.person(1); await s.person(2); await s.person(3);
    const old = new Date(Date.now() - 60 * 864e5).toISOString();
    // The loved one: two months old, watched to the end and liked by most who saw it.
    s.wave(1, 2, { created_at: old, views: 400, completes: 300, likes: 200, saves: 60, shares: 40, watch_seconds: 3600 });
    const day = (i) => new Date(Date.now() - (2 + i / 100) * 36e5).toISOString();
    for (let i = 0; i < 520; i++) s.wave(100 + i, 3, { created_at: day(i), views: 50, completes: 1, watch_seconds: 60 });
    const { rankWaves } = await import('../src/worker/app-waves.js');
    const { createSupabase } = await import('../src/worker/supabase-db.js');
    const rank = await rankWaves(createSupabase(s.env));
    assert.equal(rank.top[0][0], 1, 'the loved wave ranks first');
    assert.ok(s.db.rows('settings').some((r) => r.key === 'wave_rank'));
    const page = await s.call('GET', '/api/app/w/feed?tab=foryou', { token: viewer });
    assert.equal(page.status, 200);
    assert.ok(page.data.waves.some((w) => w.id === 1), 'the older loved wave is on the first page');
    // Posted after the ranking ran: still there straight away.
    s.wave(900, 2, { created_at: new Date().toISOString() });
    const ids = new Set();
    let skip = [];
    for (let i = 0; i < 8 && !ids.has(900); i++) {
      const next = await s.call('GET', '/api/app/w/feed?tab=foryou&skip=' + skip.join(','), { token: viewer });
      next.data.waves.forEach((w) => { ids.add(w.id); skip.push(w.id); });
    }
    assert.ok(ids.has(900), 'a brand-new wave reaches For You before the next ranking');
  } finally { s.done(); }
});

test('Live: a message rings both people at once, typing stays away from blocked people, alerts ring too', async () => {
  const s = setup();
  try {
    const pushes = [];
    s.env.LIVE = { idFromName: (n) => n, get: (id) => ({ fetch: async (_u, init) => { pushes.push([id, JSON.parse(init.body)]); return new Response('ok'); } }) };
    const a = await s.person(1); const b = await s.person(2); await s.person(3); s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
    assert.equal((await s.call('POST', '/api/app/s/messages/2', { token: a, body: { body: 'hello' } })).status, 200);
    assert.ok(pushes.some(([id, n]) => id === 'a2' && n.t === 'message' && n.from === 1), 'the other person is told');
    assert.ok(pushes.some(([id, n]) => id === 'a1' && n.t === 'message'), 'my other phones are told');
    assert.ok(pushes.some(([id, n]) => id === 'a2' && n.t === 'alert'), 'the new alert rings their phones');
    // Opening the chat marks it read and tells the sender.
    pushes.length = 0;
    assert.equal((await s.call('GET', '/api/app/s/messages/1', { token: b })).status, 200);
    assert.ok(pushes.some(([id, n]) => id === 'a1' && n.t === 'seen' && n.by === 2));
    // Opening it again: nothing new to mark, nothing sent.
    pushes.length = 0;
    await s.call('GET', '/api/app/s/messages/1', { token: b });
    assert.equal(pushes.filter(([, n]) => n.t === 'seen').length, 0);
    // Typing reaches them, unless one blocked the other.
    await s.call('POST', '/api/app/s/messages/2/typing', { token: a });
    assert.ok(pushes.some(([id, n]) => id === 'a2' && n.t === 'typing'));
    pushes.length = 0;
    s.db.seed('app_message_blocks', [{ blocker_id: 3, blocked_id: 1 }]);
    await s.call('POST', '/api/app/s/messages/3/typing', { token: a });
    assert.equal(pushes.length, 0);
    // The socket address needs a signed-in WebSocket.
    assert.equal((await s.call('GET', '/api/app/live', { token: a })).status, 426);
    assert.equal((await s.call('GET', '/api/app/live', { headers: { upgrade: 'websocket' } })).status, 401);
  } finally { s.done(); }
});

test('App switches: paused messages and sign-ups are refused, the rest keeps working', async () => {
  const s = setup();
  try {
    const a = await s.person(1); await s.person(2);
    assert.deepEqual((await s.call('GET', '/api/app/config')).data.flags, { live: true, wavesPosting: true, messages: true, signups: true });
    s.db.seed('settings', [{ key: 'app_config', value: JSON.stringify({ flags: { messages: false, signups: false } }) }]);
    const { forgetConfig } = await import('../src/worker/app-config.js');
    forgetConfig();
    assert.equal((await s.call('POST', '/api/app/s/messages/2', { token: a, body: { body: 'hi' } })).status, 503);
    assert.equal((await s.call('POST', '/api/app/signup', { body: { email: 'new@luka.test', password: 'long-enough-1' } })).status, 503);
    assert.equal((await s.call('GET', '/api/app/config')).data.flags.live, true);
  } finally { s.done(); }
});

test('Birthday: asked once; under 13 locks the account (kept) and signs it out; 13 to 17 get safer settings', async () => {
  const s = setup();
  try {
    const year = new Date().getUTCFullYear();
    const kid = await s.person(1); const teen = await s.person(2); const adult = await s.person(3);
    const me = await s.call('GET', '/api/app/me', { token: adult });
    assert.equal(me.data.listener.born, false, 'not given yet: the app asks');
    assert.equal((await s.call('PATCH', '/api/app/me/born', { token: kid, body: { year: year - 10, month: 1 } })).data.locked, true);
    assert.equal(s.db.rows('app_listeners').find((l) => l.id === 1).locked, 'age');
    assert.equal(s.db.rows('app_sessions').some((x) => x.listener_id === 1), false);
    assert.equal((await s.call('GET', '/api/app/me', { token: kid })).status, 401);
    assert.equal((await s.call('PATCH', '/api/app/me/born', { token: teen, body: { year: year - 15, month: 1 } })).data.teen, true);
    const conf = s.db.rows('app_wave_settings').find((r) => r.account_id === 2);
    assert.equal(conf.private, true); assert.equal(conf.messages, 'followers'); assert.equal(conf.downloads, false);
    assert.equal((await s.call('PATCH', '/api/app/me/born', { token: adult, body: { year: year - 30, month: 5 } })).status, 200);
    assert.equal((await s.call('PATCH', '/api/app/me/born', { token: adult, body: { year: year - 12, month: 5 } })).status, 409, 'only once');
    assert.equal((await s.call('GET', '/api/app/me', { token: adult })).data.listener.born, true);
  } finally { s.done(); }
});

test('Stories: followers see them in the tray, blocked and non-followers of a private account do not; the owner sees who viewed', async () => {
  const s = setup();
  try {
    const maker = await s.person(1); const fan = await s.person(2); const stranger = await s.person(3); const blocked = await s.person(4);
    s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }, { follower_id: 4, followee_id: 1 }]);
    const posted = await s.call('POST', '/api/app/w/stories', { token: maker, body: { media: 'waves/1/abc123.jpg', caption: 'hi' } });
    assert.equal(posted.status, 200);
    const id = posted.data.story.id;
    // Mine come first in my own tray.
    assert.equal((await s.call('GET', '/api/app/w/stories', { token: maker })).data.groups[0].mine, true);
    const tray = await s.call('GET', '/api/app/w/stories', { token: fan });
    assert.equal(tray.data.groups.length, 1);
    assert.equal(tray.data.groups[0].allSeen, false);
    // Seen: the tray says so, and the maker sees who.
    assert.equal((await s.call('POST', '/api/app/w/stories/' + id + '/view', { token: fan })).status, 200);
    assert.equal((await s.call('GET', '/api/app/w/stories', { token: fan })).data.groups[0].allSeen, true);
    const viewers = await s.call('GET', '/api/app/w/stories/' + id + '/viewers', { token: maker });
    assert.equal(viewers.data.count, 1); assert.equal(viewers.data.people[0].id, 2);
    assert.equal((await s.call('GET', '/api/app/w/stories/' + id + '/viewers', { token: fan })).status, 403);
    // Private account: someone who doesn't follow sees nothing; a blocked person sees nothing.
    s.db.seed('app_wave_settings', [{ account_id: 1, private: true }]);
    assert.equal((await s.call('GET', '/api/app/w/stories/of/person/1', { token: stranger })).data.groups.length, 0);
    s.db.seed('app_message_blocks', [{ blocker_id: 1, blocked_id: 4 }]);
    assert.equal((await s.call('GET', '/api/app/w/stories', { token: blocked })).data.groups.length, 0);
    // Someone else's file can't be posted; and deleting takes it out of the tray.
    assert.equal((await s.call('POST', '/api/app/w/stories', { token: fan, body: { media: 'waves/1/abc123.jpg' } })).status, 400);
    assert.equal((await s.call('DELETE', '/api/app/w/stories/' + id, { token: maker })).status, 200);
    assert.equal((await s.call('GET', '/api/app/w/stories', { token: fan })).data.groups.length, 0);
  } finally { s.done(); }
});

test('Scheduled waves wait out of sight, can be moved or posted now, and go live on time with the maker told', async () => {
  const s = setup();
  try {
    const maker = await s.person(1); const fan = await s.person(2);
    const later = new Date(Date.now() + 3600e3).toISOString();
    const r = await s.call('POST', '/api/app/w/waves', { token: maker, body: { video: 'waves/1/abc.mp4', caption: 'soon', publishAt: later } });
    assert.equal(r.status, 200);
    assert.ok(r.data.scheduled);
    const id = r.data.wave.id;
    assert.equal(s.db.rows('app_waves').find((w) => w.id === id).status, 'scheduled');
    // Not in anyone's For You before its time.
    const feed = await s.call('GET', '/api/app/w/feed?tab=foryou', { token: fan });
    assert.equal(feed.data.waves.some((w) => w.id === id), false);
    // The maker sees it waiting, and can move it.
    assert.equal((await s.call('GET', '/api/app/w/scheduled', { token: maker })).data.waves.length, 1);
    assert.equal((await s.call('POST', '/api/app/w/scheduled/' + id, { token: maker, body: { publishAt: new Date(Date.now() + 60e3).toISOString() } })).status, 400, 'too soon');
    assert.equal((await s.call('POST', '/api/app/w/scheduled/' + id, { token: fan, body: { now: true } })).status, 404, 'not theirs');
    // Its time comes: live, and the maker is told.
    s.db.rows('app_waves').find((w) => w.id === id).publish_at = new Date(Date.now() - 1000).toISOString();
    const { publishScheduled } = await import('../src/worker/app-waves.js');
    const { createSupabase } = await import('../src/worker/supabase-db.js');
    assert.equal(await publishScheduled(createSupabase(s.env)), 1);
    await s.passGate(); assert.equal(s.db.rows('app_waves').find((w) => w.id === id).status, 'live');
    assert.ok(s.db.rows('app_alerts').some((a) => a.listener_id === 1 && /scheduled/.test(a.body)));
    // A time too far ahead is ignored: posted now.
    const far = await s.call('POST', '/api/app/w/waves', { token: maker, body: { video: 'waves/1/def.mp4', publishAt: new Date(Date.now() + 40 * 864e5).toISOString() } });
    assert.equal(far.data.scheduled, undefined);
  } finally { s.done(); }
});

test('Stories v2: hearts, reactions and replies reach the owner by their rules; polls count once; close friends, hide-from and mute', async () => {
  const s = setup();
  try {
    const maker = await s.person(1); const fan = await s.person(2); const other = await s.person(3);
    s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }, { follower_id: 3, followee_id: 1 }]);
    const posted = await s.call('POST', '/api/app/w/stories', { token: maker, body: { media: 'waves/1/abc.jpg', stickers: [{ type: 'poll', question: 'Which?', options: ['A', 'B'] }, { type: 'question', prompt: 'Ask me' }, { type: 'mention', username: 'p2' }], layout: { fit: 'contain', ratio: 1.33, x: 0.1, scale: 1.2, rotate: 15, back: { type: 'color', colors: ['#ff0000', 'bad'] } } } });
    assert.equal(posted.status, 200);
    assert.deepEqual(posted.data.story.layout, { fit: 'contain', ratio: 1.33, x: 0.1, y: 0, scale: 1.2, rotate: 15, back: { type: 'color', colors: ['#ff0000'] } });
    const id = posted.data.story.id;
    assert.equal(posted.data.story.stickers.length, 3);
    assert.ok(s.db.rows('app_alerts').some((a) => a.listener_id === 2 && /mentioned you in their story/.test(a.body)), 'the mentioned person is told');
    // Heart: the owner sees it.
    assert.equal((await s.call('POST', `/api/app/w/stories/${id}/like`, { token: fan, body: { on: true } })).status, 200);
    const viewers = await s.call('GET', `/api/app/w/stories/${id}/viewers`, { token: maker });
    assert.equal(viewers.data.likes, 1);
    // A quick reaction and a reply land in Messages.
    assert.equal((await s.call('POST', `/api/app/w/stories/${id}/react`, { token: fan, body: { emoji: '🔥' } })).status, 200);
    assert.equal((await s.call('POST', `/api/app/w/stories/${id}/reply`, { token: fan, body: { text: 'nice' } })).status, 200);
    assert.equal((await s.call('POST', `/api/app/w/stories/${id}/answer`, { token: fan, body: { sticker: 1, text: 'hello?' } })).status, 200);
    assert.equal(s.db.rows('app_messages').filter((m) => m.from_id === 2 && m.to_id === 1).length, 3);
    // The chat shows which story each one was about (and the question that was answered).
    const chat = await s.call('GET', '/api/app/s/messages/2', { token: maker });
    const about = chat.data.messages.filter((m) => m.story);
    assert.equal(about.length, 3);
    assert.deepEqual(about.map((m) => m.story.kind).sort(), ['answer', 'react', 'reply']);
    assert.equal(about.find((m) => m.story.kind === 'answer').story.prompt, 'Ask me');
    assert.equal(about[0].story.id, id);
    assert.equal(about.find((m) => m.story.kind === 'react').body, '🔥');
    // Poll: one vote each; the voter sees the results after.
    const vote = await s.call('POST', `/api/app/w/stories/${id}/vote`, { token: fan, body: { sticker: 0, option: 1 } });
    assert.deepEqual(vote.data.results, [0, 1]);
    await s.call('POST', `/api/app/w/stories/${id}/vote`, { token: fan, body: { sticker: 0, option: 0 } });
    assert.equal(s.db.rows('app_story_votes').filter((v) => v.account_id === 2)[0].option, 1, 'the first vote stays');
    // Replies off: refused.
    s.db.seed('app_wave_settings', [{ account_id: 1, story_replies: 'off' }]);
    assert.equal((await s.call('POST', `/api/app/w/stories/${id}/reply`, { token: other, body: { text: 'hi' } })).status, 403);
    // Close friends: only the people on the list see it.
    s.db.seed('app_close_friends', [{ owner_id: 1, friend_id: 2 }]);
    await s.call('POST', '/api/app/w/stories', { token: maker, body: { media: 'waves/1/cf1.jpg', audience: 'friends' } });
    const fanTray = (await s.call('GET', '/api/app/w/stories', { token: fan })).data.groups[0];
    const otherTray = (await s.call('GET', '/api/app/w/stories', { token: other })).data.groups[0];
    assert.equal(fanTray.stories.length, 2); assert.equal(otherTray.stories.length, 1);
    // Hidden from: nothing at all.
    assert.equal((await s.call('POST', '/api/app/w/stories/hidden/3', { token: maker })).status, 200);
    assert.equal((await s.call('GET', '/api/app/w/stories', { token: other })).data.groups.length, 0);
    // Muted: still there, last and marked.
    await s.call('POST', '/api/app/w/stories/mute/p1', { token: fan });
    assert.equal((await s.call('GET', '/api/app/w/stories', { token: fan })).data.groups[0].muted, true);
  } finally { s.done(); }
});

test('Story highlights and archive: kept on the profile past 24 hours, only your own stories, privacy kept', async () => {
  const s = setup();
  try {
    const maker = await s.person(1); const fan = await s.person(2);
    const a = (await s.call('POST', '/api/app/w/stories', { token: maker, body: { media: 'waves/1/aa.jpg' } })).data.story.id;
    const b = (await s.call('POST', '/api/app/w/stories', { token: fan, body: { media: 'waves/2/bb.jpg' } })).data.story.id;
    // Only your own stories go in.
    assert.equal((await s.call('POST', '/api/app/w/highlights', { token: maker, body: { title: 'Trips', storyIds: [b] } })).status, 400);
    const made = await s.call('POST', '/api/app/w/highlights', { token: maker, body: { title: 'Trips', storyIds: [a, b] } });
    assert.equal(made.status, 200);
    const hid = made.data.highlight.id;
    // Past its 24 hours: still in the highlight, and the archive.
    s.db.rows('app_stories').find((x) => x.id === a).expires_at = new Date(Date.now() - 3600e3).toISOString();
    const circles = await s.call('GET', '/api/app/w/highlights/of/person/1', { token: fan });
    assert.equal(circles.data.highlights.length, 1);
    assert.equal(circles.data.highlights[0].count, 1);
    const opened = await s.call('GET', `/api/app/w/highlights/${hid}`, { token: fan });
    assert.equal(opened.data.group.stories.length, 1);
    assert.equal((await s.call('POST', `/api/app/w/stories/${a}/like`, { token: fan, body: { on: true } })).status, 200);
    assert.equal((await s.call('GET', '/api/app/w/stories/archive', { token: maker })).data.stories.length, 1);
    // Someone else can't change it; its maker can rename and delete it.
    assert.equal((await s.call('PATCH', `/api/app/w/highlights/${hid}`, { token: fan, body: { title: 'x' } })).status, 403);
    assert.equal((await s.call('PATCH', `/api/app/w/highlights/${hid}`, { token: maker, body: { title: 'Summer' } })).status, 200);
    assert.equal((await s.call('DELETE', `/api/app/w/highlights/${hid}`, { token: maker })).status, 200);
    assert.equal((await s.call('GET', '/api/app/w/highlights/of/person/1', { token: fan })).data.highlights.length, 0);
  } finally { s.done(); }
});
