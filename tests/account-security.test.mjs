// The Security page: changes that matter ask who it is, and nobody is left outside their own account.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const run = (name, fn) => test(name, async () => {
  const s = setup(); const real = globalThis.fetch;
  globalThis.fetch = async (u, init) => (/\/auth\/v1\/otp/.test(String(u)) ? new Response('{}') : /\/auth\/v1\/verify/.test(String(u)) ? new Response('{}', { status: JSON.parse(init.body).token === '123456' ? 200 : 403 }) : real(u, init));
  s.db.rpcs.set('app_auth_person', () => ({ id: 'u', ready: true }));
  try { await fn(s); } finally { globalThis.fetch = real; s.done(); }
});
const PASS = 'right-pass-1';
// An account with a password, made the way the app makes one.
const member = async (s, id = 1, email = 'a@luka.test') => { const t = await s.person(id, { email, password_hash: 'code$' }); assert.equal((await s.call('POST', '/api/app/me/password', { token: t, body: { password: PASS, code: '123456' } })).status, 200); return t; };

run('2-step verification: a password first, then a code to turn it on; off only with proof', async (s) => {
  const bare = await s.person(9, { email: 'z@luka.test', password_hash: 'code$' });
  assert.equal((await s.call('POST', '/api/app/me/two-step', { token: bare, body: { on: true, code: '123456' } })).status, 409);
  const t = await member(s); const two = (body) => s.call('POST', '/api/app/me/two-step', { token: t, body });
  assert.equal((await two({ on: true, password: PASS })).status, 403, 'the email has to be shown to work');
  const on = await two({ on: true, code: '123456' }); assert.equal(on.status, 200); assert.equal(on.data.codes.length, 8); assert.ok(on.data.codes.every((c) => /^\d{12}$/.test(c)));
  await s.call('PATCH', '/api/app/w/settings', { token: t, body: { two_step: false } });
  assert.equal((await s.call('GET', '/api/app/me/security', { token: t })).data.twoStep, true, 'not from the plain settings');
  assert.equal((await two({ on: false })).status, 403); assert.equal((await two({ on: false, password: 'wrong-pass' })).status, 403);
  assert.equal((await two({ on: false, password: PASS })).status, 200);
  const page = (await s.call('GET', '/api/app/me/security', { token: t })).data; assert.equal(page.twoStep, false); assert.equal(page.backupLeft, 0); assert.ok(page.log.some((x) => x.kind === 'two-step-off'));
  assert.ok(!JSON.stringify(s.db.rows('app_backup_codes')).includes(on.data.codes[0]), 'kept as a hash');
});
run('a backup code: once, and only after the password or the email’s code', async (s) => {
  const t = await member(s); const [one, two] = (await s.call('POST', '/api/app/me/two-step', { token: t, body: { on: true, code: '123456' } })).data.codes;
  const check = (body) => s.call('POST', '/api/app/code/verify', { body: { email: 'a@luka.test', ...body } });
  assert.equal((await check({ code: one })).status, 401, 'alone it opens nothing');
  const login = (await s.call('POST', '/api/app/login', { body: { email: 'a@luka.test', password: PASS } })).data; assert.equal(login.needCode, true);
  assert.ok((await check({ code: one, ticket: login.ticket })).data.token);
  const again = (await s.call('POST', '/api/app/login', { body: { email: 'a@luka.test', password: PASS } })).data;
  assert.equal((await check({ code: one, ticket: again.ticket })).status, 401, 'used up');
  // The password forgotten: the email's code, then a backup code; the email alone never does it.
  const half = (await check({ code: '123456', backup: true })).data; assert.equal(half.needBackup, true); assert.equal(half.token, undefined);
  assert.equal((await check({ code: '123456', ticket: half.ticket })).status, 401);
  const inside = (await check({ code: two, ticket: half.ticket })).data.token; assert.ok(inside);
  assert.equal((await s.call('POST', '/api/app/me/password', { token: inside, body: { password: 'brand-new-1' } })).status, 200);
});
run('a new email: proof, a code from the new one, then the other phones go out', async (s) => {
  const t = await member(s); const other = (await s.call('POST', '/api/app/login', { body: { email: 'a@luka.test', password: PASS } })).data.token; await s.person(2, { email: 'taken@luka.test' });
  const ask = (body) => s.call('POST', '/api/app/me/email', { token: t, body });
  assert.equal((await ask({ email: 'new@luka.test' })).status, 403); assert.equal((await ask({ email: 'taken@luka.test', password: PASS })).status, 409);
  const { ticket } = (await ask({ email: 'New@luka.test', password: PASS })).data;
  const confirm = (code, k = ticket) => s.call('POST', '/api/app/me/email/confirm', { token: t, body: { ticket: k, code } });
  assert.equal((await confirm('999999')).status, 403); assert.equal((await confirm('123456', 'made-up')).status, 410);
  assert.equal((await confirm('123456')).data.email, 'new@luka.test');
  assert.equal(s.db.rows('app_listeners').find((x) => x.id === 1).email, 'new@luka.test'); assert.equal((await s.call('GET', '/api/app/me', { token: other })).status, 401); assert.equal((await s.call('GET', '/api/app/me', { token: t })).status, 200);
  assert.ok(s.db.rows('app_system_notes').some((n) => n.kind === 'emailNew'));
});
run('guessing at the proof stops after a few', async (s) => {
  const t = await member(s); let last; for (let i = 0; i < 10; i++) last = await s.call('DELETE', '/api/app/account', { token: t, body: { password: 'guess-' + i } });
  assert.equal(last.status, 429); assert.equal((await s.call('DELETE', '/api/app/account', { token: t, body: { password: PASS } })).status, 429);
});
