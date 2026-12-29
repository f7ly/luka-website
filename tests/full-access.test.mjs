// The app's own account (19) over everyone's: the options are there for it alone, the server refuses everyone else each time,
// nothing is deleted without being confirmed, and what's hidden or banned is still there for it. (The database's rules: full-access-sql.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const P = '/api/app/w/full/person/';
const profile = async (s, id, token) => (await s.call('GET', '/api/app/w/profile/person/' + id, { token })).data;
async function everyone(s) {
  s.asked = []; s.noted = [];
  s.db.rpcs.set('app_full_note', (a) => { s.noted.push(a); return null; });
  s.db.rpcs.set('app_full_person', (a) => { s.asked.push(a); return a.p_actor === 19 ? 'ok' : 'no'; });
  s.db.rpcs.set('app_files_used', () => []);
  const t = {}; for (const id of [1, 5, 6, 7, 17, 19]) t[id] = await s.person(id, id === 19 ? { username: 'LuKaWaves', verified: 4 } : [1, 6].includes(id) ? { owner_account: true } : {});
  s.db.seed('app_special_access', [1, 6, 17].map((account_id) => ({ account_id, marks: {}, can_ban: true, can_verify: true, can_label: true })));
  return t;
}

run('every other account is refused, whatever it asks and whatever it wears', async (s) => {
  const t = await everyone(s); s.db.rows('app_listeners').find((x) => x.id === 5).username = 'LuKaWaves2'; s.db.rows('app_listeners').find((x) => x.id === 5).verified = 4;
  for (const who of [undefined, t[1], t[5], t[6], t[17], 'made-up']) {
    assert.equal((await s.call('GET', P + 7, { token: who })).status, 403);
    assert.equal((await s.call('PATCH', P + 7, { token: who, body: { name: 'x' } })).status, 403);
    for (const act of ['ban', 'hide', 'show', 'delete', 'special', 'verify', 'label', 'tie', 'untie']) assert.equal((await s.call('POST', P + 7, { token: who, body: { act, reason: 'spam', sure: true, me: 19, actor: 19 } })).status, 403, act);
    assert.equal('full' in (await profile(s, 7, who)), false);
  }
  assert.deepEqual([s.asked.length, s.noted.length], [0, 0]); assert.equal(s.db.rows('app_listeners').find((x) => x.id === 7).name, 'Person 7');
});

run('the options on each account, and nothing that shuts out or deletes on the owner or itself', async (s) => {
  const t = await everyone(s);
  assert.deepEqual((await profile(s, 7, t[19])).full, { edit: true, main: 'tie', verify: 'verify', label: 'label', special: 'special', company: 'company', hide: 'hide', ban: 'ban', delete: 'delete' });
  assert.deepEqual((await profile(s, 6, t[19])).full, { edit: true, main: 'tie', verify: 'verify', special: 'unspecial' });
  assert.equal('full' in (await profile(s, 19, t[19])), false);
  assert.equal((await s.call('POST', P + 7, { token: t[19], body: { act: 'delete' } })).status, 400, 'not without confirming'); assert.equal(s.asked.length, 0);
  assert.equal((await s.call('POST', P + 7, { token: t[19], body: { act: 'delete', sure: true } })).status, 200);
  await s.call('POST', P + 7, { token: t[19], body: { act: 'ban', reason: 'spam' } });
  assert.deepEqual(s.asked.map((a) => [a.p_actor, a.p_target, a.p_act, a.p_reason]), [[19, 7, 'delete', ''], [19, 7, 'ban', 'Spam']]);
  assert.equal((await s.call('POST', P + 7, { token: t[19], body: { act: 'owner' } })).status, 403);
});

run('what is hidden, banned or private is there for it, and for nobody else', async (s) => {
  const t = await everyone(s); s.wave(1, 7); s.wave(2, 7, { visibility: 'me' }); s.wave(3, 7, { visibility: 'followers' });
  s.db.seed('app_full_holds', [{ kind: 'person', ref: 7, was: {} }]); s.db.seed('app_paused', [{ account_id: 7, paused_at: '2026-01-01' }]);
  s.db.seed('app_wave_settings', [{ account_id: 7, private: true }]); s.db.seed('app_message_blocks', [{ blocker_id: 7, blocked_id: 19 }]);
  const seen = await profile(s, 7, t[19]); assert.equal(seen.full.hide, 'show'); assert.deepEqual(seen.waves.map((w) => w.id).sort(), [1, 3], 'never the ones for themselves alone');
  assert.equal(seen.locked, false); for (const who of [t[5], undefined]) assert.equal((await profile(s, 7, who)).waves?.length || 0, 0);
  s.db.rows('app_listeners').find((x) => x.id === 7).locked = 'ban'; const banned = await profile(s, 7, t[19]); assert.equal(banned.full.ban, 'unban'); assert.equal(banned.waves.length, 2);
});

run('editing someone: everything on the profile, an artist on the Waves side, written down as it was', async (s) => {
  const t = await everyone(s); const pic = 'waves/19/abc123-cover.jpg';
  s.db.seed('app_wave_settings', [{ account_id: 7, links: ['https://old.com'], private: true }]);
  const got = (await s.call('GET', P + 7, { token: t[19] })).data; assert.deepEqual([got.name, got.username, got.links], ['Person 7', 'p7', ['https://old.com']]);
  assert.equal('email' in got || 'password_hash' in got, false);
  const r = await s.call('PATCH', P + 7, { token: t[19], body: { name: 'New', username: 'newone', bio: 'hi', links: ['https://a.com'], avatar: pic, cover: pic } }); assert.equal(r.status, 200, JSON.stringify(r.data));
  const them = s.db.rows('app_listeners').find((x) => x.id === 7); assert.deepEqual([them.name, them.username, them.bio, them.avatar_url.replace(/^\/media\/faces\/[0-9a-f-]{36}\.jpg$/, 'a copy everyone may see')], ['New', 'newone', 'hi', 'a copy everyone may see']);
  const conf = s.db.rows('app_wave_settings').find((x) => x.account_id === 7); assert.deepEqual([conf.links, conf.background_path, conf.private], [['https://a.com'], pic, true]);
  assert.deepEqual([s.noted[0].p_actor, s.noted[0].p_act, s.noted[0].p_detail.was.name], [19, 'edit', 'Person 7']);
  for (const body of [{ username: 'p5' }, { name: '' }, { avatar: 'waves/7/x.jpg' }, { links: ['nope'] }, {}]) assert.notEqual((await s.call('PATCH', P + 7, { token: t[19], body })).status, 200, JSON.stringify(body));
  s.db.seed('app_artists', [{ id: 50, account_id: 5, name: 'Singer', username: 'singer', avatar_url: '/a.jpg', listener_page: 0, published: 1, verified: 0, owner: 0 }]);
  assert.equal((await s.call('PATCH', P + 5, { token: t[19], body: { name: 'Stage' } })).status, 200);
  const a = s.db.rows('app_artists').find((x) => x.id === 50); assert.deepEqual([a.name, a.wave_name, a.wave_username], ['Singer', 'Stage', 'singer']);
});
