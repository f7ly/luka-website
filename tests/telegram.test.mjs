// Signing in with Telegram: the right person gets in, and nobody gets in as somebody else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };
const sign = async (claims, key = pair.privateKey) => { const text = b64({ alg: 'RS256', kid: 'k1' }) + '.' + b64(claims); return text + '.' + Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, Buffer.from(text))).toString('base64url'); };
const run = (name, fn) => test(name, async () => {
  const s = setup(); const real = globalThis.fetch; const tg = { claims: {}, key: undefined, sent: null };
  Object.assign(s.env, { TELEGRAM_CLIENT_ID: '4242', TELEGRAM_CLIENT_SECRET: 'shh' });
  globalThis.fetch = async (u, init) => {
    const at = String(u);
    if (at === 'https://oauth.telegram.org/.well-known/jwks.json') return Response.json({ keys: [jwk] });
    if (at === 'https://oauth.telegram.org/token') { tg.sent = { form: new URLSearchParams(init.body), auth: init.headers.authorization }; return Response.json({ id_token: await sign({ iss: 'https://oauth.telegram.org', aud: '4242', exp: Date.now() / 1000 + 300, sub: 'tg-1', name: 'Sara', preferred_username: 'saraa', nonce: tg.nonce, ...tg.claims }, tg.key) }); }
    if (/\/auth\/v1\/otp/.test(at)) return new Response('{}');
    if (/\/auth\/v1\/verify/.test(at)) return new Response('{}', { status: JSON.parse(init.body).token === '123456' ? 200 : 403 });
    return real(u, init);
  };
  s.db.rpcs.set('app_auth_person', () => ({ id: 'u', ready: true }));
  s.start = async (body = {}) => { const r = await s.call('POST', '/api/app/telegram/start', { body }); const to = new URL(r.data.url); tg.nonce = to.searchParams.get('nonce'); return { ticket: r.data.ticket, to, state: to.searchParams.get('state') }; };
  s.back = async (query) => { const r = await s.call('GET', '/api/app/telegram/back?' + new URLSearchParams(query)); return { ...r, pass: String(r.data).match(/luka:\/\/telegram\?pass=([\w-]+)/)?.[1], no: String(r.data).match(/luka:\/\/telegram\?no=(\w+)/)?.[1] }; };
  s.finish = (ticket, pass, extra = {}) => s.call('POST', '/api/app/telegram/finish', { body: { ticket, pass }, ...extra });
  s.enter = async (extra) => { const a = await s.start(); const { pass } = await s.back({ state: a.state, code: 'c' }); return s.finish(a.ticket, pass, extra); };
  try { await fn(s, tg); } finally { globalThis.fetch = real; s.done(); }
});

run('the first time opens an account, the next time it is the same one', async (s, tg) => {
  const a = await s.start({ lang: 'ar' });
  assert.equal(a.to.origin + a.to.pathname, 'https://oauth.telegram.org/auth'); assert.equal(a.to.searchParams.get('redirect_uri'), 'https://app.lukahere.com/api/app/telegram/back'); assert.ok(!a.to.href.includes('shh'));
  const { pass } = await s.back({ state: a.state, code: 'c' }); assert.ok(pass);
  assert.equal(tg.sent.auth, 'Basic ' + btoa('4242:shh'));
  const sum = Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(tg.sent.form.get('code_verifier')))).toString('base64url'); assert.equal(sum, a.to.searchParams.get('code_challenge'));
  const one = await s.finish(a.ticket, pass); assert.equal(one.status, 200); assert.ok(one.data.token);
  assert.deepEqual([one.data.listener.name, one.data.listener.username, one.data.listener.email], ['Sara', 'saraa', '']);
  assert.equal((await s.call('GET', '/api/app/me', { token: one.data.token })).data.listener.email, '');
  assert.equal((await s.finish(a.ticket, pass)).status, 410, 'once only');
  const two = await s.enter(); assert.equal(two.data.listener.id, one.data.listener.id); assert.equal(s.db.rows('app_listeners').length, 1);
});
run('a pass without the phone’s own ticket opens nothing', async (s) => {
  const mine = await s.start(); const theirs = await s.start(); const { pass } = await s.back({ state: mine.state, code: 'c' });
  assert.equal((await s.finish(theirs.ticket, pass)).status, 410); assert.equal((await s.finish(mine.ticket, '')).status, 410); assert.equal((await s.finish(mine.ticket, 'guess')).status, 410);
  assert.equal(s.db.rows('app_listeners').length, 0);
});
run('coming back twice, late, made up, or saying no', async (s) => {
  const a = await s.start(); assert.ok((await s.back({ state: a.state, code: 'c' })).pass); assert.equal((await s.back({ state: a.state, code: 'c' })).no, 'late');
  assert.equal((await s.back({ state: 'x', code: 'c' })).no, 'late'); assert.equal((await s.back({})).no, 'late');
  const b = await s.start(); assert.equal((await s.back({ state: b.state, error: 'access_denied' })).no, 'left');
  const c = await s.start(); for (const r of s.db.rows('app_telegram_tries')) r.expires_at = new Date(Date.now() - 1000).toISOString(); assert.equal((await s.back({ state: c.state, code: 'c' })).no, 'late');
});
run('a token that is not from Telegram, not for us, old, or for another try', async (s, tg) => {
  for (const [claims, key] of [[{}, other.privateKey], [{ aud: '1' }], [{ iss: 'https://evil.test' }], [{ exp: 5 }], [{ nonce: 'z' }], [{ sub: '' }]]) {
    Object.assign(tg, { claims, key }); const a = await s.start(); const r = await s.back({ state: a.state, code: 'c' });
    assert.equal(r.no, 'failed', JSON.stringify(claims)); assert.equal(r.pass, undefined);
  }
});
run('over a VPN: no new account, and an old one still opens', async (s) => {
  assert.equal((await s.enter({ cf: { country: 'T1' } })).status, 403); assert.equal(s.db.rows('app_listeners').length, 0);
  assert.equal((await s.enter()).status, 200); assert.equal((await s.enter({ cf: { country: 'T1' } })).status, 200);
});
run('a banned account stays shut', async (s) => {
  await s.enter(); s.db.rows('app_listeners')[0].locked = 'ban'; const r = await s.enter(); assert.ok(r.status >= 400); assert.equal(r.data?.token, undefined);
});
run('with no email: proof is coming in with Telegram just now; an email can be added, then 2-step asks for its code', async (s) => {
  const { token, listener } = (await s.enter()).data; const post = (p, body) => s.call('POST', p, { token, body });
  assert.equal((await s.call('GET', '/api/app/me/security', { token })).data.email, '');
  assert.equal((await post('/api/app/me/prove-code', {})).status, 409); assert.equal((await s.call('POST', '/api/app/code', { body: { email: listener.username } })).status, 400);
  assert.equal((await post('/api/app/me/password', { password: 'long-enough-77' })).status, 200);
  assert.equal((await post('/api/app/me/two-step', { on: true })).status, 409);
  const { ticket } = (await post('/api/app/me/email', { email: 'sara@luka.test' })).data; assert.equal((await post('/api/app/me/email/confirm', { ticket, code: '123456' })).data.email, 'sara@luka.test');
  assert.equal((await post('/api/app/me/two-step', { on: true, code: '123456' })).status, 200);
  const again = (await s.enter()).data; assert.equal(again.token, undefined); assert.equal(again.needCode, true);
  const inside = await s.call('POST', '/api/app/code/verify', { body: { email: again.login, code: '123456', ticket: again.ticket } }); assert.equal(inside.data.listener.id, listener.id);
});
run('deleting it: only soon after coming in', async (s) => {
  const { token } = (await s.enter()).data; for (const x of s.db.rows('app_sessions')) x.created_at = new Date(Date.now() - 3600e3).toISOString();
  assert.equal((await s.call('DELETE', '/api/app/account', { token, body: {} })).status, 403);
  const now = (await s.enter()).data.token; assert.equal((await s.call('DELETE', '/api/app/account', { token: now, body: {} })).status, 200);
});
run('in the browser it goes back to the page, and without the keys it says so', async (s) => {
  const a = await s.start({ web: true }); assert.ok(!(await s.back({ state: a.state, code: 'c' })).pass);
  delete s.env.TELEGRAM_CLIENT_ID; assert.equal((await s.call('POST', '/api/app/telegram/start', { body: {} })).status, 503);
});
