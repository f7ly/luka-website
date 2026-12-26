// Signing in with Telegram (OpenID Connect, code flow with PKCE). The app asks for a try and keeps its ticket; the person
// says yes in the browser; Telegram sends them back here with a code, which only this server can turn into who they are;
// then the browser hands the app a one-time pass. Both the ticket and the pass are needed, so a link sent to somebody else
// never opens their account for the one who sent it.
const HOME = 'https://oauth.telegram.org';
/** The one address Telegram sends people back to: it's the one written in BotFather. */
export const BACK = 'https://app.lukahere.com/api/app/telegram/back';
const MINUTES = 15;
const enc = new TextEncoder();
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const from64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const random = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
const digest = (v) => crypto.subtle.digest('SHA-256', enc.encode(v));
const hash = async (v) => b64u(await digest(String(v || '')));

const NO_MAIL = '@telegram.lukahere';
/** An account opened with Telegram has no email until one is added: what's kept in its place isn't an address. */
export const noMail = (email) => String(email || '').endsWith(NO_MAIL);
export const shownMail = (email) => (noMail(email) ? '' : email);
const placeMail = async (sub) => [...new Uint8Array(await digest('telegram:' + sub))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('') + NO_MAIL;

const KINDS = {
  RS256: [{ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, { name: 'RSASSA-PKCS1-v1_5' }],
  ES256: [{ name: 'ECDSA', namedCurve: 'P-256' }, { name: 'ECDSA', hash: 'SHA-256' }],
  EdDSA: [{ name: 'Ed25519' }, { name: 'Ed25519' }],
};
let keys = null;
/** Who the token says it is, or null when anything about it isn't right. */
export async function readToken(token, { client, nonce, now = Date.now() }) {
  try {
    const [head, payload, signature] = String(token || '').split('.');
    const read = (part) => JSON.parse(new TextDecoder().decode(from64u(part)));
    const { kid, alg } = read(head); const claims = read(payload); const kind = KINDS[alg];
    if (!kind) return null;
    const load = async () => (await (await fetch(HOME + '/.well-known/jwks.json', { signal: AbortSignal.timeout(8000) })).json()).keys || [];
    const pick = () => keys?.find((k) => k.kid === kid);
    if (!pick()) keys = await load();
    const jwk = pick(); if (!jwk) return null;
    const { kty, n, e, crv, x, y } = jwk;
    const key = await crypto.subtle.importKey('jwk', kty === 'RSA' ? { kty, n, e } : kty === 'EC' ? { kty, crv, x, y } : { kty, crv, x }, kind[0], false, ['verify']);
    if (!(await crypto.subtle.verify(kind[1], key, from64u(signature), enc.encode(head + '.' + payload)))) return null;
    if (String(claims.iss || '').replace(/\/$/, '') !== HOME || ![].concat(claims.aud).map(String).includes(String(client))) return null;
    if (!(Number(claims.exp) * 1000 > now) || (claims.nonce !== undefined && claims.nonce !== nonce) || !claims.sub) return null;
    return claims;
  } catch { return null; }
}

/** The page in the browser on the way back to the app. */
function wayBack(to, lang) {
  const ar = lang === 'ar'; const nonce = random(); const word = ar ? 'افتح LuKaWaves' : 'Open LuKaWaves';
  return new Response(`<!doctype html><html lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LuKaWaves</title><style nonce="${nonce}">body{margin:0;height:100vh;height:100dvh;background:#000;color:#fff;font:700 17px -apple-system,system-ui,sans-serif;display:flex;flex-direction:column;gap:28px;align-items:center;justify-content:center}b{font-size:30px;letter-spacing:-1px}a{background:#fff;color:#000;text-decoration:none;height:58px;line-height:58px;border-radius:29px;padding:0 34px}</style><b dir="ltr">LuKaWaves</b><a href="${to}">${word}</a><script nonce="${nonce}">location.replace(${JSON.stringify(to)})</script></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex', 'content-security-policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'` } });
}

/** Answers null when it isn't one of these. `help`: what app-api.js keeps for itself. */
export async function handleTelegram({ path, method, request, url, db, env, body, reply, fail, help }) {
  if (!path.startsWith('/api/app/telegram/')) return null;
  const client = String(env.TELEGRAM_CLIENT_ID || '').trim(); const secret = String(env.TELEGRAM_CLIENT_SECRET || '').trim();
  const off = () => fail('Telegram sign-in isn’t available right now.', 503);

  if (path === '/api/app/telegram/start' && method === 'POST') {
    if (!client || !secret) return off();
    if (await help.tooMany(30, 15 * 60)) return fail('Too many tries. Wait 15 minutes and try again.', 429);
    const data = await body(request); const [state, ticket, nonce, verifier] = [random(), random(), random(), random()];
    await db.remove('app_telegram_tries', 'expires_at=lt.' + encodeURIComponent(new Date().toISOString()), { returning: false }).catch(() => {});
    await db.insert('app_telegram_tries', { state_hash: await hash(state), ticket_hash: await hash(ticket), nonce, verifier, used: false, web: data.web === true, lang: data.lang === 'ar' ? 'ar' : 'en', expires_at: new Date(Date.now() + MINUTES * 60e3).toISOString() }, { returning: false });
    const to = new URL(HOME + '/auth');
    for (const [k, v] of Object.entries({ client_id: client, redirect_uri: BACK, response_type: 'code', scope: 'openid profile', state, nonce, code_challenge: b64u(await digest(verifier)), code_challenge_method: 'S256' })) to.searchParams.set(k, v);
    return reply({ url: to.toString(), ticket });
  }

  // Back from Telegram, in the browser.
  if (path === '/api/app/telegram/back' && method === 'GET') {
    const state = url.searchParams.get('state') || ''; const code = url.searchParams.get('code') || '';
    // One use: whoever comes with it first.
    const row = state ? ((await db.update('app_telegram_tries', 'state_hash=eq.' + encodeURIComponent(await hash(state.slice(0, 200))) + '&used=is.false&expires_at=gt.' + encodeURIComponent(new Date().toISOString()), { used: true }).catch(() => [])) || [])[0] : null;
    const leave = (query) => (row?.web ? new Response(null, { status: 302, headers: { location: 'https://app.lukahere.com/telegram?' + query, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } }) : wayBack('luka://telegram?' + query, row?.lang));
    if (!row) return leave('no=late');
    if (!code) return leave('no=' + (url.searchParams.get('error') === 'access_denied' ? 'left' : 'failed'));
    let claims = null;
    try {
      const answer = await fetch(HOME + '/token', { method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', authorization: 'Basic ' + btoa(client + ':' + secret) }, body: new URLSearchParams({ grant_type: 'authorization_code', code: code.slice(0, 2000), redirect_uri: BACK, client_id: client, code_verifier: row.verifier }) });
      const said = await answer.json().catch(() => null);
      if (answer.ok) claims = await readToken(said?.id_token, { client, nonce: row.nonce });
      if (!claims) console.error('telegram sign-in', answer.status, String(said?.error || (answer.ok ? 'token not accepted' : '')).slice(0, 80));
    } catch (e) { console.error('telegram sign-in', String(e?.name || 'failed')); }
    if (!claims) return leave('no=failed');
    const pass = random();
    await db.update('app_telegram_tries', 'state_hash=eq.' + encodeURIComponent(row.state_hash), { pass_hash: await hash(pass), sub: String(claims.sub).slice(0, 200), name: String(claims.name || '').trim().slice(0, 60), username: String(claims.preferred_username || '').slice(0, 60) }, { returning: false });
    return leave('pass=' + pass);
  }

  if (path === '/api/app/telegram/finish' && method === 'POST') {
    if (await help.tooMany(30, 15 * 60)) return fail('Too many tries. Wait 15 minutes and try again.', 429);
    const data = await body(request); const late = () => fail('That took too long. Start again.', 410);
    if (!data.ticket || !data.pass) return late();
    const mine = 'ticket_hash=eq.' + encodeURIComponent(await hash(String(data.ticket).slice(0, 80))) + '&pass_hash=eq.' + encodeURIComponent(await hash(String(data.pass).slice(0, 80)));
    const row = ((await db.remove('app_telegram_tries', mine + '&expires_at=gt.' + encodeURIComponent(new Date().toISOString()))) || [])[0];
    if (!row?.sub) return late();
    const person = async (q) => ((await db.select('app_listeners', 'select=id,email,name,username,avatar_url,verified&' + q + '&limit=1')) || [])[0];
    const kept = ((await db.select('app_telegram', 'select=listener_id&sub=eq.' + encodeURIComponent(row.sub) + '&limit=1')) || [])[0];
    const email = await placeMail(row.sub);
    let listener = kept ? await person('id=eq.' + Number(kept.listener_id)) : await person('email=eq.' + encodeURIComponent(email));
    if (!listener) {
      const no = await help.closed(); if (no) return no;
      const name = row.name || row.username || 'Listener';
      const make = async (extra = '') => db.insert('app_listeners', { email, name, username: await help.freeUsername((row.username || name) + extra), password_hash: 'telegram$', ...help.country });
      // The same tap twice, or the name taken in the same moment.
      const made = (await make().catch(async () => ((await person('email=eq.' + encodeURIComponent(email))) ? null : make(String(Math.floor(Math.random() * 90 + 10))))))?.[0];
      listener = made || await person('email=eq.' + encodeURIComponent(email));
      if (made) await help.welcome(made.id);
    }
    if (!kept) await db.upsert('app_telegram', [{ sub: row.sub, listener_id: listener.id }], { onConflict: 'sub', returning: false });
    return help.enter(listener);
  }
  return null;
}
