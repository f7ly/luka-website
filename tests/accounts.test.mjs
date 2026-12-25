// Opening an account, signing in, forgetting a password, and the phones an account is open on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const run = (name, fn) => test(name, async () => {
  const s = setup(); const real = globalThis.fetch;
  // Supabase Auth, standing in: the right code is 123456.
  globalThis.fetch = async (url, init) => (/\/auth\/v1\/otp/.test(String(url)) ? new Response('{}') : /\/auth\/v1\/verify/.test(String(url)) ? new Response('{}', { status: JSON.parse(init.body).token === '123456' ? 200 : 401 }) : real(url, init));
  try { await fn(s); } finally { globalThis.fetch = real; s.done(); }
});
const from = (ip) => ({ 'cf-connecting-ip': ip });

run('signing up: no account until the email is proven; a stranger’s try gives them nothing', async (s) => {
  const make = (email, password, extra = {}) => s.call('POST', '/api/app/signup', { body: { email, password, name: 'Omar', ...extra }, headers: from('203.0.113.1') });
  assert.equal((await make('a@luka.test', '12345678')).status, 400, 'easy to guess');
  const stranger = (await make('a@luka.test', 'stranger-pass')).data; assert.equal(stranger.needCode, true); assert.equal(stranger.token, undefined);
  assert.equal(s.db.rows('app_listeners').length, 0);
  assert.equal((await s.call('POST', '/api/app/login', { body: { email: 'a@luka.test', password: 'stranger-pass' } })).status, 401);
  // The email's owner signs up later, with their own ticket.
  const mine = (await make('a@luka.test', 'owner-pass-1', { username: 'omar' })).data;
  assert.equal((await s.call('POST', '/api/app/code/verify', { body: { email: 'a@luka.test', code: '999999', ticket: mine.ticket } })).status, 401);
  const done = await s.call('POST', '/api/app/code/verify', { body: { email: 'a@luka.test', code: '123456', ticket: mine.ticket } });
  assert.equal(done.status, 200); assert.ok(done.data.token); assert.equal(done.data.listener.username, 'omar');
  assert.equal((await s.call('POST', '/api/app/login', { body: { email: 'a@luka.test', password: 'owner-pass-1' } })).status, 200);
  assert.equal((await s.call('POST', '/api/app/login', { body: { email: 'a@luka.test', password: 'stranger-pass' } })).status, 401);
  assert.equal(s.db.rows('app_signups').length, 0); assert.equal(s.db.rows('app_system_notes').filter((n) => n.kind === 'welcome').length, 1);
});

run('a code is always a code: a new or half-made email is made ready before it is asked for, never sent the link', async (s) => {
  const known = new Map([['old@luka.test', { id: 'u-old', ready: true }], ['half@luka.test', { id: 'u-half', ready: false }]]); const said = []; let down = false;
  s.db.rpcs.set('app_auth_person', ({ p_email }) => known.get(p_email) || null);
  const before = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const at = String(url).split('/auth/v1')[1]; if (!at) return before(url, init);
    const body = JSON.parse(init.body); said.push([init.method, at, body.email || '', body.create_user]);
    if (at.startsWith('/admin/users')) { if (down) return new Response('{}', { status: 500 }); known.set(body.email || 'half@luka.test', { id: 'x', ready: body.email_confirm }); return new Response('{}'); }
    assert.equal(known.get(body.email)?.ready, true, 'asked for only once it is ready'); return new Response('{}');
  };
  const ask = async (email) => { said.length = 0; const r = await s.call('POST', '/api/app/code', { body: { email }, headers: from('203.0.113.9') }); return [r.status, said.map((x) => x[0] + ' ' + x[1])]; };
  assert.deepEqual(await ask('new@luka.test'), [200, ['POST /admin/users', 'POST /otp']]); assert.equal(said.at(-1)[3], false);
  assert.deepEqual(await ask('half@luka.test'), [200, ['PUT /admin/users/u-half', 'POST /otp']]); assert.deepEqual(await ask('old@luka.test'), [200, ['POST /otp']]);
  said.length = 0; const up = await s.call('POST', '/api/app/signup', { body: { email: 'sign@luka.test', password: 'owner-pass-1', name: 'S' }, headers: from('203.0.113.9') }); assert.equal(up.data.needCode, true); assert.deepEqual(said.map((x) => x[1]), ['/admin/users', '/otp']);
  down = true; const no = await ask('later@luka.test'); assert.equal(no[0], 502); assert.ok(!no[1].includes('POST /otp'), 'no link either');
});

run('no new account over a VPN; one that exists opens from anywhere', async (s) => {
  const vpn = { asn: 9009, asOrganization: 'M247 Europe SRL', country: 'NL' }; const home = { asn: 25019, asOrganization: 'Saudi Telecom Company JSC', country: 'SA' };
  const make = (cf, email = 'v@luka.test') => s.call('POST', '/api/app/signup', { cf, body: { email, password: 'owner-pass-1', name: 'V' } });
  for (const cf of [vpn, { country: 'T1' }, { asn: 13335 }, { asn: 1, asOrganization: 'Some VPN Ltd' }]) { const no = await make(cf); assert.equal(no.status, 403); assert.match(no.data.error, /VPN/); }
  const asked = await make(home); assert.equal(asked.data.needCode, true);
  const prove = (cf, email = 'v@luka.test') => s.call('POST', '/api/app/code/verify', { cf, body: { email, code: '123456', ticket: asked.data.ticket } });
  assert.equal((await prove(vpn)).status, 403, 'turned on between the two steps'); assert.equal(s.db.rows('app_listeners').length, 0);
  assert.equal((await prove(home)).status, 200); assert.equal((await prove(vpn)).status, 200, 'signing in');
  assert.equal((await make(undefined, 'w@luka.test')).data.needCode, true, 'a network nobody knows');
});

run('a forgotten password: set again right after a code; the other phones are signed out', async (s) => {
  const old = await s.person(1, { email: 'b@luka.test', password_hash: 'pbkdf2$1$c2FsdA==$aGFzaA==' });
  assert.equal((await s.call('POST', '/api/app/me/password', { token: old, body: { password: 'new-pass-123' } })).status, 403, 'needs the current one');
  const token = (await s.call('POST', '/api/app/code/verify', { body: { email: 'b@luka.test', code: '123456' } })).data.token;
  assert.equal((await s.call('POST', '/api/app/me/password', { token, body: { password: 'new-pass-123' } })).status, 200);
  assert.equal((await s.call('GET', '/api/app/me', { token: old })).status, 401); assert.equal((await s.call('GET', '/api/app/me', { token })).status, 200);
  assert.equal((await s.call('POST', '/api/app/login', { body: { email: 'b@luka.test', password: 'new-pass-123' } })).status, 200);
});

run('devices: this one is marked; one or all the others go, never this one', async (s) => {
  const here = await s.person(1, { email: 'c@luka.test' });
  const open = async () => (await s.call('POST', '/api/app/code/verify', { body: { email: 'c@luka.test', code: '123456' }, headers: { 'user-agent': 'LuKaMusic/1 CFNetwork/1 Darwin/25' } })).data.token;
  const two = await open(); const three = await open();
  const list = (await s.call('GET', '/api/app/w/history/account', { token: here })).data.sessions;
  assert.equal(list.length, 3); assert.equal(list.filter((x) => x.current).length, 1); assert.ok(list.some((x) => x.phone === 'iPhone'));
  const other = (await s.call('GET', '/api/app/w/history/account', { token: two })).data.sessions.find((x) => x.current).id;
  await s.call('DELETE', '/api/app/w/history/account/' + other, { token: here });
  assert.equal((await s.call('GET', '/api/app/me', { token: two })).status, 401); assert.equal((await s.call('GET', '/api/app/me', { token: three })).status, 200);
  await s.call('DELETE', '/api/app/w/history/account', { token: here });
  assert.equal((await s.call('GET', '/api/app/me', { token: three })).status, 401); assert.equal((await s.call('GET', '/api/app/me', { token: here })).status, 200);
});

run('codes: only so many are sent to one email', async (s) => {
  let last; for (let i = 0; i < 6; i++) last = await s.call('POST', '/api/app/code', { body: { email: 'd@luka.test' }, headers: from('203.0.113.' + i) });
  assert.equal(last.status, 429);
});
