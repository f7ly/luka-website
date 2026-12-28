// Signing in with Google, Telegram or Discord (code flow with PKCE). The app asks for a try and keeps its ticket; the person
// says yes in the browser; they come back here with a code, which only this server can turn into who they are; then the
// browser hands the app a one-time pass. Both the ticket and the pass are needed, so a link sent to somebody else never
// opens their account for the one who sent it. People are known by their number there, never by a name or an email.
import { seal, unseal } from './phone-secret.js';
const APP = 'https://app.lukahere.com';
/** The one address each sends people back to: it's the one written on their side. */
export const backOf = (way) => APP + '/api/app/' + way + '/back';
const MINUTES = 15;
const enc = new TextEncoder();
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const from64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const random = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
const digest = (v) => crypto.subtle.digest('SHA-256', enc.encode(v));
const hash = async (v) => b64u(await digest(String(v || '')));
const q = encodeURIComponent;
const soon = (minutes) => new Date(Date.now() + minutes * 60e3).toISOString();

const WAYS = {
  google: {
    name: 'Google', keys: ['APP_GOOGLE_CLIENT_ID', 'APP_GOOGLE_CLIENT_SECRET'], auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token',
    certs: 'https://www.googleapis.com/oauth2/v3/certs', iss: ['https://accounts.google.com', 'accounts.google.com'], scope: 'openid email profile', more: { prompt: 'select_account' }, strict: true,
    who: (c) => ({ sub: c.sub, name: c.name, username: '', email: c.email, email_ok: c.email_verified === true || c.email_verified === 'true', picture: String(c.picture || '').replace(/=s\d+(-c)?$/, '=s512-c') }),
    pictures: /(^|\.)googleusercontent\.com$/,
  },
  telegram: {
    name: 'Telegram', keys: ['TELEGRAM_CLIENT_ID', 'TELEGRAM_CLIENT_SECRET'], auth: 'https://oauth.telegram.org/auth', token: 'https://oauth.telegram.org/token', basic: true,
    certs: 'https://oauth.telegram.org/.well-known/jwks.json', iss: ['https://oauth.telegram.org'], scope: 'openid profile',
    who: (c) => ({ sub: c.sub, name: c.name, username: c.preferred_username, picture: c.picture }),
    pictures: /(^|\.)(telegram\.org|t\.me|telesco\.pe|telegram-cdn\.org)$/,
  },
  discord: {
    name: 'Discord', keys: ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET'], auth: 'https://discord.com/oauth2/authorize', token: 'https://discord.com/api/oauth2/token',
    me: 'https://discord.com/api/v10/users/@me', scope: 'identify email',
    who: (c) => ({ sub: c.id, name: c.global_name || c.username, username: c.username, email: c.email, email_ok: c.verified === true, picture: c.avatar && /^\w+$/.test(c.avatar) && /^\d+$/.test(c.id) ? `https://cdn.discordapp.com/avatars/${c.id}/${c.avatar}.png?size=512` : '' }),
    pictures: /^cdn\.discordapp\.com$/,
  },
};
const NAMES = Object.keys(WAYS);
/** Its code comes on WhatsApp (phone.js); from there on it's one of these. */
const PHONE = 'phone';
export const nameOfWay = (way) => (way === PHONE ? 'Phone number' : WAYS[way]?.name || '');
const keysOf = (env, way) => WAYS[way].keys.map((k) => String(env[k] || '').trim());
/** The ones whose keys are here: only these are shown. */
export const openWays = (env) => NAMES.filter((way) => keysOf(env, way).every(Boolean));

const NO_MAIL = /@(google|telegram|discord|phone)\.lukahere$/;
/** An account can be opened without an email until one is added: what's kept in its place isn't an address. */
export const noMail = (email) => NO_MAIL.test(String(email || ''));
export const shownMail = (email) => (noMail(email) ? '' : email);
/** A session opened by one of these. */
export const byWay = (made) => made === PHONE || NAMES.includes(made);
const placeMail = async (way, sub) => [...new Uint8Array(await digest(way + ':' + sub))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('') + '@' + way + '.lukahere';

const KINDS = {
  RS256: [{ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, { name: 'RSASSA-PKCS1-v1_5' }],
  ES256: [{ name: 'ECDSA', namedCurve: 'P-256' }, { name: 'ECDSA', hash: 'SHA-256' }],
  EdDSA: [{ name: 'Ed25519' }, { name: 'Ed25519' }],
};
const certs = new Map();
/** What the token says, or null when anything about it isn't right. */
export async function readToken(way, token, { client, nonce, now = Date.now() }) {
  const w = WAYS[way];
  try {
    const [head, payload, signature] = String(token || '').split('.');
    const read = (part) => JSON.parse(new TextDecoder().decode(from64u(part)));
    const { kid, alg } = read(head); const claims = read(payload); const kind = KINDS[alg];
    if (!kind) return null;
    const pick = () => certs.get(way)?.find((k) => k.kid === kid);
    if (!pick()) certs.set(way, (await (await fetch(w.certs, { signal: AbortSignal.timeout(8000) })).json()).keys || []);
    const jwk = pick(); if (!jwk) return null;
    const { kty, n, e, crv, x, y } = jwk;
    const key = await crypto.subtle.importKey('jwk', kty === 'RSA' ? { kty, n, e } : kty === 'EC' ? { kty, crv, x, y } : { kty, crv, x }, kind[0], false, ['verify']);
    if (!(await crypto.subtle.verify(kind[1], key, from64u(signature), enc.encode(head + '.' + payload)))) return null;
    const aud = [].concat(claims.aud).map(String);
    if (!w.iss.includes(String(claims.iss || '').replace(/\/$/, '')) || !aud.includes(String(client)) || (claims.azp !== undefined && aud.length > 1 && String(claims.azp) !== String(client))) return null;
    // Google always gives the nonce back; one that's there has to be ours.
    if ((w.strict || claims.nonce !== undefined) && claims.nonce !== nonce) return null;
    return Number(claims.exp) * 1000 > now && claims.sub ? claims : null;
  } catch { return null; }
}

/** The code turned into who they are there, or null. */
async function whoCame(env, way, code, row) {
  const w = WAYS[way]; const [client, secret] = keysOf(env, way); let step = 'code';
  try {
    const answer = await fetch(w.token, { method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', ...(w.basic ? { authorization: 'Basic ' + btoa(client + ':' + secret) } : {}) },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: code.slice(0, 2000), redirect_uri: backOf(way), client_id: client, ...(w.basic ? {} : { client_secret: secret }), code_verifier: row.verifier }) });
    const said = await answer.json().catch(() => null);
    if (!answer.ok) throw new Error(answer.status + ' ' + String(said?.error || '').slice(0, 60));
    step = 'person'; let claims;
    if (w.me) { const me = await fetch(w.me, { signal: AbortSignal.timeout(10000), headers: { authorization: 'Bearer ' + said.access_token, accept: 'application/json', 'user-agent': 'LuKaWaves (' + APP + ', 1)' } }); claims = me.ok ? await me.json() : null; }
    else claims = await readToken(way, said?.id_token, { client, nonce: row.nonce });
    const who = claims && w.who(claims);
    if (!who?.sub) throw new Error('not accepted');
    return who;
  } catch (e) { console.error('sign-in', way, step, String(e?.message || e?.name || 'failed').slice(0, 90)); return null; }
}

/** The page in the browser on the way back to the app. */
function wayBack(to, lang) {
  const ar = lang === 'ar'; const nonce = random(); const word = ar ? 'افتح LuKaWaves' : 'Open LuKaWaves';
  return new Response(`<!doctype html><html lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LuKaWaves</title><style nonce="${nonce}">body{margin:0;height:100vh;height:100dvh;background:#000;color:#fff;font:700 17px -apple-system,system-ui,sans-serif;display:flex;flex-direction:column;gap:28px;align-items:center;justify-content:center}b{font-size:30px;letter-spacing:-1px}a{background:#fff;color:#000;text-decoration:none;height:58px;line-height:58px;border-radius:29px;padding:0 34px}</style><b dir="ltr">LuKaWaves</b><a href="${to}">${word}</a><script nonce="${nonce}">location.replace(${JSON.stringify(to)})</script></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex', 'content-security-policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'` } });
}

/** A try on its way: the address to open and the ticket the app keeps. `listener`: connecting it to that account, or
 * (`proving`) only saying it's really them. */
export async function beginTry({ db, env, way, web, lang, listener = null, proving = false }) {
  const [state, ticket, nonce, verifier] = [random(), random(), random(), random()]; const w = WAYS[way];
  await db.remove('app_sign_in_tries', 'expires_at=lt.' + q(soon(0)), { returning: false }).catch(() => {});
  await db.insert('app_sign_in_tries', { way, proving, state_hash: await hash(state), ticket_hash: await hash(ticket), nonce, verifier, used: false, passed: false, email_ok: false, listener_id: listener, web: web === true, lang: lang === 'ar' ? 'ar' : 'en', expires_at: soon(MINUTES) }, { returning: false });
  const to = new URL(w.auth);
  for (const [k, v] of Object.entries({ client_id: keysOf(env, way)[0], redirect_uri: backOf(way), response_type: 'code', scope: w.scope, state, ...(w.certs ? { nonce } : {}), code_challenge: b64u(await digest(verifier)), code_challenge_method: 'S256', ...w.more })) to.searchParams.set(k, v);
  return { url: to.toString(), ticket };
}

/** The number is theirs: a try that has already passed, for the rest of it. */
export async function beginPhone({ db, env, phone, listener, lang }) {
  const ticket = random();
  await db.remove('app_sign_in_tries', 'expires_at=lt.' + q(soon(0)), { returning: false }).catch(() => {});
  await db.insert('app_sign_in_tries', { way: PHONE, state_hash: await hash(random()), ticket_hash: await hash(ticket), nonce: '', verifier: '', used: true, passed: true, sub: await seal(env, phone), email_ok: false, listener_id: listener, web: false, lang: lang === 'ar' ? 'ar' : 'en', expires_at: soon(30) }, { returning: false });
  return ticket;
}

/** Which of them an account is connected to. */
export const waysOf = async (db, me) => ((await db.select('app_sign_ins', 'select=way&listener_id=eq.' + Number(me) + '&limit=5')) || []).map((r) => r.way);

/** Connecting (POST) and disconnecting (…/off) from Settings, once it's really them (account-security.js asked). */
export async function changeWay({ db, env, me, listener, way, off, hasPassword, data, reply, fail, done }) {
  if (off) {
    // Never the last way in: with no email and no password there'd be none.
    if (noMail(listener.email) && !hasPassword && (await waysOf(db, me)).filter((x) => x !== way).length === 0) return fail('Add an email first, so you can still get in.', 409);
    const gone = await db.remove('app_sign_ins', 'listener_id=eq.' + me + '&way=eq.' + way);
    // What stood for its email pointed to it as well: with that left, it would still open the account.
    if (gone?.length && String(listener.email).endsWith('@' + way + '.lukahere')) await db.update('app_listeners', 'id=eq.' + me, { email: await placeMail(way, random()) }, { returning: false });
    if (gone?.length) await done('off');
    return reply({ ways: await waysOf(db, me) });
  }
  if (!openWays(env).includes(way)) return fail('That isn’t available right now.', 503);
  if ((await waysOf(db, me)).includes(way)) return fail('It’s connected already.', 409);
  return reply(await beginTry({ db, env, way, web: data.web, lang: data.lang, listener: me }));
}

/** Answers null when it isn't one of these. `help`: what app-api.js keeps for itself. */
export async function handleOutside({ path, method, url, db, env, body, reply, fail, help, from = '' }) {
  const start = path.match(/^\/api\/app\/ways\/(google|telegram|discord)$/);
  if (start && method === 'POST') {
    if (!openWays(env).includes(start[1])) return fail('That isn’t available right now.', 503);
    if (await help.tooMany(30)) return fail('Too many tries. Wait 15 minutes and try again.', 429);
    const data = await body(); return reply(await beginTry({ db, env, way: start[1], web: data.web, lang: data.lang }));
  }

  // Back from there, in the browser.
  const back = path.match(/^\/api\/app\/(google|telegram|discord)\/back$/);
  if (back && method === 'GET') {
    const way = back[1]; const state = url.searchParams.get('state') || ''; const code = url.searchParams.get('code') || '';
    // One use: whoever comes with it first.
    const row = state ? ((await db.update('app_sign_in_tries', 'state_hash=eq.' + q(await hash(state.slice(0, 200))) + '&way=eq.' + way + '&used=is.false&expires_at=gt.' + q(soon(0)), { used: true }).catch(() => [])) || [])[0] : null;
    const leave = (query) => (row?.web ? new Response(null, { status: 302, headers: { location: APP + '/signed?' + query, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } }) : wayBack('luka://signed?' + query, row?.lang));
    if (!row) return leave('no=late');
    if (!code) return leave('no=' + (url.searchParams.get('error') === 'access_denied' ? 'left' : 'failed'));
    const who = await whoCame(env, way, code, row);
    if (!who) return leave('no=failed');
    const pass = random(); const word = (v, n) => String(v || '').trim().slice(0, n); const email = word(who.email, 254).toLowerCase(); const real = help.validEmail(email) && !noMail(email);
    await db.update('app_sign_in_tries', 'state_hash=eq.' + q(row.state_hash), { pass_hash: await hash(pass), sub: word(who.sub, 200), name: word(who.name, 60), username: word(who.username, 60), picture: word(who.picture, 600), email: real ? email : null, email_ok: real && who.email_ok === true }, { returning: false });
    return leave('pass=' + pass);
  }

  // `from`: straight from the number's code (phone.js).
  const next = from ? 'finish' : path.match(/^\/api\/app\/ways\/(finish|email|confirm|complete)$/)?.[1];
  if (!next || method !== 'POST') return null;
  if (!from && await help.tooMany(40)) return fail('Too many tries. Wait 15 minutes and try again.', 429);
  const data = from ? { ticket: from } : await body(); const late = () => fail('That took too long. Start again.', 410);
  if (!data.ticket) return late();
  const mine = 'ticket_hash=eq.' + q(await hash(String(data.ticket).slice(0, 80)));
  const live = '&expires_at=gt.' + q(soon(0));
  const drop = () => db.remove('app_sign_in_tries', mine, { returning: false }).catch(() => {});
  let row;
  if (next === 'finish' && !from) {
    if (!data.pass) return late();
    // The pass works once; what's left to do goes on with the ticket.
    row = ((await db.update('app_sign_in_tries', mine + '&pass_hash=eq.' + q(await hash(String(data.pass).slice(0, 80))) + live, { pass_hash: null, passed: true, expires_at: soon(30) })) || [])[0];
  } else row = ((await db.select('app_sign_in_tries', 'select=*&' + mine + '&passed=is.true' + live + '&limit=1')) || [])[0];
  if (!row?.sub) return late();
  const way = row.way; const said = nameOfWay(way); const byPhone = way === PHONE;
  if (byPhone) { row.sub = await unseal(env, row.sub); if (!row.sub) return late(); }
  const person = async (by) => ((await db.select('app_listeners', 'select=id,email,name,username,avatar_url,verified,locked&' + by + '&limit=1')) || [])[0];
  const kept = async () => ((await db.select('app_sign_ins', 'select=listener_id&way=eq.' + way + '&sub=eq.' + q(row.sub) + '&limit=1')) || [])[0];
  /** One of these to an account and one account to each: the database says no to the second. */
  const connect = (id) => db.insert('app_sign_ins', { way, sub: row.sub, listener_id: id }, { returning: false }).then(() => true, async () => Number((await kept())?.listener_id) === Number(id));
  const owned = byPhone ? 'This number is on another account here.' : `This ${said} account is connected to another account here.`;

  // From Settings: only for the account that asked, still open in this app.
  if (row.listener_id) {
    if (next !== 'finish') return late();
    await drop();
    const me = await help.signedIn();
    if (!me || Number(me.id) !== Number(row.listener_id)) return fail('Open the account you were connecting, then try again.', 403);
    const had = await kept();
    // Only the one that's connected here will do, and nothing gets connected by it.
    if (row.proving) {
      if (Number(had?.listener_id) !== Number(me.id)) return fail(`That isn’t the ${said} account connected here.`, 403);
      await help.proved(); return reply({ proved: way });
    }
    if (had && !(byPhone && Number(had.listener_id) === Number(me.id))) return fail(owned, 409);
    // A new number takes the old one's place.
    const swapped = byPhone && !had ? await db.update('app_sign_ins', 'listener_id=eq.' + Number(me.id) + '&way=eq.' + PHONE, { sub: row.sub }).catch(() => null) : [];
    if (!swapped || (!had && !swapped.length && !(await connect(me.id)))) return fail(owned, 409);
    if (!had) await help.connected(me.id, way, me.email, false);
    return reply({ connected: way });
  }

  // A new account by phone can have an email too, once its code comes back. It isn't said here whether it's somebody's.
  if (next === 'email') {
    const email = String(data.email || '').trim().toLowerCase().slice(0, 254);
    if (!byPhone) return late();
    if (!help.validEmail(email) || noMail(email)) return fail('Enter a valid email.');
    const no = await help.sendCode(email); if (no) return no;
    await db.update('app_sign_in_tries', mine, { email, email_ok: false }, { returning: false });
    return reply({ needEmail: true, way, ...(await help.sentTo(email)) });
  }
  if (next === 'confirm') {
    if (!row.email || row.email_ok) return late();
    const no = await help.wrongCode(row.email, data.code); if (no) return no;
    await db.update('app_sign_in_tries', mine, { email_ok: true }, { returning: false }); row.email_ok = true;
  }

  const link = await kept();
  if (link) { const listener = await person('id=eq.' + Number(link.listener_id)); if (listener) { await drop(); return help.enter(listener, way); } }
  if (byPhone) {
    // Accounts are never put together by themselves: someone who has one signs in to it and adds the number there.
    if (row.email && row.email_ok && await person('email=eq.' + q(row.email))) { await db.update('app_sign_in_tries', mine, { email: null, email_ok: false }, { returning: false }); return fail('This email already has an account. Sign in to it, then add your number from Settings.', 409); }
    if (!row.email_ok || data.mail === false) { row.email = null; row.email_ok = false; }
  }
  // An email nobody vouches for is asked about first, whether it's anybody's here or not.
  if (row.email && !row.email_ok) {
    if (next === 'complete') return late();
    return (await help.sendCode(row.email)) || reply({ needEmail: true, way, ...(await help.sentTo(row.email)) });
  }
  const same = byPhone ? null : await person('email=eq.' + q(row.email || await placeMail(way, row.sub)));
  if (same) {
    if (same.locked) { await drop(); return help.enter(same, way); }
    // With 2-step on, an email alone never opens it: the password first, then it's connected from Settings.
    if (row.email && await help.twoStep(same.id)) { await drop(); return fail(`This account uses 2-step verification. Log in with your password, then connect ${said} from Settings.`, 403); }
    if (!(await connect(same.id))) { await drop(); return fail(`This account is connected to another ${said} account.`, 409); }
    await drop();
    if (row.email) await help.connected(same.id, way, same.email, true);
    return help.enter(same, way);
  }

  // Somebody new: the name and picture are filled in, the username and birthday are theirs to give.
  const shut = await help.closed(); if (shut) return shut;
  if (next !== 'complete') return reply({ needMore: true, way, name: row.name || '', picture: row.picture || '', username: byPhone ? '' : await help.freeUsername(row.username || row.name || (row.email || '').split('@')[0]), ...(from ? { ticket: from } : {}) });
  const name = help.text(data.name, 60); const handle = help.cleanHandle(data.username);
  if (!name) return fail('Write a name.');
  if (!help.goodHandle(handle)) return fail('Usernames are 1 to 10 letters or numbers (dots and _ allowed inside).');
  const born = help.bornOf(data); if (!born) return fail('Pick your birthday.');
  if (await help.usernameTaken(handle)) return fail('That username is taken.', 409);
  const bad = await help.nameLook(name); if (bad) return fail(bad);
  // Taken once, so the same tap twice makes one account.
  if (!(await db.update('app_sign_in_tries', mine + '&passed=is.true', { passed: false }))?.length) return late();
  let made;
  try { made = (await db.insert('app_listeners', { email: row.email || await placeMail(way, byPhone ? random() : row.sub), name, username: handle, password_hash: way + '$', born: born.born, ...(born.young ? { locked: 'age' } : {}), ...help.country }))?.[0]; }
  catch (e) { await db.update('app_sign_in_tries', mine, { passed: true }, { returning: false }); if (await help.usernameTaken(handle)) return fail('That username is taken.', 409); if (row.email && await person('email=eq.' + q(row.email))) return fail('This email already has an account.', 409); throw e; }
  // The same number finished somewhere else in this moment: that one stays, and this one never was.
  if (!(await connect(made.id)) && byPhone) { await db.remove('app_listeners', 'id=eq.' + Number(made.id), { returning: false }); await drop(); return late(); }
  await drop();
  // Under 13 (the same rule as everywhere): kept shut, so coming again with another age doesn't open it.
  if (born.young) return reply({ locked: true });
  await help.welcome(made.id, born);
  if (data.picture === true && row.picture && !byPhone) { const at = await fetchPicture(row.picture, WAYS[way].pictures).then((p) => p && help.keepPicture(made.id, p)).catch(() => ''); if (at) made.avatar_url = at; }
  return help.enter({ ...made, born: born.born }, way);
}

async function fetchPicture(at, hosts) {
  const to = new URL(at); if (to.protocol !== 'https:' || !hosts.test(to.hostname)) return null;
  const answer = await fetch(to, { signal: AbortSignal.timeout(8000) }); const type = (answer.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!answer.ok || !['image/jpeg', 'image/png', 'image/webp'].includes(type)) return null;
  const bytes = await answer.arrayBuffer(); return bytes.byteLength && bytes.byteLength <= 6 * 1024 * 1024 ? { bytes, type } : null;
}
