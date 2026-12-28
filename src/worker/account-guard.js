// Guards around opening an account and signing in: how many wrong tries are let through (by account and
// address together, so a stranger can't lock someone out), passwords everyone guesses first, a new
// account's email proven before it exists, and a log of what happened, watched every hour.
import { ownersOf } from './labels.js';
import { systemNote } from './system-notes.js';

const encoder = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const hashOf = async (value) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(String(value))));

/** The address as a hash (it is never kept as it is), and the city Cloudflare guesses. */
export async function whoIsAsking(request) {
  const ip = request.headers.get('cf-connecting-ip') || '';
  // An IPv6 home has a whole /64 of addresses.
  const net = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
  return { ip: net ? (await hashOf('luka-ip:' + net)).slice(0, 32) : '', place: [request.cf?.city, request.cf?.country].filter(Boolean).join(', ').slice(0, 80) };
}

export const noteSecurity = (db, kind, { account = null, who }) => db.insert('app_security_log', { kind, account_id: account ? Number(account) : null, ip_hash: who?.ip || null, place: who?.place || null }, { returning: false }).catch(() => {});

const since = (minutes) => encodeURIComponent(new Date(Date.now() - minutes * 60e3).toISOString());
const marks = async (db, key, kind, minutes, most) => ((await db.select('app_action_marks', 'select=id&who=eq.' + encodeURIComponent(key) + '&kind=eq.' + kind + '&created_at=gt.' + since(minutes) + '&limit=' + most).catch(() => [])) || []).length;

/** Marks this one down first and counts after, so many sent at the same moment are counted like any others.
 *  Gives the marks, or null when one of the `keys` ([who, how many, in how many minutes]) is used up. */
async function markFirst(db, kind, keys) {
  const made = (await Promise.all(keys.map(([who]) => db.insert('app_action_marks', { who, kind }).catch(() => [])))).flatMap((r) => (r || []).map((x) => x.id)).filter(Boolean);
  const over = (await Promise.all(keys.map(([who, most, minutes]) => marks(db, who, kind, minutes, most + 1).then((n) => n > most)))).some(Boolean);
  if (!over) return made;
  // Being kept out doesn't make the wait longer.
  await unmark(db, made); return null;
}
const unmark = (db, ids) => (ids.length ? db.remove('app_action_marks', 'id=in.(' + ids.join(',') + ')', { returning: false }).catch(() => {}) : null);

/** Tries at a password or a code: 8 from one address at one account in 15 minutes, 40 at an account from
 *  everywhere, 30 from one address at anything. `spent` counts this try as wrong until `right` takes it back. */
export function tries(db, kind, email, ip) {
  const keys = [[kind + ':' + email + '|' + ip, 8, 15], [kind + ':' + email, 40, 15], ...(ip ? [['ip:' + ip, 30, 15]] : [])].filter(() => email || ip);
  let mine = [];
  return {
    async spent() { const made = await markFirst(db, 'signin-fail', keys); mine = made || []; return !made; },
    /** None left after this one. */
    async last() { return (await Promise.all(keys.map(([key, most, minutes]) => marks(db, key, 'signin-fail', minutes, most).then((n) => n >= most)))).some(Boolean); },
    async right() { const ids = mine; mine = []; await unmark(db, ids); },
  };
}

/** Codes sent: 5 to one email in 15 minutes, 20 from one address in an hour. False when it's too many. */
export const maySendCode = async (db, email, ip) => Boolean(await markFirst(db, 'code-sent', [['sent:' + email, 5, 15], ...(ip ? [['sent-ip:' + ip, 20, 60]] : [])]));

const COMMON = new Set('12345678 123456789 1234567890 password password1 passw0rd qwertyui qwerty123 qwertyuiop 11111111 00000000 88888888 abcd1234 abc12345 iloveyou 87654321 987654321 1q2w3e4r 1qaz2wsx asdfghjkl 12341234 11223344 a1234567 aa123456 lukamusic luka1234 lukahere'.split(' '));
/** What's wrong with a new password, or ''. */
export function weakPassword(password, ...known) {
  const p = String(password || ''); const low = p.toLowerCase();
  if (p.length < 8) return 'Use at least 8 characters for the password.';
  if (p.length > 200) return 'That password is too long.';
  if (COMMON.has(low) || new Set(p).size < 4) return 'That password is too easy to guess. Try another one.';
  if (known.filter((k) => k && String(k).length > 3).some((k) => low === String(k).toLowerCase() || low === String(k).toLowerCase().split('@')[0])) return 'Don’t use your email or name as the password.';
  return '';
}

/** Known from another site's leak (Have I Been Pwned), or ''. Only the first five letters of its hash are sent,
 *  which thousands of passwords share; no answer in time and it's let through. */
export async function leaked(password) {
  try {
    const mark = hex(await crypto.subtle.digest('SHA-1', encoder.encode(String(password)))).toUpperCase();
    const r = await fetch('https://api.pwnedpasswords.com/range/' + mark.slice(0, 5), { headers: { 'add-padding': 'true' }, signal: AbortSignal.timeout(2500) });
    const line = r.ok ? (await r.text()).split(/\r?\n/).find((x) => x.startsWith(mark.slice(5) + ':')) : '';
    return line && Number(line.split(':')[1]) > 0 ? 'That password was in a leak from another site. Pick another one.' : '';
  } catch { return ''; }
}

const DAY = 864e5;
/** Someone keeps trying at an account: its owner is told, once a day. */
export async function warnOfTries(db, account, who) {
  const had = (await db.select('app_system_notes', 'select=id&account_id=eq.' + Number(account) + '&kind=eq.signInTries&created_at=gt.' + encodeURIComponent(new Date(Date.now() - DAY).toISOString()) + '&limit=1').catch(() => [1])) || [];
  if (!had.length) await systemNote(db, account, 'signInTries', { where: who.place }, { link: '/wave-settings?page=devices' });
  await noteSecurity(db, 'locked', { account, who });
}

/** Hourly: old sign-ups and marks go, and the owner hears of an unusual number of wrong tries. */
export async function watchSignIns(db) {
  const hour = encodeURIComponent(new Date(Date.now() - 36e5).toISOString());
  await db.remove('app_signups', 'expires_at=lt.' + encodeURIComponent(new Date().toISOString()), { returning: false }).catch(() => {});
  await db.remove('app_security_log', 'created_at=lt.' + encodeURIComponent(new Date(Date.now() - 90 * DAY).toISOString()), { returning: false }).catch(() => {});
  await db.remove('app_opens', 'came_at=lt.' + encodeURIComponent(new Date(Date.now() - 90 * DAY).toISOString()), { returning: false }).catch(() => {});
  // A number's codes, and tries that were left half-way.
  await db.remove('app_phone_codes', 'created_at=lt.' + encodeURIComponent(new Date(Date.now() - 2 * DAY).toISOString()), { returning: false }).catch(() => {});
  await db.remove('app_sign_in_tries', 'expires_at=lt.' + encodeURIComponent(new Date().toISOString()), { returning: false }).catch(() => {});
  const [wrong, made] = await Promise.all([
    db.count('app_security_log', 'select=id&kind=in.(wrong-password,wrong-code)&created_at=gt.' + hour).catch(() => 0),
    db.count('app_security_log', 'select=id&kind=eq.signup&created_at=gt.' + hour).catch(() => 0),
  ]);
  if (wrong < 60 && made < 40) return;
  for (const owner of await ownersOf(db)) await systemNote(db, owner, 'text', { title: 'LuKa Studio', body: wrong >= 60 ? 'محاولات دخول غلط كثيرة هالساعة: ' + wrong + '. الحماية توقفها، وإذا استمرت شيّك على السجل.' : 'حسابات جديدة كثيرة هالساعة: ' + made + '. إذا مو طبيعي، أوقف التسجيل من لوحة التحكم.' });
}

const DIGITS = 'app_code_digits';
/** How many digits the emailed code has (set in Supabase, learned from the last one that worked). */
export async function codeDigits(db) {
  const n = Number(((await db.select('settings', 'select=value&key=eq.' + DIGITS + '&limit=1').catch(() => [])) || [])[0]?.value);
  return n >= 6 && n <= 10 ? n : 8;
}
export async function learnDigits(db, n) { if (n !== await codeDigits(db)) await db.upsert('settings', [{ key: DIGITS, value: String(n) }], { onConflict: 'key', returning: false }); }
