// What visitors' browsers are told to refuse, and what the server refuses by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker/index.js';
import { handleAppApi } from '../src/worker/app-api.js';
import { setup } from './helpers.mjs';

const PAGE = '<!doctype html><html lang="en"><head><title>x</title><script>var a=1</script><script type="application/ld+json">{}</script></head><body><noscript></noscript><script src="/js/a.js"></script></body></html>';
const site = (s, extra = {}) => ({ ...s.env, ADMIN_PASSWORD: 'a-long-owner-password', SESSION_SECRET: 'x'.repeat(40), ASSETS: { fetch: async () => new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8', etag: '"1"' } }) }, ...extra });
const ctx = () => { const jobs = []; return { waitUntil: (p) => jobs.push(Promise.resolve(p).catch(() => {})), all: () => Promise.all(jobs) }; };

/** Cloudflare's own store beside the visitor, in memory. */
function withEdge(run) {
  const had = globalThis.caches; const kept = new Map(); const at = (r) => (typeof r === 'string' ? r : r.url);
  globalThis.caches = { default: { match: async (r) => kept.get(at(r))?.clone(), put: async (r, a) => { kept.set(at(r), new Response(await a.arrayBuffer(), { status: a.status, headers: a.headers })); }, delete: async (r) => kept.delete(at(r)) } };
  return Promise.resolve(run(kept)).finally(() => { globalThis.caches = had; });
}

test('an uploaded file is never a page, not from the edge either', () => withEdge(async (kept) => {
  const s = setup(); const real = globalThis.fetch;
  const { fileLink, useFileKey } = await import('../src/worker/closed-files.js'); useFileKey(site(s));
  const kinds = { 'a.jpg': 'text/html', 'b.jpg': 'image/svg+xml', 'c.jpg': 'image/jpeg', 'd.mp4': 'video/mp4' };
  globalThis.fetch = async (u) => new Response('<script>1</script>', { headers: { 'content-type': kinds[String(u).split('/').pop()] } });
  try {
    for (const [name, kind] of Object.entries(kinds)) for (const turn of ['first', 'kept']) {
      const c = ctx(); const answer = await worker.fetch(new Request('https://app.lukahere.com' + fileLink('waves/7/' + name)), site(s), c); await c.all();
      assert.equal(answer.status, 200);
      assert.match(answer.headers.get('content-security-policy') || '', /sandbox/, name + ' ' + turn);
      assert.equal(answer.headers.get('x-content-type-options'), 'nosniff');
      if (/html|svg/.test(kind)) { assert.equal(answer.headers.get('content-disposition'), 'attachment', name + ' ' + turn); assert.equal(answer.headers.get('content-type'), 'application/octet-stream'); }
      else { assert.equal(answer.headers.get('content-type'), kind); assert.equal(answer.headers.get('content-disposition'), null); }
    }
    assert.equal(kept.size, 4);
    // One kept there from before, with nothing on it.
    await caches.default.put(new Request('https://app.lukahere.com/media/waves/7/e.jpg?day'), new Response('<script>', { headers: { 'content-type': 'text/html' } }));
    const old = await worker.fetch(new Request('https://app.lukahere.com' + fileLink('waves/7/e.jpg')), site(s), ctx());
    assert.equal(old.headers.get('content-type'), 'application/octet-stream'); assert.match(old.headers.get('content-security-policy'), /sandbox/);
  } finally { globalThis.fetch = real; s.done(); }
}));

test('every page says which scripts may run and who may frame it', async () => {
  const s = setup();
  try {
    for (const at of ['https://app.lukahere.com/', 'https://app.lukahere.com/wave-settings', 'https://app.lukahere.com/@nobody', 'https://app.lukahere.com/u/99', 'https://lukahere.com/', 'https://lukahere.com/admin', 'https://lukahere.com/track/9']) {
      const answer = await worker.fetch(new Request(at), site(s), ctx()); const text = await answer.text();
      const policy = answer.headers.get('content-security-policy') || '';
      const scripts = policy.split(';').find((x) => x.trim().startsWith('script-src ')) || '';
      assert.ok(scripts, at); assert.ok(!scripts.includes("'unsafe-inline'") && !scripts.includes("'unsafe-eval'"), at);
      // Its own inline scripts go on working.
      for (const m of text.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
        const hash = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(m[1]))).toString('base64');
        assert.ok(scripts.includes(`'sha256-${hash}'`), at);
      }
      assert.match(policy, /object-src 'none'/); assert.match(policy, /base-uri 'self'/); assert.match(policy, /frame-ancestors 'self'/);
      assert.equal(answer.headers.get('x-content-type-options'), 'nosniff', at);
      assert.ok(answer.headers.get('strict-transport-security'), at); assert.ok(answer.headers.get('referrer-policy'), at);
    }
    // LuKa Studio shows the app inside it; the app itself may use the camera and the microphone.
    const app = await worker.fetch(new Request('https://app.lukahere.com/'), site(s), ctx());
    assert.match(app.headers.get('content-security-policy'), /frame-ancestors 'self' https:\/\/lukahere\.com/); assert.equal(app.headers.get('x-frame-options'), null);
    assert.match(app.headers.get('permissions-policy'), /camera=\(self\)/);
    assert.match((await worker.fetch(new Request('https://lukahere.com/'), site(s), ctx())).headers.get('permissions-policy'), /camera=\(\)/);
  } finally { s.done(); }
});

test('Studio: wrong passwords run out, wherever the visitor is answered from', async () => {
  const s = setup();
  try {
    const go = (password, ip = '203.0.113.7') => worker.fetch(new Request('https://lukahere.com/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify({ username: 'LuKa', password }) }), site(s), ctx());
    for (let i = 0; i < 8; i += 1) assert.equal((await go('wrong-' + i)).status, 401);
    assert.equal((await go('a-long-owner-password')).status, 429, 'even the right one waits');
    assert.equal((await go('a-long-owner-password', '198.51.100.4')).status, 200, 'the owner at home still gets in');
    assert.ok(s.db.rows('app_security_log').some((x) => x.kind === 'wrong-password'));
  } finally { s.done(); }
});

test('a song that is not out keeps its words to itself', async () => {
  const s = setup();
  try {
    const owner = await s.person(1); const other = await s.person(2);
    s.db.seed('app_artists', [{ id: 5, account_id: 1, name: 'A', username: 'a', published: 1 }]);
    const song = { artist_id: 5, lyrics: 'la la', story: 'why', mood: 'calm', title: 't', media_url: 'm' };
    s.db.seed('app_tracks', [{ id: 1, published: 1, private: 0, ...song }, { id: 2, published: 0, private: 0, ...song }, { id: 3, published: 1, private: 1, private_code: 'abcdefghj', ...song }]);
    const words = async (id, token) => (await s.call('GET', '/api/app/x/track/' + id, { token })).data.lyrics;
    assert.equal(await words(1), 'la la');
    assert.equal(await words(2, other), ''); assert.equal(await words(3), '');
    assert.equal(await words(2, owner), 'la la'); assert.equal(await words(3, owner), 'la la');
    // Whoever has its link reads them with it.
    assert.equal((await s.call('GET', '/api/app/s/private/3?k=abcdefghj')).data.track.lyrics, 'la la');
  } finally { s.done(); }
});

test('a workflow is only believed from the main branch', async () => {
  const s = setup(); const real = globalThis.fetch;
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };
  globalThis.fetch = async (u, o) => (String(u.url || u).endsWith('/.well-known/jwks') ? Response.json({ keys: [jwk] }) : real(u, o));
  const b64 = (x) => Buffer.from(x).toString('base64url');
  const ask = async (more) => {
    const words = b64(JSON.stringify({ alg: 'RS256', kid: 'k1' })) + '.' + b64(JSON.stringify({ iss: 'https://token.actions.githubusercontent.com', aud: 'lukahere.com', repository: 'f7ly/luka-website', exp: Date.now() / 1000 + 60, ref: 'refs/heads/main', event_name: 'schedule', ...more }));
    const signed = b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(words))));
    const url = new URL('https://lukahere.com/api/app/shorts/targets');
    return (await handleAppApi(new Request(url, { headers: { authorization: 'Bearer ' + words + '.' + signed } }), s.env, url, ctx())).status;
  };
  try {
    assert.equal(await ask({}), 200);
    assert.equal(await ask({ ref: 'refs/heads/other' }), 403); assert.equal(await ask({ ref: 'refs/pull/3/merge', event_name: 'pull_request' }), 403); assert.equal(await ask({ repository: 'x/luka-website' }), 403);
  } finally { globalThis.fetch = real; s.done(); }
});

test('a password known from a leak elsewhere is not taken', async () => {
  const s = setup(); const real = globalThis.fetch; const asked = [];
  const digest = Buffer.from(await crypto.subtle.digest('SHA-1', new TextEncoder().encode('Leaked-Pass-77'))).toString('hex').toUpperCase();
  globalThis.fetch = async (u, o) => { const at = String(u.url || u); if (!at.startsWith('https://api.pwnedpasswords.com/range/')) return real(u, o); asked.push(at.split('/').pop()); return new Response('0'.repeat(35) + ':0\r\n' + digest.slice(5) + ':912\r\n'); };
  try {
    const token = await s.person(1, { password_hash: 'code$' });
    Object.assign(s.db.rows('app_sessions')[0], { made_by: 'code', created_at: new Date().toISOString() });
    const set = (next) => s.call('POST', '/api/app/me/password', { token, body: { next, password: next } });
    const no = await set('Leaked-Pass-77'); assert.equal(no.status, 400); assert.match(no.data.error, /leak/);
    assert.ok(asked.length && asked.every((x) => x.length === 5), 'only five letters of its hash leave');
    assert.equal((await set('Fresh-Pass-Nobody-9')).status, 200);
  } finally { globalThis.fetch = real; s.done(); }
});

test('the health page says nothing about what went wrong inside', async () => {
  const s = setup(); const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ message: 'secret detail db.internal' }), { status: 500 });
  try { assert.ok(!(await (await worker.fetch(new Request('https://lukahere.com/api/health'), site(s), ctx())).text()).includes('secret detail')); } finally { globalThis.fetch = real; s.done(); }
});

test('names of uploaded files cannot be guessed', async () => {
  const s = setup(); const real = Math.random; const back = globalThis.fetch;
  try {
    const token = await s.person(1);
    globalThis.fetch = async (u, o) => (String(u.url || u).includes('/object/upload/sign/') ? Response.json({ url: '/x?token=1' }) : back(u, o));
    Math.random = () => 0.5;
    const names = new Set(); for (let i = 0; i < 3; i += 1) names.add((await s.call('POST', '/api/app/w/comment-upload', { token, body: { ext: 'jpg' } })).data.path.replace(/^waves\/1\/c.{8}/, ''));
    assert.equal(names.size, 3); assert.ok([...names].every((x) => x.length >= 16));
  } finally { Math.random = real; globalThis.fetch = back; s.done(); }
});
