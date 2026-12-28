// Signing in with Google, Telegram or Discord: the right person gets in, and nobody gets in as somebody else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const rsa = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pair = await rsa(); const other = await rsa();
const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };
const sign = async (claims, key = pair.privateKey) => { const text = b64({ alg: 'RS256', kid: 'k1' }) + '.' + b64(claims); return text + '.' + Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, Buffer.from(text))).toString('base64url'); };
const KEYS = { APP_GOOGLE_CLIENT_ID: 'gid', APP_GOOGLE_CLIENT_SECRET: 'shh', TELEGRAM_CLIENT_ID: '4242', TELEGRAM_CLIENT_SECRET: 'shh', DISCORD_CLIENT_ID: 'did', DISCORD_CLIENT_SECRET: 'shh' };
const AUTH = { google: 'https://accounts.google.com/o/oauth2/v2/auth', telegram: 'https://oauth.telegram.org/auth', discord: 'https://discord.com/oauth2/authorize' };
const ALL = ['google', 'telegram', 'discord']; const MAILED = ['google', 'discord'];
const BORN = { year: 1999, month: 4 };
/** `ways`: the same thing tried with each. `far`: what the other side says about the person. */
const run = (name, ways, fn) => { for (const way of ways) test(way + ': ' + name, async () => {
  const s = setup(); const real = globalThis.fetch; const far = { claims: {}, key: undefined, sent: null, mails: [] };
  Object.assign(s.env, KEYS);
  const told = { google: () => ({ sub: 'g1', name: 'Sara', email: 'sara@x.com', email_verified: true, picture: 'https://lh3.googleusercontent.com/a/p=s96-c' }), telegram: () => ({ sub: 't1', name: 'Sara', preferred_username: 'saraa' }), discord: () => ({ id: '77', global_name: 'Sara', username: 'saraa', email: 'sara@x.com', verified: true, avatar: 'abc' }) };
  globalThis.fetch = async (u, init) => {
    const at = String(u);
    if (/jwks\.json$|oauth2\/v3\/certs$/.test(at)) return Response.json({ keys: [jwk] });
    if (['https://oauth.telegram.org/token', 'https://oauth2.googleapis.com/token', 'https://discord.com/api/oauth2/token'].includes(at)) {
      far.sent = { form: new URLSearchParams(init.body), auth: init.headers.authorization };
      return Response.json({ access_token: 'at', ...(way === 'discord' ? {} : { id_token: await sign({ iss: way === 'google' ? 'https://accounts.google.com' : 'https://oauth.telegram.org', aud: way === 'google' ? 'gid' : '4242', exp: Date.now() / 1000 + 300, nonce: far.nonce, ...told[way](), ...far.claims }, far.key) }) });
    }
    if (at === 'https://discord.com/api/v10/users/@me') { assert.equal(init.headers.authorization, 'Bearer at'); return Response.json({ ...told.discord(), ...far.claims }); }
    if (/googleusercontent|cdn\.discordapp/.test(at)) { far.picture = at; return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } }); }
    if (/\/auth\/v1\/(otp|recover)/.test(at)) { far.mails.push([at.match(/v1\/(\w+)/)[1], JSON.parse(init.body).email]); return new Response('{}'); }
    if (/\/auth\/v1\/verify/.test(at)) return new Response('{}', { status: JSON.parse(init.body).token === '123456' ? 200 : 403 });
    if (/\/auth\/v1\/admin/.test(at)) return new Response('{"id":"u"}');
    return real(u, init);
  };
  s.db.rpcs.set('app_auth_person', () => ({ id: 'u', ready: true }));
  const read = (r) => { const m = String(r.data).match(/luka:\/\/signed\?(pass|no)=([\w-]+)/) || []; return { ...r, [m[1] || 'x']: m[2] }; };
  s.begun = (r) => { const to = new URL(r.data.url); far.nonce = to.searchParams.get('nonce') || undefined; return { ticket: r.data.ticket, to, state: to.searchParams.get('state') }; };
  s.start = async (body = {}) => s.begun(await s.call('POST', '/api/app/ways/' + way, { body }));
  s.back = async (query, w = way) => read(await s.call('GET', `/api/app/${w}/back?` + new URLSearchParams(query)));
  s.finish = (ticket, pass, extra = {}) => s.call('POST', '/api/app/ways/finish', { body: { ticket, pass }, ...extra });
  s.come = async (extra) => { const a = await s.start(); const { pass } = await s.back({ state: a.state, code: 'c' }); return { ticket: a.ticket, ...(await s.finish(a.ticket, pass, extra)) }; };
  s.complete = (ticket, body = {}, extra = {}) => s.call('POST', '/api/app/ways/complete', { body: { ticket, name: 'Sara', username: 'saraa', ...BORN, ...body }, ...extra });
  s.join = async (body, extra) => s.complete((await s.come(extra)).ticket, body, extra);
  s.links = () => s.db.rows('app_sign_ins').map((r) => [r.way, r.sub, Number(r.listener_id)]);
  try { await fn(s, far, way); } finally { globalThis.fetch = real; s.done(); }
}); };
const wait = () => new Promise((r) => setTimeout(r, 20));
/** Somebody here already, with an email: their token. */
const here = async (s, id = 1, more = {}, two = false) => { const t = await s.person(id, { email: 'sara@x.com', password_hash: 'code$', ...more }); if (two) s.db.rows('app_wave_settings').push({ account_id: id, two_step: true }); return t; };

run('somebody new: the username and birthday are asked, then it’s made; next time it’s the same one', ALL, async (s, far, way) => {
  const a = await s.start({ lang: 'ar' }); const q = a.to.searchParams;
  assert.equal(a.to.origin + a.to.pathname, AUTH[way]); assert.equal(q.get('redirect_uri'), `https://app.lukahere.com/api/app/${way}/back`); assert.equal(q.get('scope'), { google: 'openid email profile', telegram: 'openid profile', discord: 'identify email' }[way]); assert.ok(!a.to.href.includes('shh')); assert.equal(q.get('code_challenge_method'), 'S256');
  const { pass } = await s.back({ state: a.state, code: 'c' }); assert.ok(pass);
  if (way === 'telegram') assert.equal(far.sent.auth, 'Basic ' + btoa('4242:shh')); else assert.equal(far.sent.form.get('client_secret'), 'shh');
  assert.equal(Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(far.sent.form.get('code_verifier')))).toString('base64url'), q.get('code_challenge'));
  const more = (await s.finish(a.ticket, pass)).data; assert.equal(more.needMore, true); assert.equal(more.name, 'Sara'); assert.ok(more.username); assert.equal(more.token, undefined); assert.equal(s.db.rows('app_listeners').length, 0, 'nothing made yet');
  assert.equal((await s.finish(a.ticket, pass)).status, 410, 'once only');
  assert.equal((await s.complete(a.ticket, { year: 0 })).status, 400); assert.equal((await s.complete(a.ticket, { username: '!!' })).status, 400); assert.equal((await s.complete(a.ticket, { name: ' ' })).status, 400);
  const one = (await s.complete(a.ticket, { name: 'Sara B' })).data; assert.ok(one.token); assert.deepEqual([one.listener.name, one.listener.username, one.listener.email, one.listener.born], ['Sara B', 'saraa', way === 'telegram' ? '' : 'sara@x.com', true]);
  assert.equal((await s.complete(a.ticket)).status, 410); assert.equal((await s.call('GET', '/api/app/me', { token: one.token })).status, 200);
  const two = (await s.come()).data; assert.equal(two.listener.id, one.listener.id); assert.equal(s.db.rows('app_listeners').length, 1); assert.equal(s.links().length, 1);
});
run('an account with that email already: in, connected, told, and no second one', MAILED, async (s, far, way) => {
  s.db.rows('settings').push({ key: 'link_mail', value: 'on' }); await here(s, 7, { email: 'sara@x.com' }); const r = (await s.come()).data; await wait();
  assert.equal(Number(r.listener.id), 7); assert.ok(r.token); assert.equal(s.db.rows('app_listeners').length, 1); assert.equal(s.links().length, 1);
  assert.deepEqual(far.mails, [['recover', 'sara@x.com']]); assert.ok(s.db.rows('app_system_notes').some((n) => n.kind === 'wayOn')); assert.ok(s.db.rows('app_security_log').some((n) => n.kind === 'way-on'));
  far.claims = way === 'google' ? { email: 'new@x.com' } : { email: 'new@x.com', username: 'z' }; assert.equal(Number((await s.come()).data.listener.id), 7, 'known by the number, whatever the email is now');
});
run('the email letter waits until its words are ready', ['google'], async (s, far) => { await here(s, 7); assert.ok((await s.come()).data.token); await wait(); assert.deepEqual(far.mails, []); });
run('an email nobody vouches for: a code first, the same answer whether it’s here or not', MAILED, async (s, far, way) => {
  far.claims = way === 'google' ? { email_verified: false } : { verified: false }; await here(s, 7);
  const a = await s.come(); assert.equal(a.data.needEmail, true); assert.equal(a.data.token, undefined); assert.deepEqual(s.links(), []); assert.deepEqual(far.mails, [['otp', 'sara@x.com']]);
  const confirm = (ticket, code) => s.call('POST', '/api/app/ways/confirm', { body: { ticket, code } });
  assert.equal((await s.complete(a.ticket)).status, 410, 'not past the code'); assert.equal((await confirm(a.ticket, '999999')).status, 401); assert.deepEqual(s.links(), []);
  const inside = await confirm(a.ticket, '123456'); assert.equal(Number(inside.data.listener.id), 7); assert.equal(s.links().length, 1);
  Object.assign(far.claims, { sub: 'g2', id: '78', email: 'no@x.com' }); const b = await s.come(); assert.deepEqual(Object.keys(b.data).sort(), Object.keys(a.data).sort());
  assert.equal((await confirm(b.ticket, '123456')).data.needMore, true); assert.equal((await s.complete(b.ticket)).data.listener.email, 'no@x.com');
});
run('leaving halfway, twice, late, made up, or through the wrong door', ALL, async (s, far, way) => {
  const a = await s.start(); assert.ok((await s.back({ state: a.state, code: 'c' })).pass); assert.equal((await s.back({ state: a.state, code: 'c' })).no, 'late');
  assert.equal((await s.back({ state: 'x', code: 'c' })).no, 'late'); assert.equal((await s.back({})).no, 'late');
  const b = await s.start(); assert.equal((await s.back({ state: b.state, error: 'access_denied' })).no, 'left');
  const c = await s.start(); assert.equal((await s.back({ state: c.state, code: 'c' }, ALL.find((x) => x !== way))).no, 'late'); for (const r of s.db.rows('app_sign_in_tries')) r.expires_at = new Date(Date.now() - 1000).toISOString(); assert.equal((await s.back({ state: c.state, code: 'c' })).no, 'late');
  const d = await s.come(); assert.equal(d.data.needMore, true); assert.equal(s.db.rows('app_listeners').length, 0, 'left at the username: nothing made'); assert.equal((await s.come()).data.needMore, true);
});
run('a pass without the phone’s own ticket opens nothing', ALL, async (s) => {
  const mine = await s.start(); const theirs = await s.start(); assert.equal((await s.complete(mine.ticket)).status, 410); const { pass } = await s.back({ state: mine.state, code: 'c' });
  assert.equal((await s.complete(mine.ticket)).status, 410, 'the pass first');
  for (const [t, p] of [[theirs.ticket, pass], [mine.ticket, ''], [mine.ticket, 'guess']]) assert.equal((await s.finish(t, p)).status, 410);
  assert.equal(s.db.rows('app_listeners').length, 0);
});
run('a token that isn’t theirs, not for us, old, or for another try', ['google', 'telegram'], async (s, far, way) => {
  for (const [claims, key] of [[{}, other.privateKey], [{ aud: '1' }], [{ iss: 'https://evil.test' }], [{ exp: 5 }], [{ nonce: 'z' }], [{ sub: '' }], ...(way === 'google' ? [[{ nonce: undefined }]] : [])]) {
    Object.assign(far, { claims, key }); const a = await s.start(); const r = await s.back({ state: a.state, code: 'c' }); assert.equal(r.no, 'failed', JSON.stringify(claims)); assert.equal(r.pass, undefined);
  }
});
run('over a VPN: no new account, and an old one still opens', ALL, async (s) => {
  const vpn = { cf: { country: 'T1' } }; assert.equal((await s.come(vpn)).status, 403); const a = await s.come(); assert.equal((await s.complete(a.ticket, {}, vpn)).status, 403); assert.equal(s.db.rows('app_listeners').length, 0);
  assert.ok((await s.complete(a.ticket)).data.token); assert.equal((await s.come(vpn)).status, 200);
});
run('banned, or under 13: shut, and coming again doesn’t open it', ALL, async (s) => {
  const now = new Date().getFullYear(); assert.deepEqual((await s.join({ year: now - 8 })).data, { locked: true }); assert.equal(s.db.rows('app_sessions').length, 0); assert.equal((await s.come()).status, 403);
  s.db.rows('app_listeners')[0].locked = 'ban'; const r = await s.come(); assert.equal(r.status, 403); assert.equal(r.data.token, undefined);
});
run('banned, with that email and never connected', MAILED, async (s) => { await here(s, 7, { locked: 'ban' }); const r = await s.come(); assert.equal(r.status, 403); assert.deepEqual(s.links(), []); });
run('a teenager starts private', ['google'], async (s) => { const r = await s.join({ year: new Date().getFullYear() - 15 }); const row = s.db.rows('app_wave_settings').find((x) => Number(x.account_id) === Number(r.data.listener.id)); assert.equal(row.private, true); assert.equal(row.messages, 'followers'); });
run('2-step on: an email alone never opens it; once connected, the code is still asked', MAILED, async (s, far, way) => {
  await here(s, 7, {}, true); const r = await s.come(); assert.equal(r.status, 403); assert.equal(r.data.token, undefined); assert.deepEqual(s.links(), []);
  s.db.rows('app_sign_ins').push({ way, sub: way === 'google' ? 'g1' : '77', listener_id: 7 });
  const again = (await s.come()).data; assert.equal(again.token, undefined); assert.equal(again.needCode, true);
  const inside = await s.call('POST', '/api/app/code/verify', { body: { email: again.login, code: '123456', ticket: again.ticket } }); assert.equal(Number(inside.data.listener.id), 7);
});
run('Settings: connected with proof and only by the same account; disconnected, but never the last way in', ALL, async (s, far, way) => {
  const t = await here(s, 7, { email: 'me@x.com' }); const at = '/api/app/me/ways/' + way; const post = (p, body, token = t) => s.call('POST', p, { token, body });
  assert.equal((await post(at, {})).status, 403); assert.equal((await post(at, { code: '999999' })).status, 403);
  const a = s.begun(await post(at, { code: '123456' })); const { pass } = await s.back({ state: a.state, code: 'c' });
  assert.deepEqual((await s.finish(a.ticket, pass, { token: t })).data, { connected: way }); assert.deepEqual((await s.call('GET', '/api/app/me/security', { token: t })).data.ways, [way]);
  assert.equal((await post(at, { code: '123456' })).status, 409, 'already'); assert.equal(Number((await s.come()).data.listener.id), 7);
  // The same one can't be connected to a second account, and a try begun in one isn't finished by another.
  const u = await s.person(8, { email: 'u@x.com', password_hash: 'code$' }); const b = s.begun(await post(at, { code: '123456' }, u)); const bp = (await s.back({ state: b.state, code: 'c' })).pass; assert.equal((await s.finish(b.ticket, bp, { token: u })).status, 409);
  Object.assign(far.claims, { sub: 'zz', id: '99' }); const c = s.begun(await post(at, { code: '123456' }, u)); const cp = (await s.back({ state: c.state, code: 'c' })).pass; assert.equal((await s.finish(c.ticket, cp, { token: t })).status, 403); assert.equal((await s.finish(c.ticket, cp)).status, 410); assert.equal(s.links().length, 1);
  assert.equal((await post(at + '/off', {})).status, 403); assert.deepEqual((await post(at + '/off', { code: '123456' })).data.ways, []); assert.deepEqual(s.links(), []);
});
run('no email: proof is coming in just now; it can’t be disconnected until there’s another way', ['telegram', 'discord'], async (s, far, way) => {
  far.claims = { email: null }; const { token, listener } = (await s.join()).data; const post = (p, body) => s.call('POST', p, { token, body }); assert.equal(listener.email, '');
  assert.equal((await post(`/api/app/me/ways/${way}/off`, {})).status, 409); assert.equal(s.links().length, 1);
  assert.equal((await post('/api/app/me/prove-code', {})).status, 409); const no = await s.call('POST', '/api/app/code', { body: { email: listener.username } }); assert.equal(no.status, 400); assert.match(no.data.error, new RegExp(way, 'i'));
  assert.equal((await post('/api/app/me/password', { password: 'long-enough-77' })).status, 200); assert.equal((await post('/api/app/me/two-step', { on: true })).status, 409);
  const { ticket } = (await post('/api/app/me/email', { email: 'sara@luka.test' })).data; assert.equal((await post('/api/app/me/email/confirm', { ticket, code: '123456' })).data.email, 'sara@luka.test');
  assert.equal((await post('/api/app/me/two-step', { on: true, code: '123456' })).status, 200); assert.equal((await s.come()).data.needCode, true);
  assert.equal((await post(`/api/app/me/ways/${way}/off`, { code: '123456' })).status, 200);
});
run('no email, in for days: going there and back is the proof, with nobody signed out', ['telegram', 'discord'], async (s, far, way) => {
  far.claims = { email: null }; const { token, listener } = (await s.join()).data; const post = (p, body, t = token) => s.call('POST', p, { token: t, body }); const at = `/api/app/me/ways/${way}/prove`;
  const again = async () => (await s.call('GET', '/api/app/me/security', { token })).data.again; const email = () => post('/api/app/me/password', { password: 'long-enough-77' }); const mine = s.db.rows('app_sessions')[0];
  assert.deepEqual(await again(), []); mine.created_at = new Date(Date.now() - 3 * 864e5).toISOString(); assert.equal((await email()).status, 403); assert.deepEqual(await again(), [way]);
  // Somebody else's there isn't it, and isn't connected by trying; a try isn't finished from another account.
  Object.assign(far.claims, { sub: 'zz', id: '99' }); const a = s.begun(await post(at, {})); const no = await s.finish(a.ticket, (await s.back({ state: a.state, code: 'c' })).pass, { token }); assert.equal(no.status, 403); assert.equal(s.links().length, 1); assert.equal((await email()).status, 403);
  delete far.claims.sub; delete far.claims.id; const u = await s.person(80, { email: 'u@x.com' }); const b = s.begun(await post(at, {})); assert.equal((await s.finish(b.ticket, (await s.back({ state: b.state, code: 'c' })).pass, { token: u })).status, 403); assert.equal((await email()).status, 403);
  assert.equal((await post(at, {}, u)).status, 404, 'an account with an email proves it with a code');
  const c = s.begun(await post(at, {})); assert.deepEqual((await s.finish(c.ticket, (await s.back({ state: c.state, code: 'c' })).pass, { token })).data, { proved: way }); assert.deepEqual(await again(), []); assert.deepEqual(s.links(), [[way, way === 'telegram' ? 't1' : '77', Number(listener.id)]]);
  assert.equal((await email()).status, 200); assert.equal((await s.call('GET', '/api/app/me', { token })).status, 200, 'still in');
});
run('no email, in for days: the first one needs only the code sent to it', ['telegram', 'discord'], async (s, far, way) => {
  far.claims = { email: null }; const { token } = (await s.join()).data; const post = (p, body) => s.call('POST', p, { token, body }); s.db.rows('app_sessions')[0].created_at = new Date(Date.now() - 3 * 864e5).toISOString();
  const { ticket } = (await post('/api/app/me/email', { email: 'sara@luka.test' })).data; assert.ok(ticket); assert.ok(far.mails.some(([, to]) => to === 'sara@luka.test'));
  assert.notEqual((await post('/api/app/me/email/confirm', { ticket, code: '999999' })).status, 200); assert.equal((await post('/api/app/me/email/confirm', { ticket, code: '123456' })).data.email, 'sara@luka.test');
  assert.equal((await post('/api/app/me/email', { email: 'other@luka.test' })).status, 403, 'changing it asks the old one'); assert.equal((await post('/api/app/me/ways/' + way + '/off', {})).status, 403);
});
run('no email but a password: the password is still asked', ['telegram'], async (s, far) => {
  far.claims = { email: null }; const { token } = (await s.join()).data; const post = (p, body) => s.call('POST', p, { token, body }); assert.equal((await post('/api/app/me/password', { password: 'long-enough-77' })).status, 200); s.db.rows('app_sessions').forEach((x) => { x.created_at = new Date(Date.now() - 3 * 864e5).toISOString(); });
  assert.equal((await post('/api/app/me/email', { email: 'sara@luka.test' })).status, 403); assert.equal((await post('/api/app/me/email', { email: 'sara@luka.test', password: 'long-enough-77' })).status, 200);
});
run('no email: the proof lasts half an hour', ['telegram'], async (s, far, way) => {
  far.claims = { email: null }; const { token } = (await s.join()).data; const mine = s.db.rows('app_sessions')[0]; mine.created_at = new Date(Date.now() - 3 * 864e5).toISOString(); mine.proved_at = new Date(Date.now() - 31 * 60e3).toISOString();
  assert.equal((await s.call('POST', '/api/app/me/password', { token, body: { password: 'long-enough-77' } })).status, 403);
});
run('disconnected: that one no longer opens the account, email or not', ['telegram', 'discord'], async (s, far, way) => {
  far.claims = { email: null }; const { token, listener } = (await s.join()).data; const post = (p, body) => s.call('POST', p, { token, body });
  assert.equal((await post('/api/app/me/password', { password: 'long-enough-77' })).status, 200); assert.deepEqual((await post(`/api/app/me/ways/${way}/off`, {})).data.ways, []);
  const again = (await s.come()).data; assert.equal(again.token, undefined); assert.equal(again.needMore, true);
  assert.equal(Number((await s.call('POST', '/api/app/login', { body: { email: listener.username, password: 'long-enough-77' } })).data.listener.id), Number(listener.id));
});
run('deleting an account with no email: only soon after coming in', ['telegram'], async (s) => {
  const { token } = (await s.join()).data; for (const x of s.db.rows('app_sessions')) x.created_at = new Date(Date.now() - 3600e3).toISOString();
  assert.equal((await s.call('DELETE', '/api/app/account', { token, body: {} })).status, 403);
  const now = (await s.come()).data.token; assert.equal((await s.call('DELETE', '/api/app/account', { token: now, body: {} })).status, 200);
});
run('without its keys it’s neither shown nor opened', ALL, async (s, far, way) => {
  assert.deepEqual((await s.call('GET', '/api/app/config')).data.ways, ALL); delete s.env[Object.keys(KEYS).find((k) => k.toLowerCase().includes(way))];
  assert.deepEqual((await s.call('GET', '/api/app/config')).data.ways, ALL.filter((x) => x !== way)); assert.equal((await s.call('POST', '/api/app/ways/' + way, { body: {} })).status, 503);
  s.env.GOOGLE_CLIENT_ID = 'youtube'; if (way === 'google') assert.equal((await s.call('POST', '/api/app/ways/google', { body: {} })).status, 503, 'never the YouTube one');
});
run('in the browser it goes back to the page', ALL, async (s) => { const a = await s.start({ web: true }); assert.equal((await s.back({ state: a.state, code: 'c' })).pass, undefined); });
test('what’s said about them has its Arabic', async () => {
  const { readFileSync } = await import('node:fs'); const at = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8'); const words = at('app/src/lib/serverWords.ts');
  const said = [...(at('src/worker/outside.js') + at('src/worker/app-api.js')).matchAll(/`((?:This account|This \$\{said)[^`]*)`/g)].map((m) => m[1].replace(/\$\{(?:said|nameOfWay\([^}]*\))\}/, 'WAY')).filter((x) => x.includes('WAY'));
  assert.ok(said.length >= 4); for (const x of said) assert.ok(words.includes("'" + x + "'"), x);
});
