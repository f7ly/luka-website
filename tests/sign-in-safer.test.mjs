// Ways somebody could have got into an account that isn't theirs, each one shut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const run = (name, fn) => test(name, async () => {
  const s = setup(); const real = globalThis.fetch;
  globalThis.fetch = async (u, init) => (/\/auth\/v1\/otp/.test(String(u)) ? new Response('{}') : /\/auth\/v1\/verify/.test(String(u)) ? new Response('{}', { status: JSON.parse(init.body).token === '123456' ? 200 : 403 }) : real(u, init));
  s.db.rpcs.set('app_auth_person', () => ({ id: 'u', ready: true }));
  try { await fn(s, real); } finally { globalThis.fetch = real; s.done(); }
});
const PASS = 'right-pass-1'; const NEXT = 'thief-pass-1';
const member = async (s, id = 1, email = 'a@luka.test') => { const t = await s.person(id, { email, password_hash: 'code$' }); assert.equal((await s.call('POST', '/api/app/me/password', { token: t, body: { password: PASS, code: '123456' } })).status, 200); return t; };
const login = (s, password, email = 'a@luka.test', ip = '203.0.113.5') => s.call('POST', '/api/app/login', { body: { email, password }, headers: { 'cf-connecting-ip': ip } });

run('a phone left open can’t put a password on an account that has none', async (s) => {
  const t = await s.person(1, { email: 'a@luka.test', password_hash: 'code$' }); const set = (more) => s.call('POST', '/api/app/me/password', { token: t, body: { password: NEXT, ...more } });
  assert.equal((await set({})).status, 403); assert.equal((await set({ code: '999999' })).status, 403); assert.equal((await login(s, NEXT)).status, 401);
  assert.equal((await set({ code: '123456' })).status, 200); assert.equal((await login(s, NEXT)).status, 200);
});
run('just signed in with a code: a first password is set straight away', async (s) => {
  await s.person(1, { email: 'a@luka.test', password_hash: 'code$' });
  const { token } = (await s.call('POST', '/api/app/code/verify', { body: { email: 'a@luka.test', code: '123456' } })).data;
  assert.equal((await s.call('POST', '/api/app/me/password', { token, body: { password: PASS } })).status, 200);
});
run('many guesses sent at the same moment are counted like any others', async (s) => {
  await member(s); let looked = 0; const real = crypto.subtle.deriveBits; crypto.subtle.deriveBits = function (...a) { looked += 1; return real.apply(this, a); };
  try { const all = await Promise.all(Array.from({ length: 40 }, (_, i) => login(s, 'guess-number-' + i))); assert.ok(all.every((r) => [401, 429].includes(r.status))); } finally { delete crypto.subtle.deriveBits; }
  assert.ok(looked <= 8, 'passwords looked at: ' + looked);
});
run('being right leaves no mark, and being kept out doesn’t make the wait longer', async (s) => {
  await member(s); for (let i = 0; i < 12; i++) assert.equal((await login(s, PASS)).status, 200);
  assert.equal(s.db.rows('app_action_marks').filter((m) => m.kind === 'signin-fail').length, 0);
  for (let i = 0; i < 8; i++) assert.equal((await login(s, 'guess-' + i)).status, 401);
  const before = s.db.rows('app_action_marks').length; assert.equal((await login(s, PASS)).status, 429); assert.equal(s.db.rows('app_action_marks').length, before);
});
run('a name nobody has, mistyped by many, doesn’t shut out somebody else’s mistake', async (s) => {
  for (let i = 0; i < 41; i++) assert.equal((await login(s, 'x', 'nobody' + i, '198.51.100.' + i)).status, 401, String(i));
});
run('a new password ends what was half-way in with the old one', async (s) => {
  const t = await member(s); await s.call('POST', '/api/app/me/two-step', { token: t, body: { on: true, code: '123456' } });
  const half = (await login(s, PASS)).data; assert.equal(half.needCode, true);
  assert.equal((await s.call('POST', '/api/app/me/password', { token: t, body: { current: PASS, password: 'brand-new-1' } })).status, 200);
  assert.equal((await s.call('POST', '/api/app/code/verify', { body: { email: 'a@luka.test', code: '123456', ticket: half.ticket } })).status, 401);
});
run('Apple asks for the 2-step code too', async (s) => {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' }; const enc = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
  const before = globalThis.fetch; globalThis.fetch = async (u, i) => (String(u).includes('appleid.apple.com') ? new Response(JSON.stringify({ keys: [jwk] })) : before(u, i));
  const come = async (claims) => { const b = enc({ alg: 'RS256', kid: 'k1' }) + '.' + enc({ iss: 'https://appleid.apple.com', aud: 'com.lukahere.app', exp: Date.now() / 1000 + 600, sub: 'ap1', email: 'a@luka.test', email_verified: 'true', ...claims });
    return s.call('POST', '/api/app/apple', { body: { identityToken: b + '.' + Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, Buffer.from(b))).toString('base64url') } }); };
  const t = await member(s); assert.ok((await come({})).data.token);
  await s.call('POST', '/api/app/me/two-step', { token: t, body: { on: true, code: '123456' } });
  const r = (await come({})).data; assert.equal(r.token, undefined); assert.equal(r.needCode, true);
  const other = await come({ sub: 'ap2', email_verified: 'false' }); assert.notEqual(Number(other.data.listener?.id), 1, 'an email Apple doesn’t vouch for opens nobody’s account');
});
run('a name that breaks the rules doesn’t open an account', async (s) => {
  s.env.AI = { run: async (_, { questions, state }) => ({ answers: Object.fromEntries(Object.keys(questions).map((k) => [k, { noul: k === 'w_hate' && /awful/.test(state.text) ? 0.99 : 0 }])) }) };
  const make = (name) => s.call('POST', '/api/app/signup', { body: { email: 'n@luka.test', password: PASS, name } });
  assert.equal((await make('awful words')).status, 400); assert.equal(s.db.rows('app_signups').length, 0); assert.equal((await make('Sara')).data.needCode, true);
});
