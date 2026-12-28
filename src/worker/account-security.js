// The Security page: what protects the account, and the changes that need it to be really you. Those ask for the
// password, or a code sent to the account's email, so a phone left open can't give the account away.
import { codeDigits, maySendCode, noteSecurity, tries, whoIsAsking } from './account-guard.js';
import { shutLive } from './live-notes.js';
import { systemNote } from './system-notes.js';
import { askCode, phoneOpen, phoneReady, shownPhone } from './phone.js';
import { ownersOf } from './labels.js';
import { consumeRateLimit } from './rate-limit.js';
import { beginTry, byWay, changeWay, nameOfWay, noMail, openWays, shownMail, waysOf } from './outside.js';

const HOW_MANY = 8;
const list = (p) => p.then((r) => r || []);
const minutes = (n) => new Date(Date.now() + n * 60e3).toISOString();
const secret = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** Twelve digits, evenly picked. */
const twelve = () => { let s = ''; while (s.length < 12) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 250 && s.length < 12) s += b % 10; return s; };

/** New backup codes; the ones before stop working. */
async function newCodes(db, me, sha256) {
  const codes = [...new Set(Array.from({ length: HOW_MANY }, twelve))];
  const rows = await Promise.all(codes.map(async (c) => ({ account_id: me, code_hash: await sha256('backup:' + me + ':' + c) })));
  await db.remove('app_backup_codes', 'account_id=eq.' + me, { returning: false });
  await db.insert('app_backup_codes', rows, { returning: false });
  return codes;
}
/** Uses one up: true when it was one of theirs and new. */
export async function useBackupCode(db, account, code, sha256) {
  const hash = await sha256('backup:' + Number(account) + ':' + code);
  const done = await db.update('app_backup_codes', 'account_id=eq.' + Number(account) + '&code_hash=eq.' + encodeURIComponent(hash) + '&used_at=is.null', { used_at: new Date().toISOString() }).catch(() => []);
  return Boolean(done?.length);
}

/** Answers null when it isn't one of these. `help`: what app-api.js keeps for itself. */
export async function handleSecurity({ path, method, request, db, env, later, listener, body, reply, fail, help, /** Only asked whether it's really them, with this in hand. */ prove }) {
  const deleting = path === '/api/app/account' && method === 'DELETE';
  if (!deleting && !prove && !/^\/api\/app\/me\/(security|prove-code|two-step|backup-codes|email|email\/confirm|ways\/(google|telegram|discord|phone)(\/off)?|ways\/(google|telegram|discord)\/prove)$/.test(path)) return null;
  const { sha256, passwordMatches, sendEmailCode, supabaseAuth, maskEmail, validEmail } = help;
  const me = Number(listener.id);
  const who = await whoIsAsking(request);
  const guard = tries(db, 'p', 'me' + me, who.ip);
  const secretOf = async () => String(((await db.select('app_listeners', 'select=password_hash&id=eq.' + me + '&limit=1')) || [])[0]?.password_hash || '');
  const hasPassword = (h) => h.startsWith('pbkdf2$');
  const twoStep = async () => ((await db.select('app_wave_settings', 'select=two_step&account_id=eq.' + me + '&limit=1')) || [])[0]?.two_step === true;
  const others = async () => {
    const mine = await sha256((request.headers.get('authorization') || '').slice(7).trim());
    await db.remove('app_sessions', 'listener_id=eq.' + me + '&token_hash=neq.' + encodeURIComponent(mine), { returning: false });
    later(shutLive(env, me));
  };
  /** With no email: they came in, or came back from there (…/prove), in the last half hour. */
  const justNow = async () => {
    const mine = await sha256((request.headers.get('authorization') || '').slice(7).trim());
    const session = ((await db.select('app_sessions', 'select=made_by,created_at,proved_at&token_hash=eq.' + encodeURIComponent(mine) + '&limit=1')) || [])[0];
    const lately = (at) => Date.now() - Date.parse(at) < 30 * 60e3;
    return Boolean(session) && ((byWay(session.made_by) && lately(session.created_at)) || lately(session.proved_at));
  };
  /** What stops this change, or null when it's really them. `codeOnly`: the email itself has to be proven to work. */
  const notYou = async (data, codeOnly = false) => {
    const password = codeOnly ? '' : String(data.password || '').slice(0, 200);
    const code = String(data.code || '').replace(/\D/g, '').slice(0, 10);
    // No email yet (opened with Google, Telegram or Discord): coming in that way just now is the proof.
    if (!password && noMail(listener.email)) {
      if (codeOnly) return fail('Add an email first.', 409);
      return (await justNow()) ? null : fail('Log out, sign in the same way again, then try.', 403);
    }
    if (!password && code.length < 6) return fail('Confirm it’s you first.', 403);
    if (await guard.spent()) return fail('Too many tries. Wait 15 minutes and try again.', 429);
    if (password) {
      const h = await secretOf();
      if (hasPassword(h) && await passwordMatches(password, h)) { await guard.right(); return null; }
      await noteSecurity(db, 'wrong-password', { account: me, who });
      return fail('Your current password is wrong.', 403);
    }
    if ((await supabaseAuth(env, '/verify', { type: 'email', email: listener.email, token: code })).ok) { await guard.right(); return null; }
    await noteSecurity(db, 'wrong-code', { account: me, who });
    return fail('That code is wrong or has expired.', 403);
  };
  const send = async (email) => {
    if (!(await maySendCode(db, email, who.ip))) return fail('Too many codes. Wait 15 minutes and try again.', 429);
    return (await sendEmailCode(env, db, email)).ok ? null : fail('We could not send the code. Try again in a minute.', 502);
  };

  if (prove) return notYou(prove);
  // Deleting the account: it goes on in app-api.js once it's really them.
  if (deleting) return notYou(await body(request));

  if (path === '/api/app/me/security' && method === 'GET') {
    const [h, on, codes, phones, log, ways] = await Promise.all([secretOf(), twoStep(),
      list(db.select('app_backup_codes', 'select=code_hash&account_id=eq.' + me + '&used_at=is.null&limit=20')),
      list(db.select('app_sessions', 'select=token_hash&listener_id=eq.' + me + '&expires_at=gt.' + encodeURIComponent(new Date().toISOString()) + '&limit=50')),
      list(db.select('app_security_log', 'select=id,kind,place,created_at&account_id=eq.' + me + '&order=id.desc&limit=60')), waysOf(db, me).catch(() => [])]);
    // The number is told to its own person only, and never whole.
    const phone = ways.includes('phone') ? shownPhone(((await db.select('app_sign_ins', 'select=sub&listener_id=eq.' + me + '&way=eq.phone&limit=1').catch(() => [])) || [])[0]?.sub) : '';
    const phoneOn = phoneOpen(env) || (phoneReady(env) && (await ownersOf(db)).includes(me));
    // With neither an email nor a password: which of them can say it's really them, when it has to be said again.
    const bare = noMail(listener.email) && !hasPassword(h); const again = bare && !(await justNow()) ? openWays(env).filter((w) => ways.includes(w)) : [];
    return reply({ again, email: shownMail(listener.email), hasPassword: hasPassword(h), twoStep: on, ways, phone, phoneOn, backupLeft: codes.length, devices: phones.length, log: log.map((r) => ({ id: Number(r.id), kind: r.kind, place: r.place || '', at: r.created_at })) });
  }
  if (method !== 'POST') return null;
  if (path === '/api/app/me/prove-code') {
    if (noMail(listener.email)) return fail('Add an email first.', 409);
    return (await send(listener.email)) || reply({ sentTo: maskEmail(listener.email), digits: await codeDigits(db) });
  }
  const data = await body(request);
  const proveAt = path.match(/^\/api\/app\/me\/ways\/(\w+)\/prove$/);
  if (proveAt) {
    if (await consumeRateLimit(request, 'app-way-prove', 20, 15 * 60)) return fail('Too many tries. Wait 15 minutes and try again.', 429);
    if (!noMail(listener.email) || !(await waysOf(db, me)).includes(proveAt[1])) return fail('Not found.', 404);
    if (!openWays(env).includes(proveAt[1])) return fail('That isn’t available right now.', 503);
    return reply(await beginTry({ db, env, way: proveAt[1], web: data.web, lang: data.lang, listener: me, proving: true }));
  }
  const wayAt = path.match(/^\/api\/app\/me\/ways\/(\w+)(\/off)?$/);
  if (wayAt) {
    const no = await notYou(data); if (no) return no;
    // A number is added, or changed for another, once the code sent to it comes back.
    if (wayAt[1] === 'phone' && !wayAt[2]) return askCode({ db, env, request, data, fail, reply, listener: me });
    return changeWay({ db, env, me, listener, way: wayAt[1], off: Boolean(wayAt[2]), hasPassword: hasPassword(await secretOf()), data, reply, fail,
      done: async () => { await noteSecurity(db, 'way-off', { account: me, who }); later(systemNote(db, me, 'wayOff', { way: nameOfWay(wayAt[1]) }, { link: '/wave-settings?page=security' })); } });
  }
  if (path === '/api/app/me/two-step') {
    const on = data.on === true;
    // The code comes to the email after the password: with no password there'd be no way in.
    if (on && !hasPassword(await secretOf())) return fail('Set a password first.', 409);
    const no = await notYou(data, on); if (no) return no;
    const codes = on ? await newCodes(db, me, sha256) : [];
    await db.upsert('app_wave_settings', [{ account_id: me, two_step: on, updated_at: new Date().toISOString() }], { onConflict: 'account_id', returning: false });
    if (!on) await db.remove('app_backup_codes', 'account_id=eq.' + me, { returning: false });
    await noteSecurity(db, on ? 'two-step-on' : 'two-step-off', { account: me, who });
    if (!on) later(systemNote(db, me, 'twoStepOff', {}, { link: '/wave-settings?page=security' }));
    return reply({ on, codes });
  }
  if (path === '/api/app/me/backup-codes') {
    if (!(await twoStep())) return fail('Turn on 2-step verification first.', 409);
    const no = await notYou(data); if (no) return no;
    const codes = await newCodes(db, me, sha256);
    await noteSecurity(db, 'backup-new', { account: me, who });
    return reply({ codes });
  }
  // A new email: first it's really them, then a code sent to the new one says it's theirs too.
  if (path === '/api/app/me/email') {
    const email = String(data.email || '').trim().toLowerCase().slice(0, 254);
    if (!validEmail(email)) return fail('Enter a valid email.');
    if (email === String(listener.email).toLowerCase()) return fail('That’s your email already.');
    if (await consumeRateLimit(request, 'app-new-email', 20, 15 * 60)) return fail('Too many tries. Wait 15 minutes and try again.', 429);
    // The first one, with no password either: the code sent to it is all that's asked.
    const first = noMail(listener.email) && !hasPassword(await secretOf());
    const no = first ? null : await notYou(data); if (no) return no;
    if ((await db.select('app_listeners', 'select=id&email=eq.' + encodeURIComponent(email) + '&limit=1'))?.length) return fail('This email already has an account.', 409);
    const unsent = await send(email); if (unsent) return unsent;
    const ticket = secret();
    await db.remove('app_email_changes', 'listener_id=eq.' + me, { returning: false });
    await db.insert('app_email_changes', { ticket_hash: await sha256(ticket), listener_id: me, email, expires_at: minutes(30) }, { returning: false });
    return reply({ ticket, sentTo: maskEmail(email), digits: await codeDigits(db) });
  }
  if (path === '/api/app/me/email/confirm') {
    const code = String(data.code || '').replace(/\D/g, '').slice(0, 10);
    const row = ((await db.select('app_email_changes', 'select=email,expires_at&listener_id=eq.' + me + '&ticket_hash=eq.' + encodeURIComponent(await sha256(String(data.ticket || '').slice(0, 80))) + '&limit=1')) || [])[0];
    if (!row || Date.parse(row.expires_at) < Date.now()) return fail('That took too long. Start again.', 410);
    if (await guard.spent()) return fail('Too many tries. Wait 15 minutes and try again.', 429);
    if (code.length < 6 || !(await supabaseAuth(env, '/verify', { type: 'email', email: row.email, token: code })).ok) return fail('That code is wrong or has expired.', 403);
    await guard.right();
    // Taken by someone else meanwhile: the database keeps one account to an email.
    const done = await db.update('app_listeners', 'id=eq.' + me, { email: row.email }).catch(() => null);
    if (!done?.length) return fail('This email already has an account.', 409);
    await Promise.all([db.remove('app_email_changes', 'listener_id=eq.' + me, { returning: false }), db.remove('app_login_tickets', 'listener_id=eq.' + me, { returning: false }), others()]);
    await noteSecurity(db, 'email', { account: me, who });
    later(systemNote(db, me, 'emailNew', {}, { link: '/wave-settings?page=security' }));
    return reply({ email: row.email });
  }
  return null;
}
