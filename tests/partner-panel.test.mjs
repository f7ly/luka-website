// The control panel inside the app: open to @LuKaWaves, the owner's accounts and the partners tied to it, asked again on every
// request; only the routes on its list are reachable; every change is written down with who made it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import worker from '../src/worker/index.js';
import { openTo, waits } from '../src/worker/partner-panel.js';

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

test('which tickets wait for an answer', () => {
  const said = (...r) => JSON.stringify(r.map((sender) => ({ sender, message: 'x' })));
  assert.equal(waits({ status: 'open' }), true); assert.equal(waits({ status: 'open', user_replies: said('admin') }), false); assert.equal(waits({ status: 'open', user_replies: said('admin', 'user') }), true);
  assert.equal(waits({ status: 'closed', user_replies: said('user') }), false); assert.equal(waits({ status: 'open', ai_handoff: true, user_replies: said('user', 'ai') }), true);
});
