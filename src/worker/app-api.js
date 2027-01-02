// Endpoints for the LuKa iPhone app (/api/app/*). Kept apart from the website's routes.
// Listener accounts, likes, playlists and notification tokens live in the app_* tables.
import { smallCopy, smallOf } from './small-pictures.js';
import { watchRing } from './watch-ring.js';
import { sameArtist, videoOf } from './artist-add.js';
import { fileLink, isClosed, savedLink, shownLink, useFileKey, leaveFiles } from './closed-files.js';
import { presenceOf } from './message-actions.js';
import { joinPaths, joinPlan } from './join-files.js';
import { followedAmong, pageRunBy } from './ties.js';
import { APP_ICONS } from './brand.js';
import { dropPictures } from './old-pictures.js';
import { sameOrWhole } from './same.js';
import { ringCatalog } from './live-notes.js';
import { byName, plain } from './find-names.js';
import { countryOf, keepCountry } from './account-about.js';
import { NO_VPN, overVpn } from './vpn.js';
import { PHONE_FULL, phoneFull } from './phone-accounts.js';
import { handlePhone, phoneOpen, rightStepCode, sendStepCode, shownPhone, stepPhone, tellTicket, whatsappHook } from './phone.js';
import { handleOutside, nameOfWay, noMail, openWays, shownMail } from './outside.js';
import { badge, markAs } from './badge.js';
import { HANDLE_STYLE, handleCompany, handleLine, handleSpecialAccess, MUSIC_MARK, isOfficial, labelsOf, OFFICIAL_MARK } from './labels.js';
import { catalogChanges } from './catalog-delta.js';
import { codeDigits, learnDigits, maySendCode, noteSecurity, tries, warnOfTries, leaked, weakPassword, whoIsAsking } from './account-guard.js';
import { profileLook } from './judge.js';
import { handleSafetyAdmin } from './safety-admin.js';
import { isRestricted } from './restricts.js';
import { noticeOf, notTaken } from './requests.js';
import { closeAppeal, waveMoved, waveReportsDone } from './wave-appeals.js';
import { systemNote } from './system-notes.js';
import { HOLD, keptUpdates, release, stageOf, stopIfBroken, updateFor } from './app-releases.js';
import { handleSecurity, useBackupCode } from './account-security.js';
import { dropIdPhotos, handleVerify } from './verify.js';
import { contentIdApi } from './content-id.js';
import { songRights } from './rights.js';
import { alikeTracks } from './vectors.js';
import { awayFor } from './out-of-sight.js';
import { blockBetween, blockersOf, lockedOnes, pausedOnes, sure } from './blocks.js';
import { FONTS, langOf, profileData, profileHtml, waveData, waveHtml } from './profile-page.js';
import { ringChange } from './live-changes.js';
import { changed, noteChange, tooSoon } from './name-rules.js';
import { WAVE_FACE, waveFace, wavesStart } from './faces.js';
import { handleSongFile, songFilesApi } from './song-files.js';
import { withMoves } from './chart.js';
import { consumeRateLimit } from './rate-limit.js';
import { openArtists, openSongs, songFor } from './song-gate.js';
import { createSupabase, createSupabaseStorage } from './supabase-db.js';
import { handleAudioImport, needsSignIn, signInRefused, signInState, signInWorks, soundKind } from './audio-import.js';
import { bannedOnes, handlePowerAdmin } from './powers.js';
import { ringUpdate, ringingAlerts, shutLive } from './live-notes.js';
import { readConfig, saveConfig, switchOn } from './app-config.js';
import { aiReply, supportAiOn } from './support-ai.js';
import { handleExtras, studioArtistOf, extrasRound } from './app-extras.js';
import { handleWaves } from './app-waves.js';
import { handleSocial } from './app-social.js';
import { gateFiles, noteBadFile, protectionReport } from './file-check.js';
export { extrasRound };

const SESSION_DAYS = 90;
const encoder = new TextEncoder();

const reply = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  }
});
const fail = (message, status = 400) => reply({ error: message }, status);
const text = (value, max) => String(value ?? '').trim().slice(0, max);

const toBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromBase64 = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

// A password nobody has: checked when there's no account (or no password) by that name.
const NOBODY = 'pbkdf2$100000$bHVrYS1ub2JvZHktc2FsdA==$' + 'A'.repeat(43) + '=';
async function hashPassword(password, salt = crypto.getRandomValues(new Uint8Array(16)), rounds = 100000) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256);
  return `pbkdf2$${rounds}$${toBase64(salt)}$${toBase64(bits)}`;
}

async function passwordMatches(password, stored) {
  const [kind, rounds, salt, expected] = String(stored || '').split('$');
  if (kind !== 'pbkdf2' || !salt || !expected) return false;
  const fresh = (await hashPassword(password, fromBase64(salt), Number(rounds))).split('$')[3];
  if (fresh.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < fresh.length; i++) diff |= fresh.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return toBase64(digest).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function startSession(db, listenerId, request = null, by = null) {
  // A locked account (under 13, or banned) gets no new session.
  const lock = ((await sure(() => db.select('app_listeners', 'select=locked&id=eq.' + Number(listenerId) + '&limit=1'))) || [])[0]?.locked;
  if (lock) { const e = new Error(lock === 'ban' ? 'This account is suspended.' : 'This account can\u2019t be used.'); e.locked = true; throw e; }
  if (await phoneFull(db, request, sha256, listenerId)) { const e = new Error(PHONE_FULL); e.locked = true; throw e; }
  const token = toBase64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  const who = request ? await whoIsAsking(request) : null;
  // A paused account is back the moment it's signed in to.
  await db.remove('app_paused', 'account_id=eq.' + Number(listenerId), { returning: false }).catch(() => {});
  await db.insert('app_sessions', { token_hash: await sha256(token), listener_id: listenerId, expires_at: expires, made_by: by, place: who?.place || null, ...(deviceOf(request) || {}) });
  if (who) await noteSecurity(db, 'signin', { account: listenerId, who });
  // Twenty phones at most: the ones opened longest ago are signed out.
  const old = (await db.select('app_sessions', 'select=token_hash&listener_id=eq.' + Number(listenerId) + '&order=created_at.desc&offset=20&limit=50').catch(() => [])) || [];
  if (old.length) await db.remove('app_sessions', 'token_hash=in.(' + old.map((x) => x.token_hash).join(',') + ')', { returning: false }).catch(() => {});
  return token;
}

/** The files of an account that's gone: its waves, comment pictures, voice notes and its picture. */
async function wipeFiles(env, id, avatar) {
  const storage = createSupabaseStorage(env);
  for (let round = 0; round < 20; round++) {
    // (Both rooms: what was sent before the closed one is moved there little by little.)
    const files = (await Promise.all(['luka-private', 'luka-media'].map((room) => storage.list('waves/' + Number(id) + '/', { limit: 100, room }).catch(() => [])))).flatMap((l) => l || []);
    const keys = files.map((f) => 'waves/' + Number(id) + '/' + f.name).filter((k) => !k.endsWith('/'));
    if (!keys.length) break;
    await storage.removeMany(keys).catch(() => {});
  }
  if (/^\/media\/listeners\//.test(avatar || '')) await storage.remove(avatar.slice('/media/'.length)).catch(() => {});
  // A picture of their ID, if one was waiting: it goes now, not with the next round.
  await dropIdPhotos(createSupabase(env), storage).catch(() => {});
}
/** What someone signed in from: the kind of phone, and whether it was a browser (every browser says "Mozilla"; the app doesn't). */
export function deviceOf(request) {
  const agent = request?.headers.get('user-agent') || ''; if (!agent) return null; const web = /mozilla/i.test(agent);
  return { phone: /ipad/i.test(agent) ? 'iPad' : /iphone/i.test(agent) || (!web && /cfnetwork|darwin/i.test(agent)) ? 'iPhone' : /android|okhttp/i.test(agent) ? 'Android' : 'Browser', web };
}
export async function listenerFrom(request, db) {
  const header = request.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token || token.length > 200) return null;
  const hash = encodeURIComponent(await sha256(token));
  // One trip: the session with its listener joined in (every signed-in request starts here).
  const joined = await db.select('app_sessions', 'select=listener_id,expires_at,web,app_listeners(id,email,name,username,avatar_url,verified,born,locked,theme)&token_hash=eq.' + hash + '&limit=1').catch(() => null);
  // Someone who keeps using the app stays signed in (like big apps): a session used in its last
  // month gets another 90 days.
  const renew = async (session) => {
    // One from before devices were written down says what it is the next time it's used.
    const from = session.web === null ? deviceOf(request) : null;
    if (from) await db.update('app_sessions', 'token_hash=eq.' + hash + '&web=is.null', from, { returning: false }).catch(() => {});
    if (new Date(session.expires_at).getTime() - Date.now() > 30 * 86400000) return;
    await db.update('app_sessions', 'token_hash=eq.' + hash, { expires_at: new Date(Date.now() + SESSION_DAYS * 86400000).toISOString() }, { returning: false }).catch(() => {});
  };
  if (joined) {
    const session = joined[0];
    if (!session || new Date(session.expires_at).getTime() < Date.now()) return null;
    const person = Array.isArray(session.app_listeners) ? session.app_listeners[0] : session.app_listeners;
    if (person) { if (person.locked) return null; await renew(session); return person; }
  }
  const rows = await db.select('app_sessions', 'select=listener_id,expires_at&token_hash=eq.' + hash + '&limit=1');
  const session = rows?.[0];
  if (!session || new Date(session.expires_at).getTime() < Date.now()) return null;
  const people = await db.select('app_listeners', 'select=id,email,name,username,avatar_url,verified,born,locked,theme&id=eq.' + Number(session.listener_id) + '&limit=1');
  if (!people?.[0] || people[0].locked) return null;
  await renew(session);
  return people[0];
}

// `born` only when the row was read with it: true when the birthday was given (the app asks once if false).
/** The first account used on this phone (what the app kept before accounts had their own belongs to it), and when it was made. */
async function firstOn(db, began, people) {
  if (began === undefined) return null; // Couldn't be read: the app asks again the next time.
  const id = Number(began?.listener_id) || 0;
  const it = id && (people.find((p) => Number(p.id) === id) || (await db.select('app_listeners', 'select=id,created_at&id=eq.' + id + '&limit=1').catch(() => []))?.[0]);
  const one = it || [...people].sort((a, b) => a.id - b.id)[0];
  return one ? { id: Number(one.id), since: one.created_at || '' } : null;
}
/** A month and year of birth, or null when they aren't ones. */
function bornOf(data) {
  const year = Number(data.year); const month = Number(data.month); const now = new Date();
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || year < now.getUTCFullYear() - 110 || year > now.getUTCFullYear()) return null;
  // Whole years, counting the birthday month as not yet reached (never older than they are).
  const age = now.getUTCFullYear() - year - (now.getUTCMonth() + 1 <= month ? 1 : 0);
  return { born: `${year}-${String(month).padStart(2, '0')}-01`, young: age < 13, teen: age < 18 };
}
/** 13 to 17 start private, with messages only from people they follow and no downloads. */
const bornSettings = (db, me, birth) => (birth.teen ? db.upsert('app_wave_settings', [{ account_id: me, private: true, messages: 'followers', downloads: false }], { onConflict: 'account_id', returning: false }).catch(() => {}) : null);
const publicListener = (listener) => ({ id: listener.id, email: shownMail(listener.email), name: listener.name, username: listener.username || '', avatar: listener.avatar_url || '', verified: badge(listener), ...(listener.born !== undefined ? { born: Boolean(listener.born) } : {}), ...(listener.theme !== undefined ? { theme: listener.theme || null } : {}) });

// @usernames like Snapchat/Instagram: 1 to 10 letters or numbers, dot and _ allowed inside; one name for one listener or artist.
const USERNAME_MAX = 10;
// The first letter may be a capital (Luka); the rest is small. Taken or not ignores case.
const cleanHandle = (v) => { const h = String(v || '').trim().replace(/^@/, ''); return h.charAt(0) + h.slice(1).toLowerCase(); };
const likeHandle = (v) => encodeURIComponent(String(v).replace(/[\\%_*]/g, '\\$&'));
const USERNAME = /^(?=.{1,10}$)[A-Za-z0-9](?:[a-z0-9._]*[a-z0-9])?$/;
function usernameBase(name) {
  const low = String(name || '').toLowerCase();
  const latin = low.replace(/[^a-z0-9 ._]+/g, ' ');
  const AR = { 'ا': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'th', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a', 'ة': 'h', 'أ': 'a', 'إ': 'e', 'آ': 'a' };
  const raw = /[a-z]{2}/.test(latin) ? latin : [...low].map((c) => AR[c] ?? c).join('');
  return raw.replace(/[^a-z0-9._]+/g, '').slice(0, USERNAME_MAX).replace(/^[._]+|[._]+$/g, '');
}
async function usernameTaken(db, name, exceptListener = 0, exceptArtist = 0, email = '') {
  const n = likeHandle(name);
  if (await heldName(db, name, exceptListener, email)) return true;
  const [a, b] = await Promise.all([
    db.select('app_listeners', 'select=id&username=ilike.' + n + '&limit=2').catch(() => []),
    db.select('app_artists', 'select=id&or=(username.ilike.' + n + ',wave_username.ilike.' + n + ')&limit=3').catch(() => []),
  ]);
  if ((a || []).some((r) => Number(r.id) !== Number(exceptListener)) || (b || []).some((r) => Number(r.id) !== Number(exceptArtist))) return true;
  // An artist's @username with numbers after it (abusaud1) is never given to anyone else.
  return artistLookalike(db, name, exceptArtist);
}
/** A name kept for who it belongs to (app_held_names), however it's written: rotana, Rotana, r.o.tana, rotana_1. */
async function heldName(db, name, account = 0, email = '') {
  const said = String(name || '').toLowerCase(); const plain = said.replace(/[^a-z0-9]/g, ''); const base = plain.replace(/\d+$/, ''); if (!base) return false;
  const rows = (await db.select('app_held_names', 'select=name,account_id,door&name=in.(' + [...new Set([plain, base])].join(',') + ')').catch(() => [])) || [];
  // Signing up on an email of their own domain opens it, written exactly as it's kept. (`email` '?': before an email is given.)
  if (rows.some((r) => r.door && r.name === said && !r.account_id && (email === '?' || mailDomain(email) === r.door))) return false;
  return rows.some((r) => !Number(account) || Number(r.account_id) !== Number(account));
}
const mailDomain = (email) => { const parts = String(email || '').toLowerCase().split('@'); return parts.length === 2 ? parts[1] : ''; };
async function artistLookalike(db, name, exceptArtist = 0) {
  const base = String(name || '').replace(/[._]*\d+$/, '');
  if (!base || base === String(name)) return false;
  const rows = await db.select('app_artists', 'select=id&username=ilike.' + likeHandle(base) + '&limit=2').catch(() => []);
  return (rows || []).some((r) => Number(r.id) !== Number(exceptArtist));
}
// Artists (verified pages) may keep longer @usernames, up to 24.
const ARTIST_USERNAME = /^(?=.{1,24}$)[A-Za-z0-9](?:[a-z0-9._]*[a-z0-9])?$/;
async function freeUsername(db, name, fallback = 'listener') {
  let base = usernameBase(name);
  if (!base) base = fallback;
  // The name belongs to an artist: a listener doesn't get it with a number after it.
  if (fallback !== 'artist' && (await db.select('app_artists', 'select=id&username=ilike.' + likeHandle(base) + '&limit=1').catch(() => []))?.length) base = fallback;
  // A few tries only: each asks the database, and beside an artist's own @name every number is refused (artist, artist1, artist2…).
  for (let i = 0; i < 6; i++) {
    const tail = i ? String(i) : '';
    const candidate = base.slice(0, USERNAME_MAX - tail.length).replace(/[._]+$/, '') + tail;
    if (!(await usernameTaken(db, candidate))) return candidate;
  }
  return Date.now().toString(36).slice(-USERNAME_MAX);
}
// "Email or @username" on the log-in screen: finds the account's email for a username.
async function emailFor(db, input) {
  const value = String(input || '').trim().toLowerCase();
  if (value.includes('@') && !value.startsWith('@')) return value;
  const handle = value.replace(/^@/, '');
  if (!handle || handle.length > 24) return '';
  const rows = await db.select('app_listeners', 'select=email&username=ilike.' + likeHandle(handle) + '&limit=1').catch(() => []);
  if (rows?.[0]?.email) return String(rows[0].email).toLowerCase();
  // An artist's @username opens the account linked to the artist page.
  const artist = (await db.select('app_artists', 'select=account_id&or=(username.ilike.' + likeHandle(handle) + ',wave_username.ilike.' + likeHandle(handle) + ')&account_id=not.is.null&listener_page=eq.0&limit=1').catch(() => []))?.[0];
  if (!artist) return '';
  const owner = (await db.select('app_listeners', 'select=email&id=eq.' + Number(artist.account_id) + '&limit=1').catch(() => []))?.[0];
  return String(owner?.email || '').toLowerCase();
}
const maskEmail = (email) => String(email).replace(/^(.)(.*)(.@.*)$/, (_, a, mid, b) => a + '*'.repeat(Math.min(mid.length, 6)) + b);
const validEmail = (value) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(value);

async function body(request) {
  try { return (await request.json()) ?? {}; } catch { return {}; }
}

/** Answers /api/app/* requests, or returns null when the path is not one of them. */

// GitHub's own sign-in for workflows (OIDC): the "Pull audio" workflow proves it is this repository's,
// so no password has to be stored anywhere.
const GITHUB_ISSUER = 'https://token.actions.githubusercontent.com';
let githubKeys = null;
const b64url = (value) => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4)), (c) => c.charCodeAt(0));
export async function fromOurWorkflow(request) {
  const token = String(request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const [head, payload, signature] = token.split('.');
  if (!head || !payload || !signature) return false;
  try {
    const header = JSON.parse(new TextDecoder().decode(b64url(head)));
    const claims = JSON.parse(new TextDecoder().decode(b64url(payload)));
    if (claims.iss !== GITHUB_ISSUER || claims.aud !== 'lukahere.com' || claims.repository !== 'f7ly/luka-website') return false;
    // Only what's on main speaks for us, never a branch or a pull request.
    if (claims.ref !== 'refs/heads/main' || /^pull_request/.test(claims.event_name || '')) return false;
    if (!claims.exp || claims.exp * 1000 < Date.now()) return false;
    if (!githubKeys || githubKeys.at < Date.now() - 3600000) {
      const jwks = await (await fetch(GITHUB_ISSUER + '/.well-known/jwks')).json();
      githubKeys = { at: Date.now(), keys: jwks.keys || [] };
    }
    const jwk = githubKeys.keys.find((k) => k.kid === header.kid);
    if (!jwk || header.alg !== 'RS256') return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(signature), encoder.encode(head + '.' + payload));
  } catch {
    return false;
  }
}

// Work that goes on after the answer is sent (LuKa AI writing its reply).
const later = (ctx, job) => { if (ctx?.waitUntil) ctx.waitUntil(job.catch(() => {})); else job.catch(() => {}); };

// Errors from the app (crashes, screens that failed to draw) and from this server land in one list,
// counted by kind, so they get fixed before people have to report them. Shown in LuKa Studio.
const placeOf = (p) => String(p || '').replace(/\/\d+/g, '/:id').slice(0, 200);
// The keys inside addresses (upload links and the like) are never kept.
export const noKeys = (s) => String(s || '').replace(/([?&](?:token|apikey|api_key|key|signature|sig|x-amz-[a-z-]+)=)[^\s&"',;)}\]]+/gi, '$1…').replace(/eyJ[\w-]{8,}\.[\w-]+(?:\.[\w-]*)?/g, '…');
// The phone's network dropping, in any of the ways phones say it: one kind for each place, not a fault of ours.
const DROP = /network connection was lost|network dropped|network request failed|offline|internet connection|timed? ?out|could not connect|NSURLErrorDomain|fetch failed|failed to fetch|load failed/i;
async function logError(db, e) {
  try {
    e = { ...e, message: noKeys(e.message), stack: e.stack ? noKeys(e.stack) : null };
    if (e.source === 'app' && DROP.test(e.message)) e = { ...e, source: 'network', message: 'Network dropped', stack: null };
    const frame = String(e.stack || '').split('\n').map((l) => l.trim()).find((l) => l.startsWith('at ')) || '';
    const fingerprint = await sha256([e.source, String(e.message || '').replace(/\d+/g, '#').slice(0, 200), frame.replace(/[-.][0-9a-f]{8,}\.js/g, '.js').replace(/:\d+:\d+/g, ''), e.place || ''].join('|'));
    await db.rpc('app_error_log', { p_fingerprint: fingerprint, p_source: e.source, p_message: String(e.message || 'Unknown error'), p_stack: e.stack ? String(e.stack) : null, p_place: e.place || null, p_account: e.account || null, p_device: e.device || null, p_version: e.version || null, p_platform: e.platform || null });
  } catch { /* never let logging break anything */ }
}


// How app updates are being released: { start, runtimes: { [runtime]: { id, percent, since } }, rollback: { [runtime]: { of, id, at } } }.
async function readRollout(db) {
  try { return JSON.parse(((await db.select('settings', 'select=value&key=eq.app_rollout&limit=1')) || [])[0]?.value || '{}') || {}; } catch { return {}; }
}
const saveRollout = (db, value) => db.upsert('settings', [{ key: 'app_rollout', value: JSON.stringify(value) }], { onConflict: 'key', returning: false }).catch(() => {});

// Following: a private account is asked first (like TikTok), and each new follower is told about once a day.
const isPrivateAccount = async (db, id) => ((await sure(() => db.select('app_wave_settings', 'select=private&account_id=eq.' + id + '&limit=1'))) || [])[0]?.private === true;
async function tellFollower(db, to, from, who, asks = false) {
  const said = ((who?.name || who?.username || 'Someone') + (asks ? ' 👤 asked to follow you' : ' 👤 started following you')).slice(0, 140);
  const link = asks ? '/wave-requests' : '/wave-profile?kind=person&id=' + from;
  const dup = ((await db.select('app_alerts', 'select=id&listener_id=eq.' + to + '&body=eq.' + encodeURIComponent(said) + '&created_at=gt.' + new Date(Date.now() - 864e5).toISOString() + '&limit=1').catch(() => [])) || []).length;
  if (!dup) await db.insert('app_alerts', { title: 'LuKa Waves', body: said, listener_id: to, link }, { returning: false });
}
async function askToFollow(db, ctx, me, owner, artistId) {
  await db.upsert('app_follow_requests', [{ requester_id: me, owner_id: owner, artist_id: artistId }], { onConflict: 'requester_id,owner_id', returning: false });
  const who = ((await db.select('app_listeners', 'select=name,username&id=eq.' + me + '&limit=1').catch(() => [])) || [])[0];
  later(ctx, tellFollower(db, owner, me, who, true));
}

// The whole catalog: artists and every published song with its own audio.
async function readCatalog(db, lean) {
  const trackQuery = 'select=id,artist_id,kind,title,' + 'description,media_url,artwork_url,artwork_ratio,youtube_id,from_release,released_at,sort_order,created_at,color,canvas_url,mood,early_until,private,publish_at,explicit,genre,with_ids,instagram_audio&published=eq.1&media_url=neq.&order=sort_order.asc,released_at.desc.nullslast,created_at.desc,id.desc';
  // In one trip, in order, with only the videos' descriptions; page by page when that isn't there.
  const byPages = async () => (await Promise.all([0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000].map((offset) => db.select('app_tracks', trackQuery + '&limit=1000&offset=' + offset)))).flatMap((page) => page || []);
  const [banned, everyArtist, settings, listenerRows, songs] = await Promise.all([
    sure(() => bannedOnes(db)),
    db.select('app_artists', 'select=id,name,username,bio,avatar_url,cover_url,channel_url,verified,owner,sort_order,subscribers,listener_page,account_id&published=eq.1&order=sort_order.asc,created_at.asc'),
    db.select('settings', 'select=key,value&key=in.(app_config)'),
    db.select('app_artist_listeners', 'select=artist_id,listeners').catch(() => []),
    ...(lean ? [db.rpc('app_catalog_songs').then((r) => (Array.isArray(r) ? r : byPages())).catch(byPages)] : [byPages()]),
  ]);
  // Songs still early for followers stay out of the public list until then (followers see them on the artist page).
  const nowIso = new Date().toISOString();
  // A banned account's page and songs aren't there at all, and are back as they were once it isn't.
  const gone = new Set((everyArtist || []).filter((a) => banned.has(Number(a.account_id))).map((a) => Number(a.id)));
  // An artist added from LuKa Studio shows once a song of theirs can be played, not as an empty page before that.
  const heardFrom = new Set(songs.map((t) => Number(t.artist_id)));
  const artistRows = (everyArtist || []).filter((a) => !gone.has(Number(a.id)) && (a.account_id || heardFrom.has(Number(a.id))));
  const tracks = songs.filter((t) => !gone.has(Number(t.artist_id)) && (!t.early_until || t.early_until < nowIso) && !Number(t.private) && (!t.publish_at || t.publish_at < nowIso));
  // Monthly listeners in the app (phones that played the artist in the last 28 days).
  const heard = new Map((listenerRows || []).map((r) => [Number(r.artist_id), Number(r.listeners)]));
  // Listeners' upload pages show as the listener (their current name, picture and @username).
  const uploaderIds = (artistRows || []).filter((a) => Number(a.listener_page) && a.account_id).map((a) => Number(a.account_id));
  const uploaders = uploaderIds.length ? new Map(((await db.select('app_listeners', 'select=id,name,username,avatar_url&id=in.(' + uploaderIds.join(',') + ')').catch(() => [])) || []).map((p) => [Number(p.id), p])) : new Map();
  const artists = (artistRows || []).map((a) => {
    const who = Number(a.listener_page) ? uploaders.get(Number(a.account_id)) : null;
    return { ...a, ...(who ? { name: who.name, username: who.username || '', avatar_url: who.avatar_url || a.avatar_url } : {}), listeners: heard.get(Number(a.id)) || 0 };
  });
  const config = (settings || []).find((row) => row.key === 'app_config')?.value || '{}';
  for (const t of tracks) { if (!t.with_ids?.length) delete t.with_ids; if (!t.instagram_audio) delete t.instagram_audio; }
  // Only videos show their description in the app; the songs' are long and half of the whole answer.
  if (lean) for (const t of tracks) { if (t.kind !== 'video') delete t.description; for (const k of ['early_until', 'publish_at', 'private']) if (!t[k]) delete t[k]; }
  return { artists: artists || [], tracks, app_config: config };
}
// The answer for newer apps, kept ready where this runs (beside the database) until something changes, and
// for a minute at most (early and scheduled songs come out by the clock). Its mark is worked out from what's
// in it, so a change that touches nothing the app shows downloads nothing.
let catalogReady = null; let catalogComing = null;
const shelf = () => { try { return globalThis.caches?.default || null; } catch { return null; } };
const shelfKey = (version) => 'https://app.lukahere.com/__catalog/' + encodeURIComponent(version);
// How long the database is waited for when there's a copy to give instead.
const PATIENCE = 1500;
/** The last one built, here or in the cache beside it; null when there's none. */
async function lastCatalog() {
  if (catalogReady) return catalogReady;
  const kept = await shelf()?.match(shelfKey('last')).catch(() => null); if (!kept) return null;
  try { return { mark: kept.headers.get('x-mark'), listeners: JSON.parse(kept.headers.get('x-listeners') || '{}'), text: await kept.text() }; } catch { return null; }
}
/** The catalog; the last one when the database is slow to say or doesn't, and the new one comes behind it. */
export async function leanCatalog(env, db, ctx, patience = PATIENCE) {
  let bell; const slow = new Promise((r) => { bell = setTimeout(() => r(null), patience); });
  const now = freshCatalog(env, db, ctx);
  try { const got = await Promise.race([now, slow]); if (got) return got; } catch (problem) { const last = await lastCatalog(); if (last) return last; throw problem; } finally { clearTimeout(bell); }
  const last = await lastCatalog(); if (!last) return now;
  ctx?.waitUntil?.(now.catch(() => {})); if (!ctx?.waitUntil) now.catch(() => {});
  return last;
}
async function freshCatalog(env, db, ctx) {
  const rows = await db.select('settings', 'select=value&key=eq.catalog_version&limit=1').catch(async () => { if (await lastCatalog()) throw new Error('The database did not answer.'); return []; });
  const version = String((rows || [])[0]?.value || '0');
  // After a quiet spell this copy starts empty: the last one built is still in the cache beside it.
  if (catalogReady?.version !== version && !(catalogComing?.version === version)) {
    const kept = await shelf()?.match(shelfKey(version)).catch(() => null);
    if (kept) { try { catalogReady = { version, at: 0, mark: kept.headers.get('x-mark'), listeners: JSON.parse(kept.headers.get('x-listeners') || '{}'), text: await kept.text() }; } catch { /* built again below */ } }
  }
  const ready = catalogReady?.version === version ? catalogReady : null;
  if (ready && Date.now() - ready.at < 60000) return ready;
  if (catalogComing?.version === version) return ready || catalogComing.job;
  const job = (async () => {
    const data = await readCatalog(db, true);
    // Monthly listeners move all day: they come along with "same" and never cause a full download.
    const listeners = Object.fromEntries(data.artists.map((a) => [a.id, a.listeners]));
    const mark = (await sha256(JSON.stringify({ ...data, artists: data.artists.map((a) => ({ ...a, listeners: 0 })) }))).slice(0, 20);
    catalogReady = { version, at: Date.now(), mark, listeners, text: JSON.stringify({ ...data, mark }) };
    const put = shelf()?.put(shelfKey(version), new Response(catalogReady.text, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=86400', 'x-mark': mark, 'x-listeners': JSON.stringify(listeners) } }));
    if (put) ctx?.waitUntil?.(put.catch(() => {}));
    const last = shelf()?.put(shelfKey('last'), new Response(catalogReady.text, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=604800', 'x-mark': mark, 'x-listeners': JSON.stringify(listeners) } }));
    if (last) ctx?.waitUntil?.(last.catch(() => {}));
    // Kept by its mark too, for the phones that will still have it when the next one comes.
    const byMark = shelf()?.put(shelfKey('mark:' + mark), new Response(catalogReady.text, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=1209600' } }));
    if (byMark) ctx?.waitUntil?.(byMark.catch(() => {}));
    return catalogReady;
  })();
  catalogComing = { version, job };
  const done = job.finally(() => { if (catalogComing?.job === job) catalogComing = null; });
  // A minute old and nothing changed: that one at once, the fresh one behind it for the next to ask.
  if (ready) { const quiet = done.catch(() => {}); ctx?.waitUntil?.(quiet); return ready; }
  return done;
}

// What changed between two copies, worked out once for all the phones with the older one.
const changesReady = new Map();
async function catalogSince(have, whole, mark) {
  if (!/^[a-f0-9]{20}$/.test(have || '')) return null;
  const key = have + mark; if (changesReady.has(key)) return changesReady.get(key);
  const kept = await shelf()?.match(shelfKey('mark:' + have)).catch(() => null); if (!kept) return null;
  let out = null; try { const c = catalogChanges(JSON.parse(await kept.text()), JSON.parse(whole)); out = c && JSON.stringify(c); } catch { /* the whole one goes */ }
  if (changesReady.size > 20) changesReady.delete(changesReady.keys().next().value); changesReady.set(key, out);
  return out;
}

export async function handleAppApi(request, env, url, ctx) {
  useFileKey(env);
  const asker = request.method !== 'GET' && env?.LIVE ? new Request(url.toString(), { headers: request.headers }) : null;
  const answer = await sameOrWhole(request, url.pathname, await appApi(request, env, url, ctx));
  if (asker && answer) { const db = createSupabase(env); ringChange({ env, ctx, db, method: request.method, path: url.pathname, status: answer.status, account: async () => Number((await listenerFrom(asker, db).catch(() => null))?.id) || 0 }); }
  return answer;
}
async function appApi(request, env, url, ctx) {
  const path = url.pathname;
  if (!path.startsWith('/api/app/')) return null;
  const method = request.method;
  const db = ringingAlerts(createSupabase(env), env, ctx);

  try {
    // How the codes sent on WhatsApp went (see phone.js).
    if (path === '/api/app/whatsapp/webhook') return whatsappHook({ request, url, db, env });
    // The app checks its own address is reachable before using it.
    if (path === '/api/app/ping') return reply({ ok: true });
    // App switches and tests (see app-config.js); phones ask on launch and now and then.
    if (path === '/api/app/config' && method === 'GET') {
      const config = await readConfig(db);
      return new Response(JSON.stringify({ ...config, ways: [...(phoneOpen(env) ? ['phone'] : []), ...openWays(env)] }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60' } });
    }
    // Live: the signed-in phone's WebSocket, passed to its account's room.
    if (path === '/api/app/live') {
      if ((request.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return reply({ error: 'Expected a WebSocket.' }, 426);
      if (!env.LIVE) return reply({ error: 'Live is off.' }, 503);
      const [on, listener] = await Promise.all([switchOn(db, 'live'), listenerFrom(request, db).catch(() => null)]);
      if (!on) return reply({ error: 'Live is paused.' }, 503);
      if (!listener) return reply({ error: 'Sign in first.' }, 401);
      return env.LIVE.get(env.LIVE.idFromName('a' + Number(listener.id))).fetch(request);
    }
    // Speed measured on phones, summed up (launch time, each kind of request, sessions).
    if (path === '/api/app/metrics' && method === 'POST') {
      if (await consumeRateLimit(request, 'app-metrics', 120, 10 * 60)) return reply({ ok: true });
      const data = (await request.json().catch(() => null)) ?? {};
      const version = String(data.version || '').slice(0, 40);
      const list = (Array.isArray(data.items) ? data.items : []).slice(0, 60).filter((m) => ['launch', 'api', 'session', 'screen'].includes(m?.kind) && m.name);
      const n = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
      if (list.length) {
        const job = db.rpc('app_metrics_add', { p: list.map((m) => ({ kind: m.kind, name: String(m.name).replace(/\/\d+/g, '/:id').slice(0, 120), version, count: n(m.count, 10000), total: n(m.total, 6e8), slow: n(m.slow, 10000), errors: n(m.errors, 10000) })) }).catch(() => {});
        if (ctx?.waitUntil) ctx.waitUntil(job); else await job;
      }
      return reply({ ok: true });
    }
    // Errors the app caught on a phone (up to ten at a time).
    if (path === '/api/app/errors' && method === 'POST') {
      if (await consumeRateLimit(request, 'app-errors', 60, 10 * 60)) return reply({ ok: true });
      const data = (await request.json().catch(() => null)) ?? {};
      const list = Array.isArray(data.errors) ? data.errors.slice(0, 10) : [];
      const who = request.headers.get('authorization') ? await listenerFrom(request, db).catch(() => null) : null;
      const device = String(request.headers.get('x-luka-device') || '').slice(0, 80) || null;
      const jobs = list.filter((e) => e && e.message).map((e) => logError(db, {
        source: e.fatal ? 'app-crash' : 'app', message: String(e.message).slice(0, 500), stack: e.stack ? String(e.stack).slice(0, 4000) : null,
        place: e.place ? String(e.place).slice(0, 200) : null, account: who ? Number(who.id) : null, device,
        version: e.version ? String(e.version).slice(0, 40) : null, platform: e.platform ? String(e.platform).slice(0, 20) : null,
      }));
      jobs.push(stopIfBroken({ db, env, url, account: who?.id, errors: list, read: readRollout, save: saveRollout }).catch(() => {}));
      if (ctx?.waitUntil) ctx.waitUntil(Promise.all(jobs)); else await Promise.all(jobs);
      return reply({ ok: true });
    }
    // The catalog's change number (see bumpCatalog).
    if (path === '/api/app/version') return reply({ v: await catalogVersion(env) });
    if (path.startsWith('/api/app/verify')) {
      const asker = request.headers.get('authorization') ? await listenerFrom(request, db) : null;
      const said = await handleVerify({ path, method, request, db, env, listener: asker, me: Number(asker?.id) || 0, reply, fail, later: (job) => later(ctx, job) });
      if (said) return said;
    }
    // Pre-saves, lyrics, polls, questions, listen later and the rest (app-extras.js).
    const extra = await handleExtras(request, env, url, ctx, { db, listenerFrom, mediaUrl, bump: bumpCatalog });
    if (extra) return extra;
    // Comments, reposts, messages, profile extras, insights and uploads (app-social.js).
    const stopped = await gateFiles({ path, method, request, env, db, listenerFrom, fail });
    if (stopped) return stopped;
    const waves = await handleWaves(request, env, url, ctx, { db, listenerFrom, mediaUrl, handleTaken: usernameTaken, wipe: (id, avatar) => wipeFiles(env, id, avatar), music: { link: musicLink, linked: (id, before, row) => artistLinked(env, db, id, before, row), skipKey, storage: createSupabaseStorage }, bump: () => bumpCatalog(env) });
    if (waves) return waves;
    const social = await handleSocial(request, env, url, ctx, { db, listenerFrom, mediaUrl, bump: () => bumpCatalog(env) });
    if (social) return social;
    // Alerts the app shows on the phone by itself: new releases and messages from LuKa Studio.
    // ?after=<id> gives the newer ones; without it, just the newest id (nothing to show yet).
    if (path === '/api/app/alerts' && method === 'GET') {
      const after = Number(url.searchParams.get('after'));
      if (!Number.isFinite(after) || after < 0 || !url.searchParams.has('after')) {
        const last = (await db.select('app_alerts', 'select=id&order=id.desc&limit=1'))?.[0]?.id || 0;
        return reply({ last: Number(last), alerts: [] });
      }
      // Alerts for everyone, plus this listener's own (replies to their support tickets).
      const [me, first] = await Promise.all([request.headers.get('authorization') ? listenerFrom(request, db).catch(() => null) : null, db.select('app_alerts', 'select=id&order=id.desc&limit=1')]);
      const whose = me ? '&or=(listener_id.is.null,listener_id.eq.' + Number(me.id) + ')' : '&listener_id=is.null';
      // Where to start next time: the newest alert of all, so other people's alerts are skipped too. Asked first: one
      // that comes in while this is answered is found the next time, never skipped.
      const newest = Number(first?.[0]?.id || 0);
      const rows = (await db.select('app_alerts', 'select=id,title,body,item_id,ticket_id,link,note,created_at&id=gt.' + Math.floor(after) + whose + '&created_at=gt.' + new Date(Date.now() - 3 * 86400000).toISOString() + '&order=id.asc&limit=20')) || [];
      const last = rows.length >= 20 ? rows[rows.length - 1].id : Math.max(after, newest);
      return new Response(JSON.stringify({ last: Number(last), alerts: rows }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
    }
    // Audio files for YouTube frequencies, filled in by the "Pull audio" workflow so they play natively
    // (no pause in the background, lock-screen controls).
    if (path === '/api/app/audio/pending' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      // The YouTube sign-in has run out: nothing can be pulled, so nothing is tried until there's a new one.
      if ((await signInState(db)).expiredAt) return reply({ tracks: [], total: 0, signIn: 'expired' });
      // Only artists who agreed (their own channel or a written OK) get their sound copied.
      const okRows = (await db.select('app_artists', 'select=id,sort_order,audio_priority,auto_publish&audio_ok=eq.1&order=sort_order.asc,id.asc')) || [];
      const okArtists = okRows.map((a) => a.id);
      // Where songs go live by themselves, one that isn't live was taken down: nobody can play it, so it doesn't hold up the rest.
      const drafts = new Set(okRows.filter((a) => !Number(a.auto_publish ?? 1)).map((a) => a.id));
      const priority = new Map(okRows.filter((a) => a.audio_priority).map((a) => [a.id, new Date(a.audio_priority).getTime()]));
      if (!okArtists.length) return reply({ tracks: [] });
      // In order, one artist per puller: artists already complete have nothing left and are never
      // touched (only songs with no file are listed).
      // One question for everyone (not one each): past some fifty artists a question each went over what one
      // request may ask, and the songs of the last artists were never listed.
      const waiting = new Map(okArtists.map((id) => [Number(id), []]));
      for (let from = 0; from < 20000; from += 1000) {
        const rows = (await db.select('app_tracks', 'select=id,artist_id,youtube_id,title,published&artist_id=in.(' + okArtists.join(',') + ')&youtube_id=neq.&audio_tries=lt.3&or=(media_url.is.null,media_url.eq.)&order=released_at.desc.nullslast,id.desc&limit=1000&offset=' + from)) || [];
        for (const { published, ...t } of rows) if (Number(published) || drafts.has(t.artist_id)) waiting.get(Number(t.artist_id))?.push(t);
        if (rows.length < 1000) break;
      }
      const lists = [...waiting.values()];
      // Artists marked "pull first" in the dashboard go before everyone (the most recent mark first).
      // Same order as the dashboard's Audio files list (top to bottom); "pull first" artists go before it.
      const place = new Map(okArtists.map((id, i) => [id, i]));
      const ordered = lists.filter((list) => list.length)
        .sort((a, b) => (priority.get(b[0].artist_id) || 0) - (priority.get(a[0].artist_id) || 0) || place.get(a[0].artist_id) - place.get(b[0].artist_id));
      // Several pullers at once (?slot=0..slots-1): they share the one ordered list by the
      // song's own number, not its place: the list gets shorter while the others start, and a
      // place would then point at a song somebody else already has.
      const slots = Math.min(20, Math.max(0, Number(url.searchParams.get('slots')) || 0));
      if (slots) {
        const slot = Math.max(0, Number(url.searchParams.get('slot')) || 0);
        const mine = ordered.flat().filter((t) => Number(t.id) % slots === slot);
        return reply({ tracks: mine, artistId: mine[0]?.artist_id || null, artists: ordered.length });
      }
      // total: every song still waiting (the list itself stops at 300), so a run can tell it got somewhere.
      const all = ordered.flat();
      return reply({ tracks: all.slice(0, 300), total: all.length });
    }
    // Spotify songs still without their YouTube video: the matcher on GitHub finds them.
    if (path === '/api/app/spotify/unmatched' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const rows = (await db.select('app_tracks', 'select=id,artist_id,title,duration_ms&spotify_id=not.is.null&or=(youtube_id.is.null,youtube_id.eq.)&match_tries=lt.3&order=released_at.desc.nullslast&limit=400')) || [];
      const ids = [...new Set(rows.map((r) => Number(r.artist_id)))];
      const artists = ids.length ? (await db.select('app_artists', 'select=id,name,channel_url,topic_url&id=in.(' + ids.join(',') + ')')) || [] : [];
      const by = new Map(artists.map((a) => [Number(a.id), a]));
      return reply({ tracks: rows.map((r) => { const a = by.get(Number(r.artist_id)) || {}; return { id: r.id, title: r.title, seconds: Math.round((Number(r.duration_ms) || 0) / 1000), artist: String(a.name || '').split('|')[0].trim(), artistFull: a.name || '', links: [...splitLinks(a.channel_url), ...splitLinks(a.topic_url)] }; }) });
    }
    if (path === '/api/app/spotify/matched' && method === 'POST') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const items = ((await body(request)).items || []).slice(0, 500);
      let found = 0, merged = 0, missed = 0;
      for (const it of items) {
        const id = Number(it.id);
        const yt = String(it.youtubeId || '').replace(/[^\w-]/g, '').slice(0, 11);
        const row = (await db.select('app_tracks', 'select=id,artist_id,spotify_id,title,artwork_url,released_at,duration_ms,match_tries&id=eq.' + id + '&limit=1'))?.[0];
        if (!row) continue;
        if (yt.length !== 11) { await db.update('app_tracks', 'id=eq.' + id, { match_tries: Number(row.match_tries || 0) + 1 }, { returning: false }); missed++; continue; }
        const skipped = (await db.select('app_skipped_videos', 'select=youtube_id&youtube_id=eq.' + yt + '&limit=1').catch(() => []))?.length;
        if (skipped) { await db.update('app_tracks', 'id=eq.' + id, { match_tries: 3 }, { returning: false }); missed++; continue; }
        const twin = (await db.select('app_tracks', 'select=id,artist_id&youtube_id=eq.' + yt + '&limit=1'))?.[0];
        if (twin) {
          // The video is already in the app: it takes Spotify's details and the empty copy goes.
          await db.remove('app_tracks', 'id=eq.' + id, { returning: false });
          if (Number(twin.artist_id) === Number(row.artist_id)) await db.update('app_tracks', 'id=eq.' + Number(twin.id), { spotify_id: row.spotify_id, duration_ms: row.duration_ms, title: row.title, from_release: 1, ...(row.released_at ? { released_at: row.released_at } : {}), ...(row.artwork_url ? { artwork_url: row.artwork_url, artwork_ratio: 1 } : {}) }, { returning: false }).catch(() => {});
          merged++;
          continue;
        }
        await db.update('app_tracks', 'id=eq.' + id, { youtube_id: yt }, { returning: false });
        found++;
      }
      if (found) await kickPuller(env).catch(() => {});
      return reply({ found, merged, missed });
    }
    if (path === '/api/app/audio/cookies' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const rows = await db.select('app_private', 'select=value&key=eq.youtube_cookies&limit=1');
      return new Response(rows?.[0]?.value || '', { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
    }
    // "Help and support" inside the app: a ticket in LuKa Studio, the same as the website's contact form.
    // The listener's own tickets: the list, one conversation, and replying from the app.
    if (path === '/api/app/support' && method === 'GET') {
      const listener = await listenerFrom(request, db);
      if (!listener) return fail('Sign in first.', 401);
      const rows = (await db.select('tickets', 'select=id,status,message,user_replies,created_at,updated_at&listener_id=eq.' + Number(listener.id) + '&order=updated_at.desc&limit=50')) || [];
      return reply({ tickets: rows.map((tk) => {
        let list = []; try { list = JSON.parse(tk.user_replies || '[]'); } catch { /* none */ }
        if (!Array.isArray(list)) list = [];
        const lastOne = list[list.length - 1];
        return { id: tk.id, status: tk.status, preview: String((lastOne?.message) || tk.message || '').slice(0, 120), lastFrom: lastOne && (lastOne.sender === 'admin' || lastOne.type === 'admin' || lastOne.sender === 'ai') ? 'luka' : 'me', createdAt: tk.created_at, updatedAt: tk.updated_at };
      }) });
    }
    // A photo or a video for a support conversation, sent as the raw file. Returns where it is kept.
    if (path === '/api/app/support/upload' && method === 'POST') {
      const listener = await listenerFrom(request, db);
      if (!listener) return fail('Sign in first.', 401);
      if (await consumeRateLimit(request, 'app-support-upload', 40, 10 * 60)) return fail('Slow down a little.', 429);
      const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const kinds = { 'image/jpeg': ['jpg', 'image'], 'image/png': ['png', 'image'], 'image/webp': ['webp', 'image'], 'image/gif': ['gif', 'image'], 'image/heic': ['heic', 'image'], 'video/mp4': ['mp4', 'video'], 'video/quicktime': ['mov', 'video'] };
      const kind = kinds[type];
      if (!kind) return fail('Send a photo or a video.', 415);
      const size = Number(request.headers.get('content-length') || 0);
      const max = (kind[1] === 'video' ? 50 : 12) * 1024 * 1024;
      if (size > max) return fail(kind[1] === 'video' ? 'The video is too big (50 MB at most).' : 'The photo is too big.', 413);
      const bytes = await request.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > max) return fail('The file is too big.', 413);
      const key = `tickets/${crypto.randomUUID()}.${kind[0]}`;
      await createSupabaseStorage(env).upload(key, bytes, { contentType: type });
      return reply({ url: `/media/${key}`, kind: kind[1] });
    }
    const ticketMatch = path.match(/^\/api\/app\/support\/(\d+)(\/reply|\/typing)?$/);
    if (ticketMatch) {
      const listener = await listenerFrom(request, db);
      if (!listener) return fail('Sign in first.', 401);
      const id = Number(ticketMatch[1]);
      const tk = (await db.select('tickets', 'select=*&id=eq.' + id + '&listener_id=eq.' + Number(listener.id) + '&limit=1'))?.[0];
      if (!tk) return fail('Not found.', 404);
      let list = []; try { list = JSON.parse(tk.user_replies || '[]'); } catch { /* none */ }
      if (!Array.isArray(list)) list = [];
      // The listener is typing: LuKa Studio sees "typing…" for a few seconds.
      if (ticketMatch[2] === '/typing' && method === 'POST') {
        await db.update('tickets', 'id=eq.' + id, { user_typing_at: new Date().toISOString() }, { returning: false });
        return reply({ ok: true });
      }
      if (!ticketMatch[2] && method === 'GET') {
        const messages = [{ from: 'me', message: tk.message, image: shownLink(tk.image_url || '', url.origin), at: tk.created_at }];
        if (tk.admin_reply && !list.some((r) => r.sender === 'admin' && String(r.message || '') === String(tk.admin_reply))) messages.push({ from: 'luka', message: tk.admin_reply, image: shownLink(tk.admin_image_url || '', url.origin), at: tk.admin_reply_at || tk.updated_at });
        for (const r of list) messages.push({ from: r.sender === 'ai' ? 'ai' : r.sender === 'admin' || r.type === 'admin' ? 'luka' : 'me', message: r.message || '', image: shownLink(r.image_url || '', url.origin), video: shownLink(r.video_url || '', url.origin), at: r.at });
        messages.sort((a, b) => new Date(a.at || 0) - new Date(b.at || 0));
        return new Response(JSON.stringify({ ticket: { id: tk.id, status: tk.status, createdAt: tk.created_at, lukaTyping: Boolean(tk.admin_typing_at && Date.now() - new Date(tk.admin_typing_at).getTime() < 4000), aiTyping: Boolean(tk.ai_thinking), aiMode: Boolean(tk.ai_mode), messages: messages.map((m) => ({ ...m, image: mediaUrl(env, url, m.image), video: mediaUrl(env, url, m.video || '') })) } }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
      }
      if (ticketMatch[2] && method === 'POST') {
        if (tk.status === 'closed') return fail('This ticket is closed.', 400);
        const data = await body(request);
        const message = text(data.message, 5000);
        const file = /^\/media\/tickets\/[A-Za-z0-9-]+\.(jpg|png|webp|gif|heic|mp4|mov)$/.test(String(data.file || '')) ? String(data.file) : '';
        const isVideo = /\.(mp4|mov)$/.test(file);
        if (!message && !file) return fail('Write your message.', 400);
        if (list.filter((r) => r.sender === 'visitor' && Date.now() - new Date(r.at).getTime() < 600000).length >= 10) return fail('Too many messages, try again in a few minutes.', 429);
        await db.rpc('app_ticket_say', { p_id: id, p_say: { sender: 'visitor', message, image_url: file && !isVideo ? file : '', video_url: isVideo ? file : '', at: new Date().toISOString() } });
        // While LuKa AI handles the ticket it stays "open" for it; once handed over it waits for the developer.
        await db.update('tickets', 'id=eq.' + id, { status: tk.ai_handoff ? 'in_progress' : 'open', user_typing_at: null, updated_at: new Date().toISOString() }, { returning: false });
        if (tk.ai_mode) later(ctx, aiReply(env, id));
        return reply({ ok: true });
      }
      return fail('Not found.', 404);
    }
    if (path === '/api/app/support' && method === 'POST') {
      // Sent from the listener's own account: the ticket shows their picture, name and badge.
      const listener = await listenerFrom(request, db);
      if (!listener) return fail('Sign in first.', 401);
      const data = await body(request);
      const message = text(data.message, 5000);
      if (!message) return fail('Write your message.', 400);
      // At most 5 messages from one account in 10 minutes.
      const since = new Date(Date.now() - 600000).toISOString();
      const recent = await db.select('tickets', 'select=id&listener_id=eq.' + Number(listener.id) + '&created_at=gt.' + since).catch(() => []);
      if ((recent || []).length >= 5) return fail('Too many messages, try again in a few minutes.', 429);
      const now = new Date().toISOString();
      const ai = await supportAiOn(env, db);
      const rows = await db.insert('tickets', { name: listener.name || 'Listener', email: '', subject: 'inquiry', message, image_url: '', status: 'open', listener_id: Number(listener.id), ai_mode: ai, created_at: now, updated_at: now });
      if (ai && rows?.[0]?.id) later(ctx, aiReply(env, rows[0].id));
      if (rows?.[0]?.id) later(ctx, tellTicket({ db, env, ticket: rows[0].id, account: listener.id, kind: 'ticket_new' }));
      return reply({ ok: true, ticketId: Number(rows?.[0]?.id) || 0 });
    }
    // Upright videos to check for Shorts (a workflow checks them from GitHub, where YouTube answers reliably).
    if (path === '/api/app/shorts/targets' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const rows = await db.select('app_tracks', 'select=id,youtube_id&youtube_id=neq.&artwork_ratio=lt.0.9&short_checked=eq.false&order=id.desc&limit=500');
      return reply({ tracks: (rows || []).map((r) => ({ id: r.id, youtubeId: r.youtube_id })) });
    }
    // Every published YouTube song, page by page, for the full check (YouTube's own Short page and the
    // length of the sound file).
    if (path === '/api/app/shorts/all' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
      const rows = (await db.select('app_tracks', 'select=id,youtube_id,media_url&published=eq.1&youtube_id=neq.&order=id.asc&limit=1000&offset=' + offset)) || [];
      return reply({ tracks: rows.map((r) => ({ id: r.id, youtubeId: r.youtube_id, media: mediaUrl(env, url, r.media_url) })) });
    }
    if (path === '/api/app/shorts' && method === 'POST') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const items = ((await body(request)).items || []).slice(0, 500).map((x) => ({ id: Number(x.id), youtubeId: String(x.youtubeId || ''), short: x.short === true ? true : x.short === false ? false : null })).filter((x) => x.id && x.youtubeId);
      return reply(await markShorts(db, items));
    }
    // YouTube subscribers for each artist's page. A workflow reads them with yt-dlp every 15 minutes
    // (channel link, or the YouTube Music / Topic link when there is no channel) and saves them here.
    // Channel reader (GitHub workflow with yt-dlp, no YouTube API quota): which links to read, and
    // the videos it found. Only new videos are added; nothing already in the app is touched.
    if (path === '/api/app/channels/targets' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const only = Number(url.searchParams.get('artist')) || 0;
      const rows = await db.select('app_artists', 'select=id,channel_url,topic_url&removed=not.is.true&or=(channel_url.neq.,topic_url.neq.)' + (only ? '&id=eq.' + only : '') + '&order=id.asc');
      return reply({ artists: (rows || []).map((a) => ({ id: a.id, channel: splitLinks(a.channel_url), topic: splitLinks(a.topic_url) })) });
    }
    if (path === '/api/app/channels' && method === 'POST') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const data = await body(request);
      const artist = (await db.select('app_artists', 'select=id,auto_publish&id=eq.' + Number(data.artist_id) + '&limit=1'))?.[0];
      if (!artist) return fail('Not found.', 404);
      const isStream = (title) => unwantedTitle(title);
      const seen = new Set();
      const videos = (Array.isArray(data.videos) ? data.videos : []).filter((v) => /^[\w-]{11}$/.test(String(v.id || '')) && !isStream(v.title) && !seen.has(v.id) && seen.add(v.id)).slice(0, 1500);
      const known = new Set(); const undated = [];
      for (let i = 0; i < videos.length; i += 500) {
        const chunk = videos.slice(i, i + 500).map((v) => '"' + v.id + '"').join(',');
        for (const row of (await db.select('app_tracks', 'select=id,youtube_id,released_at&youtube_id=in.(' + chunk + ')')) || []) { known.add(row.youtube_id); if (!row.released_at) undated.push(row); }
        for (const row of (await db.select('app_skipped_videos', 'select=youtube_id&youtube_id=in.(' + chunk + ')').catch(() => [])) || []) known.add(row.youtube_id);
      }
      // Oldest first, so the newest gets the highest number and shows on top.
      const fresh = videos.filter((v) => !known.has(v.id)).reverse();
      // Only asked which are new, to read their own names first.
      if (data.ask === true) return reply({ fresh: fresh.map((v) => v.id) });
      const dated = (v) => /^\d{4}-\d{2}-\d{2}/.test(String(v?.published || ''));
      // Songs here without their day get it (a few each hour), so old ones don't stand among the new.
      const byId = new Map(videos.map((v) => [v.id, v]));
      for (const row of undated.filter((x) => dated(byId.get(x.youtube_id))).slice(0, 20)) await db.update('app_tracks', 'id=eq.' + Number(row.id) + '&released_at=is.null', { released_at: byId.get(row.youtube_id).published }, { returning: false }).catch(() => {});
      const live = Number(artist.auto_publish ?? 1) ? 1 : 0;
      for (let i = 0; i < fresh.length; i += 1000) {
        await db.upsert('app_tracks', fresh.slice(i, i + 1000).map((v) => ({
          artist_id: artist.id, kind: 'frequency', title: String(v.title || 'Untitled').slice(0, 160), description: '',
          artwork_url: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, youtube_id: v.id,
          released_at: dated(v) ? v.published : null,
          published: live, from_release: v.release ? 1 : 0,
        })), { onConflict: 'youtube_id', returning: false });
      }
      // On request: songs of this artist already in the app go to the section their link says.
      let moved = 0;
      if (data.reclassify) {
        const want = new Map(videos.filter((v) => known.has(v.id)).map((v) => [v.id, v.release ? 1 : 0]));
        const ids = [...want.keys()];
        for (let i = 0; i < ids.length; i += 500) {
          const rows = (await db.select('app_tracks', 'select=id,youtube_id,from_release&artist_id=eq.' + Number(artist.id) + '&youtube_id=in.(' + ids.slice(i, i + 500).map((x) => '"' + x + '"').join(',') + ')')) || [];
          for (const flag of [0, 1]) {
            const change = rows.filter((r) => want.get(r.youtube_id) === flag && Number(r.from_release) !== flag).map((r) => r.id);
            if (change.length) { await db.update('app_tracks', 'id=in.(' + change.join(',') + ')', { from_release: flag }, { returning: false }); moved += change.length; }
          }
        }
      }
      await db.update('app_artists', 'id=eq.' + Number(artist.id), { synced_at: new Date().toISOString() }, { returning: false });
      if (fresh.length) later(ctx, kickPuller(env));
      return reply({ added: fresh.length, moved });
    }
    if (path === '/api/app/subscribers/targets' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const rows = await db.select('app_artists', 'select=id,channel_id,channel_url,topic_url&removed=not.is.true&or=(channel_url.neq.,topic_url.neq.,channel_id.neq.)&order=id.asc');
      return reply({ artists: (rows || []).map((a) => ({ id: a.id, url: a.channel_id ? 'https://www.youtube.com/channel/' + a.channel_id : (a.channel_url || a.topic_url) })) });
    }
    if (path === '/api/app/subscribers' && method === 'POST') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const items = ((await body(request)).items || []).filter((x) => Number(x.id) && Number(x.subscribers) > 0).slice(0, 200);
      const at = new Date().toISOString();
      for (const item of items) await db.update('app_artists', 'id=eq.' + Number(item.id), { subscribers: Math.round(Number(item.subscribers)), subscribers_at: at }, { returning: false });
      return reply({ saved: items.length });
    }
    // The numbers under an artist's name, read again while their page is open.
    const audienceMatch = path.match(/^\/api\/app\/artists\/(\d+)\/audience$/);
    if (audienceMatch && method === 'GET') {
      const id = Number(audienceMatch[1]);
      const [a, l] = await Promise.all([
        db.select('app_artists', 'select=subscribers&id=eq.' + id + '&limit=1').catch(() => []),
        db.select('app_artist_listeners', 'select=listeners&artist_id=eq.' + id + '&limit=1').catch(() => []),
      ]);
      return new Response(JSON.stringify({ subscribers: Number(a?.[0]?.subscribers) || 0, listeners: Number(l?.[0]?.listeners) || 0 }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
    }
    // Upright videos (Shorts): their usual thumbnails are the picture squeezed between black bars.
    // The workflow swaps in YouTube's full upright picture when it exists.
    if (path === '/api/app/covers/pending' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const rows = await db.select('app_tracks', 'select=id,youtube_id,artwork_url&artwork_ratio=lt.0.9&youtube_id=neq.&artwork_url=like.*i.ytimg.com*&artwork_url=not.like.*oar*&limit=500');
      return reply({ tracks: rows || [] });
    }
    if (path === '/api/app/covers' && method === 'POST') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const items = ((await body(request)).items || []).filter((x) => Number(x.id) && /^https:\/\/i\.ytimg\.com\/vi\/[\w-]{11}\/oar[\w]*\.jpg$/.test(x.artwork_url)).slice(0, 40);
      for (const item of items) await db.update('app_tracks', 'id=eq.' + Number(item.id), { artwork_url: item.artwork_url, color: '' }, { returning: false });
      return reply({ saved: items.length });
    }
    // Cover checker (workflow): each YouTube cover is looked at once. Black bars are cut off and the
    // clean picture is kept in storage with its exact shape, so the app shows it without guessing.
    if (path === '/api/app/covers/fit/pending' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const rows = await db.select('app_tracks', 'select=id,youtube_id,artwork_url,from_release&youtube_id=neq.&cover_checked=eq.false&published=eq.1&order=from_release.desc,artwork_ratio.desc.nullsfirst,id.desc&limit=300');
      return reply({ tracks: rows || [] });
    }
    const fitMatch = path.match(/^\/api\/app\/covers\/fit\/(\d+)(\/ok)?$/);
    if (fitMatch && method === 'POST') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const id = Number(fitMatch[1]);
      const ratio = Math.round(Number(url.searchParams.get('ratio')) * 1000) / 1000;
      if (!(ratio > 0.2 && ratio < 5)) return fail('Bad shape.', 400);
      if (fitMatch[2]) {
        // Nothing to cut: only the exact shape is saved.
        await db.update('app_tracks', 'id=eq.' + id, { artwork_ratio: ratio, cover_checked: true }, { returning: false });
        return reply({ ok: true });
      }
      if (!/^image\/jpeg/.test(request.headers.get('content-type') || '')) return fail('JPEG only.', 415);
      const bytes = await request.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > 3 * 1024 * 1024) return fail('Too big.', 413);
      const key = `covers/track-${id}-${crypto.randomUUID().slice(0, 8)}.jpg`;
      // The first `small` bytes are its small copy for lists. That one is kept first: whoever sees the cover finds it.
      const small = Number(url.searchParams.get('small')) || 0;
      if (!Number.isInteger(small) || small < 0 || small >= bytes.byteLength) return fail('Bad shape.', 400);
      const store = createSupabaseStorage(env);
      if (small) await store.upload(smallKey(key), bytes.slice(0, small), { contentType: 'image/jpeg' });
      await store.upload(key, bytes.slice(small), { contentType: 'image/jpeg' });
      await db.update('app_tracks', 'id=eq.' + id, { artwork_url: '/media/' + key, artwork_ratio: ratio, color: '', cover_checked: true }, { returning: false });
      return reply({ ok: true, url: '/media/' + key });
    }
    // Covers kept before there were small copies: where each one is, and where its small copy goes.
    if (path === '/api/app/covers/small' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const rows = await allRows(db, 'app_tracks', 'select=id,artwork_url&published=eq.1&artwork_url=like.' + encodeURIComponent('/media/covers/track-*') + '&order=id.desc');
      return reply({ tracks: rows.filter((r) => OUR_COVER.test(r.artwork_url)).map((r) => ({ id: Number(r.id), cover: mediaUrl(env, url, r.artwork_url), small: mediaUrl(env, url, '/media/' + smallKey(r.artwork_url)) })) });
    }
    // The same for the pictures of waves and stories, a few at a time.
    if (path === '/api/app/covers/waves' && method === 'POST') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const from = Math.max(0, Math.floor(Number((await body(request)).from) || 0)); const store = createSupabaseStorage(env);
      const [waves, stories] = await Promise.all([allRows(db, 'app_waves', 'select=id,kind,poster_path,video_path&status=neq.removed&order=id.asc'), allRows(db, 'app_stories', 'select=id,kind,poster_path,media_path&status=eq.live&order=id.asc')]);
      const all = [...new Set([...waves, ...stories].map((r) => r.poster_path || (r.kind === 'photo' ? r.video_path || r.media_path : '')).filter((p) => smallOf(p)))];
      const done = await Promise.all(all.slice(from, from + 5).map((p) => smallCopy(env, store, p).catch(() => ({ bytes: null }))));
      return reply({ all: all.length, next: from + 5 < all.length ? from + 5 : null, made: done.filter((d) => d.bytes && !d.had).length, had: done.filter((d) => d.had).length, failed: done.filter((d) => !d.bytes).length, size: done.reduce((n, d) => n + (d.bytes?.byteLength || 0), 0) });
    }
    const smallMatch = path.match(/^\/api\/app\/covers\/small\/(\d+)$/);
    if (smallMatch && method === 'POST') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      if (!/^image\/jpeg/.test(request.headers.get('content-type') || '')) return fail('JPEG only.', 415);
      const bytes = await request.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > 200 * 1024) return fail('Too big.', 413);
      const row = (await db.select('app_tracks', 'select=artwork_url&id=eq.' + Number(smallMatch[1]) + '&limit=1'))?.[0];
      if (!OUR_COVER.test(row?.artwork_url || '')) return fail('Not found.', 404);
      await createSupabaseStorage(env).upload(smallKey(row.artwork_url), bytes, { contentType: 'image/jpeg' });
      return reply({ ok: true });
    }
    // Cover colours for the player background, worked out by the same workflow.
    if (path === '/api/app/colors/pending' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const rows = await db.select('app_tracks', "select=id,artwork_url&published=eq.1&color=eq.&artwork_url=neq.&order=id.asc&limit=500");
      return reply({ tracks: rows || [] });
    }
    if (path === '/api/app/colors' && method === 'POST') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const items = ((await body(request)).items || []).filter((x) => Number(x.id) && /^#[0-9a-f]{6}$/i.test(x.color)).slice(0, 40);
      for (const item of items) await db.update('app_tracks', 'id=eq.' + Number(item.id), { color: item.color.toLowerCase() }, { returning: false });
      return reply({ saved: items.length });
    }
    // Songs sent from artists' phones (workflow): made ready to play.
    if (path.startsWith('/api/app/songfiles/')) {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      return (await songFilesApi(path, method, request, { env, ctx, db, body, reply, remover: createSupabaseStorage, bump: bumpCatalog })) || fail('Not found.', 404);
    }
    // Content ID (workflow): the songs in the sound of waves and stories (its own file).
    if (path.startsWith('/api/app/contentid/')) {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      return (await contentIdApi(path, method, request, url, { db, env, body, reply, mediaUrl })) || fail('Not found.', 404);
    }
    // Heavy story videos (workflow): sent in pieces; joined, cut to the chosen part and shrunk to fit.
    if (path === '/api/app/bigvideo/pending' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const store = createSupabaseStorage(env); const signGet = (p) => store.getLink(p), signPut = (p, over) => store.putLink(p, over);
      const rows = (await db.select('app_stories', 'select=id,media_path,big_parts,layout&status=eq.processing&big_parts=gt.1&order=id.asc&limit=4').catch(() => [])) || [];
      const waves = (await db.select('app_waves', 'select=id,video_path,big_parts,join_files&big_parts=gt.0&order=id.asc&limit=4').catch(() => [])) || [];
      const jobs = [];
      for (const r of [...rows.map((x) => ({ kind: 'story', id: x.id, path: x.media_path, parts: x.big_parts, trim: x.layout?.trim || null })), ...waves.map((x) => ({ kind: 'wave', id: x.id, path: x.video_path, parts: x.big_parts, trim: null, join: x.join_files }))]) {
        const out = String(r.path).replace(/\.[a-z0-9]+$/, '') + '-1080.mp4';
        if (r.join) {
          const plan = joinPlan(r.join);
          jobs.push({ kind: 'wave', id: Number(r.id), join: { width: r.join.width, height: r.join.height, back: r.join.back || null, files: await Promise.all(plan.parts.map(async (p) => ({ kind: p.kind, from: p.from, seconds: p.seconds, parts: await Promise.all(joinPaths({ files: [r.join.files[p.i]] }).map(signGet)) }))) }, out: { path: out, url: await signPut(out, true) } });
          continue;
        }
        jobs.push({
          kind: r.kind, id: Number(r.id), trim: r.trim,
          parts: await Promise.all(Array.from({ length: Number(r.parts) }, (_, i) => signGet(r.path + '.part' + i))),
          out: { path: out, url: await signPut(out) },
        });
      }
      // Video stories that went up without a cover (it shows in Messages and as the first frame).
      const bare = (await db.select('app_stories', 'select=id,media_path,layout&kind=eq.video&status=eq.live&poster_path=is.null&big_parts=is.null&created_at=gt.' + encodeURIComponent(new Date(Date.now() - 864e5).toISOString()) + '&order=id.desc&limit=8').catch(() => [])) || [];
      for (const r of bare) {
        const out = String(r.media_path).replace(/\.[a-z0-9]+$/, '') + '-cover.jpg';
        jobs.push({ kind: 'cover', id: Number(r.id), at: Number(r.layout?.trim?.from) || 0, video: await signGet(r.media_path), out: { path: out, url: await signPut(out) } });
      }
      const plain = (await db.select('app_waves', 'select=id,video_path,edits&kind=neq.photo&status=eq.live&poster_path=is.null&big_parts=is.null&order=id.desc&limit=4').catch(() => [])) || [];
      for (const r of plain) {
        const out = String(r.video_path).replace(/\.[a-z0-9]+$/, '') + '-cover.jpg';
        jobs.push({ kind: 'cover', of: 'wave', id: Number(r.id), at: Number(r.edits?.trimStart) || 0, video: await signGet(r.video_path), out: { path: out, url: await signPut(out) } });
      }
      // Videos whose index sits at the end: moved to the front (nothing re-encoded), so they start at once.
      const late = await Promise.all([['story', 'app_stories', 'media_path', '&kind=eq.video'], ['wave', 'app_waves', 'video_path', '&kind=neq.photo']].map(async ([of, table, col, more]) =>
        ((await db.select(table, 'select=id,' + col + '&fronted=eq.false&status=eq.live&big_parts=is.null' + more + '&order=id.desc&limit=6').catch(() => [])) || []).map((x) => ({ of, id: Number(x.id), path: x[col] }))));
      for (const r of late.flat()) if (r.path) jobs.push({ kind: 'front', of: r.of, id: r.id, ext: String(r.path).split('.').pop(), video: await signGet(r.path), out: { path: r.path, url: await signPut(r.path, true) } }); // the same file, written over
      return reply({ jobs });
    }
    if (path === '/api/app/bigvideo/done' && method === 'POST') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const data = await body(request);
      const id = Number(data.id) || 0;
      if (data.kind === 'front') { await db.update(data.of === 'wave' ? 'app_waves' : 'app_stories', 'id=eq.' + id, { fronted: true }, { returning: false }); return reply({ ok: true }); }
      if (data.kind === 'cover') {
        const table = data.of === 'wave' ? 'app_waves' : 'app_stories';
        if (data.ok && /^waves\/\d+\/[a-z0-9-]+-cover\.jpg$/.test(String(data.path || ''))) await db.update(table, 'id=eq.' + id + '&poster_path=is.null', { poster_path: data.path }, { returning: false });
        else await db.update(table, 'id=eq.' + id + '&poster_path=is.null', { poster_path: '' }, { returning: false }).catch(() => {});
        return reply({ ok: true });
      }
      if (data.kind === 'wave') {
        const w = ((await db.select('app_waves', 'select=id,account_id,video_path,big_parts,join_files,edits,status,publish_at&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
        if (!w) return fail('Not found.', 404);
        // (Told twice, or by an older run: it's one already.)
        if (!w.big_parts) return reply({ ok: true });
        const pieces = w.join_files ? joinPaths(w.join_files) : Array.from({ length: Number(w.big_parts) || 0 }, (_, i) => w.video_path + '.part' + i);
        if (data.ok && /^waves\/\d+\/[a-z0-9]+-1080\.mp4$/.test(String(data.path || ''))) {
          const change = { video_path: data.path, big_parts: null };
          if (w.join_files) {
            const plan = joinPlan(w.join_files); const ends = [Math.min(...plan.clips.map((c) => c.a)), Math.max(...plan.clips.map((c) => c.b))];
            // (Apps without clips play from the first to the last of them.)
            Object.assign(change, { join_files: null, width: w.join_files.width, height: w.join_files.height, edits: { ...(w.edits || {}), clips: plan.clips, ...(ends[1] - ends[0] > 0.5 && (ends[0] > 0.05 || ends[1] < plan.seconds - 0.3) ? { trimStart: ends[0], trimEnd: ends[1] } : {}) } });
          }
          if (w.status === 'processing') change.status = w.publish_at && Date.parse(w.publish_at) > Date.now() ? 'scheduled' : 'checking';
          await db.update('app_waves', 'id=eq.' + id, change, { returning: false });
          ctx.waitUntil(kickWorkflow(env, 'content-id.yml', { more: '0' }));
        } else {
          await db.update('app_waves', 'id=eq.' + id, { status: 'removed', removed_at: new Date().toISOString(), big_parts: null, join_files: null }, { returning: false });
          await systemNote(db, w.account_id, 'waveFailed', { waveId: id });
        }
        if (pieces.length) await createSupabaseStorage(env).removeMany(pieces).catch(() => {});
        return reply({ ok: true });
      }
      const row = ((await db.select('app_stories', 'select=id,account_id,media_path,big_parts,layout,status&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
      if (!row) return fail('Not found.', 404);
      const pieces = Array.from({ length: Number(row.big_parts) || 0 }, (_, i) => row.media_path + '.part' + i);
      if (data.ok && /^waves\/\d+\/[a-z0-9]+-1080\.mp4$/.test(String(data.path || ''))) {
        // The part chosen is all the file holds now, so it plays from its start.
        const layout = row.layout ? { ...row.layout } : null;
        if (layout?.trim) layout.trim = { from: 0, to: Math.max(1, Number(layout.trim.to) - Number(layout.trim.from)) };
        const change = { media_path: data.path, big_parts: null, layout, duration: Math.max(0, Math.min(65, Number(data.duration) || 0)) };
        if (row.status === 'processing') { change.status = 'live'; change.expires_at = new Date(Date.now() + 864e5).toISOString(); }
        await db.update('app_stories', 'id=eq.' + id, change, { returning: false });
        ctx.waitUntil(kickWorkflow(env, 'content-id.yml', { more: '0' }));
      } else {
        await db.update('app_stories', 'id=eq.' + id, { status: 'removed', big_parts: null }, { returning: false });
        await systemNote(db, row.account_id, 'storyFailed');
      }
      if (pieces.length) await createSupabaseStorage(env).removeMany(pieces).catch(() => {});
      return reply({ ok: true });
    }
    // Fast start (workflow): audio files whose index is at the end are rewritten with it at the front,
    // so the iPhone starts playing after the first few kilobytes.
    if (path === '/api/app/audio/fast/pending' && method === 'GET') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const rows = await db.select('app_tracks', 'select=id,media_url&audio_fast=eq.false&media_url=like.%2Fmedia%2Faudio%2F*&order=id.asc&limit=1000');
      return reply({ tracks: (rows || []).map((r) => ({ id: r.id, url: mediaUrl(env, url, r.media_url) })) });
    }
    const fastMatch = path.match(/^\/api\/app\/audio\/fast\/(\d+)$/);
    if (fastMatch && (method === 'POST' || method === 'PUT')) {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const id = Number(fastMatch[1]);
      if (method === 'PUT') {
        const track = (await db.select('app_tracks', 'select=media_url&id=eq.' + id + '&limit=1'))?.[0];
        const key = String(track?.media_url || '').replace(/^\/media\//, '');
        if (!/^audio\/[\w.-]+\.m4a$/.test(key)) return fail('Not found.', 404);
        const bytes = await request.arrayBuffer();
        if (bytes.byteLength < 10000 || bytes.byteLength > 60 * 1024 * 1024) return fail('That file does not look right.');
        await createSupabaseStorage(env).upload(key, bytes, { contentType: 'audio/mp4', upsert: true });
      }
      await db.update('app_tracks', 'id=eq.' + id, { audio_fast: true }, { returning: false });
      return reply({ ok: true });
    }
    const audioMatch = path.match(/^\/api\/app\/audio\/(\d+)$/);
    if (audioMatch && method === 'PUT') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const id = Number(audioMatch[1]);
      const rows = await db.select('app_tracks', 'select=id,youtube_id,media_url&id=eq.' + id + '&limit=1');
      const track = rows?.[0];
      if (!track?.youtube_id) return fail('Not found.', 404);
      // Already has its file: leave it as it is.
      if (track.media_url) return reply({ ok: true, media_url: track.media_url, kept: true });
      const bytes = await request.arrayBuffer();
      if (bytes.byteLength < 10000 || bytes.byteLength > 60 * 1024 * 1024) return fail('That file does not look right.');
      // A song, and nothing else that came in its place.
      if (!soundKind(new Uint8Array(bytes, 0, 16))) return fail('That file does not look right.');
      const key = 'audio/yt-' + track.youtube_id.replace(/[^\w-]/g, '') + '.m4a';
      await createSupabaseStorage(env).upload(key, bytes, { contentType: 'audio/mp4' });
      await db.update('app_tracks', 'id=eq.' + id, { media_url: '/media/' + key, audio_error: '', audio_fast: false }, { returning: false });
      await signInWorks(db);
      // A new release (out in the last week) can be played now: tell the app's listeners.
      const fresh = (await db.select('app_tracks', 'select=id,title,artist_id,released_at,created_at,published,kind&id=eq.' + id + '&limit=1'))?.[0];
      // Only songs with a real release date from the last week: old songs found later while reading a
      // whole channel (no date, or years old) never send "new release" alerts.
      const out = fresh?.released_at ? new Date(fresh.released_at).getTime() : 0;
      if (fresh && out && Number(fresh.published) && fresh.kind !== 'video' && Date.now() - out < 7 * 86400000) {
        const who = (await db.select('app_artists', 'select=name&id=eq.' + Number(fresh.artist_id) + '&limit=1'))?.[0]?.name || '';
        await announceRelease(env, { id: fresh.id, title: fresh.title, artist: who, app: true });
      }
      return reply({ ok: true, media_url: '/media/' + key });
    }
    // The puller could not get a song: counted, with the reason; after 3 tries it waits in the dashboard.
    const failMatch = path.match(/^\/api\/app\/audio\/(\d+)\/failed$/);
    if (failMatch && method === 'POST') {
      if (!(await fromOurWorkflow(request))) return fail('Not allowed.', 403);
      const id = Number(failMatch[1]);
      const data = await body(request);
      const reason = String(data.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300) || 'Could not be pulled';
      const row = (await db.select('app_tracks', 'select=audio_tries&id=eq.' + id + '&limit=1'))?.[0];
      if (!row) return fail('Not found.', 404);
      // Not the song's fault: YouTube wants a new sign-in. The song keeps its tries.
      if (!data.stream && needsSignIn(reason)) {
        const stop = await signInRefused(db);
        await db.update('app_tracks', 'id=eq.' + id, { audio_error: reason }, { returning: false });
        return reply({ ok: true, stop });
      }
      // A live stream (or its recording), or a video YouTube blocks for good: it can never play,
      // so it is removed from the app and never added again.
      const blocked = /video unavailable|blocked|private video|removed by the uploader|account associated with this video has been terminated|copyright/i.test(reason);
      if (data.stream || (blocked && Number(row.audio_tries || 0) >= 1)) {
        const yt = (await db.select('app_tracks', 'select=youtube_id&id=eq.' + id + '&limit=1'))?.[0]?.youtube_id;
        if (yt) await db.upsert('app_skipped_videos', { youtube_id: yt, reason: data.stream ? 'Live stream' : 'Blocked on YouTube' }, { onConflict: 'youtube_id', returning: false }).catch(() => {});
        await db.remove('app_alerts', 'item_id=eq.' + id, { returning: false }).catch(() => {});
        await db.remove('app_tracks', 'id=eq.' + id, { returning: false });
        return reply({ ok: true, removed: true });
      }
      await db.update('app_tracks', 'id=eq.' + id, { audio_tries: Math.min(9, Number(row.audio_tries || 0) + 1), audio_error: reason }, { returning: false });
      return reply({ ok: true });
    }

    // Sign up and sign in.
    // A new account's name is looked at like a changed one.
    const nameLook = (name) => (name ? profileLook(env, db, null, { words: name }) : '');
    if (path === '/api/app/signup' && method === 'POST') {
      if (await consumeRateLimit(request, 'app-signup', 15, 60 * 60)) return fail('Too many new accounts from here. Try again in an hour.', 429);
      if (!(await switchOn(db, 'signups'))) return fail('New accounts are paused for a little while. Try again later.', 503);
      if (overVpn(request)) return fail(NO_VPN, 403);
      const data = await body(request);
      const email = text(data.email, 254).toLowerCase();
      const name = text(data.name, 60);
      const password = String(data.password || '');
      const handle = cleanHandle(data.username);
      if (!validEmail(email)) return fail('Enter a valid email.');
      if (handle && !USERNAME.test(handle)) return fail('Usernames are 1 to 10 letters or numbers (dots and _ allowed inside).');
      if (password.length < 8) return fail('Use at least 8 characters for the password.');
      const weak = weakPassword(password, email, name, handle) || await leaked(password);
      if (weak) return fail(weak);
      const [taken, handleTaken] = await Promise.all([
        db.select('app_listeners', 'select=id&email=eq.' + encodeURIComponent(email) + '&limit=1'),
        handle ? usernameTaken(db, handle, 0, 0, email) : Promise.resolve(false),
      ]);
      if (taken?.length) return fail('This email already has an account.', 409);
      if (handleTaken) return fail('That username is taken.', 409);
      // The account is made once the code sent to that email comes back, so nobody can open one on
      // someone else's email and wait for them inside it.
      const who = await whoIsAsking(request);
      if (!(await maySendCode(db, email, who.ip))) return fail('Too many codes. Wait 15 minutes and try again.', 429);
      const bad = await nameLook(name); if (bad) return fail(bad);
      const ticket = toBase64(crypto.getRandomValues(new Uint8Array(24))).replace(/[^a-zA-Z0-9]/g, '');
      await db.insert('app_signups', { ticket_hash: await sha256(ticket), email, name: name || handle || email.split('@')[0], username: handle || null, password_hash: await hashPassword(password), expires_at: new Date(Date.now() + 60 * 60e3).toISOString() }, { returning: false });
      const sent = await sendEmailCode(env, db, email);
      if (!sent.ok) return fail('We could not send the code. Try again in a minute.', 502);
      return reply({ needCode: true, ticket, sentTo: maskEmail(email), digits: await codeDigits(db) });
    }
    const twoStepOn = async (id) => ((await db.select('app_wave_settings', 'select=two_step&account_id=eq.' + Number(id) + '&limit=1').catch(() => [])) || [])[0]?.two_step === true;
    /** 2-step verification: the second step's code. It goes to the account's number on WhatsApp when it has one, and to its email when it
     *  hasn't, when WhatsApp can't, or when that's asked for (`by`). Someone who came in with the number itself (`way`) gets it by email.
     *  `was`: another one instead of the ticket before. `choose`: with both to pick from nothing is sent yet, they say which first. */
    const secondStep = async (listener, { way = '', by = '', was = '', lang = '', choose = false } = {}) => {
      const ticket = toBase64(crypto.getRandomValues(new Uint8Array(24))).replace(/[^a-zA-Z0-9]/g, '');
      const phone = way === 'phone' ? '' : await stepPhone({ db, env, account: listener.id }); let sent = phone && choose ? { choose: true, to: { phone: shownPhone(phone), email: maskEmail(listener.email) } } : null;
      if (!sent && phone && by !== 'email') { sent = await sendStepCode({ db, env, request, phone, ticket, account: listener.id, was, lang }); if (sent.no && by === 'phone') return fail(...sent.no); if (sent.no) sent = null; else sent.by = 'phone'; }
      if (!sent) {
        if (by === 'phone') return fail('That isn’t available right now.', 503);
        if ((way || by) && !(await maySendCode(db, listener.email, (await whoIsAsking(request)).ip))) return fail('Too many codes. Wait 15 minutes and try again.', 429);
        if (!(await sendEmailCode(env, db, listener.email)).ok) return fail('We could not send the code. Try again in a minute.', 502);
        sent = { by: 'email', sentTo: maskEmail(listener.email), digits: await codeDigits(db) };
      }
      await db.insert('app_login_tickets', { ticket_hash: await sha256(ticket), listener_id: listener.id, expires_at: new Date(Date.now() + 15 * 60e3).toISOString(), ...(way === 'phone' ? { proof: 'phone' } : {}) }, { returning: false });
      if (was) await db.remove('app_login_tickets', 'ticket_hash=eq.' + (await sha256(was)), { returning: false }).catch(() => {});
      return reply({ needCode: true, ticket, ...(way ? { login: listener.email } : {}), ...sent, can: phone ? ['phone', 'email'] : ['email'] });
    };
    /** In by somebody else's word (Google, Apple…): they stand for the password, never for the 2-step code. */
    let choosing = false;
    const enter = async (listener, way) => {
      if (await twoStepOn(listener.id)) return secondStep(listener, { way, choose: choosing });
      const runs = (await db.select('app_artists', 'select=id&account_id=eq.' + Number(listener.id) + '&limit=1').catch(() => []))?.[0];
      return reply({ token: await startSession(db, listener.id, request, way), listener: publicListener(listener), asArtist: Boolean(runs) });
    };
    if (path === '/api/app/login' && method === 'POST') {
      const data = await body(request);
      const email = await emailFor(db, text(data.email, 254));
      // Guessing passwords: a few wrong tries in 15 minutes, then a wait (see account-guard.js).
      const who = await whoIsAsking(request);
      const guard = tries(db, 'e', email || 'u/' + text(data.email, 60).toLowerCase(), who.ip);
      if (await guard.spent()) return fail('Too many tries. Wait 15 minutes and try again.', 429);
      const rows = email ? await db.select('app_listeners', 'select=id,email,name,username,avatar_url,verified,password_hash&email=eq.' + encodeURIComponent(email) + '&limit=1') : [];
      const listener = rows?.[0];
      // As much work for an account that isn't there, so the time it takes says nothing.
      const right = await passwordMatches(String(data.password || '').slice(0, 200), String(listener?.password_hash || '').startsWith('pbkdf2$') ? listener.password_hash : NOBODY);
      if (!listener || !right || !String(listener.password_hash || '').startsWith('pbkdf2$')) {
        await noteSecurity(db, 'wrong-password', { account: listener?.id, who });
        if (listener && await guard.last()) await warnOfTries(db, listener.id, who);
        return fail('Wrong email, username or password.', 401);
      }
      await guard.right();
      // 2-step verification: after the password, a code sent to their number or their email.
      if (await twoStepOn(listener.id)) return secondStep(listener, { lang: data.lang, choose: data.choose === true });
      // An account that runs an artist page opens as the artist (unless the listener @username was typed).
      const typed = String(data.email || '').trim().replace(/^@/, '').toLowerCase();
      const runs = (await db.select('app_artists', 'select=id&account_id=eq.' + Number(listener.id) + '&limit=1').catch(() => []))?.[0];
      const asArtist = Boolean(runs) && typed !== String(listener.username || '').toLowerCase();
      return reply({ token: await startSession(db, listener.id, request, 'password'), listener: publicListener(listener), asArtist });
    }

    // The second step's code again, or the other way: only for a ticket the first step gave.
    if (path === '/api/app/two-step/send' && method === 'POST') {
      if (await consumeRateLimit(request, 'app-step-code', 20, 15 * 60)) return fail('Too many tries. Wait 15 minutes and try again.', 429);
      const data = await body(request); const was = text(data.ticket, 80); const by = data.by === 'phone' ? 'phone' : 'email';
      const half = was ? ((await db.select('app_login_tickets', 'select=listener_id,expires_at,proof&ticket_hash=eq.' + (await sha256(was)) + '&limit=1').catch(() => [])) || [])[0] : null;
      const listener = half && half.proof !== 'code' && Date.parse(half.expires_at) > Date.now() ? (await db.select('app_listeners', 'select=id,email&id=eq.' + Number(half.listener_id) + '&limit=1'))?.[0] : null;
      if (!listener) return fail('That took too long. Start again.', 410);
      return secondStep(listener, { way: half.proof === 'phone' ? 'phone' : '', by, was, lang: data.lang });
    }

    // Sign in with a code sent by email (Supabase Auth sends the email).
    if (path === '/api/app/code' && method === 'POST') {
      if (await consumeRateLimit(request, 'app-code', 20, 15 * 60)) return fail('Too many tries. Wait 15 minutes and try again.', 429);
      const typed = text((await body(request)).email, 254);
      const email = await emailFor(db, typed);
      if (!validEmail(email)) return fail(typed.includes('@') && !typed.startsWith('@') ? 'Enter a valid email.' : 'No account has that username.');
      if (noMail(email)) return fail(`This account has no email. Continue with ${nameOfWay(email.split('@')[1].split('.')[0])}.`);
      const who = await whoIsAsking(request);
      if (!(await maySendCode(db, email, who.ip))) return fail('Too many codes. Wait 15 minutes and try again.', 429);
      const sent = await sendEmailCode(env, db, email);
      if (!sent.ok) return fail('We could not send the code. Try again in a minute.', 502);
      return reply({ ok: true, sentTo: maskEmail(email), digits: await codeDigits(db) });
    }
    if (path === '/api/app/code/verify' && method === 'POST') {
      const data = await body(request);
      const email = await emailFor(db, text(data.email, 254));
      const code = text(data.code, 20).replace(/\D/g, '');
      if (!validEmail(email) || code.length < 6) return fail('Enter the code from the email.');
      const who = await whoIsAsking(request);
      const guard = tries(db, 'c', email, who.ip);
      if (await guard.spent()) return fail('Too many tries. Wait 15 minutes and try again.', 429);
      // One of the backup codes, after the password or the email's code: for when the other one is lost.
      if (code.length === 12) {
        const hash = await sha256(text(data.ticket, 80));
        const given = data.ticket ? (await db.select('app_login_tickets', 'select=listener_id,expires_at,proof&ticket_hash=eq.' + encodeURIComponent(hash) + '&limit=1'))?.[0] : null;
        const person = given && Date.parse(given.expires_at) > Date.now() ? (await db.select('app_listeners', 'select=id,email,name,username,avatar_url,verified&id=eq.' + Number(given.listener_id) + '&limit=1'))?.[0] : null;
        if (!person || person.email !== email || !(await useBackupCode(db, person.id, code, sha256))) { await noteSecurity(db, 'wrong-code', { who }); return fail('That code is wrong or has expired.', 401); }
        await db.remove('app_login_tickets', 'ticket_hash=eq.' + encodeURIComponent(hash), { returning: false }).catch(() => {});
        await guard.right(); await noteSecurity(db, 'backup-used', { account: person.id, who });
        const handle = String(data.email || '').trim().replace(/^@/, '').toLowerCase();
        const page = (await db.select('app_artists', 'select=id&account_id=eq.' + Number(person.id) + '&limit=1').catch(() => []))?.[0];
        return reply({ token: await startSession(db, person.id, request, given.proof === 'code' ? 'code' : 'password'), listener: publicListener(person), asArtist: Boolean(page) && handle !== String(person.username || '').toLowerCase() });
      }
      // The second step's code from WhatsApp: right only with its own ticket, for the account the first step was for.
      if (code.length === 6 && data.ticket) {
        const ticket = text(data.ticket, 80); const hash = await sha256(ticket);
        const half = ((await db.select('app_login_tickets', 'select=listener_id,expires_at,proof&ticket_hash=eq.' + hash + '&limit=1').catch(() => [])) || [])[0];
        const person = half && !['code', 'phone'].includes(half.proof) && Date.parse(half.expires_at) > Date.now() ? (await db.select('app_listeners', 'select=id,email,name,username,avatar_url,verified&id=eq.' + Number(half.listener_id) + '&limit=1'))?.[0] : null;
        if (person?.email === email && await rightStepCode({ db, ticket, code, account: person.id })) {
          await db.remove('app_login_tickets', 'ticket_hash=eq.' + hash, { returning: false }).catch(() => {}); await guard.right();
          const handle = String(data.email || '').trim().replace(/^@/, '').toLowerCase(); const page = (await db.select('app_artists', 'select=id&account_id=eq.' + Number(person.id) + '&limit=1').catch(() => []))?.[0];
          return reply({ token: await startSession(db, person.id, request, 'password'), listener: publicListener(person), asArtist: Boolean(page) && handle !== String(person.username || '').toLowerCase() });
        }
      }
      const checked = await supabaseAuth(env, '/verify', { type: 'email', email, token: code });
      if (!checked.ok) { await noteSecurity(db, 'wrong-code', { who }); return fail('That code is wrong or has expired.', 401); }
      await guard.right(); later(ctx, learnDigits(db, code.length));
      const found = await db.select('app_listeners', 'select=id,email,name,username,avatar_url,verified&email=eq.' + encodeURIComponent(email) + '&limit=1');
      let listener = found?.[0];
      // With 2-step on, a code alone is not enough: it must follow the password step.
      if (listener && await twoStepOn(listener.id)) {
        const ticket = text(data.ticket, 80);
        const ok = ticket ? ((await db.select('app_login_tickets', 'select=listener_id,expires_at,proof&ticket_hash=eq.' + (await sha256(ticket)) + '&limit=1').catch(() => [])) || [])[0] : null;
        // Only the email's code (the password is forgotten): a backup code can stand in for the password.
        if (!ok && data.backup === true) {
          const next = toBase64(crypto.getRandomValues(new Uint8Array(24))).replace(/[^a-zA-Z0-9]/g, '');
          await db.insert('app_login_tickets', { ticket_hash: await sha256(next), listener_id: listener.id, expires_at: new Date(Date.now() + 15 * 60e3).toISOString(), proof: 'code' }, { returning: false });
          return reply({ needBackup: true, ticket: next });
        }
        if (!ok || ok.proof === 'code' || Number(ok.listener_id) !== Number(listener.id) || new Date(ok.expires_at).getTime() < Date.now()) return fail('This account uses 2-step verification. Log in with your password first.', 401);
        await db.remove('app_login_tickets', 'ticket_hash=eq.' + (await sha256(ticket)), { returning: false }).catch(() => {});
      }
      if (!listener) {
        if (!(await switchOn(db, 'signups'))) return fail('New accounts are paused for a little while. Try again later.', 503);
        if (overVpn(request)) return fail(NO_VPN, 403);
        if (await phoneFull(db, request, sha256)) return fail(PHONE_FULL, 403);
        // Signing up with a password: what was filled in before the code. Only the newest try with this email's
        // own ticket counts, and every other one waiting for this email goes.
        const ticket = text(data.ticket, 80);
        const asked = ticket ? ((await db.select('app_signups', 'select=email,name,username,password_hash,expires_at&ticket_hash=eq.' + encodeURIComponent(await sha256(ticket)) + '&limit=1').catch(() => [])) || [])[0] : null;
        const mine = asked && asked.email === email && Date.parse(asked.expires_at) > Date.now() ? asked : null;
        const own = mine ? '' : text(data.name, 60); const name = mine?.name || (own && !(await nameLook(own)) ? own : '') || email.split('@')[0];
        const free = mine?.username && !(await usernameTaken(db, mine.username, 0, 0, email)) ? mine.username : await freeUsername(db, name);
        const row = { email, name, username: free, password_hash: mine?.password_hash || 'code$', ...countryOf(request) };
        // Someone else may take the name, or the same tap come twice, in the same moment.
        const created = await db.insert('app_listeners', row).catch(async () => ((await db.select('app_listeners', 'select=id&email=eq.' + encodeURIComponent(email) + '&limit=1'))?.length ? null : db.insert('app_listeners', { ...row, username: await freeUsername(db, name + Math.floor(Math.random() * 90 + 10)) })));
        listener = created?.[0] || (await db.select('app_listeners', 'select=id,email,name,username,avatar_url,verified&email=eq.' + encodeURIComponent(email) + '&limit=1'))?.[0];
        await db.remove('app_signups', 'email=eq.' + encodeURIComponent(email), { returning: false }).catch(() => {});
        // A company on its own kept name: its label and mark are there from the start.
        if (created?.[0] && mine?.username && await db.rpc('app_open_door', { p_account: listener.id }).catch(() => null) === 'ok') { listener = { ...listener, verified: 5 }; later(ctx, bumpCatalog(env)); }
        if (created?.[0]) { await noteSecurity(db, 'signup', { account: listener.id, who }); later(ctx, systemNote(db, listener.id, 'welcome')); }
      }
      const typed = String(data.email || '').trim().replace(/^@/, '').toLowerCase();
      const runs = (await db.select('app_artists', 'select=id&account_id=eq.' + Number(listener.id) + '&limit=1').catch(() => []))?.[0];
      const asArtist = Boolean(runs) && typed !== String(listener.username || '').toLowerCase();
      return reply({ token: await startSession(db, listener.id, request, 'code'), listener: publicListener(listener), asArtist });
    }

    // Sign in with Apple: the app sends Apple's signed token; we check it against Apple's keys.
    if (path === '/api/app/apple' && method === 'POST') {
      const data = await body(request);
      const claims = await verifyAppleToken(String(data.identityToken || ''), env);
      if (!claims) return fail('Apple sign-in could not be confirmed.', 401);
      const vouched = claims.email && claims.email_verified !== false && claims.email_verified !== 'false';
      const email = text(vouched ? claims.email : `${claims.sub}@apple.lukahere`, 254).toLowerCase();
      const found = await db.select('app_listeners', 'select=id,email,name,username,avatar_url,verified&email=eq.' + encodeURIComponent(email) + '&limit=1');
      let listener = found?.[0];
      if (!listener) {
        if (!(await switchOn(db, 'signups'))) return fail('New accounts are paused for a little while. Try again later.', 503);
        if (overVpn(request)) return fail(NO_VPN, 403);
        if (await phoneFull(db, request, sha256)) return fail(PHONE_FULL, 403);
        const name = text(data.name, 60) || 'LuKa listener'; const bad = await nameLook(name); if (bad) return fail(bad);
        const created = await db.insert('app_listeners', { email, name, username: await freeUsername(db, name), password_hash: 'apple$' + claims.sub, ...countryOf(request) });
        listener = created[0];
      }
      return enter(listener, 'apple');
    }

    // Google, Telegram and Discord (see outside.js), and a phone number (phone.js).
    if (/^\/api\/app\/(ways\/|phone\/|(google|telegram|discord)\/back$)/.test(path)) {
      const outside = (from) => handleOutside({ from, path, method, url, db, env, body: async () => { const d = await body(request); choosing = d.choose === true; return d; }, reply, fail, help: {
        tooMany: (n) => consumeRateLimit(request, 'app-way' + path.slice(path.lastIndexOf('/')), n, 15 * 60), freeUsername: (name) => freeUsername(db, name), country: countryOf(request), text, validEmail, cleanHandle, goodHandle: (h) => USERNAME.test(h), nameLook, bornOf, usernameTaken: (h) => usernameTaken(db, h),
        closed: async () => (!(await switchOn(db, 'signups')) ? fail('New accounts are paused for a little while. Try again later.', 503) : overVpn(request) ? fail(NO_VPN, 403) : (await phoneFull(db, request, sha256)) ? fail(PHONE_FULL, 403) : null),
        signedIn: () => listenerFrom(request, db), twoStep: twoStepOn,
        sentTo: async (email) => ({ sentTo: maskEmail(email), digits: await codeDigits(db) }),
        sendCode: async (email) => (!(await maySendCode(db, email, (await whoIsAsking(request)).ip)) ? fail('Too many codes. Wait 15 minutes and try again.', 429) : !(await sendEmailCode(env, db, email)).ok ? fail('We could not send the code. Try again in a minute.', 502) : null),
        wrongCode: async (email, typed) => {
          const code = text(typed, 20).replace(/\D/g, ''); const who = await whoIsAsking(request); const guard = tries(db, 'c', email, who.ip);
          if (await guard.spent()) return fail('Too many tries. Wait 15 minutes and try again.', 429);
          if (code.length >= 6 && (await supabaseAuth(env, '/verify', { type: 'email', email, token: code })).ok) { await guard.right(); return null; }
          await noteSecurity(db, 'wrong-code', { who }); return fail('That code is wrong or has expired.', 401);
        },
        proved: async () => db.update('app_sessions', 'token_hash=eq.' + encodeURIComponent(await sha256((request.headers.get('authorization') || '').slice(7).trim())), { proved_at: new Date().toISOString() }, { returning: false }),
        connected: async (id, way, email, mail) => {
          await noteSecurity(db, 'way-on', { account: id, who: await whoIsAsking(request) }); later(ctx, systemNote(db, id, 'wayOn', { way: nameOfWay(way) }, { link: '/wave-settings?page=security' }));
          if (mail) later(ctx, sendLinkedMail(env, db, email, nameOfWay(way)));
        },
        welcome: async (id, born) => {
          await bornSettings(db, id, born); await noteSecurity(db, 'signup', { account: id, who: await whoIsAsking(request) }); later(ctx, systemNote(db, id, 'welcome'));
        },
        keepPicture: async (id, { bytes, type }) => {
          if (await profileLook(env, db, id, { image: bytes, type })) return '';
          const key = `listeners/${id}-${crypto.randomUUID()}.${type.slice(6).replace('jpeg', 'jpg')}`;
          await createSupabaseStorage(env).upload(key, bytes, { contentType: type });
          await db.update('app_listeners', 'id=eq.' + id, { avatar_url: '/media/' + key }, { returning: false }); return '/media/' + key;
        },
        enter,
      } });
      const done = path.startsWith('/api/app/phone/') ? await handlePhone({ path, method, db, env, request, body: () => body(request), reply, fail, tooMany: (n) => consumeRateLimit(request, 'app-phone' + path.slice(path.lastIndexOf('/')), n, 15 * 60), goOn: outside }) : await outside();
      if (done) return done;
    }

    // Notification tokens can be saved before signing in.
    if (path === '/api/app/push-token' && method === 'POST') {
      const data = await body(request);
      const token = text(data.token, 200);
      if (!/^ExponentPushToken\[[\w-]+\]$/.test(token)) return fail('Invalid token.');
      const listener = await listenerFrom(request, db);
      await db.upsert('app_push_tokens', [{ token, listener_id: listener?.id ?? null, platform: text(data.platform, 10) || 'ios', updated_at: new Date().toISOString() }], { onConflict: 'token', returning: false });
      return reply({ ok: true });
    }

    if (path === '/api/app/updates/ring' && method === 'GET') return await watchRing(request, db);

    // Over-the-air updates (Expo Updates protocol v1): the app asks on launch and gets the newest
    // code for its runtime. Files are published to /app-updates by the "Publish app update" workflow.
    if (path === '/api/app/updates/manifest' && method === 'GET') {
      const runtime = (request.headers.get('expo-runtime-version') || url.searchParams.get('runtime-version') || '').replace(/[^\w.-]/g, '');
      const platform = request.headers.get('expo-platform') || url.searchParams.get('platform') || 'ios';
      const none = () => new Response(null, { status: 204, headers: { 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'private, max-age=0' } });
      if (!runtime || platform !== 'ios' || !env.ASSETS) return none();
      const list = await keptUpdates(env, url, runtime);
      if (!list.length) return none();
      // The owners' phones first, then everyone; a share of phones, stopping and taking back: app-releases.js, and LuKa Studio › System health.
      const rollout = await readRollout(db);
      let state = rollout.runtimes?.[runtime];
      if (!state || state.id !== list[0].id) {
        state = { id: list[0].id, percent: Number.isFinite(rollout.start) ? rollout.start : 100, since: new Date().toISOString() };
        rollout.runtimes = { ...(rollout.runtimes || {}), [runtime]: state };
        // The first phone to find it: every open app is told, so none waits for its own check.
        later(ctx, saveRollout(db, rollout).then(() => ringUpdate(db, env)));
      }
      const client = request.headers.get('eas-client-id') || request.headers.get('expo-client-id') || '';
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(client + ':' + list[0].id)));
      const share = () => state.percent >= 100 || Boolean(client && (digest[0] * 256 + digest[1]) % 100 < state.percent);
      const early = /(^|,)\s*luka-first="1"/.test(request.headers.get('expo-extra-params') || '');
      const manifest = await updateFor(list, rollout, runtime, { early, share });
      if (!manifest) return none();
      const full = (asset) => ({ ...asset, url: new URL(asset.url, url.origin).toString() });
      manifest.launchAsset = full(manifest.launchAsset);
      manifest.assets = (manifest.assets || []).map(full);
      const boundary = 'luka-' + crypto.randomUUID();
      const part = `--${boundary}\r\ncontent-type: application/json; charset=utf-8\r\ncontent-disposition: form-data; name="manifest"\r\n\r\n${JSON.stringify(manifest)}\r\n--${boundary}--\r\n`;
      return new Response(part, {
        headers: {
          'content-type': `multipart/mixed; boundary=${boundary}`,
          'expo-protocol-version': '1',
          'expo-sfv-version': '0',
          'cache-control': 'private, max-age=0',
        },
      });
    }

    // Everything the app shows: its own artists and tracks, plus the home screen settings.
    if (path === '/api/app/catalog' && method === 'GET') {
      // Newer apps: without the long descriptions, and only "same" when the phone's copy is still right.
      if (url.searchParams.get('lean')) {
        const { text: whole, mark, listeners } = await leanCatalog(env, db, ctx);
        const have = url.searchParams.get('have'); const part = have !== mark && url.searchParams.get('part') ? await catalogSince(have, whole, mark) : null;
        return new Response(have === mark ? JSON.stringify({ same: true, mark, listeners }) : part || whole, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-cache' } });
      }
      // Only frequencies with their own audio file (the app plays nothing else), in pages of 1000:
      // the database hands back at most 1000 rows at a time, which used to cut artists off.
      return new Response(JSON.stringify(await readCatalog(db, false)), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-cache' } });
    }

    // "Who's listening?": the accounts used on this phone. The phone proves itself with its own
    // random secret (x-luka-device); only the hash is kept.
    const deviceSecret = String(request.headers.get('x-luka-device') || '');
    const deviceHash = /^[\w-]{32,100}$/.test(deviceSecret) ? await sha256('device:' + deviceSecret) : '';
    if (path === '/api/app/device/accounts' && method === 'GET') {
      if (!deviceHash) return fail('Missing device.', 400);
      const rows = await db.select('app_devices', 'select=listener_id,last_seen&device_hash=eq.' + encodeURIComponent(deviceHash) + '&order=last_seen.desc&limit=12');
      const ids = (rows || []).map((row) => Number(row.listener_id));
      if (!ids.length) return reply({ accounts: [] });
      const firstDay = 'select=listener_id,day&device_hash=eq.' + encodeURIComponent(deviceHash) + '&listener_id=not.is.null&order=day.asc&limit=1';
      const [people, runs, began, unread] = await Promise.all([
        db.select('app_listeners', 'select=id,email,name,username,avatar_url,verified,created_at&id=in.(' + ids.join(',') + ')'),
        db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner,account_id' + WAVE_FACE + '&listener_page=eq.0&account_id=in.(' + ids.join(',') + ')').catch(() => []),
        db.select('app_active_days', firstDay).then((r) => r?.[0] || null).catch(() => undefined),
        db.select('app_messages', 'select=to_id&read_at=is.null&to_id=in.(' + ids.join(',') + ')&limit=1000').catch(() => []),
      ]);
      const byId = new Map((people || []).map((p) => [Number(p.id), p]));
      // Accounts that run an artist page come back as that artist (name, picture, badge).
      const artistOf = new Map((runs || []).map((a) => [Number(a.account_id), { id: Number(a.id), name: a.name, username: a.username || '', avatar: mediaUrl(env, url, a.avatar_url), verified: badge(a), owner: Boolean(Number(a.owner)), waves: ((f) => ({ name: f.name, username: f.username || '', avatar: mediaUrl(env, url, f.avatar_url) }))(waveFace(a)) }]));
      // What's waiting in each one's messages (the red number beside it).
      const waiting = new Map(); for (const m of unread || []) waiting.set(Number(m.to_id), (waiting.get(Number(m.to_id)) || 0) + 1);
      return reply({ accounts: ids.map((id) => byId.get(id)).filter(Boolean).map((p) => ({ ...publicListener(p), unread: waiting.get(Number(p.id)) || 0, artist: artistOf.get(Number(p.id)) || null, artistId: artistOf.get(Number(p.id))?.id || 0 })), first: await firstOn(db, began, people || []) });
    }
    // A song started on a phone: counts the artist's monthly listeners (one per phone per day).
    if (path === '/api/app/plays' && method === 'POST') {
      if (!deviceHash) return reply({ ok: false });
      const data = await body(request); const trackId = Number(data.track_id);
      // A phone says who it is by itself, so what one place can add is limited: many listens an hour, and the same song only so many times a day.
      if (!trackId || (await consumeRateLimit(request, 'plays', 600, 3600)) || (await consumeRateLimit(request, 'play-' + trackId, 40, 86400))) return reply({ ok: false });
      const by = request.headers.get('authorization') ? await listenerFrom(request, db).catch(() => null) : null;
      const row = await songFor(db, trackId, Number(by?.id) || 0, null, String(data.k || '').slice(0, 40));
      if (row?.artist_id) {
        const day = new Date().toISOString().slice(0, 10);
        await Promise.all([
          db.upsert('app_plays', { device_hash: deviceHash, artist_id: Number(row.artist_id), day }, { onConflict: 'device_hash,artist_id,day', returning: false }).catch(() => {}),
          db.upsert('app_track_listens', { device_hash: deviceHash, track_id: trackId, day }, { onConflict: 'device_hash,track_id,day', returning: false }).catch(() => {}),
          // The account's own taste, kept with the account on any phone (for its mixes).
          (async () => {
            const who = by; if (who) await db.rpc('app_count_play', { p_listener: Number(who.id), p_track: trackId, p_artist: Number(row.artist_id) }).catch(() => {});
          })(),
          // The city it was played in (Cloudflare's guess from the address; the address itself isn't kept).
          request.cf?.city ? db.rpc('app_count_city', { p_artist: Number(row.artist_id), p_city: String(request.cf.city).slice(0, 80), p_country: String(request.cf.country || '').slice(0, 4) }).catch(() => {}) : Promise.resolve(),
        ]);
      }
      return reply({ ok: true });
    }
    // Listeners found by name in the app's search (name, picture and badge only, never the email).
    if (path === '/api/app/people' && method === 'GET') {
      const q = String(url.searchParams.get('q') || '').slice(0, 40);
      if (!plain(q)) return reply({ people: [] });
      const [allRows, runners] = await Promise.all([
        db.select('app_listeners', 'select=id,name,username,avatar_url,verified&order=verified.desc,id.asc&limit=5000').then((r) => r || []),
        db.select('app_artists', 'select=account_id&account_id=not.is.null&listener_page=eq.0').then((r) => r || []).catch(() => []),
      ]);
      // Accounts that run an artist page are that artist: they show under artists, not as people.
      const artistAccounts = new Set(runners.map((r) => Number(r.account_id)));
      // People blocked either way don't come up.
      const asker = request.headers.get('authorization') ? await listenerFrom(request, db).catch(() => null) : null;
      const blockRows = asker ? ((await sure(() => db.select('app_message_blocks', 'select=blocker_id,blocked_id&or=(blocker_id.eq.' + Number(asker.id) + ',blocked_id.eq.' + Number(asker.id) + ')'))) || []) : [];
      const blocked = new Set([...await pausedOnes(db, Number(asker?.id) || 0), ...blockRows.map((b) => (Number(b.blocker_id) === Number(asker?.id) ? Number(b.blocked_id) : Number(b.blocker_id)))]);
      const rows = allRows.filter((r) => !artistAccounts.has(Number(r.id)) && !blocked.has(Number(r.id)));
      const people = byName(q, rows).slice(0, 12)
        .map((r) => ({ id: r.id, name: r.name, username: r.username || '', avatar: r.avatar_url || '', verified: badge(r) }));
      return reply({ people });
    }
    // A listener's public profile: name, picture, badge and the playlists they show on their profile.
    // Someone who blocked you can't be found, nor their lists.
    const theirs = method === 'GET' && request.headers.get('authorization') ? path.match(/^\/api\/app\/people\/(\d+)(?:\/(?:followers|following))?$/) : null;
    const asks = theirs ? await listenerFrom(request, db).catch(() => null) : null;
    const at = method === 'GET' ? path.match(/^\/api\/app\/people\/(\d+)(?:\/(?:followers|following))?$/) : null;
    const shutOut = at ? blockersOf(db, Number(asks?.id) || 0, [Number(at[1])]) : null; shutOut?.catch(() => {});
    if (at && !/^\/api\/app\/people\/\d+$/.test(path) && (await shutOut).size) return fail('Not found.', 404);
    const personMatch = path.match(/^\/api\/app\/people\/(\d+)$/);
    if (personMatch && method === 'GET') {
      const id = Number(personMatch[1]);
      // Everything in one go so the profile opens fast.
      const viewer = asks;
      const [person, blocked, playlists, real, mine, uploads, locked, labels] = await Promise.all([
        db.select('app_listeners', 'select=id,name,username,avatar_url,verified&id=eq.' + id + '&limit=1').then((r) => r?.[0]),
        shutOut,
        db.select('app_playlists', 'select=id,name,created_at&listener_id=eq.' + id + '&on_profile=eq.1&order=created_at.desc&limit=50').then((r) => r || []),
        // The same count the lists show: each once, nobody who's gone, never themselves.
        db.rpc('app_follow_counts', { p_account: id, p_artist: 0 }).then((x) => (Array.isArray(x) ? x[0] : x) || null).catch(() => null),
        viewer ? followedAmong(db, Number(viewer.id), [id]).then((r) => r.has(id)).catch(() => false) : Promise.resolve(false),
        // Songs this listener uploaded (their hidden page, like SoundCloud).
        db.select('app_artists', 'select=id&account_id=eq.' + id + '&listener_page=eq.1&limit=1').then((r) => r?.[0]).catch(() => null),
        lockedOnes(db, Number(viewer?.id) || 0, [id]),
        labelsOf(db, id),
      ]);
      if (blocked.size || !person) return fail('Not found.', 404);
      // Private, and you don't follow them: the name, the picture and the numbers.
      const lists = locked.size ? [] : playlists; const uploadsPage = locked.size ? null : uploads;
      const ids = lists.map((l) => l.id);
      const items = ids.length ? (await pagesOf(db, 'app_playlist_items', 'select=playlist_id,item_id,position&playlist_id=in.(' + ids.join(',') + ')&order=playlist_id.asc,position.asc,item_id.asc')) || [] : [];
      return reply({
        person: { id: person.id, name: person.name, username: person.username || '', avatar: person.avatar_url || '', verified: badge(person), labels, followers: Number(real?.followers) || 0, following: Number(real?.following) || 0, isFollowing: mine, uploadsPage: uploadsPage ? Number(uploadsPage.id) : 0 },
        playlists: lists.map((l) => ({ id: l.id, name: l.name, items: items.filter((x) => x.playlist_id === l.id).map((x) => x.item_id) })),
      });
    }
    // Playlists listeners show on their profile: found by search and open to everyone (like Spotify).
    if (path === '/api/app/playlists/search' && method === 'GET') {
      const fold = (v) => String(v || '').toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
      const q = fold(url.searchParams.get('q')).slice(0, 40);
      if (!q) return reply({ playlists: [] });
      const rows = (await db.select('app_playlists', 'select=id,name,listener_id,created_at&on_profile=eq.1&order=created_at.desc&limit=3000')) || [];
      const words = q.split(' ');
      const found = rows.map((r) => { const n = fold(r.name); const s = words.every((w) => n.includes(w)) ? (n.startsWith(q) ? 3 : 1) + (n === q ? 2 : 0) : 0; return { r, s }; })
        .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 200).map((x) => x.r);
      // Not a private account's (unless you follow it), nor those of someone who blocked you.
      const seeker = found.length && request.headers.get('authorization') ? Number((await listenerFrom(request, db).catch(() => null))?.id) || 0 : 0;
      const makers = [...new Set(found.map((r) => Number(r.listener_id)))].filter((x) => x !== seeker);
      const [shut, gone] = makers.length ? await Promise.all([lockedOnes(db, seeker, makers), blockersOf(db, seeker, makers)]) : [new Set(), new Set()];
      const hits = found.filter((r) => !shut.has(Number(r.listener_id)) && !gone.has(Number(r.listener_id))).slice(0, 10);
      if (!hits.length) return reply({ playlists: [] });
      const owners = (await db.select('app_listeners', 'select=id,name,username,avatar_url,verified&id=in.(' + [...new Set(hits.map((h) => h.listener_id))].join(',') + ')')) || [];
      const items = (await pagesOf(db, 'app_playlist_items', 'select=playlist_id,item_id,position&playlist_id=in.(' + hits.map((h) => h.id).join(',') + ')&order=playlist_id.asc,position.asc,item_id.asc')) || [];
      const ownerOf = new Map(owners.map((o) => [Number(o.id), o]));
      return reply({ playlists: hits.map((h) => { const o = ownerOf.get(Number(h.listener_id)) || {}; return { id: h.id, name: h.name, owner: { id: h.listener_id, name: o.name || '', username: o.username || '', avatar: o.avatar_url || '', verified: badge(o) }, items: items.filter((x) => x.playlist_id === h.id).map((x) => x.item_id) }; }) });
    }
    const publicList = path.match(/^\/api\/app\/playlists\/public\/(\d+)$/);
    if (publicList && method === 'GET') {
      const id = Number(publicList[1]);
      const list = (await db.select('app_playlists', 'select=id,name,listener_id,on_profile,created_at&id=eq.' + id + '&limit=1'))?.[0];
      const viewer = request.headers.get('authorization') ? await listenerFrom(request, db).catch(() => null) : null;
      if (!list || (!Number(list.on_profile) && Number(viewer?.id) !== Number(list.listener_id))) return fail('Not found.', 404);
      const maker = Number(list.listener_id); const asker = Number(viewer?.id) || 0;
      if (maker !== asker) { const [shut, gone] = await Promise.all([lockedOnes(db, asker, [maker]), blockersOf(db, asker, [maker])]); if (shut.size || gone.size) return fail('Not found.', 404); }
      const [o, items] = await Promise.all([
        db.select('app_listeners', 'select=id,name,username,avatar_url,verified&id=eq.' + Number(list.listener_id) + '&limit=1').then((r) => r?.[0] || {}),
        pagesOf(db, 'app_playlist_items', 'select=item_id,position&playlist_id=eq.' + id + '&order=position.asc,item_id.asc'),
      ]);
      return reply({ playlist: { id: list.id, name: list.name, owner: { id: list.listener_id, name: o.name || '', username: o.username || '', avatar: o.avatar_url || '', verified: badge(o) }, items: items.map((x) => x.item_id) } });
    }
    // Who follows a listener, and who (listeners and artists) they follow.
    // Following, Followers and Friends with their real numbers, all in one question (kind, q and skip: more of one, or a search in it).
    const followsX = path.match(/^\/api\/app\/people\/(\d+)\/follows$/);
    if (followsX && method === 'GET') {
      const asker = request.headers.get('authorization') ? await listenerFrom(request, db).catch(() => null) : null;
      const kind = ['following', 'followers', 'friends'].includes(url.searchParams.get('kind')) ? url.searchParams.get('kind') : '';
      const skip = Math.max(0, Math.min(100000, Math.floor(Number(url.searchParams.get('skip')) || 0)));
      // (An order is for your own lists.)
      const sort = Number(asker?.id) === Number(followsX[1]) && ['latest', 'earliest', 'least', 'most', 'fresh'].includes(url.searchParams.get('sort')) ? url.searchParams.get('sort') : '';
      const got = await db.rpc('app_follow_list', { p_account: Number(followsX[1]), p_me: Number(asker?.id) || 0, p_kind: kind, p_q: text(url.searchParams.get('q'), 40).replace(/^@/, ''), p_skip: skip, p_limit: 40, ...(sort ? { p_sort: sort } : {}) });
      const all = Array.isArray(got) ? got[0] : got;
      if (!all?.counts) return fail('Not found.', 404);
      const lists = {}; const more = {};
      for (const k of kind ? [kind] : ['following', 'followers', 'friends']) {
        lists[k] = (all.lists?.[k] || []).map(({ artistId, ...p }) => ({ ...p, avatar: mediaUrl(env, url, p.avatar), ...(artistId ? { artistId } : {}) }));
        more[k] = (Number(all.found?.[k]) || 0) > skip + lists[k].length;
      }
      // Your friends come with who's here now (only of the ones who show it).
      if (lists.friends?.length && Number(asker?.id) === Number(followsX[1])) {
        const here = await presenceOf(db, Number(asker.id), lists.friends.map((p) => Number(p.id)).filter(Boolean)).catch(() => null);
        if (here) for (const p of lists.friends) { const a = here.active.get(Number(p.id)); if (a) p.active = a; }
      }
      return reply({ counts: all.counts, hidden: all.hidden, lists, more, ...(all.fresh ? { fresh: Number(all.fresh) } : {}), ...(sort ? { found: all.found } : {}) });
    }
    const linksMatch = path.match(/^\/api\/app\/people\/(\d+)\/(followers|following)$/);
    if (linksMatch && method === 'GET') {
      const id = Number(linksMatch[1]);
      // People, shown as the artist when the account runs an artist page (picture, name, badge).
      const pick = async (ids) => {
        if (!ids.length) return [];
        const looker = asks;
        const [rows, pages, mine, gone] = await Promise.all([
          db.select('app_listeners', 'select=id,name,username,avatar_url,verified&id=in.(' + ids.join(',') + ')').then((r) => r || []),
          db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner,account_id' + WAVE_FACE + '&listener_page=eq.0&account_id=in.(' + ids.join(',') + ')').then((r) => (r || []).map(waveFace)).catch(() => []),
          // Which of them the person looking already follows (for the button beside each).
          looker ? followedAmong(db, Number(looker.id), ids).catch(() => new Set()) : new Set(),
          blockersOf(db, Number(looker?.id) || 0, ids),
        ]);
        const byId = new Map(rows.map((r) => [Number(r.id), r]));
        const page = new Map(pages.map((a) => [Number(a.account_id), a]));
        return ids.map((pid) => {
          const r = byId.get(pid);
          if (!r || gone.has(pid)) return null;
          const a = page.get(pid);
          return a
            ? { id: pid, name: a.name, username: a.username || '', avatar: mediaUrl(env, url, a.avatar_url), verified: badge(a), owner: Boolean(Number(a.owner)), artistId: Number(a.id), following: mine.has(pid) }
            : { id: pid, following: mine.has(pid), name: r.name, username: r.username || '', avatar: r.avatar_url || '', verified: badge(r) };
        }).filter(Boolean);
      };
      const [runs, rules] = await Promise.all([db.select('app_artists', 'select=id&account_id=eq.' + id + '&listener_page=eq.0').then((r) => (r || []).map((x) => Number(x.id))).catch(() => []),
        sure(() => db.select('app_wave_settings', 'select=private,show_following&account_id=eq.' + id + '&limit=1')).then((r) => r?.[0])]);
      // A private account's lists show only to itself and the people it lets follow it (like TikTok).
      const isPrivate = rules?.private === true;
      if (isPrivate) {
        const asker = asks;
        const lets = asker && (Number(asker.id) === id || (await followedAmong(db, Number(asker.id), [id]).catch(() => new Set())).has(id));
        if (!lets) return reply({ people: [], artists: [], hidden: true });
      }
      if (linksMatch[2] === 'followers') {
        const [rows, fans] = await Promise.all([
          db.select('app_people_follows', 'select=follower_id&followee_id=eq.' + id + '&order=created_at.desc&limit=500').then((r) => r || []),
          runs.length ? db.select('app_follows', 'select=listener_id&artist_id=in.(' + runs.join(',') + ')&order=created_at.desc&limit=500').then((r) => r || []).catch(() => []) : Promise.resolve([]),
        ]);
        const ids = [...new Set([...rows.map((r) => Number(r.follower_id)), ...fans.map((r) => Number(r.listener_id))])].filter((x) => x !== id);
        return reply({ people: await pick(ids), artists: [] });
      }
      // Following list set to Only you (Settings and privacy): hidden from everyone else.
      const hideFollowing = rules?.show_following === false;
      if (hideFollowing) {
        const asker = asks;
        if (Number(asker?.id) !== id) return reply({ people: [], artists: [], hidden: true });
      }
      const [people, artists] = await Promise.all([
        db.select('app_people_follows', 'select=followee_id&follower_id=eq.' + id + '&order=created_at.desc&limit=500').then((r) => r || []),
        db.select('app_follows', 'select=artist_id&listener_id=eq.' + id + '&limit=500').then((r) => r || []).catch(() => []),
      ]);
      return reply({ people: await pick(people.map((r) => Number(r.followee_id))), artists: artists.map((r) => Number(r.artist_id)).filter((x) => !runs.includes(x)) });
    }

    if (path.startsWith('/api/app/device/accounts/') && method === 'DELETE') {
      if (!deviceHash) return fail('Missing device.', 400);
      await db.remove('app_devices', 'device_hash=eq.' + encodeURIComponent(deviceHash) + '&listener_id=eq.' + Number(path.split('/').pop()), { returning: false });
      return reply({ ok: true });
    }

    // LuKa Top 50: the songs most phones played in the last 7 days (one phone counts once a day).
    // Songs that go with this one (for what plays next, and its page).
    const alikeX = path.match(/^\/api\/app\/tracks\/(\d+)\/alike$/);
    if (alikeX && method === 'GET') return reply({ tracks: await alikeTracks(db, Number(alikeX[1])) });
    if (path === '/api/app/charts/top' && method === 'GET') {
      if (topCache && topCache.at > Date.now() - 10 * 60000) return reply(topCache.data);
      const since = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
      // Counted in the database: only songs that play, by artists who are here. The week's most played, then of all time, then
      // the newest, taking turns between artists so one name doesn't fill it.
      const top = ((await db.rpc('app_chart_songs', { p_since: since, p_limit: 50 })) || []).map((r) => ({ id: Number(r.track_id), listeners: Number(r.listeners) || 0 }));
      topCache = { at: Date.now(), data: { tracks: await withMoves(db, top), since } };
      return reply(topCache.data);
    }
    // An artist's posts (Community), newest first.
    if (path === '/api/app/posts' && method === 'GET') {
      const artist = Number(url.searchParams.get('artist')) || 0;
      if (!artist) return reply({ posts: [] });
      if (!(await openArtists(db, [artist])).size) return reply({ posts: [] });
      const viewer = request.headers.get('authorization') ? await listenerFrom(request, db) : null;
      if (viewer && await blockBetween(db, viewer.id, ((await db.select('app_artists', 'select=account_id&id=eq.' + artist + '&limit=1')) || [])[0]?.account_id)) return reply({ posts: [] });
      const rows = (await db.select('app_posts', 'select=id,artist_id,body,image_url,track_id,created_at,poll&artist_id=eq.' + artist + '&order=created_at.desc&limit=30').catch(() => [])) || [];
      return reply({ posts: rows.map((r) => postOut(env, url, r)) });
    }
    // Emoji reactions on a song: how many of each, and the viewer's own.
    const reactionsMatch = path.match(/^\/api\/app\/tracks\/(\d+)\/reactions$/);
    if (reactionsMatch && method === 'GET') {
      const tid = Number(reactionsMatch[1]);
      const [rows, viewer] = await Promise.all([
        db.select('app_reactions', 'select=listener_id,emoji&track_id=eq.' + tid + '&limit=20000').then((r) => r || []).catch(() => []),
        request.headers.get('authorization') ? listenerFrom(request, db).catch(() => null) : Promise.resolve(null),
      ]);
      if (!(await songFor(db, tid, Number(viewer?.id) || 0, request))) return reply({ counts: {}, mine: '' });
      const counts = {};
      for (const r of rows) counts[r.emoji] = (counts[r.emoji] || 0) + 1;
      return reply({ counts, mine: viewer ? rows.find((r) => Number(r.listener_id) === Number(viewer.id))?.emoji || '' : '' });
    }
    // LuKa for Artists: the invite code from LuKa Studio shows which artist page it opens.
    if (path === '/api/app/artist/invite' && method === 'GET') {
      const code = String(url.searchParams.get('code') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      if (code.length < 6) return fail('Enter the invite code.', 400);
      if (await consumeRateLimit(request, 'code', 20, 3600)) return fail('Too many tries. Try again in an hour.', 429);
      const artist = (await db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner&invite_code=eq.' + code + '&limit=1').catch(() => []))?.[0];
      if (!artist) return fail('That invite code is wrong or was already used.', 404);
      return reply({ artist: { id: artist.id, name: artist.name, username: artist.username || '', avatar: mediaUrl(env, url, artist.avatar_url), verified: badge(artist), owner: Boolean(Number(artist.owner)) } });
    }
    // Artists whose followers also follow this one: the mix for an artist's radio.
    const related = path.match(/^\/api\/app\/artists\/(\d+)\/related$/);
    if (related && method === 'GET') {
      const aid = Number(related[1]);
      const fans = ((await db.select('app_follows', 'select=listener_id&artist_id=eq.' + aid + '&limit=3000').catch(() => [])) || []).map((r) => Number(r.listener_id));
      const count = new Map();
      for (let i = 0; i < fans.length; i += 300) {
        const rows = (await db.select('app_follows', 'select=artist_id&listener_id=in.(' + fans.slice(i, i + 300).join(',') + ')&limit=30000').catch(() => [])) || [];
        for (const r of rows) { const a = Number(r.artist_id); if (a !== aid) count.set(a, (count.get(a) || 0) + 1); }
      }
      const near = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([id]) => id);
      const here = await openArtists(db, near); const ids = near.filter((id) => here.has(id)).slice(0, 10);
      return new Response(JSON.stringify({ artists: ids }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
    }
    // What a playlist invite link shows before joining: its name, who made it and how many songs.
    if (path === '/api/app/playlists/invite' && method === 'GET') {
      const code = String(url.searchParams.get('code') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
      const list = code ? (await db.select('app_playlists', 'select=id,name,listener_id&collab=eq.1&invite_code=eq.' + code + '&limit=1'))?.[0] : null;
      const asks = list && request.headers.get('authorization') ? await listenerFrom(request, db).catch(() => null) : null;
      if (!list || (await blockBetween(db, asks?.id, list.listener_id))) return fail('This invite link has expired.', 404);
      const [owner, items] = await Promise.all([
        db.select('app_listeners', 'select=id,name,username,avatar_url&id=eq.' + Number(list.listener_id) + '&limit=1').then((r) => r?.[0] || {}),
        db.select('app_playlist_items', 'select=item_id&playlist_id=eq.' + Number(list.id) + '&order=position.asc&limit=500').then((r) => r || []),
      ]);
      return reply({ playlist: { id: Number(list.id), name: list.name, items: items.map((x) => Number(x.item_id)), owner: { id: Number(owner.id), name: owner.name || '', username: owner.username || '', avatar: mediaUrl(env, url, owner.avatar_url) } } });
    }
    // Live check while typing a new @username: is it free for this account?
    if (path === '/api/app/username/check' && method === 'GET') {
      const handle = cleanHandle(url.searchParams.get('u'));
      if (!USERNAME.test(handle)) return reply({ username: handle, available: false, reason: 'invalid' });
      const viewer = request.headers.get('authorization') ? await listenerFrom(request, db).catch(() => null) : null;
      if (viewer && handle.toLowerCase() === String(viewer.username || '').toLowerCase()) return reply({ username: handle, available: true, mine: true });
      const taken = await usernameTaken(db, handle, viewer ? Number(viewer.id) : 0, 0, viewer ? '' : '?');
      return reply({ username: handle, available: !taken, reason: taken ? 'taken' : '' });
    }
    const listener = await listenerFrom(request, db);
    if (!listener) return fail('Sign in first.', 401);
    if (path === '/api/app/me' && method === 'GET') later(ctx, keepCountry(db, request, listener.id).catch(() => {}));
    if (deviceHash && path === '/api/app/me' && method === 'GET') {
      // Remember this phone for the account (the app asks for /me on sign-in and when it opens).
      const phones = (await db.select('app_devices', 'select=device_hash&listener_id=eq.' + Number(listener.id) + '&limit=50').catch(() => [])) || [];
      later(ctx, db.upsert('app_devices', { device_hash: deviceHash, listener_id: Number(listener.id), last_seen: new Date().toISOString() }, { onConflict: 'device_hash,listener_id', returning: false }).catch(() => {}));
      // Counted once a day for App usage in LuKa Studio (active people, who comes back).
      later(ctx, db.upsert('app_active_days', [{ day: new Date().toISOString().slice(0, 10), device_hash: deviceHash, listener_id: Number(listener.id) }], { onConflict: 'day,device_hash', returning: false }).catch(() => {}));
      // A phone this account never used before (and it has others): the account is told, with a way
      // to sign that phone out if it wasn't them (like big apps do).
      if (phones.length && !phones.some((p) => p.device_hash === deviceHash)) {
        const where = [request.cf?.city, request.cf?.country].filter(Boolean).join(', ');
        later(ctx, systemNote(db, listener.id, 'signIn', { where }, { link: '/wave-settings?page=devices' }));
      }
    }
    const me = Number(listener.id);

    // Birthday, asked once (month and year). Under 13: the account is locked and signed out
    // everywhere (nothing is deleted). 13 to 17: private account, messages only from people they
    // follow, and no downloads of their waves — they can change these later.
    if (path === '/api/app/me/born' && method === 'PATCH') {
      if (listener.born) return fail('Your birthday is already set. Contact support to change it.', 409);
      const data = await body(request);
      const birth = bornOf(data); if (!birth) return fail('Pick your birthday.');
      const { born } = birth;
      if (birth.young) {
        await db.update('app_listeners', 'id=eq.' + me, { born, locked: 'age' }, { returning: false });
        await db.remove('app_sessions', 'listener_id=eq.' + me, { returning: false }).catch(() => {});
        return reply({ locked: true });
      }
      await db.update('app_listeners', 'id=eq.' + me, { born }, { returning: false });
      await bornSettings(db, me, birth);
      return reply({ ok: true, teen: birth.teen });
    }
    if (path === '/api/app/me' && method === 'GET') {
      // The account's own artist page, or one whose team it joined (that opens LuKa Studio too).
      const page = await studioArtistOf(db, me);
      // A listener's uploads page (like SoundCloud) keeps the account a listener.
      const mine = page && !Number(page.listener_page) ? page : null;
      const uploadsPage = page && Number(page.listener_page) ? Number(page.id) : 0;
      const artist = mine ? { id: Number(mine.id), name: mine.name, username: mine.username || '', avatar: mediaUrl(env, url, mine.avatar_url), verified: badge(mine), owner: Boolean(Number(mine.owner)), team: Boolean(mine.team_member), waves: ((f) => ({ name: f.name, username: f.username || '', avatar: mediaUrl(env, url, f.avatar_url) }))(waveFace(mine)) } : null;
      return reply({ listener: { ...publicListener(listener), artistId: mine ? Number(mine.id) : 0, artist, uploadsPage } });
    }
    // Posts from the artists this listener follows (for Home).
    if (path === '/api/app/posts/feed' && method === 'GET') {
      const follows = (await db.select('app_follows', 'select=artist_id&listener_id=eq.' + me).catch(() => [])) || [];
      const here = [...(await openArtists(db, follows.map((f) => f.artist_id)))];
      const [runBy, apart] = await Promise.all([here.length ? db.select('app_artists', 'select=id,account_id&id=in.(' + here.join(',') + ')') : [], awayFor(db, me)]);
      const ids = (runBy || []).filter((a) => !apart.has(Number(a.account_id))).map((a) => Number(a.id));
      if (!ids.length) return reply({ posts: [] });
      const since = new Date(Date.now() - 30 * 864e5).toISOString();
      const rows = (await db.select('app_posts', 'select=id,artist_id,body,image_url,track_id,created_at,poll&artist_id=in.(' + ids.join(',') + ')&created_at=gte.' + since + '&order=created_at.desc&limit=20').catch(() => [])) || [];
      return reply({ posts: rows.map((r) => postOut(env, url, r)) });
    }
    // React to a song with one emoji (tap again to take it back).
    const reactMatch = path.match(/^\/api\/app\/tracks\/(\d+)\/reaction$/);
    if (reactMatch && (method === 'PUT' || method === 'DELETE')) {
      const tid = Number(reactMatch[1]);
      if (method === 'DELETE') {
        await db.remove('app_reactions', 'listener_id=eq.' + me + '&track_id=eq.' + tid, { returning: false });
        return reply({ ok: true });
      }
      const emoji = String((await body(request)).emoji || '');
      if (!REACTIONS.includes(emoji)) return fail('Pick one of the reactions.', 400);
      if (!(await songFor(db, tid, me, request))) return fail('Not found.', 404);
      await db.upsert('app_reactions', { listener_id: me, track_id: tid, emoji }, { onConflict: 'listener_id,track_id', returning: false });
      return reply({ ok: true });
    }
    // Uploading songs (like SoundCloud): the account stays a listener; its songs live on a hidden page
    // (listener_page) that the app shows as the listener's profile, everywhere at once, with LuKa Studio
    // for its songs, numbers and top listeners. No YouTube pulling for these pages.
    if (path === '/api/app/artist/become' && method === 'POST') {
      const has = await studioArtistOf(db, me);
      if (has) return reply({ artistId: Number(has.id) });
      if (!(await body(request)).rights) return fail('Confirm the songs are yours to share.', 400);
      // The account stays a listener (its @username too): the page only holds its songs.
      const created = await db.insert('app_artists', { name: String(listener.name || 'Listener').slice(0, 60), username: null, avatar_url: listener.avatar_url || '', account_id: me, published: 1, verified: 0, audio_ok: 0, auto_publish: 1, sort_order: 1000, listener_page: 1 });
      const artistId = Number((Array.isArray(created) ? created[0] : created)?.id);
      return reply({ artistId });
    }
    // Transfer your faves: a Spotify, Apple Music or Deezer playlist/album link → the ids of its songs
    // that are in LuKaWaves (matched by title), for a new playlist made by the app.
    if (path === '/api/app/s/import' && method === 'POST') {
      const link = String((await body(request)).link || '').trim();
      const found = /^https:\/\//.test(link) ? await musicLinkSongs(env, link).catch(() => null) : null;
      if (!found?.songs?.length) return fail('Paste a playlist or album link from Spotify, Apple Music or Deezer.', 400);
      const ours = await allRows(db, 'app_tracks', 'select=id,title&published=eq.1&media_url=neq.&private=eq.0&order=id.asc');
      const folded = ours.map((r) => ({ id: Number(r.id), f: foldTitle(r.title) })).filter((r) => r.f.length >= 2);
      const matched = [];
      for (const song of found.songs) {
        const want = foldTitle(song.title);
        if (want.length < 2) continue;
        const hit = folded.find((r) => r.f === want) || folded.find((r) => r.f.includes(want) || (r.f.length >= 4 && want.includes(r.f)));
        if (hit && !matched.includes(hit.id)) matched.push(hit.id);
      }
      return reply({ name: String(found.title || '').slice(0, 80), matched: matched.slice(0, 500), total: found.songs.length });
    }
    // LuKa for Artists: link this account to the artist page the invite code belongs to (once).
    if (path === '/api/app/artist/claim' && method === 'POST') {
      if (await consumeRateLimit(request, 'code', 20, 3600)) return fail('Too many tries. Try again in an hour.', 429);
      const code = String((await body(request)).code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      const artist = code.length >= 6 ? (await db.select('app_artists', 'select=id&invite_code=eq.' + code + '&limit=1'))?.[0] : null;
      if (!artist) return fail('That invite code is wrong or was already used.', 404);
      // One artist page per account: each artist signs in with an account of its own.
      const has = (await db.select('app_artists', 'select=id&account_id=eq.' + me + '&limit=1').catch(() => []))?.[0];
      if (has && Number(has.id) !== Number(artist.id)) return fail('This account already runs an artist page. Use a new account for this artist.', 409);
      // Two at once with the same code: only the first has it.
      const got = await db.update('app_artists', 'id=eq.' + Number(artist.id) + '&invite_code=eq.' + code, { account_id: me, invite_code: null });
      if (!got?.length) return fail('That invite code is wrong or was already used.', 404);
      // The account is the artist now: its own listener @username (like luka1) is dropped.
      await db.update('app_listeners', 'id=eq.' + me, { username: null }, { returning: false }).catch(() => {});
      return reply({ artistId: Number(artist.id) });
    }
    // The artist's own page in the app: numbers, about, picture and audio permission.
    const studioMatch = path.match(/^\/api\/app\/artist\/studio(?:\/(avatar|cover|tracks|posts|sounds)(?:\/(\d+|image)(?:\/(cover|audio|canvas|file|rights)(?:\/(done))?)?)?)?$/);
    if (studioMatch) {
      const artist = await studioArtistOf(db, me);
      if (!artist) return fail('This account is not linked to an artist page.', 403);
      const aid = Number(artist.id);
      // Community: the artist's posts. Each new one reaches every follower as an alert.
      if (studioMatch[1] === 'posts') {
        if (!studioMatch[2] && method === 'GET') {
          const rows = (await db.select('app_posts', 'select=id,artist_id,body,image_url,track_id,created_at,poll&artist_id=eq.' + aid + '&order=created_at.desc&limit=50')) || [];
          return reply({ posts: rows.map((r) => postOut(env, url, r)) });
        }
        if (studioMatch[2] === 'image' && method === 'POST') {
          const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[type];
          if (!ext) return fail('Send a photo.', 415);
          const bytes = await request.arrayBuffer();
          if (!bytes.byteLength || bytes.byteLength > 12 * 1024 * 1024) return fail('The photo is too big.', 413);
          const key = `posts/${aid}-${crypto.randomUUID()}.${ext}`;
          await createSupabaseStorage(env).upload(key, bytes, { contentType: type });
          return reply({ path: '/media/' + key, url: mediaUrl(env, url, '/media/' + key) });
        }
        if (!studioMatch[2] && method === 'POST') {
          const data = await body(request);
          const text1 = text(data.body, 1000);
          const image = /^\/media\/posts\//.test(String(data.image || '')) ? String(data.image) : '';
          if (!text1 && !image) return fail('Write something or add a photo.');
          // Each one tells every follower.
          if (((await db.select('app_posts', 'select=id&artist_id=eq.' + aid + '&created_at=gt.' + encodeURIComponent(new Date(Date.now() - 864e5).toISOString()) + '&limit=20')) || []).length >= 20) return fail('Slow down a little.', 429);
          const trackId = Number(data.track_id) || null;
          // A poll: 2 to 4 answers.
          const options = (Array.isArray(data.poll) ? data.poll : []).map((o) => text(o, 60)).filter(Boolean).slice(0, 4);
          const created = await db.insert('app_posts', { artist_id: aid, body: text1, image_url: image, track_id: trackId, poll: options.length >= 2 ? { options } : null });
          // Alert every follower: one statement in the database, however many they are.
          await db.rpc('app_alert_followers', { p_artist: aid, p_title: artist.name, p_body: (text1 || '📷').slice(0, 140) }).catch(() => {});
          return reply({ post: postOut(env, url, created?.[0] || {}) });
        }
        if (/^\d+$/.test(studioMatch[2] || '') && method === 'DELETE') {
          await db.remove('app_posts', 'id=eq.' + Number(studioMatch[2]) + '&artist_id=eq.' + aid, { returning: false });
          return reply({ ok: true });
        }
      }
      // The artist's own frequencies and releases: rename, show or hide.
      if (studioMatch[1] === 'tracks' && !studioMatch[2] && method === 'GET') {
        const rows = await allRows(db, 'app_tracks', 'select=id,title,kind,from_release,published,artwork_url,artwork_ratio,released_at,created_at,youtube_id,media_url,canvas_url,file_state,file_note,publish_at,private&artist_id=eq.' + aid + '&order=released_at.desc.nullslast,created_at.desc,id.desc');
        const ids = rows.map((r) => r.id);
        // Counted in the database (exact however many listens there are).
        const counted = ids.length ? await db.rpc('app_studio_track_stats', { p_artist: aid }).catch(() => null) : [];
        if (Array.isArray(counted)) {
          const by = new Map(counted.map((c) => [Number(c.track_id), c]));
          return reply({ tracks: rows.map((r) => {
            const c = by.get(Number(r.id)) || {};
            return {
              id: r.id, title: r.title, release: Boolean(Number(r.from_release)), published: Boolean(Number(r.published)),
              artwork: mediaUrl(env, url, r.artwork_url), ratio: Number(r.artwork_ratio) || 1, released: r.released_at || r.created_at || '',
              hasFile: Boolean(r.media_url), fromYoutube: Boolean(r.youtube_id), fileState: r.file_state || '', fileNote: r.file_note || '', publishAt: r.publish_at || '', isPrivate: Boolean(Number(r.private)),
              listens: Number(c.listens) || 0, listens28: Number(c.listens28) || 0, likes: Number(c.likes) || 0,
              reactions: c.reactions || {}, canvas: mediaUrl(env, url, r.canvas_url || ''),
            };
          }) });
        }
        const since = new Date(Date.now() - 27 * 864e5).toISOString().slice(0, 10);
        const [listens, likes, reactions] = ids.length ? await Promise.all([
          db.select('app_track_listens', 'select=track_id,day&track_id=in.(' + ids.join(',') + ')&limit=200000').then((r) => r || []).catch(() => []),
          db.select('app_likes', 'select=item_id&item_id=in.(' + ids.join(',') + ')&limit=200000').then((r) => r || []).catch(() => []),
          db.select('app_reactions', 'select=track_id,emoji&track_id=in.(' + ids.join(',') + ')&limit=200000').then((r) => r || []).catch(() => []),
        ]) : [[], [], []];
        const reactionsOf = (id) => { const c = {}; for (const r of reactions) if (Number(r.track_id) === Number(id)) c[r.emoji] = (c[r.emoji] || 0) + 1; return c; };
        const count = (list, key, id, test = () => true) => list.reduce((n, x) => n + (Number(x[key]) === id && test(x) ? 1 : 0), 0);
        return reply({ tracks: rows.map((r) => ({
          id: r.id, title: r.title, release: Boolean(Number(r.from_release)), published: Boolean(Number(r.published)),
          artwork: mediaUrl(env, url, r.artwork_url), ratio: Number(r.artwork_ratio) || 1, released: r.released_at || r.created_at || '',
          hasFile: Boolean(r.media_url), fromYoutube: Boolean(r.youtube_id), fileState: r.file_state || '', fileNote: r.file_note || '', publishAt: r.publish_at || '', isPrivate: Boolean(Number(r.private)),
          listens: count(listens, 'track_id', r.id), listens28: count(listens, 'track_id', r.id, (x) => x.day >= since), likes: count(likes, 'item_id', r.id),
          reactions: reactionsOf(r.id), canvas: mediaUrl(env, url, r.canvas_url || ''),
        })) });
      }
      // Add from a YouTube / YouTube Music link (a song, a playlist or an album).
      if (path === '/api/app/artist/studio/tracks' && method === 'POST' && url.searchParams.get('from') === 'link') {
        const data = await body(request);
        try {
          const result = await addFromLink(env, db, aid, data.url, { release: Boolean(data.release) });
          if (Number(artist.audio_ok) && result.waiting) later(ctx, kickPuller(env));
          return reply({ ...result, audioOk: Boolean(Number(artist.audio_ok)) });
        } catch (e) { return fail(e.message || 'Could not read that link.', 400); }
      }
      // A new frequency or release from the artist's phone: title first, then cover and sound file.
      if (studioMatch[1] === 'tracks' && !studioMatch[2] && method === 'POST') {
        const data = await body(request);
        const title = text(data.title, 200);
        if (!title) return fail('Write a title.');
        const created = await db.insert('app_tracks', { artist_id: aid, kind: 'frequency', title, from_release: data.release ? 1 : 0, published: 0, announced: false, released_at: new Date().toISOString(), cover_checked: true, short_checked: true });
        return reply({ id: Number(created?.[0]?.id) });
      }
      if (studioMatch[1] === 'tracks' && studioMatch[2]) {
        const tid = Number(studioMatch[2]);
        const own = (await db.select('app_tracks', 'select=id,youtube_id,media_url,file_state&id=eq.' + tid + '&artist_id=eq.' + aid + '&limit=1'))?.[0];
        if (!own) return fail('Not found.', 404);
        // Whose recording it is, and what its owner wants done when it's heard in a post.
        if (studioMatch[3] === 'rights' && ['GET', 'PUT'].includes(method)) return songRights({ method, request, db, id: tid, actor: me, staff: false, body, reply });
        // The sound file: straight to storage, with its progress on the phone (its own file).
        if (studioMatch[3] === 'file') return (await handleSongFile({ tid, aid, me, act: studioMatch[4] || '', method, request, env, ctx, db, body, reply, fail, kick: kickWorkflow, remover: createSupabaseStorage, bump: bumpCatalog })) || fail('Not found.', 404);
        if (!studioMatch[3] && method === 'PATCH') {
          const data = await body(request);
          const patch = {};
          if (data.title !== undefined) { const title = text(data.title, 200); if (!title) return fail('Write a title.'); patch.title = title; }
          if (data.published !== undefined) {
            // Its sound is on the way: it comes out by itself once it's ready.
            const coming = ['uploading', 'processing'].includes(own.file_state);
            if (data.published && !own.media_url && !own.youtube_id && !coming) return fail('Add the sound file first.', 400);
            if (own.media_url || own.youtube_id || !data.published) patch.published = data.published ? 1 : 0;
            if (coming) patch.publish_when_ready = Boolean(data.published);
          }
          if (data.release !== undefined) patch.from_release = data.release ? 1 : 0;
          if (!Object.keys(patch).length) return fail('Nothing to change.');
          await db.update('app_tracks', 'id=eq.' + tid, patch, { returning: false });
          return reply({ ok: true });
        }
        // Only what the artist uploaded can be deleted (YouTube ones can be hidden).
        if (!studioMatch[3] && method === 'DELETE') {
          if (own.youtube_id) return fail('Songs from YouTube can be hidden, not deleted.', 400);
          await db.remove('app_tracks', 'id=eq.' + tid, { returning: false });
          return reply({ ok: true });
        }
        // Canvas: a GIF or a short looping video shown behind the player while the song plays.
        if (studioMatch[3] === 'canvas' && method === 'DELETE') {
          await db.update('app_tracks', 'id=eq.' + tid, { canvas_url: '' }, { returning: false });
          return reply({ ok: true });
        }
        if (studioMatch[3] === 'canvas' && method === 'POST') {
          const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          const ext = { 'image/gif': 'gif', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov' }[type];
          if (!ext) return fail('Send a GIF or a short video.', 415);
          const bytes = await request.arrayBuffer();
          if (!bytes.byteLength || bytes.byteLength > 25 * 1024 * 1024) return fail('The Canvas is too big (25 MB at most).', 413);
          const key = `canvas/track-${tid}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
          await createSupabaseStorage(env).upload(key, bytes, { contentType: type });
          await db.update('app_tracks', 'id=eq.' + tid, { canvas_url: '/media/' + key }, { returning: false });
          return reply({ canvas: mediaUrl(env, url, '/media/' + key) });
        }
        if (studioMatch[3] && method === 'POST') {
          const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          const bytes = await request.arrayBuffer();
          if (studioMatch[3] === 'cover') {
            const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[type];
            if (!ext) return fail('Send a photo.', 415);
            if (!bytes.byteLength || bytes.byteLength > 10 * 1024 * 1024) return fail('The photo is too big.', 413);
            const key = `covers/track-${tid}-a-${crypto.randomUUID().slice(0, 8)}.${ext}`;
            await createSupabaseStorage(env).upload(key, bytes, { contentType: type });
            const ratio = Math.min(3, Math.max(0.3, Number(url.searchParams.get('ratio')) || 1));
            await db.update('app_tracks', 'id=eq.' + tid, { artwork_url: '/media/' + key, artwork_ratio: ratio, color: '', cover_checked: true }, { returning: false });
            return reply({ artwork: mediaUrl(env, url, '/media/' + key) });
          }
          const ext = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'aac', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'video/mp4': 'mp4', 'video/quicktime': 'mov' }[type];
          if (!ext) return fail('Send an audio file (mp3, m4a, wav).', 415);
          if (!bytes.byteLength || bytes.byteLength > 95 * 1024 * 1024) return fail('The file is too big (95 MB at most).', 413);
          const key = `audio/artist-${aid}-${tid}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
          await createSupabaseStorage(env).upload(key, bytes, { contentType: type });
          await db.update('app_tracks', 'id=eq.' + tid, { media_url: '/media/' + key, audio_error: '', audio_fast: false }, { returning: false });
          return reply({ ok: true });
        }
      }
      // The artist's songs on Waves: waves using them, their views, the songs used most, the top waves.
      if (studioMatch[1] === 'sounds' && !studioMatch[2] && method === 'GET') {
        const r = (await db.rpc('app_studio_sounds', { p_artist: aid }).catch(() => null)) || {};
        // Whose makers keep their likes to themselves.
        const tops = (r.top || []).map((w) => Number(w.id)).filter(Boolean); const made = tops.length ? (await db.select('app_waves', 'select=id,account_id&id=in.(' + tops.join(',') + ')').catch(() => [])) || [] : [];
        const shy = made.length ? new Set(((await db.select('app_wave_settings', 'select=account_id&hide_likes=is.true&account_id=in.(' + [...new Set(made.map((w) => Number(w.account_id)))].join(',') + ')').catch(() => [])) || []).map((x) => Number(x.account_id)).filter((x) => x !== Number(listener?.id))) : new Set();
        const quiet = new Set(made.filter((w) => shy.has(Number(w.account_id))).map((w) => Number(w.id)));
        return reply({
          waves: Number(r.waves) || 0, views: Number(r.views) || 0,
          sounds: (r.sounds || []).map((s) => ({ trackId: Number(s.track_id), waves: Number(s.waves) || 0, views: Number(s.views) || 0 })),
          top: (r.top || []).map((w) => ({ id: Number(w.id), poster: mediaUrl(env, url, w.poster_path || ''), views: Number(w.views) || 0, likes: quiet.has(Number(w.id)) ? null : Number(w.likes) || 0 })),
        });
      }
      if (!studioMatch[1] && method === 'GET') {
        const counted = await db.rpc('app_studio_stats', { p_artist: aid }).catch(() => null);
        if (counted && Array.isArray(counted.daily)) {
          const songs = await db.count('app_tracks', 'select=id&artist_id=eq.' + aid + '&published=eq.1').catch(() => 0);
          const monthly = await db.select('app_artist_listeners', 'select=listeners&artist_id=eq.' + aid + '&limit=1').then((r) => Number(r?.[0]?.listeners) || 0).catch(() => 0);
          const daily = counted.daily.map((d) => ({ day: String(d.day).slice(0, 10), listeners: Number(d.listeners) || 0 }));
          return reply({
            artist: { id: aid, name: artist.name, username: artist.username || '', bio: artist.bio || '', avatar: mediaUrl(env, url, artist.avatar_url), cover: mediaUrl(env, url, artist.cover_url), verified: badge(artist), owner: Boolean(Number(artist.owner)), audioOk: Boolean(Number(artist.audio_ok)) },
            stats: { followers: Number(counted.followers) || 0, monthly: Math.max(monthly, Number(counted.everyone) || 0), subscribers: Number(artist.subscribers) || 0, frequencies: songs, today: daily[daily.length - 1]?.listeners || 0 },
            daily,
          });
        }
        const since = new Date(Date.now() - 27 * 864e5).toISOString().slice(0, 10);
        const [followers, monthly, plays, tracks] = await Promise.all([
          db.select('app_follows', 'select=listener_id&artist_id=eq.' + aid).then((r) => (r || []).length).catch(() => 0),
          db.select('app_artist_listeners', 'select=listeners&artist_id=eq.' + aid + '&limit=1').then((r) => Number(r?.[0]?.listeners) || 0).catch(() => 0),
          db.select('app_plays', 'select=day,device_hash&artist_id=eq.' + aid + '&day=gte.' + since + '&limit=50000').then((r) => r || []).catch(() => []),
          db.count('app_tracks', 'select=id&artist_id=eq.' + aid + '&published=eq.1').catch(() => 0),
        ]);
        // Listeners per day over the last 4 weeks (one phone counts once a day).
        const days = [];
        for (let i = 27; i >= 0; i--) days.push(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10));
        const perDay = Object.fromEntries(days.map((d) => [d, new Set()]));
        const everyone = new Set();
        for (const p of plays) { perDay[p.day]?.add(p.device_hash); everyone.add(p.device_hash); }
        return reply({
          artist: { id: aid, name: artist.name, username: artist.username || '', bio: artist.bio || '', avatar: mediaUrl(env, url, artist.avatar_url), cover: mediaUrl(env, url, artist.cover_url), verified: badge(artist), owner: Boolean(Number(artist.owner)), audioOk: Boolean(Number(artist.audio_ok)) },
          stats: { followers, monthly: Math.max(monthly, everyone.size), subscribers: Number(artist.subscribers) || 0, frequencies: tracks, today: perDay[days[27]].size },
          daily: days.map((d) => ({ day: d, listeners: perDay[d].size })),
        });
      }
      if (!studioMatch[1] && method === 'PATCH') {
        const data = await body(request);
        const patch = {};
        if (data.bio !== undefined) patch.bio = text(data.bio, 1500);
        if (data.audioOk !== undefined) patch.audio_ok = data.audioOk ? 1 : 0;
        if (data.username !== undefined) {
          const handle = cleanHandle(data.username);
          if (!ARTIST_USERNAME.test(handle)) return fail('Usernames are letters or numbers (dots and _ allowed inside).', 400);
          if (handle.toLowerCase() !== String(artist.username || '').toLowerCase() && (await usernameTaken(db, handle, me, aid))) return fail('That username is taken.', 409);
          patch.username = handle;
        }
        if (!Object.keys(patch).length) return fail('Nothing to change.');
        await db.update('app_artists', 'id=eq.' + aid, { ...wavesStart(artist), ...patch }, { returning: false });
        if (patch.audio_ok !== undefined) await db.insert('app_artist_permits', { artist_id: aid, ok: Boolean(patch.audio_ok), by_artist: true, who: String(artist.name || '').slice(0, 80) }, { returning: false }).catch(() => {});
        return reply({ ok: true });
      }
      if ((studioMatch[1] === 'avatar' || studioMatch[1] === 'cover') && method === 'POST') {
        const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/gif': 'gif' }[type];
        if (!ext) return fail('Send a photo.', 415);
        const bytes = await request.arrayBuffer();
        if (!bytes.byteLength || bytes.byteLength > 10 * 1024 * 1024) return fail('The photo is too big.', 413);
        const key = `artists/${aid}-${studioMatch[1]}-${crypto.randomUUID()}.${ext}`;
        await createSupabaseStorage(env).upload(key, bytes, { contentType: type });
        const field = studioMatch[1] === 'cover' ? 'cover_url' : 'avatar_url';
        await db.update('app_artists', 'id=eq.' + aid, { ...wavesStart(artist), [field]: `/media/${key}` }, { returning: false });
        later(ctx, dropPictures(db, env, [artist[field]]));
        return reply({ url: mediaUrl(env, url, `/media/${key}`) });
      }
    }
    // The app theme this account wears: its name (the app knows its colours).
    if (path === '/api/app/me/theme' && method === 'PUT') {
      const t = (await body(request))?.theme || {}; const word = (v) => (typeof v === 'string' && /^[a-z][a-z0-9-]{1,23}$/.test(v) ? v : '');
      const id = word(t.id); if (!id) return fail('That theme isn’t available.');
      // Its own main colour and drawing; whether friends see it stays as it was when it isn't said.
      const theme = { id, ...(typeof t.color === 'string' && /^#[0-9a-f]{6}$/.test(t.color) ? { color: t.color } : {}), ...(word(t.art) ? { art: word(t.art) } : {}), ...((typeof t.show === 'boolean' ? t.show : listener.theme?.show) ? { show: true } : {}) };
      await db.update('app_listeners', 'id=eq.' + me, { theme }, { returning: false });
      return reply({ theme });
    }
    if (path === '/api/app/me' && method === 'PATCH') {
      const data = await body(request);
      const patch = {};
      if (data.name !== undefined) {
        const name = text(data.name, 60);
        if (!name) return fail('Write a name.');
        const no = name !== listener.name ? await profileLook(env, db, me, { words: name }) : '';
        if (no) return fail(no);
        patch.name = name;
      }
      if (data.avatar === '') patch.avatar_url = '';
      if (data.username !== undefined) {
        const handle = cleanHandle(data.username);
        if (!USERNAME.test(handle)) return fail('Usernames are 1 to 10 letters or numbers (dots and _ allowed inside).', 400);
        if (handle.toLowerCase() !== String(listener.username || '').toLowerCase() && (await usernameTaken(db, handle, me))) return fail('That username is taken.', 409);
        patch.username = handle;
      }
      if (!Object.keys(patch).length) return fail('Nothing to change.');
      const moved = { name: changed(patch.name, listener.name), username: changed(patch.username, listener.username) };
      const wait = await tooSoon(db, me, moved); if (wait) return fail(wait, 429);
      await db.update('app_listeners', 'id=eq.' + me, patch, { returning: false });
      if (patch.avatar_url === '') later(ctx, dropPictures(db, env, [listener.avatar_url]));
      await noteChange(db, me, moved);
      return reply({ listener: publicListener({ ...listener, ...patch }) });
    }
    // Profile picture: a small image sent straight from the phone.
    if (path === '/api/app/me/avatar' && method === 'POST') {
      const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/gif': 'gif' }[type];
      if (!ext) return fail('Send a photo.', 415);
      const bytes = await request.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > (ext === 'gif' ? 5 : 6) * 1024 * 1024) return fail('The photo is too big.', 413);
      if (ext === 'gif' && new TextDecoder().decode(new Uint8Array(bytes, 0, 4)) !== 'GIF8') return fail('Send a photo.', 415);
      const no = ext === 'heic' ? '' : await profileLook(env, db, me, { image: bytes, type });
      if (no) return fail(no);
      const key = `listeners/${me}-${crypto.randomUUID()}.${ext}`;
      await createSupabaseStorage(env).upload(key, bytes, { contentType: type });
      const avatar_url = `/media/${key}`;
      await db.update('app_listeners', 'id=eq.' + me, { avatar_url }, { returning: false });
      later(ctx, dropPictures(db, env, [listener.avatar_url]));
      return reply({ listener: publicListener({ ...listener, avatar_url }) });
    }
    const security = (more) => handleSecurity({ path, method, request, db, env, later: (job) => later(ctx, job), listener, body, reply, fail, help: { sha256, passwordMatches, sendEmailCode, supabaseAuth, maskEmail, validEmail }, ...more });
    if (path === '/api/app/me/password' && method === 'POST') {
      const data = await body(request);
      const next = String(data.password || '');
      const weak = weakPassword(next, listener.email, listener.name, listener.username) || await leaked(next);
      if (weak) return fail(weak);
      const row = (await db.select('app_listeners', 'select=password_hash&id=eq.' + me + '&limit=1'))?.[0];
      // People who only ever came in with a code, Google and the like have no password yet: they set one right after
      // coming in, or with a code from their email (a phone left open isn't enough to take the account).
      const hasPassword = String(row?.password_hash || '').startsWith('pbkdf2$');
      const hash = await sha256((request.headers.get('authorization') || '').slice(7).trim());
      // Forgotten: someone who has just signed in with a code from their email sets a new one without it.
      const session = ((await db.select('app_sessions', 'select=made_by,created_at&token_hash=eq.' + encodeURIComponent(hash) + '&limit=1').catch(() => [])) || [])[0];
      const lately = Date.now() - Date.parse(session?.created_at) < 30 * 60e3; const proven = session?.made_by === 'code' && lately;
      const who = await whoIsAsking(request);
      const guard = tries(db, 'p', 'me' + me, who.ip);
      if (hasPassword && !proven) {
        if (await guard.spent()) return fail('Too many tries. Wait 15 minutes and try again.', 429);
        if (!(await passwordMatches(String(data.current || '').slice(0, 200), row.password_hash))) return fail('Your current password is wrong.', 403);
        await guard.right();
      }
      if (!hasPassword && !(lately && ['code', 'apple', 'google', 'telegram', 'discord', 'phone'].includes(session?.made_by))) { const no = await security({ prove: { code: data.code } }); if (no) return no; }
      await db.update('app_listeners', 'id=eq.' + me, { password_hash: await hashPassword(next) }, { returning: false });
      // What was half-way with the old one ends too.
      await Promise.all(['app_login_tickets', 'app_email_changes'].map((t) => db.remove(t, 'listener_id=eq.' + me, { returning: false }).catch(() => {})));
      // Everyone else signed in to this account is signed out.
      await db.remove('app_sessions', 'listener_id=eq.' + me + '&token_hash=neq.' + encodeURIComponent(hash), { returning: false }).catch(() => {});
      await noteSecurity(db, 'password', { account: me, who });
      later(ctx, shutLive(env, me));
      later(ctx, systemNote(db, me, 'passwordNew', {}, { link: '/wave-settings?page=devices' }));
      return reply({ ok: true });
    }
    if (path === '/api/app/logout' && method === 'POST') {
      const header = request.headers.get('authorization') || '';
      await db.remove('app_sessions', 'token_hash=eq.' + encodeURIComponent(await sha256(header.slice(7).trim())), { returning: false });
      return reply({ ok: true });
    }
    {
      const said = await security();
      if (said) return said;
    }
    if (path === '/api/app/account' && method === 'DELETE') {
      // Everything of the account goes: its waves, comments, likes, messages and settings, the counts
      // it added on other people's waves, and its files (waves, comment pictures, voice notes).
      const avatar = String(listener.avatar_url || '');
      await db.rpc('app_delete_account', { p_id: me }); await leaveFiles(db, me).catch((e) => console.error('leave files: ' + (e?.message || e)));
      later(ctx, wipeFiles(env, me, avatar));
      return reply({ ok: true });
    }

    // Liked songs.
    if (path === '/api/app/likes' && method === 'GET') {
      const rows = await pagesOf(db, 'app_likes', 'select=item_id,created_at&listener_id=eq.' + me + '&order=created_at.desc,item_id.desc');
      return reply({ likes: (rows || []).map((row) => row.item_id) });
    }
    const likeMatch = path.match(/^\/api\/app\/likes\/(\d+)$/);
    if (likeMatch && method === 'PUT') {
      if (!(await songFor(db, Number(likeMatch[1]), me, request))) return fail('Not found.', 404);
      await db.upsert('app_likes', [{ listener_id: me, item_id: Number(likeMatch[1]) }], { onConflict: 'listener_id,item_id', returning: false });
      return reply({ ok: true });
    }
    if (likeMatch && method === 'DELETE') {
      await db.remove('app_likes', 'listener_id=eq.' + me + '&item_id=eq.' + Number(likeMatch[1]), { returning: false });
      return reply({ ok: true });
    }

    // Artists the listener follows.
    // Following another listener (like Spotify).
    const followPerson = path.match(/^\/api\/app\/people\/(\d+)\/follow$/);
    // An artist is followed through the page they run, whichever button was used.
    const runs = followPerson && Number(followPerson[1]) !== me && ['PUT', 'DELETE'].includes(method) ? await pageRunBy(db, Number(followPerson[1])).catch(() => 0) : 0;
    if (followPerson && !runs && (method === 'PUT' || method === 'DELETE')) {
      const other = Number(followPerson[1]);
      if (other === me) return fail('That is you.', 400);
      if (method === 'PUT') {
        // No following across a block (either way).
        const blocked = ((await sure(() => db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + me + ',blocked_id.eq.' + other + '),and(blocker_id.eq.' + other + ',blocked_id.eq.' + me + '))&limit=1'))) || []).length > 0;
        if (blocked) return fail('You can\'t follow this account.', 403);
        const had = ((await db.select('app_people_follows', 'select=follower_id&follower_id=eq.' + me + '&followee_id=eq.' + other + '&limit=1').catch(() => [])) || []).length > 0;
        // A private account answers first: it gets a request, and following starts when it's accepted.
        if (!had && (await isPrivateAccount(db, other))) { await askToFollow(db, ctx, me, other, null); return reply({ ok: true, requested: true }); }
        await db.upsert('app_people_follows', [{ follower_id: me, followee_id: other }], { onConflict: 'follower_id,followee_id', returning: false });
        // A new follower gets told (like TikTok), with a way to their profile.
        if (!had) {
          const who = ((await db.select('app_listeners', 'select=name,username&id=eq.' + me + '&limit=1').catch(() => [])) || [])[0];
          later(ctx, tellFollower(db, other, me, who));
        }
      }
      else await Promise.all([
        db.remove('app_people_follows', 'follower_id=eq.' + me + '&followee_id=eq.' + other, { returning: false }),
        db.remove('app_follow_requests', 'requester_id=eq.' + me + '&owner_id=eq.' + other, { returning: false }).catch(() => {}),
      ]);
      return reply({ ok: true });
    }
    if (path === '/api/app/follows' && method === 'GET') {
      const rows = await db.select('app_follows', 'select=artist_id&listener_id=eq.' + me + '&order=created_at.desc');
      return reply({ follows: (rows || []).map((r) => Number(r.artist_id)) });
    }
    if (runs && method === 'DELETE') await db.remove('app_people_follows', 'follower_id=eq.' + me + '&followee_id=eq.' + Number(followPerson[1]), { returning: false });
    const followMatch = runs ? [path, String(runs)] : path.match(/^\/api\/app\/follows\/(\d+)$/);
    if (followMatch && method === 'PUT') {
      const page = ((await sure(() => db.select('app_artists', 'select=id,account_id&id=eq.' + Number(followMatch[1]) + '&limit=1'))) || [])[0];
      const owner = Number(page?.account_id) || 0;
      if (owner === me) return reply({ ok: true }); // your own page isn't followed
      const had = ((await db.select('app_follows', 'select=artist_id&listener_id=eq.' + me + '&artist_id=eq.' + Number(followMatch[1]) + '&limit=1').catch(() => [])) || []).length > 0;
      if (owner && owner !== me && !had) {
        const blocked = ((await sure(() => db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + me + ',blocked_id.eq.' + owner + '),and(blocker_id.eq.' + owner + ',blocked_id.eq.' + me + '))&limit=1'))) || []).length > 0;
        if (blocked) return fail('You can\'t follow this account.', 403);
        if (await isPrivateAccount(db, owner)) { await askToFollow(db, ctx, me, owner, Number(followMatch[1])); return reply({ ok: true, requested: true }); }
        const who = ((await db.select('app_listeners', 'select=name,username&id=eq.' + me + '&limit=1').catch(() => [])) || [])[0];
        later(ctx, tellFollower(db, owner, me, who));
      }
      await db.upsert('app_follows', { listener_id: me, artist_id: Number(followMatch[1]) }, { onConflict: 'listener_id,artist_id', returning: false });
      return reply({ ok: true });
    }
    if (followMatch && method === 'DELETE') {
      await db.remove('app_follow_requests', 'requester_id=eq.' + me + '&artist_id=eq.' + Number(followMatch[1]), { returning: false }).catch(() => {});
      await db.remove('app_follows', 'listener_id=eq.' + me + '&artist_id=eq.' + Number(followMatch[1]), { returning: false });
      return reply({ ok: true });
    }

    // A song sent to someone with a note: it reaches them as a notification and stays in their gifts.
    if (path === '/api/app/gifts' && method === 'POST') {
      const data = await body(request);
      const itemId = Number(data.item_id);
      const note = text(data.note, 140);
      const track = itemId ? (await db.select('app_tracks', 'select=id,title&published=eq.1&private=eq.0&publish_at=is.null&id=eq.' + itemId + '&limit=1'))?.[0] : null;
      if (!track) return fail('Pick a song.');
      const toId = Number(data.to_id) || 0;
      const to = toId ? (await db.select('app_listeners', 'select=id,name&id=eq.' + toId + '&limit=1'))?.[0] : null;
      if (!to) return fail('Pick someone to send it to.');
      if (Number(to.id) === me) return fail("You can't send a song to yourself.");
      const shut = (await sure(() => db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + me + ',blocked_id.eq.' + toId + '),and(blocker_id.eq.' + toId + ',blocked_id.eq.' + me + '))&limit=1'))) || [];
      if (shut.length) return fail('You can\'t send messages to this account.', 403);
      const no = await notTaken(db, me, toId); if (no) return fail(no, 403);
      const since = new Date(Date.now() - 864e5).toISOString();
      const sent = (await db.select('app_gifts', 'select=id&from_id=eq.' + me + '&created_at=gte.' + since + '&limit=40').catch(() => [])) || [];
      if (sent.length >= 30) return fail('That is a lot of gifts for one day. Try again tomorrow.', 429);
      await db.insert('app_gifts', { from_id: me, to_id: Number(to.id), item_id: itemId, note }, { returning: false });
      const from = listener.name || (listener.username ? '@' + listener.username : 'LuKa');
      // Someone they limited isn't heard; a note from someone they don't know waits in their gifts, like a message would.
      const say = (await isRestricted(db, toId, me)) ? null : await noticeOf(db, toId, me, note, note);
      const words = say && note && say.link !== '/message-requests' ? `${note} · ${track.title}` : track.title;
      if (say) await db.insert('app_alerts', { title: String(from + ' 🎁').slice(0, 60), body: String(words).slice(0, 180), item_id: itemId, listener_id: Number(to.id) }, { returning: false }).catch(() => {});
      return reply({ ok: true });
    }
    if (path === '/api/app/gifts' && method === 'GET') {
      let rows = (await db.select('app_gifts', 'select=id,from_id,item_id,note,created_at&to_id=eq.' + me + '&order=created_at.desc&limit=100')) || []; const apart = await awayFor(db, me); rows = rows.filter((r) => !apart.has(Number(r.from_id)));
      const ids = [...new Set(rows.map((r) => Number(r.from_id)))];
      const people = ids.length ? (await db.select('app_listeners', 'select=id,name,username,avatar_url,verified&id=in.(' + ids.join(',') + ')')) || [] : [];
      const by = new Map(people.map((p) => [Number(p.id), p]));
      return reply({ gifts: rows.map((r) => { const p = by.get(Number(r.from_id)) || {}; return { id: Number(r.id), item_id: Number(r.item_id), note: r.note || '', created_at: r.created_at, from: { id: Number(r.from_id), name: p.name || '', username: p.username || '', avatar: mediaUrl(env, url, p.avatar_url), verified: badge(p) } }; }) });
    }

    // Made for this account: mixes from what it plays most (each mix: an artist it loves, its most
    // played songs of theirs first, then more of theirs and of artists close to them), and what it
    // played lately. Learned from the account, so it follows the listener to any phone.
    if (path === '/api/app/for-you' && method === 'GET') {
      const played = (await db.select('app_listener_plays', 'select=track_id,artist_id,plays,last_at&listener_id=eq.' + me + '&order=last_at.desc&limit=2000').catch(() => [])) || [];
      // Only what's still there: not taken down, kept private, hidden by you, or by an artist who's gone.
      const [there, off] = await Promise.all([openSongs(db, played.map((r) => r.track_id)), db.select('app_hidden_tracks', 'select=track_id&listener_id=eq.' + me + '&limit=1000').then((r) => new Set((r || []).map((x) => Number(x.track_id)))).catch(() => new Set())]);
      const open = new Set(there.filter((id) => !off.has(id))); const rows = played.filter((r) => open.has(Number(r.track_id)));
      if (!rows.length) return reply({ mixes: [], recent: [], artists: [] });
      const now = Date.now();
      const score = new Map();
      for (const r of rows) {
        const days = (now - new Date(r.last_at).getTime()) / 864e5;
        const w = Number(r.plays) * Math.pow(0.5, days / 21); // half as strong every three weeks
        score.set(Number(r.artist_id), (score.get(Number(r.artist_id)) || 0) + w);
      }
      const top = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id]) => id).filter(Boolean);
      const playedOf = (aid) => rows.filter((r) => Number(r.artist_id) === aid).sort((a, b) => Number(b.plays) - Number(a.plays)).map((r) => Number(r.track_id));
      // Every mix at once, with one read of who follows whom and one of the songs (not three trips per mix).
      const [fanRows, nearRows] = await Promise.all([
        db.select('app_follows', 'select=listener_id,artist_id&artist_id=in.(' + (top.join(',') || 0) + ')&order=created_at.desc&limit=3000').then((r) => r || []).catch(() => []),
        // Songs played by the same people as the ones you play most (worked out every night).
        db.select('app_track_near', 'select=track_id,near_id,score&track_id=in.(' + rows.slice(0, 60).map((r) => Number(r.track_id)).join(',') + ')&order=score.desc&limit=600').then((r) => r || []).catch(() => []),
      ]);
      const allFans = [...new Set(fanRows.map((r) => Number(r.listener_id)))].slice(0, 400);
      const theirs = allFans.length ? (await db.select('app_follows', 'select=listener_id,artist_id&listener_id=in.(' + allFans.join(',') + ')&limit=10000').catch(() => [])) || [] : [];
      const plan = top.map((aid) => {
        const fans = new Set(fanRows.filter((r) => Number(r.artist_id) === aid).map((r) => Number(r.listener_id)));
        const near = new Map();
        for (const r of theirs) { const a = Number(r.artist_id); if (a !== aid && fans.has(Number(r.listener_id))) near.set(a, (near.get(a) || 0) + 1); }
        // Artists this listener also plays count as close too.
        for (const other of top) if (other !== aid) near.set(other, (near.get(other) || 0) + 2);
        return { aid, close: [...near.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id]) => id) };
      });
      const here = await openArtists(db, plan.flatMap((p) => [p.aid, ...p.close]));
      for (const p of plan) p.close = p.close.filter((a) => here.has(Number(a)));
      const everyone = [...here];
      const fame = new Map(); // how known each one is (a singer's songs are kept in that order)
      const pools = new Map(await Promise.all(everyone.map(async (a) => [a, ((await db.select('app_tracks', 'select=id,sort_order&published=eq.1&private=eq.0&publish_at=is.null&media_url=neq.&artist_id=eq.' + a + '&order=sort_order.asc,id.desc&limit=200').catch(() => [])) || []).map((x) => { if (Number(x.sort_order) > 0) fame.set(Number(x.id), Math.max(0, Math.min(1, (700 - Number(x.sort_order)) / 500))); return Number(x.id); }).filter((x) => !off.has(x))])));
      const pull = new Map(); for (const r of nearRows) pull.set(Number(r.near_id), (pull.get(Number(r.near_id)) || 0) + Number(r.score));
      // Shuffled, with the ones that go with what you play brought forward.
      const mix = (arr) => arr.map((x) => [Math.random() + Math.min(1.5, pull.get(x) || 0) + (fame.get(x) || 0) * 0.6, x]).sort((a, b) => b[0] - a[0]).map(([, x]) => x);
      const mixes = plan.map(({ aid, close }) => {
        const loved = playedOf(aid).slice(0, 12);
        const ownM = mix((pools.get(aid) || []).filter((x) => !loved.includes(x)));
        const otherM = mix(close.flatMap((a) => pools.get(a) || []));
        // Yours first and through the whole mix, not all at the start.
        const list = []; const mine = [...loved];
        for (let i = 0, j = 0; list.length < 50 && (mine.length || i < ownM.length || j < otherM.length);) {
          if (mine.length) list.push(mine.shift());
          if (i < ownM.length && list.length < 50) list.push(ownM[i++]);
          if (j < otherM.length && list.length < 50) list.push(otherM[j++]);
        }
        return { artist_id: aid, close: close.slice(0, 3), tracks: list };
      });
      return reply({ mixes, recent: rows.slice(0, 30).map((r) => Number(r.track_id)), artists: top });
    }

    // Jam: listening together. The host's phone says what plays and where; guests follow it.
    const jamOut = async (jam) => {
      const apart = await awayFor(db, me);
      const members = ((await db.select('app_jam_members', 'select=listener_id,seen_at&jam_id=eq.' + Number(jam.id) + '&seen_at=gte.' + new Date(Date.now() - 60000).toISOString()).catch(() => [])) || []).filter((m) => !apart.has(Number(m.listener_id)));
      const ids = [Number(jam.host_id), ...members.map((m) => Number(m.listener_id))];
      const people = (await db.select('app_listeners', 'select=id,name,username,avatar_url&id=in.(' + [...new Set(ids)].join(',') + ')').catch(() => [])) || [];
      const card = (p) => ({ id: Number(p.id), name: p.name || '', username: p.username || '', avatar: mediaUrl(env, url, p.avatar_url) });
      const host = people.find((p) => Number(p.id) === Number(jam.host_id));
      return {
        code: jam.code, host: host ? card(host) : { id: Number(jam.host_id), name: '', username: '', avatar: '' }, mine: Number(jam.host_id) === me,
        track_id: jam.track_id ? Number(jam.track_id) : null, position: Number(jam.position) || 0, playing: Boolean(Number(jam.playing)),
        queue: Array.isArray(jam.queue) ? jam.queue.map(Number).filter(Boolean).slice(0, 200) : [],
        updated_at: new Date(jam.updated_at).getTime(), now: Date.now(), ended: Boolean(Number(jam.ended)),
        members: people.filter((p) => Number(p.id) !== Number(jam.host_id)).map(card),
      };
    };
    const jamState = (data) => ({
      track_id: Number(data.track_id) || null, position: Math.max(0, Number(data.position) || 0), playing: data.playing ? 1 : 0,
      queue: Array.isArray(data.queue) ? data.queue.map(Number).filter(Boolean).slice(0, 200) : [], updated_at: new Date().toISOString(),
    });
    if (path === '/api/app/jam' && method === 'POST') {
      // One Jam per host: starting again ends the old one.
      await db.update('app_jams', 'host_id=eq.' + me + '&ended=eq.0', { ended: 1 }, { returning: false }).catch(() => {});
      const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const start = jamState(await body(request).catch(() => ({})));
      let created = null;
      for (let i = 0; i < 5 && !created; i++) {
        const bytes = crypto.getRandomValues(new Uint8Array(6));
        const code = [...bytes].map((b) => letters[b % letters.length]).join('');
        created = (await db.insert('app_jams', { code, host_id: me, ...start }).catch(() => null))?.[0] || null;
      }
      if (!created) return fail('Could not start a Jam. Try again.', 500);
      return reply({ jam: await jamOut(created) });
    }
    if (path === '/api/app/jam/mine' && method === 'GET') {
      const fresh = new Date(Date.now() - 6 * 3600e3).toISOString();
      let jam = (await db.select('app_jams', 'select=*&host_id=eq.' + me + '&ended=eq.0&updated_at=gte.' + fresh + '&order=id.desc&limit=1'))?.[0];
      if (!jam) {
        const in_ = (await db.select('app_jam_members', 'select=jam_id&listener_id=eq.' + me + '&order=seen_at.desc&limit=1'))?.[0];
        if (in_) jam = (await db.select('app_jams', 'select=*&id=eq.' + Number(in_.jam_id) + '&ended=eq.0&updated_at=gte.' + fresh + '&limit=1'))?.[0];
      }
      if (jam && (await blockBetween(db, me, jam.host_id))) jam = null;
      return reply({ jam: jam ? await jamOut(jam) : null });
    }
    const jamMatch = path.match(/^\/api\/app\/jam\/([A-Za-z0-9]{4,10})$/);
    if (jamMatch) {
      const jam = (await db.select('app_jams', 'select=*&code=eq.' + jamMatch[1].toUpperCase() + '&limit=1'))?.[0];
      if (!jam || (await blockBetween(db, me, jam.host_id))) return fail('This Jam has ended.', 404);
      const host = Number(jam.host_id) === me;
      if (method === 'GET') {
        if (!host && !Number(jam.ended)) await db.upsert('app_jam_members', { jam_id: Number(jam.id), listener_id: me, seen_at: new Date().toISOString() }, { onConflict: 'jam_id,listener_id', returning: false }).catch(() => {});
        return reply({ jam: await jamOut(jam) });
      }
      if (method === 'PUT') {
        if (!host) return fail('Only the host controls the Jam.', 403);
        const row = (await db.update('app_jams', 'id=eq.' + Number(jam.id), jamState(await body(request))))?.[0] || jam;
        return reply({ jam: await jamOut(row) });
      }
      if (method === 'DELETE') {
        if (host) await db.update('app_jams', 'id=eq.' + Number(jam.id), { ended: 1 }, { returning: false });
        else await db.remove('app_jam_members', 'jam_id=eq.' + Number(jam.id) + '&listener_id=eq.' + me, { returning: false }).catch(() => {});
        return reply({ ok: true });
      }
    }

    // Collaborative playlists: joining with an invite code.
    if (path === '/api/app/playlists/join' && method === 'POST') {
      const code = String((await body(request)).code || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
      const list = code ? (await db.select('app_playlists', 'select=id,listener_id&collab=eq.1&invite_code=eq.' + code + '&limit=1'))?.[0] : null;
      if (!list || (await blockBetween(db, me, list.listener_id))) return fail('This invite link has expired.', 404);
      if (Number(list.listener_id) !== me) await db.upsert('app_playlist_members', { playlist_id: Number(list.id), listener_id: me }, { onConflict: 'playlist_id,listener_id', returning: false });
      return reply({ id: Number(list.id) });
    }

    // Playlists: the listener's own, then the collaborative ones they joined.
    if (path === '/api/app/playlists' && method === 'GET') {
      // Asked side by side, not one after another, so the list arrives fast.
      const [own, joinedRows] = await Promise.all([
        db.select('app_playlists', 'select=id,name,on_profile,collab,invite_code,listener_id,created_at&listener_id=eq.' + me + '&order=created_at.desc').then((r) => r || []),
        db.select('app_playlist_members', 'select=playlist_id&listener_id=eq.' + me).then((r) => r || []).catch(() => []),
      ]);
      const joinedIds = joinedRows.map((r) => Number(r.playlist_id));
      const away = await awayFor(db, me);
      const joined = joinedIds.length ? ((await db.select('app_playlists', 'select=id,name,on_profile,collab,invite_code,listener_id,created_at&collab=eq.1&id=in.(' + joinedIds.join(',') + ')').catch(() => [])) || []).filter((l) => !away.has(Number(l.listener_id))) : [];
      const lists = [...own, ...joined];
      const ids = lists.map((list) => list.id);
      const ownerIds = [...new Set(joined.map((l) => Number(l.listener_id)))];
      const [items, members, owners] = await Promise.all([
        ids.length ? pagesOf(db, 'app_playlist_items', 'select=playlist_id,item_id,position&playlist_id=in.(' + ids.join(',') + ')&order=playlist_id.asc,position.asc,item_id.asc') : [],
        ids.length ? db.select('app_playlist_members', 'select=playlist_id,listener_id&playlist_id=in.(' + ids.join(',') + ')').then((r) => r || []).catch(() => []) : [],
        ownerIds.length ? db.select('app_listeners', 'select=id,name,username&id=in.(' + ownerIds.join(',') + ')').then((r) => r || []).catch(() => []) : [],
      ]);
      const ownerOf = new Map(owners.map((o) => [Number(o.id), o]));
      return reply({ playlists: lists.map((list) => {
        const mine = Number(list.listener_id) === me;
        const o = ownerOf.get(Number(list.listener_id));
        return {
          id: list.id, name: list.name, on_profile: list.on_profile, created_at: list.created_at,
          collab: Number(list.collab) ? 1 : 0, invite: mine && Number(list.collab) ? list.invite_code || '' : '', mine,
          owner: mine ? undefined : { id: Number(list.listener_id), name: o?.name || '', username: o?.username || '' },
          people: members.filter((m) => m.playlist_id === list.id && !away.has(Number(m.listener_id))).length + 1,
          items: (items || []).filter((row) => row.playlist_id === list.id).map((row) => row.item_id),
        };
      }) });
    }
    if (path === '/api/app/playlists' && method === 'POST') {
      const data = await body(request);
      const name = text(data.name, 60);
      if (!name) return fail('Give the playlist a name.');
      const created = await db.insert('app_playlists', { listener_id: me, name, on_profile: data.on_profile === false ? 0 : 1 });
      return reply({ playlist: { ...created[0], items: [] } });
    }
    const listMatch = path.match(/^\/api\/app\/playlists\/(\d+)(?:\/items(?:\/(\d+))?)?$/);
    if (listMatch) {
      const listId = Number(listMatch[1]);
      const owned = await db.select('app_playlists', 'select=id&id=eq.' + listId + '&listener_id=eq.' + me + '&limit=1');
      const itemsPath = path.includes('/items');
      if (!owned?.length) {
        // Someone who joined a collaborative playlist can add and remove songs, or leave it.
        const member = (await db.select('app_playlist_members', 'select=playlist_id&playlist_id=eq.' + listId + '&listener_id=eq.' + me + '&limit=1').catch(() => []))?.length;
        const open = member ? (await db.select('app_playlists', 'select=id&id=eq.' + listId + '&collab=eq.1&limit=1'))?.length : 0;
        if (!open) return fail('Playlist not found.', 404);
        if (!itemsPath) {
          if (method === 'DELETE') { await db.remove('app_playlist_members', 'playlist_id=eq.' + listId + '&listener_id=eq.' + me, { returning: false }); return reply({ ok: true }); }
          return fail('Only the person who made this playlist can change it.', 403);
        }
      }
      if (!itemsPath && method === 'PATCH') {
        const data = await body(request);
        const patch = {};
        if (data.name !== undefined) {
          const name = text(data.name, 60);
          if (!name) return fail('Give the playlist a name.');
          patch.name = name;
        }
        // Shown on the listener's profile or not (Spotify's "Playlists on your profile").
        if (data.on_profile !== undefined) patch.on_profile = data.on_profile ? 1 : 0;
        // Collaborative: friends with the invite link can add songs. Turning it off removes them.
        let invite = '';
        if (data.collab !== undefined) {
          patch.collab = data.collab ? 1 : 0;
          if (data.collab) {
            const cur = (await db.select('app_playlists', 'select=invite_code&id=eq.' + listId + '&limit=1'))?.[0]?.invite_code;
            invite = cur || [...crypto.getRandomValues(new Uint8Array(9))].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
            patch.invite_code = invite;
          } else {
            await db.remove('app_playlist_members', 'playlist_id=eq.' + listId, { returning: false }).catch(() => {});
          }
        }
        if (!Object.keys(patch).length) return fail('Nothing to change.');
        await db.update('app_playlists', 'id=eq.' + listId, patch, { returning: false });
        return reply({ ok: true, invite });
      }
      if (!itemsPath && method === 'DELETE') {
        await db.remove('app_playlists', 'id=eq.' + listId, { returning: false });
        return reply({ ok: true });
      }
      if (itemsPath && !listMatch[2] && method === 'POST') {
        const itemId = Number((await body(request)).item_id);
        if (!itemId) return fail('Pick a song.');
        const last = await db.select('app_playlist_items', 'select=position&playlist_id=eq.' + listId + '&order=position.desc&limit=1');
        await db.upsert('app_playlist_items', [{ playlist_id: listId, item_id: itemId, position: (last?.[0]?.position ?? -1) + 1, added_by: me }], { onConflict: 'playlist_id,item_id', returning: false });
        return reply({ ok: true });
      }
      if (itemsPath && listMatch[2] && method === 'DELETE') {
        await db.remove('app_playlist_items', 'playlist_id=eq.' + listId + '&item_id=eq.' + Number(listMatch[2]), { returning: false });
        return reply({ ok: true });
      }
    }

    return fail('Not found.', 404);
  } catch (error) {
    if (error?.locked) return fail(error.message, 403);
    // Something uploaded that isn't what it says it is.
    if (error?.badFile) { later(ctx, (async () => noteBadFile(db, { account: (await listenerFrom(request, db))?.id, who: await whoIsAsking(request) }))()); return fail(error.message, 415); }
    // Blocks or privacy couldn't be read: nothing is shown, and the phone asks again.
    if (error?.unsure) return fail('Try again.', 503);
    console.error('App API failed:', error && error.stack ? error.stack : error);
    later(ctx, logError(db, { source: 'server', message: (error && error.message) || String(error), stack: error && error.stack, place: method + ' ' + placeOf(path) }));
    // Before the app tables exist, say so plainly instead of a vague failure.
    if (error && (error.code === '42P01' || error.code === 'PGRST205')) return fail('The app is not set up on the server yet.', 503);
    return fail('Something went wrong. Try again.', 500);
  }
}

/** A code by email, always a code. Supabase Auth sends one only to an email it knows and has marked as confirmed; any other
 *  gets a "Confirm your email" link that leads nowhere here. So the email is made ready first: that opens nothing by
 *  itself (it has no password there), and the account in the app still waits for the code to come back. */
export async function sendEmailCode(env, db, email) {
  for (let i = 0; ; i++) {
    const row = await db.rpc('app_auth_person', { p_email: email }); const known = Array.isArray(row) ? row[0] : row;
    if (known?.ready) break;
    // Never ready, no email: better to say try again than to send the link.
    if (i === 2) return { ok: false };
    const made = known?.id ? await supabaseAuth(env, '/admin/users/' + known.id, { email_confirm: true }, 'PUT') : await supabaseAuth(env, '/admin/users', { email, email_confirm: true });
    if (made.ok) break;
  }
  return supabaseAuth(env, '/otp', { email, create_user: false });
}
/** "Google was connected to your account", by email. The sender's own “reset password” letter carries it (nothing here resets
 *  a password that way), so it only goes once that letter's words are the right ones: the setting link_mail says so. */
async function sendLinkedMail(env, db, email, name) {
  if (((await db.select('settings', 'select=value&key=eq.link_mail&limit=1').catch(() => [])) || [])[0]?.value !== 'on') return;
  const row = await db.rpc('app_auth_person', { p_email: email }); const known = Array.isArray(row) ? row[0] : row; const about = { email_confirm: true, user_metadata: { linked: name } };
  const ready = known?.id ? await supabaseAuth(env, '/admin/users/' + known.id, about, 'PUT') : await supabaseAuth(env, '/admin/users', { email, ...about });
  const sent = ready.ok && await supabaseAuth(env, '/recover', { email }); if (!sent?.ok) console.error('linked mail', ready.status, sent?.status);
}
async function supabaseAuth(env, route, payload, method = 'POST') {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String((route.startsWith('/admin/') ? '' : env.SUPABASE_ANON_KEY) || env.SUPABASE_SERVICE_ROLE_KEY || '');
  try {
    return await fetch(base + '/auth/v1' + route, {
      method,
      headers: { apikey: key, ...(key.startsWith('eyJ') ? { authorization: 'Bearer ' + key } : {}), 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return { ok: false };
  }
}

const APPLE_AUDIENCES = ['com.lukahere.app', 'host.exp.Exponent'];
let appleKeys = null;

async function verifyAppleToken(token, env) {
  try {
    const [head, payload, signature] = token.split('.');
    if (!head || !payload || !signature) return null;
    const decode = (part) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - part.length % 4) % 4)), (c) => c.charCodeAt(0))));
    const header = decode(head);
    const claims = decode(payload);
    if (!appleKeys) appleKeys = (await (await fetch('https://appleid.apple.com/auth/keys')).json()).keys || [];
    let jwk = appleKeys.find((key) => key.kid === header.kid);
    // Apple changes its keys now and then.
    if (!jwk) { appleKeys = (await (await fetch('https://appleid.apple.com/auth/keys')).json()).keys || []; jwk = appleKeys.find((key) => key.kid === header.kid); }
    if (!jwk || header.alg !== 'RS256') return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const sig = Uint8Array.from(atob(signature.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - signature.length % 4) % 4)), (c) => c.charCodeAt(0));
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, encoder.encode(head + '.' + payload));
    const audiences = [...APPLE_AUDIENCES, ...String(env.APPLE_BUNDLE_IDS || '').split(',').map((x) => x.trim()).filter(Boolean)];
    if (!ok || claims.iss !== 'https://appleid.apple.com' || !audiences.includes(claims.aud) || claims.exp * 1000 < Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

/** /api/admin/app/*: listeners and alerts for the App page in LuKa Studio. Called after the admin check. */
/** The page a shared frequency opens: its cover, name and artist, a player, and a button into the app. */
// Files for everyone are taken straight from the storage CDN, not through the website. The rest get a link with a
// mark that ends (closed-files.js).
export function mediaUrl(env, url, v) {
  if (!v) return '';
  if (/^https?:/.test(v)) return v;
  if (isClosed(v.replace(/^\/media\//, ''))) return url.origin + fileLink(v.slice(7));
  if (v.startsWith('/media/')) return String(env.SUPABASE_URL || '').replace(/\/+$/, '') + '/storage/v1/object/public/luka-media/' + v.slice(7);
  return url.origin + v;
}

// Pages are made to be found by Google: a canonical address, index/follow, and structured data.
const ldScript = (ld) => (ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : '');
const pageShell = ({ title, description, image, pageUrl, tint, body, deep, ld }) => {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="LuKaWaves">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(pageUrl)}">${image ? `<meta property="og:image" content="${esc(image)}"><meta name="twitter:image" content="${esc(image)}">` : ''}
<meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#000">${APP_ICONS}
<link rel="canonical" href="${esc(pageUrl)}"><meta name="robots" content="index,follow,max-image-preview:large">
${ldScript(ld)}
<style>
${FONTS}*{box-sizing:border-box}html{background:#000}body{margin:0;min-height:100vh;font-family:LC,LG,-apple-system,"Segoe UI",sans-serif;color:#fff;
background:linear-gradient(180deg,${tint} 0%,#000 70%);display:flex;align-items:center;justify-content:center;padding:28px}
main{width:100%;max-width:380px;text-align:center}
img.cover{width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px;box-shadow:0 24px 60px rgba(0,0,0,.55)}
img.round{width:62%;aspect-ratio:1;object-fit:cover;border-radius:50%;box-shadow:0 24px 60px rgba(0,0,0,.55)}
h1{font-size:24px;margin:22px 0 6px;line-height:1.35}p{margin:0;color:rgba(255,255,255,.65);font-size:15px}
a.open{display:block;margin-top:22px;padding:15px;border-radius:30px;background:#fff;color:#000;font-weight:700;text-decoration:none}
small{display:block;margin-top:18px;color:rgba(255,255,255,.45)}
nav.more{display:flex;flex-direction:column;gap:8px;margin-top:10px}nav.more a{display:block;padding:13px;border-radius:30px;border:1px solid rgba(255,255,255,.25);color:#fff;text-decoration:none;font-weight:600}
ul.list{list-style:none;padding:0;margin:26px 0 0;text-align:start}ul.list li{padding:10px 0;border-bottom:1px solid rgba(255,255,255,.08)}
ul.list a{color:#fff;text-decoration:none}ul.list span{display:block;color:rgba(255,255,255,.55);font-size:13px;margin-top:2px}
h2{font-size:17px;margin:28px 0 0;text-align:start}
</style></head><body><main>${body}<small><a href="/" style="color:inherit;text-decoration:none">LuKaWaves</a></small></main></body></html>`;
};

/** A Jam invite (app.lukahere.com/j/<code>) or a collaborative playlist invite (/p/<code>): opens the app. */
export async function invitePage(env, url, kind, code) {
  const db = createSupabase(env);
  const clean = String(code).replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
  let title = 'LuKaWaves', line = '', ok = false;
  if (kind === 'j') {
    const jam = (await db.select('app_jams', 'select=host_id,ended&code=eq.' + clean.toUpperCase() + '&limit=1').catch(() => []))?.[0];
    if (jam && !Number(jam.ended)) {
      const host = (await db.select('app_listeners', 'select=name&id=eq.' + Number(jam.host_id) + '&limit=1').catch(() => []))?.[0];
      title = 'Jam مع ' + (host?.name || 'LuKaWaves'); line = 'اسمعوا نفس الأغنية بنفس اللحظة.'; ok = true;
    } else line = 'هالجام خلص.';
  } else if (kind === 'g') {
    const g = (await db.select('app_groups', 'select=name&invite_code=eq.' + clean + '&limit=1').catch(() => []))?.[0];
    if (g) { title = g.name || 'قروب على LuKaWaves'; line = 'ادخل القروب وسولف معهم.'; ok = true; } else line = 'رابط الدعوة انتهى.';
  } else {
    const list = (await db.select('app_playlists', 'select=name,listener_id&collab=eq.1&invite_code=eq.' + clean + '&limit=1').catch(() => []))?.[0];
    if (list) { title = list.name; line = 'قائمة مشتركة: انضم وضيف أغانيك.'; ok = true; } else line = 'رابط الدعوة انتهى.';
  }
  const deep = ok ? `luka://${kind === 'j' ? 'jam' : kind === 'g' ? 'g' : 'join'}/${clean}` : '';
  const body = `<img src="${url.origin}/assets/brand/mark.svg" alt="" style="width:46%"><h1>${title.replace(/[&<>"']/g, '')}</h1><p>${line}</p>${ok ? `<a class="open" href="${deep}">افتح في LuKaWaves</a>` : ''}`;
  const html = pageShell({ title, description: line, image: url.origin + '/assets/brand/icon-1024.png', pageUrl: url.origin + url.pathname, tint: '#2a2b30', body, deep });
  return new Response(html.replace('index,follow,max-image-preview:large', 'noindex'), { status: ok ? 200 : 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

const notBanned = async (db, rows, key) => { const off = await bannedOnes(db); return (rows || []).filter((r) => !off.has(Number(r[key]))); };
/** An artist shared from the app: app.lukahere.com/a/<id>. */
export async function artistSharePage(env, url, id) {
  const db = createSupabase(env);
  const page = (await db.select('app_artists', 'select=id,name,avatar_url,bio,account_id&published=eq.1&id=eq.' + Number(id) + '&limit=1'))?.[0];
  const artist = page?.account_id && (await bannedOnes(db)).has(Number(page.account_id)) ? null : page;
  const songs = (artist ? (await db.select('app_tracks', 'select=id,title,early_until&artist_id=eq.' + Number(id) + '&published=eq.1&private=eq.0&publish_at=is.null&media_url=like./media/*&order=released_at.desc.nullslast,id.desc&limit=30')) || [] : []).filter((x) => !(Date.parse(x.early_until || 0) > Date.now()));
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const image = mediaUrl(env, url, artist?.avatar_url);
  const deep = artist ? 'luka://artist?id=' + Number(artist.id) : '';
  const html = pageShell({
    title: artist ? artist.name + ' · LuKaWaves' : 'LuKaWaves',
    description: artist ? `اسمع ${artist.name} على LuKaWaves${songs.length ? ': ' + songs.slice(0, 5).map((x) => x.title).join('، ') : ''}`.slice(0, 300) : 'LuKaWaves',
    image, pageUrl: url.origin + '/a/' + Number(id), tint: '#2a2b30', deep,
    ld: artist ? { '@context': 'https://schema.org', '@type': 'MusicGroup', name: artist.name, url: url.origin + '/a/' + Number(id), image: image || undefined, track: songs.slice(0, 20).map((x) => ({ '@type': 'MusicRecording', name: x.title, url: url.origin + '/f/' + x.id })) } : null,
    body: artist ? `${image ? `<img class="round" src="${esc(image)}" alt="${esc(artist.name)}">` : ''}<h1>${esc(artist.name)}</h1><p>فنان على LuKaWaves</p><a class="open" href="${esc(deep)}">افتح في LuKaWaves</a><a href="/artist?id=${Number(id)}" style="display:block;margin-top:10px;padding:13px;border-radius:30px;border:1px solid rgba(255,255,255,.25);color:#fff;text-decoration:none;font-weight:600;text-align:center">استمع من المتصفح</a>${songs.length ? `<h2>الترددات</h2><ul class="list">${songs.map((x) => `<li><a href="/f/${x.id}">${esc(x.title)}</a></li>`).join('')}</ul>` : ''}` : '<h1>LuKaWaves</h1><p>هالفنان مو موجود.</p>',
  });
  return new Response(html, { status: artist ? 200 : 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
}

/** A listener's profile shared from the app: app.lukahere.com/u/<id>. */
export async function personSharePage(env, url, id) {
  const db = createSupabase(env);
  const person = (await pausedOnes(db)).has(Number(id)) ? null : (await db.select('app_listeners', 'select=id,name,username,avatar_url,verified&id=eq.' + Number(id) + '&limit=1'))?.[0];
  const labels = person ? await labelsOf(db, id) : [];
  const lists = person && !(await lockedOnes(db, 0, [id])).size ? (await db.select('app_playlists', 'select=id,name&listener_id=eq.' + Number(id) + '&on_profile=eq.1&order=created_at.desc&limit=30')) || [] : [];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const image = mediaUrl(env, url, person?.avatar_url);
  const deep = person ? 'luka://person?id=' + Number(person.id) : '';
  const badge = Number(person?.verified) === 4 ? ' ' + OFFICIAL_MARK : Number(person?.verified) === 5 ? ' ' + MUSIC_MARK : person && Number(person.verified) ? ' <span style="display:inline-block;width:20px;height:20px;border-radius:50%;background:' + ({ 2: '#ff5fa8;color:#fff', 3: '#fff;color:#000' }[Number(person.verified)] || '#3d9df2;color:#fff') + ';font-size:13px;line-height:20px;vertical-align:middle">✓</span>' : '';
  const html = pageShell({
    title: person ? person.name + ' · LuKaWaves' : 'LuKaWaves',
    description: person ? `${person.name} على LuKaWaves${lists.length ? ' · قوائمه: ' + lists.slice(0, 5).map((l) => l.name).join('، ') : ''}`.slice(0, 300) : 'LuKaWaves',
    image, pageUrl: url.origin + '/u/' + Number(id), tint: '#2a2b30', deep,
    ld: person ? { '@context': 'https://schema.org', '@type': 'ProfilePage', mainEntity: { '@type': 'Person', name: person.name, image: image || undefined, url: url.origin + '/u/' + Number(id) } } : null,
    body: person ? `${image ? `<img class="round" src="${esc(image)}" alt="${esc(person.name)}">` : ''}<h1>${esc(person.name)}${badge}</h1>${person.username || labels.length ? `<style>${HANDLE_STYLE}</style><div class="at" style="justify-content:center;margin:0 0 10px">${handleLine(esc(person.username), labels)}</div>` : ''}<p>مستمع على LuKaWaves</p><a class="open" href="${esc(deep)}">افتح في LuKaWaves</a>${lists.length ? `<h2>القوائم</h2><ul class="list">${lists.map((l) => `<li>${esc(l.name)}</li>`).join('')}</ul>` : ''}` : '<h1>LuKaWaves</h1><p>هالحساب مو موجود.</p>',
  });
  return new Response(html, { status: person ? 200 : 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
}

/** app.lukahere.com/@name: that artist's page or that person's. */
export async function namePage(env, url, name, request) {
  const media = (v) => (v && !/^(https?:|\/)/.test(v) ? mediaUrl(env, url, '/media/' + v) : mediaUrl(env, url, v));
  const who = await profileData(createSupabase(env), name, media);
  // The browser's language decides the words; the address is the same.
  return new Response(profileHtml(who, { origin: url.origin, lang: langOf(request), media }), { status: who ? 200 : 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-cache', vary: 'accept-language, cookie' } });
}

/** app.lukahere.com/wave?id=5 for someone not signed in. */
export async function wavePage(env, url, id, request) {
  const media = (v) => (v && !/^(https?:|\/)/.test(v) ? mediaUrl(env, url, '/media/' + v) : mediaUrl(env, url, v));
  const wave = await waveData(createSupabase(env), id, media);
  return new Response(waveHtml(wave, { origin: url.origin, lang: langOf(request) }), { status: wave ? 200 : 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-cache', vary: 'accept-language, cookie' } });
}

/** robots.txt and sitemap.xml for app.lukahere.com: every artist, frequency and listener page. */
export function appRobots(url) {
  return new Response(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /app-updates/\n\nSitemap: ${url.origin}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
export async function appSitemap(env, url) {
  const db = createSupabase(env);
  const trackPage = (o) => db.select('app_tracks', 'select=id,released_at,created_at&published=eq.1&private=eq.0&publish_at=is.null&media_url=like./media/*&early_until=is.null&order=id.asc&limit=1000&offset=' + o).catch(() => []);
  const [artists, people, ...trackPages] = await Promise.all([
    db.select('app_artists', 'select=id,synced_at,account_id&published=eq.1&order=id.asc&limit=1000').then((r) => notBanned(db, r, 'account_id')).catch(() => []),
    db.select('app_listeners', 'select=id&name=neq.&order=id.asc&limit=5000').then((r) => notBanned(db, r, 'id')).catch(() => []),
    ...[0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000].map(trackPage),
  ]);
  const day = (v) => { const d = new Date(v || Date.now()); return Number.isNaN(d.getTime()) ? '' : `<lastmod>${d.toISOString().slice(0, 10)}</lastmod>`; };
  const rows = [
    `<url><loc>${url.origin}/</loc></url>`,
    ...(artists || []).map((a) => `<url><loc>${url.origin}/a/${a.id}</loc>${day(a.synced_at)}</url>`),
    ...trackPages.flatMap((x) => x || []).map((x) => `<url><loc>${url.origin}/f/${x.id}</loc>${day(x.released_at || x.created_at)}</url>`),
    ...(people || []).map((p) => `<url><loc>${url.origin}/u/${p.id}</loc></url>`),
  ];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>`, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

/**
 * The web app's page (public/web/index.html) with what search engines and link previews read:
 * Arabic title and description, Open Graph, structured data with site search, and plain links
 * to every artist for crawlers and browsers without JavaScript.
 */
export async function appWebPage(env, url, page) {
  let artists = [];
  try { artists = (await createSupabase(env).select('app_artists', 'select=id,name&published=eq.1&order=sort_order.asc,id.asc&limit=500')) || []; } catch { /* the app still opens */ }
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const names = artists.slice(0, 10).map((a) => a.name).join('، ');
  const title = 'LuKaWaves | اسمع الترددات والأغاني';
  const description = 'LuKaWaves: اسمع الترددات والأغاني العربية من المتصفح أو الآيفون. ' + names;
  const image = url.origin + '/assets/brand/icon-1024.png';
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebSite', name: 'LuKaWaves', url: url.origin + '/', inLanguage: 'ar', potentialAction: { '@type': 'SearchAction', target: url.origin + '/find?q={q}', 'query-input': 'required name=q' } },
    { '@type': 'WebApplication', name: 'LuKaWaves', url: url.origin + '/', applicationCategory: 'MusicApplication', operatingSystem: 'iOS, Web', offers: { '@type': 'Offer', price: '0', priceCurrency: 'SAR' } },
  ] };
  const head = `<meta name="description" content="${esc(description)}"><link rel="canonical" href="${esc(url.origin + (url.pathname === '/' ? '/' : url.pathname))}">
<meta property="og:type" content="website"><meta property="og:site_name" content="LuKaWaves"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${esc(image)}"><meta property="og:url" content="${esc(url.origin + url.pathname)}"><meta property="og:locale" content="ar_SA">
<meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#000"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="LuKaWaves">${APP_ICONS}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
  const links = `<h1>LuKaWaves</h1><p>${esc(description)}</p>${artists.length ? '<h2>الفنانين</h2><ul>' + artists.map((a) => `<li><a href="/a/${a.id}">${esc(a.name)}</a></li>`).join('') + '</ul>' : ''}`;
  const html = (await page.text())
    .replace('<html lang="en">', '<html lang="ar" dir="ltr">') // the app turns itself for Arabic: turned here as well, it came out mirrored and twice as wide
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>${head}`)
    .replace(/<noscript>[\s\S]*?<\/noscript>/, `<noscript>${links}</noscript>`);
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
}

/**
 * Sets an @username from the dashboard (an artist's or a listener's): English letters (capitals kept),
 * numbers, dot or underscore, up to 30, none of the app's other rules. If someone else has it:
 * { taken } unless `take`, then they get a new one and this one takes it.
 */
async function setHandle(db, kind, id, raw, take) {
  const table = kind === 'listener' ? 'app_listeners' : 'app_artists';
  const handle = String(raw || '').trim().replace(/^@+/, '').replace(/[^A-Za-z0-9._]/g, '').slice(0, 30);
  if (!handle) return { error: 'Write the username: English letters, numbers, dot or underscore.' };
  const self = (await db.select(table, 'select=id,name,username&id=eq.' + id + '&limit=1'))?.[0];
  if (!self) return { error: 'Not found.' };
  if (String(self.username || '') === handle) return { ok: true, username: handle };
  const [people, pages] = await Promise.all([
    db.select('app_listeners', 'select=id,name,username&username=ilike.' + likeHandle(handle) + (kind === 'listener' ? '&id=neq.' + id : '') + '&limit=5').catch(() => []),
    db.select('app_artists', 'select=id,name,username&username=ilike.' + likeHandle(handle) + (kind === 'artist' ? '&id=neq.' + id : '') + '&limit=5').catch(() => []),
  ]);
  const holder = (people || [])[0] || (pages || [])[0];
  if (holder && !take) return { taken: { name: holder.name, username: holder.username }, username: self.username };
  for (const p of people || []) await db.update('app_listeners', 'id=eq.' + Number(p.id), { username: await freeUsername(db, p.name + ' ' + Math.floor(Math.random() * 90 + 10)) }, { returning: false });
  for (const a of pages || []) await db.update('app_artists', 'id=eq.' + Number(a.id), { username: await freeUsername(db, a.name + ' ' + Math.floor(Math.random() * 90 + 10), 'artist') }, { returning: false });
  await db.update(table, 'id=eq.' + id, { username: handle }, { returning: false });
  return { ok: true, username: handle };
}
const setArtistHandle = (db, id, raw, take) => setHandle(db, 'artist', id, raw, take);

/**
 * "Something changed": any write from the dashboard or LuKa Studio bumps this number, and the app
 * (which asks every two seconds) reloads the catalog at once. The number is answered from the edge
 * for a second, so the app's asking costs the database almost nothing.
 */
const VERSION_KEY = 'https://cache.lukahere.com/catalog-version';
export async function bumpCatalog(env) {
  const value = String(Date.now());
  await createSupabase(env).upsert('settings', [{ key: 'catalog_version', value }], { onConflict: 'key', returning: false }).catch(() => {});
  await caches.default.put(VERSION_KEY, new Response(value, { headers: { 'cache-control': 'max-age=1' } })).catch(() => {});
  await ringCatalog(createSupabase(env), env, value).catch(() => {});
}
async function catalogVersion(env) {
  const hit = await caches.default.match(VERSION_KEY).catch(() => null);
  if (hit) return hit.text();
  const row = (await createSupabase(env).select('settings', 'select=value&key=eq.catalog_version&limit=1').catch(() => []))?.[0];
  const value = String(row?.value || '0');
  await caches.default.put(VERSION_KEY, new Response(value, { headers: { 'cache-control': 'max-age=1' } })).catch(() => {});
  return value;
}

/** app.lukahere.com itself: the app's own address, nothing from the website. */
export async function appHome(url, env) {
  // The front page lists every artist and listener, so search engines find all their pages.
  let artists = []; let people = [];
  try {
    const db = createSupabase(env);
    [artists, people] = await Promise.all([
      db.select('app_artists', 'select=id,name,account_id&published=eq.1&order=sort_order.asc,id.asc&limit=500').then((r) => notBanned(db, r, 'account_id')),
      db.select('app_listeners', 'select=id,name&name=neq.&order=id.asc&limit=1000').then((r) => notBanned(db, r, 'id')),
    ]);
  } catch { /* the page still shows */ }
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const html = pageShell({
    title: 'LuKaWaves', description: 'LuKaWaves: ترددات وفنانين ومستمعين. ' + (artists || []).slice(0, 8).map((a) => a.name).join('، '),
    image: url.origin + '/assets/brand/icon-1024.png', pageUrl: url.origin + '/', tint: '#2a2b30', deep: '',
    ld: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'LuKaWaves', url: url.origin + '/' },
    body: `<h1>LuKaWaves</h1><p>افتح التطبيق على جوالك.</p><a class="open" href="luka://">افتح LuKaWaves</a>`
      + ((artists || []).length ? `<h2>الفنانين</h2><ul class="list">${artists.map((a) => `<li><a href="/a/${a.id}">${esc(a.name)}</a></li>`).join('')}</ul>` : '')
      + ((people || []).length ? `<h2>المستمعين</h2><ul class="list">${people.map((p) => `<li><a href="/u/${p.id}">${esc(p.name)}</a></li>`).join('')}</ul>` : ''),
  });
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=600' } });
}

/** Universal links: tells iPhone that app.lukahere.com/f/* and /a/* open in the app. */
export function appleAppSiteAssociation(env) {
  const ids = String(env.APPLE_APP_IDS || '').split(/[\s,]+/).filter(Boolean);
  const body = { applinks: { details: [{ appIDs: ids.length ? ids : ['TEAMID.com.lukahere.app'], components: [{ '/': '/f/*' }, { '/': '/a/*' }, { '/': '/u/*' }] }] } };
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } });
}

export async function sharePage(env, url, id) {
  // ?t=83: start from that second (a moment of the song shared from the player).
  const at = Math.max(0, Math.min(36000, Math.floor(Number(url.searchParams.get('t')) || 0)));
  const db = createSupabase(env);
  const rows = await db.select('app_tracks', 'select=id,title,artwork_url,media_url,artist_id,color,youtube_id,private,private_code,early_until&published=eq.1&publish_at=is.null&id=eq.' + Number(id) + '&limit=1');
  // A private song opens only with its own link (?k=).
  const key = String(url.searchParams.get('k') || '').slice(0, 40);
  const by = rows?.[0] ? ((await db.select('app_artists', 'select=account_id,published&id=eq.' + Number(rows[0].artist_id) + '&limit=1').catch(() => [])) || [])[0] : null;
  const shut = (by && Number(by.published) === 0) || (Boolean(by?.account_id) && (await bannedOnes(db)).has(Number(by.account_id)));
  const track = rows?.[0] && !shut && (!Number(rows[0].private) || (key && key === rows[0].private_code)) ? rows[0] : null;
  // Early for its followers: the page opens it in the app, and has no player of its own.
  if (track && Date.parse(track.early_until || 0) > Date.now()) track.media_url = '';
  const kq = track && Number(track.private) ? 'k=' + encodeURIComponent(key) : '';
  const artist = track ? (await db.select('app_artists', 'select=name,avatar_url&id=eq.' + Number(track.artist_id) + '&limit=1'))?.[0] : null;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const abs = (v) => mediaUrl(env, url, v);
  const title = track ? track.title : 'LuKaWaves';
  const who = artist?.name || 'LuKa';
  const cover = abs(track?.artwork_url) || (track?.youtube_id ? `https://i.ytimg.com/vi/${track.youtube_id}/hqdefault.jpg` : url.origin + '/assets/brand/icon-1024.png');
  const tint = /^#[0-9a-f]{6}$/i.test(track?.color || '') ? track.color : '#2a2b30';
  const pageUrl = url.origin + '/f/' + Number(id);
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)} · ${esc(who)}</title>
<meta name="description" content="اسمعه على LuKaWaves">
<meta property="og:type" content="music.song"><meta property="og:site_name" content="LuKaWaves">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(who)} · LuKaWaves">
<meta property="og:url" content="${esc(pageUrl)}"><meta property="og:image" content="${esc(cover)}">
<link rel="canonical" href="${esc(pageUrl)}"><meta name="robots" content="${track ? 'index,follow,max-image-preview:large' : 'noindex'}">
${track ? ldScript({ '@context': 'https://schema.org', '@type': 'MusicRecording', name: track.title, url: pageUrl, image: cover, byArtist: who ? { '@type': 'MusicGroup', name: who, url: url.origin + '/a/' + Number(track.artist_id) } : undefined }) : ''}
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(cover)}">
<meta name="theme-color" content="#000">${APP_ICONS}
<style>
${FONTS}*{box-sizing:border-box}html{background:#000}body{margin:0;min-height:100vh;font-family:LC,LG,-apple-system,"Segoe UI",sans-serif;color:#fff;
background:linear-gradient(180deg,${tint} 0%,#000 70%);display:flex;align-items:center;justify-content:center;padding:28px}
main{width:100%;max-width:380px;text-align:center}
img.cover{width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px;box-shadow:0 24px 60px rgba(0,0,0,.55)}
h1{font-size:24px;margin:22px 0 6px;line-height:1.35}p{margin:0;color:rgba(255,255,255,.65);font-size:15px}
audio{width:100%;margin:22px 0 8px}
a.open{display:block;margin-top:14px;padding:15px;border-radius:30px;background:#fff;color:#000;font-weight:700;text-decoration:none}
small{display:block;margin-top:18px;color:rgba(255,255,255,.45)}
nav.more{display:flex;flex-direction:column;gap:8px;margin-top:10px}nav.more a{display:block;padding:13px;border-radius:30px;border:1px solid rgba(255,255,255,.25);color:#fff;text-decoration:none;font-weight:600}
</style></head><body><main>
<img class="cover" src="${esc(cover)}" alt="">
<h1>${esc(title)}</h1><p>${esc(who)}</p>
${at ? `<p style="margin-top:10px">من ${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')}</p>` : ''}
${track?.media_url ? `<audio controls preload="none" src="${esc(abs(track.media_url))}${at ? '#t=' + at : ''}"></audio>` : ''}
${track ? `<a class="open" href="luka://track/${Number(track.id)}${[at ? 't=' + at : '', kq].filter(Boolean).length ? '?' + [at ? 't=' + at : '', kq].filter(Boolean).join('&') : ''}">افتح في LuKaWaves</a><a href="/track/${Number(track.id)}${[at ? 't=' + at : '', kq].filter(Boolean).length ? '?' + [at ? 't=' + at : '', kq].filter(Boolean).join('&') : ''}" style="display:block;margin-top:10px;padding:13px;border-radius:30px;border:1px solid rgba(255,255,255,.25);color:#fff;text-decoration:none;font-weight:600;text-align:center">استمع من المتصفح</a>` : '<p>هالتردد مو موجود.</p>'}
${track ? `<nav class="more">${track.youtube_id ? `<a href="https://music.youtube.com/watch?v=${esc(track.youtube_id)}">YouTube Music</a>` : ''}<a href="https://open.spotify.com/search/${encodeURIComponent(title + ' ' + who)}">Spotify</a><a href="https://music.apple.com/search?term=${encodeURIComponent(title + ' ' + who)}">Apple Music</a></nav>` : ''}
<small>LuKaWaves</small>
</main></body></html>`;
  return new Response(html, { status: track ? 200 : 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
}

export async function handleAppAdmin(request, env, url, role, ctx = null) {
  const path = url.pathname;
  if (!path.startsWith('/api/admin/app/')) return null;
  const json = (data, status = 200) => reply(data, status);
  const db = createSupabase(env);
  const manager = ['owner', 'admin'].includes(role);
  try {
    // Studio's first page: how much is in the app, what's missing its sound, and the newest songs with how they're heard.
    if (path === '/api/admin/app/overview' && request.method === 'GET') {
      const day = (back) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10); const n = (table, query) => db.count(table, query).catch(() => 0);
      const hidden = ((await db.select('app_artists', 'select=id&removed=is.true')) || []).map((a) => Number(a.id)); const mine = hidden.length ? '&or=(artist_id.is.null,artist_id.not.in.(' + hidden.join(',') + '))' : '';
      const [songs, artists, people, listens, before, waiting, failed, latest] = await Promise.all([
        n('app_tracks', 'select=id&published=eq.1' + mine), n('app_artists', 'select=id&published=eq.1&removed=not.is.true&or=(listener_page.is.null,listener_page.eq.0)'), n('app_listeners', 'select=id'),
        n('app_track_listens', 'select=day&day=gt.' + day(30)), n('app_track_listens', 'select=day&day=gt.' + day(60) + '&day=lte.' + day(30)),
        n('app_tracks', 'select=id&published=eq.1&media_url=eq.&youtube_id=neq.&audio_tries=lt.3' + mine), n('app_tracks', 'select=id&published=eq.1&media_url=eq.&youtube_id=neq.&audio_tries=gte.3' + mine),
        db.select('app_tracks', 'select=id,title,artist_id,artwork_url,published,media_url,created_at' + mine + '&order=id.desc&limit=8')]);
      const rows = latest || []; const ids = [...new Set(rows.map((r) => Number(r.artist_id)).filter(Boolean))];
      const [names, heard] = await Promise.all([ids.length ? db.select('app_artists', 'select=id,name&id=in.(' + ids.join(',') + ')') : [], Promise.all(rows.map((r) => n('app_track_listens', 'select=day&track_id=eq.' + Number(r.id))))]);
      return json({ songs, artists, people, listens, before, waiting, failed, latest: rows.map((r, i) => ({ id: Number(r.id), title: r.title, artist: (names || []).find((a) => Number(a.id) === Number(r.artist_id))?.name || '', art: r.artwork_url || '', state: !Number(r.published) ? 'draft' : r.media_url ? 'published' : 'file', heard: heard[i], at: r.created_at })) });
    }
    // Audio files for YouTube frequencies: how many are done, and the YouTube sign-in the puller uses.
    // Audio files, artist by artist: how many are done, waiting or failed, and what can be done.
    if (path === '/api/admin/app/audio' && request.method === 'GET') {
      // Every song, page by page (the database gives 1000 at a time): newer songs were left out
      // once there were more than 5000.
      const [signIn, people, secret, all] = await Promise.all([
        signInState(db),
        db.select('app_artists', 'select=id,name,avatar_url,published,audio_ok,audio_priority,synced_at,channel_url,topic_url&removed=not.is.true&or=(listener_page.is.null,listener_page.eq.0)&order=sort_order.asc,id.asc'),
        db.select('app_private', 'select=updated_at,value&key=eq.youtube_cookies&limit=1'),
        allRows(db, 'app_tracks', 'select=artist_id,media_url,audio_tries,youtube_id,published&order=id.asc'),
      ]);
      const pages = [all];
      const stats = new Map();
      for (const row of pages.flatMap((p) => p || [])) {
        if (!row.youtube_id && !row.media_url) continue;
        const s = stats.get(row.artist_id) || { total: 0, done: 0, failed: 0, waiting: 0, hidden: 0 };
        // Hidden songs without a file are not in the app: not counted in the progress.
        if (String(row.media_url || '').startsWith('/media/')) { s.done++; s.total++; }
        else if (!Number(row.published)) s.hidden++;
        else if (Number(row.audio_tries) >= 3) { s.failed++; s.total++; }
        else { s.waiting++; s.total++; }
        stats.set(row.artist_id, s);
      }
      const list = (people || []).map((a) => ({ ...a, ...(stats.get(a.id) || { total: 0, done: 0, failed: 0, waiting: 0, hidden: 0 }) }));
      const sum = (k) => list.reduce((n, a) => n + a[k], 0);
      return json({ artists: list, done: sum('done'), total: sum('total'), failed: sum('failed'), waiting: sum('waiting'), cookiesAt: secret?.[0]?.value ? secret[0].updated_at : null, signInExpiredAt: signIn.expiredAt });
    }
    const safety = await handleSafetyAdmin({ path, method: request.method, request, env, db, json, body, manager });
    if (safety) return safety;
    const imported = await handleAudioImport({ path, method: request.method, request, db, json, body, manager, storage: () => createSupabaseStorage(env) });
    if (imported) return imported;
    // One artist's frequencies with the state of each file.
    const audioArtist = path.match(/^\/api\/admin\/app\/audio\/artists\/(\d+)(?:\/(priority|verify|retry|files|settings|permits))?$/);
    if (audioArtist) {
      const id = Number(audioArtist[1]);
      const action = audioArtist[2] || '';
      const rowsOf = async (query) => {
        const out = [];
        for (let offset = 0; offset < 5000; offset += 1000) {
          const page = (await db.select('app_tracks', query + '&artist_id=eq.' + id + '&order=released_at.desc.nullslast,id.desc&limit=1000&offset=' + offset)) || [];
          out.push(...page);
          if (page.length < 1000) break;
        }
        return out;
      };
      if (!action && request.method === 'GET') {
        const rows = await rowsOf('select=id,title,artwork_url,media_url,youtube_id,published,audio_tries,audio_error,released_at,kind');
        return json({ tracks: rows.filter((r) => r.youtube_id || r.media_url) });
      }
      if (!manager) return json({ error: 'Only the owner or an admin can do this.' }, 403);
      // The record of their permission: who turned it on or off, when, and a note on how they agreed.
      if (action === 'permits' && request.method === 'POST') {
        const note = String((await body(request)).note || '').trim().slice(0, 300); if (!note) return json({ error: 'Write how they agreed.' }, 400);
        const now = ((await db.select('app_artists', 'select=audio_ok&id=eq.' + id + '&limit=1')) || [])[0]; if (!now) return json({ error: 'Not found.' }, 404);
        await db.insert('app_artist_permits', { artist_id: id, ok: Boolean(Number(now.audio_ok)), by_artist: false, who: 'LuKa Studio', note }, { returning: false });
        return json({ ok: true });
      }
      if (action === 'permits' && request.method === 'GET') return json({ permits: (await db.select('app_artist_permits', 'select=id,ok,by_artist,who,note,at&artist_id=eq.' + id + '&order=at.desc&limit=50')) || [] });
      // Pull this artist first in the next run.
      if (action === 'priority' && request.method === 'POST') {
        const on = (await body(request)).on !== false;
        await db.update('app_artists', 'id=eq.' + id, { audio_priority: on ? new Date().toISOString() : null }, { returning: false });
        return json({ ok: true });
      }
      // Publish / hide the artist, turn audio pulling on or off.
      if (action === 'settings' && request.method === 'PATCH') {
        const data = await body(request);
        const patch = {};
        if (data.published !== undefined) patch.published = data.published ? 1 : 0;
        if (data.audio_ok !== undefined) patch.audio_ok = data.audio_ok ? 1 : 0;
        if (!Object.keys(patch).length) return json({ error: 'Nothing to change.' }, 400);
        if (patch.published) await letGo(db, 'artist', id);
        await db.update('app_artists', 'id=eq.' + id, patch, { returning: false });
        if (patch.audio_ok !== undefined) await db.insert('app_artist_permits', { artist_id: id, ok: Boolean(patch.audio_ok), by_artist: false, who: 'LuKa Studio', note: String(data.note || '').slice(0, 300) }, { returning: false }).catch(() => {});
        return json({ ok: true });
      }
      // Failed songs get three new tries.
      if (action === 'retry' && request.method === 'POST') {
        await db.update('app_tracks', 'artist_id=eq.' + id + '&audio_tries=gt.0&audio_error=neq.removed', { audio_tries: 0, audio_error: '' }, { returning: false });
        return json({ ok: true });
      }
      // Checks that each file is really in storage (40 at a time); missing ones go back in the queue.
      if (action === 'verify' && request.method === 'POST') {
        const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
        const rows = await rowsOf('select=id,media_url&media_url=like./media/*');
        const part = rows.slice(offset, offset + 40);
        const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '') + '/storage/v1/object/public/luka-media/';
        const missing = [];
        await Promise.all(part.filter((r) => !isClosed(r.media_url.slice(7))).map(async (r) => {
          const answer = await fetch(base + r.media_url.slice(7), { method: 'HEAD' }).catch(() => null);
          if (answer && answer.status === 404) missing.push(r.id);
        }));
        if (missing.length) await db.update('app_tracks', 'id=in.(' + missing.join(',') + ')', { media_url: '', audio_tries: 0, audio_error: 'The file was missing' }, { returning: false });
        const next = offset + part.length;
        return json({ checked: part.length, missing: missing.length, next: next < rows.length ? next - missing.length : null, total: rows.length });
      }
      // Deletes this artist's audio files (they are pulled again unless pulling is off).
      if (action === 'files' && request.method === 'DELETE') {
        const rows = await rowsOf('select=id,media_url&media_url=like./media/audio/*');
        for (let i = 0; i < rows.length; i += 100) {
          const part = rows.slice(i, i + 100);
          await createSupabaseStorage(env).removeMany(part.map((r) => r.media_url.slice(7)));
          await db.update('app_tracks', 'id=in.(' + part.map((r) => r.id).join(',') + ')', { media_url: '', audio_tries: 0, audio_error: '' }, { returning: false });
        }
        return json({ removed: rows.length });
      }
    }
    // One frequency: try again, or delete its file.
    const audioTrack = path.match(/^\/api\/admin\/app\/audio\/tracks\/(\d+)(\/retry)?$/);
    if (audioTrack) {
      if (!manager) return json({ error: 'Only the owner or an admin can do this.' }, 403);
      const id = Number(audioTrack[1]);
      if (audioTrack[2] && request.method === 'POST') {
        await db.update('app_tracks', 'id=eq.' + id, { audio_tries: 0, audio_error: '' }, { returning: false });
        return json({ ok: true });
      }
      if (!audioTrack[2] && request.method === 'DELETE') {
        const row = (await db.select('app_tracks', 'select=media_url&id=eq.' + id + '&limit=1'))?.[0];
        // Only files the puller made (a file uploaded by hand stays).
        if (!String(row?.media_url || '').startsWith('/media/audio/')) return json({ error: 'This file was uploaded by hand. Change it from Content.' }, 400);
        await createSupabaseStorage(env).removeMany([row.media_url.slice(7)]);
        await db.update('app_tracks', 'id=eq.' + id, { media_url: '', audio_tries: 0, audio_error: '' }, { returning: false });
        return json({ ok: true });
      }
    }
    if (path === '/api/admin/app/audio/cookies' && request.method === 'PUT') {
      if (role !== 'owner') return json({ error: 'Only the owner can do this.' }, 403);
      const value = String((await body(request)).cookies || '').trim();
      if (value && !/youtube\.com/.test(value)) return json({ error: 'This does not look like a cookies.txt file from YouTube.' }, 400);
      if (value.length > 200000) return json({ error: 'That file is too big.' }, 400);
      await db.upsert('app_private', [{ key: 'youtube_cookies', value, updated_at: new Date().toISOString() }], { onConflict: 'key', returning: false });
      // New sign-in: the songs YouTube held back for it ("confirm you're not a bot") go round again now.
      if (value) {
        await signInWorks(db);
        await db.update('app_tracks', 'and=(or(media_url.is.null,media_url.eq.),or(audio_error.ilike.*not%20a%20bot*,audio_error.ilike.*sign%20in*))', { audio_tries: 0, audio_error: '' }, { returning: false }).catch(() => {});
        await kickWorkflow(env, 'pull-audio.yml').catch(() => {});
      }
      return json({ ok: true });
    }
    // LuKa Waves: the latest waves with their reports, for review.
    // Speed from phones over the last 7 days: launch time, crash-free sessions, slowest requests.
    // App usage: active phones (today, 7 and 30 days), new accounts, who comes back, the last 30 days.
    if (path === '/api/admin/app/usage' && request.method === 'GET') {
      return json((await db.rpc('app_usage', {}).catch(() => null)) || {});
    }
    // App switches: pause parts of the app for everyone, or set a test's share of phones.
    if (path === '/api/admin/app/config') {
      if (request.method === 'GET') return json(await readConfig(db));
      if (request.method === 'PATCH') {
        if (!manager) return json({ error: 'Only the owner or an admin can do this.' }, 403);
        return json(await saveConfig(db, await body(request)));
      }
    }
    if (path === '/api/admin/app/speed' && request.method === 'GET') {
      const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
      const [rows, crashes] = await Promise.all([
        db.select('app_metrics', 'select=kind,name,count,total_ms,slow,errors&day=gte.' + since + '&limit=5000').catch(() => []),
        db.select('app_errors', 'select=count&source=eq.app-crash&last_at=gte.' + since + 'T00:00:00Z&limit=1000').catch(() => []),
      ]);
      const sum = (kind) => { const out = {}; for (const r of (rows || []).filter((x) => x.kind === kind)) { const o = (out[r.name] ||= { name: r.name, count: 0, total: 0, slow: 0, errors: 0 }); o.count += Number(r.count); o.total += Number(r.total_ms); o.slow += Number(r.slow); o.errors += Number(r.errors); } return Object.values(out); };
      const launch = sum('launch')[0] || { count: 0, total: 0, slow: 0 };
      const sessions = sum('session').reduce((a, b) => a + b.count, 0);
      const crashed = (crashes || []).reduce((a, b) => a + Number(b.count), 0);
      const api = sum('api').map((r) => ({ name: r.name, count: r.count, avg: r.count ? Math.round(r.total / r.count) : 0, slow: r.slow, errors: r.errors })).sort((a, b) => b.avg - a.avg).slice(0, 15);
      return json({ launch: { count: launch.count, avg: launch.count ? Math.round(launch.total / launch.count) : 0, slow: launch.slow }, sessions, crashFree: sessions ? Math.max(0, Math.round((1 - crashed / sessions) * 1000) / 10) : null, api });
    }
    // App updates: what's out, to how many phones, and rolling back.
    if (path === '/api/admin/app/updates' && (request.method === 'GET' || request.method === 'PATCH')) {
      const runtime = String(url.searchParams.get('runtime') || '6').replace(/[^\w.-]/g, '');
      const load = async (name) => { const r = await env.ASSETS?.fetch(new Request(new URL(`/app-updates/${runtime}/${name}.json`, url.origin).toString())).catch(() => null); return r?.ok ? r.json().catch(() => null) : null; };
      const [current, previous] = await Promise.all([load('manifest'), load('previous')]);
      let rollout = await readRollout(db);
      if (request.method === 'PATCH') {
        if (!manager) return json({ error: 'Only managers can do this.' }, 403);
        let data = {}; try { data = (await request.json()) ?? {}; } catch { /* empty */ }
        if ([10, 25, 50, 100].includes(Number(data.start))) rollout.start = Number(data.start);
        if (current && [10, 25, 50, 100].includes(Number(data.percent))) rollout.runtimes = { ...(rollout.runtimes || {}), [runtime]: { id: current.id, percent: Number(data.percent), since: rollout.runtimes?.[runtime]?.since || new Date().toISOString() } };
        const what = data.rollback === true ? previous && 'back' : data.rollback === false ? 'undo' : data.open === true ? 'open' : data.stop === true ? 'stop' : '';
        if (what && current) rollout = release(rollout, runtime, current, what);
        await saveRollout(db, rollout);
        if (what && what !== 'stop') await ringUpdate(db, env);
      }
      const state = rollout.runtimes?.[runtime];
      return json({ runtime, start: Number.isFinite(rollout.start) ? rollout.start : 100,
        current: current ? { id: current.id, at: current.createdAt, percent: state?.id === current.id ? state.percent : (Number.isFinite(rollout.start) ? rollout.start : 100), stage: stageOf(rollout, runtime, current), opens: new Date(Date.parse(current.createdAt) + HOLD).toISOString() } : null,
        previous: previous ? { id: previous.id, at: previous.createdAt } : null,
        rolledBack: Boolean(current && rollout.rollback?.[runtime]?.of === current.id) });
    }
    if (path === '/api/admin/app/protection' && request.method === 'GET') return json(await protectionReport(db));
    // Errors from phones and the server, newest first; "Fixed" clears one.
    if (path === '/api/admin/app/errors' && request.method === 'GET') {
      const rows = (await db.select('app_errors', 'select=id,source,message,stack,place,count,app_version,platform,first_at,last_at&order=last_at.desc&limit=100').catch(() => [])) || [];
      return json({ errors: rows });
    }
    const errorX = path.match(/^\/api\/admin\/app\/errors\/(\d+)$/);
    if (errorX && request.method === 'DELETE') {
      await db.remove('app_errors', 'id=eq.' + Number(errorX[1]), { returning: false });
      return json({ ok: true });
    }
    if (path === '/api/admin/app/waves' && request.method === 'GET') {
      const [waves, reports, total] = await Promise.all([
        db.select('app_waves', 'select=id,account_id,artist_id,video_path,poster_path,caption,views,likes,status,created_at' + (manager ? '' : '&visibility=eq.everyone') + '&order=created_at.desc&limit=200').then((r) => r || []).catch(() => []),
        db.select('app_wave_reports', 'select=wave_id,reason&handled=eq.false&order=created_at.desc&limit=1000').then((r) => r || []).catch(() => []),
        db.count('app_waves', 'select=id&status=eq.live').catch(() => 0),
      ]);
      const reportedIds = [...new Set(reports.map((r) => Number(r.wave_id)))].filter((x) => !waves.some((w) => Number(w.id) === x));
      const extra = reportedIds.length ? ((await db.select('app_waves', 'select=id,account_id,artist_id,video_path,poster_path,caption,views,likes,status,created_at' + (manager ? '' : '&visibility=eq.everyone') + '&id=in.(' + reportedIds.join(',') + ')').catch(() => [])) || []) : [];
      const all = [...extra, ...waves];
      const people = [...new Set(all.map((w) => Number(w.account_id)))];
      const pages = [...new Set(all.map((w) => Number(w.artist_id)).filter(Boolean))];
      const [ppl, arts] = await Promise.all([
        people.length ? db.select('app_listeners', 'select=id,name&id=in.(' + people.join(',') + ')').catch(() => []) : [],
        pages.length ? db.select('app_artists', 'select=id,name&id=in.(' + pages.join(',') + ')').catch(() => []) : [],
      ]);
      const P = new Map((ppl || []).map((p) => [Number(p.id), p.name]));
      const A = new Map((arts || []).map((a) => [Number(a.id), a.name]));
      const base = (p) => url.origin + fileLink(p);
      const byWave = {};
      for (const r of reports) { const k = Number(r.wave_id); (byWave[k] = byWave[k] || []).push(r.reason || 'other'); }
      const out = all.map((w) => ({
        id: Number(w.id), video: base(w.video_path), poster: w.poster_path ? base(w.poster_path) : '', caption: w.caption || '',
        author: (w.artist_id ? A.get(Number(w.artist_id)) : P.get(Number(w.account_id))) || '',
        views: Number(w.views) || 0, likes: Number(w.likes) || 0, status: w.status,
        reports: (byWave[Number(w.id)] || []).length, reasons: [...new Set(byWave[Number(w.id)] || [])].join('، '),
      })).sort((a, b) => b.reports - a.reports || (b.status === 'review') - (a.status === 'review'));
      return json({ waves: out, total: typeof total === 'number' ? total : out.length });
    }
    const adminWaveX = path.match(/^\/api\/admin\/app\/waves\/(\d+)$/);
    if (adminWaveX && request.method === 'PATCH') {
      if (!manager) return json({ error: 'Only managers can do this.' }, 403);
      const id = Number(adminWaveX[1]);
      let data = {}; try { data = (await request.json()) ?? {}; } catch { /* empty */ }
      const was = ((await db.select('app_waves', 'select=account_id,status,poster_path&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
      // An appeal that stays as it was.
      if (data.appeal === false) { if (was && await closeAppeal(db, id, 'refused')) later(ctx, systemNote(db, was.account_id, 'appealNo', { waveId: id }, { link: '/wave-appeal?id=' + id, cover: was.poster_path || null })); return json({ ok: true }); }
      if (data.status === 'removed' || data.status === 'live') {
        // Put back by a person: what the machine said about it no longer counts, nor that the app's own account hid it.
        if (data.status === 'live') await letGo(db, 'wave', id);
        await db.update('app_waves', 'id=eq.' + id, { status: data.status, removed_at: null, ...(data.status === 'live' ? { check_rules: 'ok' } : {}) }, { returning: false });
        later(ctx, waveMoved(db, id, was, data.status));
      }
      await waveReportsDone(db, id, data.status === 'removed');
      return json({ ok: true });
    }
    const powers = await handlePowerAdmin({ path, method: request.method, request, db, role, json, body, shut: (id) => shutLive(env, id), bump: () => bumpCatalog(env) });
    if (powers) return powers;
    const access = await handleSpecialAccess({ path, method: request.method, db, role, json });
    if (access) return access;
    const company = await handleCompany({ path, method: request.method, db, role, json, bump: () => bumpCatalog(env) });
    if (company) return company;
    if (path === '/api/admin/app/listeners' && request.method === 'GET') {
      const [listeners, tokens, likes, lists, special, companies] = await Promise.all([
        db.select('app_listeners', 'select=id,email,name,username,avatar_url,verified,created_at&order=created_at.desc&limit=500'),
        db.count('app_push_tokens', 'select=token'),
        pagesOf(db, 'app_likes', 'select=item_id&order=item_id.asc,listener_id.asc'),
        db.count('app_playlists', 'select=id'),
        db.select('app_special_access', 'select=account_id,can_ban,can_verify,can_label&limit=1000').catch(() => []),
        db.select('app_companies', 'select=account_id&limit=1000').catch(() => []),
      ]);
      const labels = new Set((companies || []).map((x) => Number(x.account_id)));
      const given = new Map((special || []).map((x) => [Number(x.account_id), { can_ban: Boolean(x.can_ban), can_verify: Boolean(x.can_verify), can_label: Boolean(x.can_label) }]));
      const counts = {};
      for (const row of likes || []) counts[row.item_id] = (counts[row.item_id] || 0) + 1;
      return json({ listeners: (listeners || []).map((l) => ({ ...l, email: manager ? l.email : '', special: given.get(Number(l.id)) || false, company: labels.has(Number(l.id)) })), devices: tokens || 0, likes: counts, playlists: lists || 0 });
    }
    const listenerMatch = path.match(/^\/api\/admin\/app\/listeners\/(\d+)$/);
    // Edit a listener from the dashboard: name, picture, and the blue badge shown in the app.
    if (listenerMatch && request.method === 'PATCH') {
      if (!manager) return json({ error: 'Only the owner or an admin can do this.' }, 403);
      const data = await body(request);
      const patch = {};
      if (data.name !== undefined) {
        const name = String(data.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        if (!name) return json({ error: 'Write a name.' }, 400);
        patch.name = name;
      }
      if (data.avatar_url !== undefined) patch.avatar_url = String(data.avatar_url || '').slice(0, 500);
      // Still on keeps the badge's own colour.
      if (data.verified !== undefined) patch.verified = markAs(data.verified, (await db.select('app_listeners', 'select=verified&id=eq.' + Number(listenerMatch[1]) + '&limit=1'))?.[0]?.verified);
      // The @username, with no app rules from here (someone else holding it is asked about first).
      const handle = String(data.username || '').trim() ? await setHandle(db, 'listener', Number(listenerMatch[1]), data.username, Boolean(data.take)) : null;
      if (handle?.error) return json({ error: handle.error }, 400);
      if (Object.keys(patch).length) await db.update('app_listeners', 'id=eq.' + Number(listenerMatch[1]), patch, { returning: false });
      return json({ ok: true, username: handle?.username, taken: handle?.taken });
    }
    if (listenerMatch && request.method === 'DELETE') {
      if (!manager) return json({ error: 'Only the owner or an admin can do this.' }, 403);
      // The same as when they delete it themselves: everything of theirs, their files, and the phones signed in to it.
      const id = Number(listenerMatch[1]);
      const who = (await db.select('app_listeners', 'select=id,avatar_url,owner_account&id=eq.' + id + '&limit=1'))?.[0];
      if (!who) return json({ error: 'Not found.' }, 404);
      if (who.owner_account || isOfficial(id)) return json({ error: 'This account can’t be deleted.' }, 403);
      await db.rpc('app_delete_account', { p_id: id }); await leaveFiles(db, id).catch((e) => console.error('leave files: ' + (e?.message || e)));
      later(ctx, Promise.all([shutLive(env, id), wipeFiles(env, id, String(who.avatar_url || ''))]));
      return json({ ok: true });
    }
    // Artists.
    if (path === '/api/admin/app/artists' && request.method === 'GET') {
      const [artists, tracks, signIn] = await Promise.all([
        db.select('app_artists', 'select=*&removed=not.is.true&order=sort_order.asc,created_at.asc'),
        db.rpc('app_panel_sound', {}),
        signInState(db).catch(() => ({})),
      ]);
      // How far each artist's songs are: with their sound, still to be pulled, and the ones that couldn't be (counted by the database).
      const count = new Map((tracks || []).map((c) => [Number(c.id), c])); const of = (id, k) => Number(count.get(Number(id))?.[k]) || 0;
      const accountIds = [...new Set((artists || []).map((a) => Number(a.account_id)).filter(Boolean))];
      const accounts = accountIds.length ? (await db.select('app_listeners', 'select=id,name,username&id=in.(' + accountIds.join(',') + ')').catch(() => [])) || [] : [];
      return json({ signInExpiredAt: signIn?.expiredAt || null, artists: (artists || []).map((a) => ({ ...a, sound: { ready: of(a.id, 'ready'), waiting: of(a.id, 'waiting'), failed: of(a.id, 'failed') }, account: accounts.find((x) => Number(x.id) === Number(a.account_id)) || null, tracks: of(a.id, 'tracks'), live: of(a.id, 'live') })) });
    }
    if (path === '/api/admin/app/artists' && request.method === 'POST') {
      const data = await body(request);
      const row = artistRow(data);
      if (!row.name && !row.channel_url && !row.topic_url && !row.spotify_id) return json({ error: 'Add a YouTube channel, a YouTube Music (Topic) link or a Spotify link.' }, 400);
      if (!row.name && row.spotify_id && !row.channel_url && !row.topic_url) {
        // Only a Spotify link: the name and picture come from Spotify.
        const sid = row.spotify_id;
        let card = null;
        if (sid.startsWith('am:')) { const r = await jsonOf('https://itunes.apple.com/lookup?id=' + sid.slice(3)).catch(() => null); if (r?.results?.[0]) card = { name: r.results[0].artistName, picture: '' }; }
        else if (sid.startsWith('dz:')) { const r = await jsonOf('https://api.deezer.com/artist/' + sid.slice(3)).catch(() => null); if (r?.name) card = { name: r.name, picture: r.picture_xl || '' }; }
        else { const sp = await spotifyGet(env, '/artists/' + sid).catch(() => null); card = sp?.name ? { name: sp.name, picture: sp.images?.[0]?.url || '' } : await spotifyCard(sid); }
        if (card?.name) { row.name = String(card.name).slice(0, 80); if (!row.avatar_url && card.picture) row.avatar_url = card.picture; }
      }
      // Read first, saved after: a link that doesn't work never leaves an empty page behind.
      const read = row.channel_url || row.topic_url ? await readArtistLinks(env, row) : { ids: [] };
      if (read.error) return json({ error: read.error }, 400);
      const same = await sameArtist(db, { ids: read.ids, row });
      if (same) return json({ [same.removed ? 'gone' : 'exists']: { id: same.id, name: same.name } });
      if (read.videos && !Number(data.sure)) return json({ confirm: { name: read.name, avatar: read.avatar, channel_url: row.channel_url, topic_url: row.topic_url } });
      row.name ||= read.name || '';
      if (!row.name) return json({ error: 'The artist’s name could not be read. Try again in a minute.' }, 400);
      // The channel's own @handle is the first choice.
      if (!row.username) row.username = await freeUsername(db, String(read.handle || '').replace(/^@/, '') || row.name, 'artist');
      const created = await db.insert('app_artists', row);
      const artist = created[0];
      if (row.audio_ok) await db.insert('app_artist_permits', { artist_id: artist.id, ok: true, by_artist: false, who: 'LuKa Studio', note: '' }, { returning: false });
      let added = 0;
      // The full read (every video, without the YouTube API limit) runs on GitHub; asked for first, so it comes even if the quick one here stops half way.
      if (artist.channel_url || artist.topic_url) { await kickWorkflow(env, 'channels.yml', { artist: String(artist.id) }); added = await syncArtist(env, artist, 14).catch(() => 0); }
      let spotify = null;
      if (artist.spotify_id) { spotify = await syncSpotify(env, db, artist).catch((e) => ({ error: e.message })); if (spotify?.added) await kickWorkflow(env, 'spotify-match.yml'); }
      const fresh = (await db.select('app_artists', 'select=*&id=eq.' + artist.id + '&limit=1').catch(() => null))?.[0] || artist;
      return json({ artist: fresh, added, spotify });
    }
    // A removed artist, added again: the same page comes back with its songs.
    const backMatch = path.match(/^\/api\/admin\/app\/artists\/(\d+)\/back$/);
    if (backMatch && request.method === 'POST') {
      if (!manager) return json({ error: 'Only the owner or an admin can do this.' }, 403);
      const id = Number(backMatch[1]);
      const songs = await db.rpc('app_artist_back', { p_id: id });
      if (songs === null || songs === undefined) return json({ error: 'Not found.' }, 404);
      await bumpCatalog(env);
      await kickWorkflow(env, 'channels.yml', { artist: String(id) });
      return json({ ok: true, songs: Number(songs) || 0 });
    }
    // Read the artist's Spotify page now: new releases come in, then their sound is looked for on YouTube.
    const spotifyMatch = path.match(/^\/api\/admin\/app\/artists\/(\d+)\/spotify$/);
    if (spotifyMatch && request.method === 'POST') {
      const artist = (await db.select('app_artists', 'select=*&id=eq.' + Number(spotifyMatch[1]) + '&limit=1'))?.[0];
      if (!artist) return json({ error: 'Not found.' }, 404);
      if (!artist.spotify_id) return json({ error: 'Add the artist\'s Spotify, Apple Music or Deezer link first.' }, 400);
      try {
        const result = await syncSpotify(env, db, artist);
        await kickWorkflow(env, 'spotify-match.yml');
        return json(result);
      } catch (e) { return json({ error: e.message || 'Spotify could not be read.' }, 400); }
    }
    const publishAll = path.match(/^\/api\/admin\/app\/artists\/(\d+)\/publish$/);
    if (publishAll && request.method === 'POST') {
      const id = Number(publishAll[1]);
      const drafts = (await db.select('app_tracks', `select=id&artist_id=eq.${id}&published=eq.0&or=(media_url.neq.,youtube_id.not.is.null)`)) || [];
      if (drafts.length) await db.update('app_tracks', `artist_id=eq.${id}&published=eq.0&or=(media_url.neq.,youtube_id.not.is.null)`, { published: 1 }, { returning: false });
      return json({ published: drafts.length });
    }
    // Add songs to an artist from any YouTube / YouTube Music link; their sound is pulled first.
    const linkMatch = path.match(/^\/api\/admin\/app\/artists\/(\d+)\/link$/);
    if (linkMatch && request.method === 'POST') {
      const id = Number(linkMatch[1]);
      const data = await body(request);
      const artist = (await db.select('app_artists', 'select=id,audio_ok&id=eq.' + id + '&limit=1'))?.[0];
      if (!artist) return json({ error: 'Not found.' }, 404);
      try {
        const result = await addFromLink(env, db, id, data.url, { release: Boolean(data.release) });
        if (Number(artist.audio_ok) && result.waiting) await kickPuller(env);
        return json({ ...result, audioOk: Boolean(Number(artist.audio_ok)) });
      } catch (e) { return json({ error: e.message || 'Could not read that link.' }, 400); }
    }
    // LuKa for Artists: a one-time invite code that links an artist's own account to their page.
    const inviteMatch = path.match(/^\/api\/admin\/app\/artists\/(\d+)\/(invite|unlink)$/);
    if (inviteMatch && request.method === 'POST') {
      const id = Number(inviteMatch[1]);
      if (inviteMatch[2] === 'unlink') {
        await db.update('app_artists', 'id=eq.' + id, { account_id: null, invite_code: null }, { returning: false });
        return json({ ok: true });
      }
      const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const code = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => letters[b % letters.length]).join('');
      await db.update('app_artists', 'id=eq.' + id, { invite_code: code }, { returning: false });
      return json({ code });
    }
    // The artist's @username, set from the dashboard with no app rules (length, look-alikes, waiting).
    const handleMatch = path.match(/^\/api\/admin\/app\/artists\/(\d+)\/username$/);
    if (handleMatch && request.method === 'POST') {
      const data = await body(request);
      const done = await setArtistHandle(db, Number(handleMatch[1]), data.username, Boolean(data.take));
      return json(done, done.error ? 400 : 200);
    }

    const artistMatch = path.match(/^\/api\/admin\/app\/artists\/(\d+)(\/sync)?$/);
    if (artistMatch) {
      const id = Number(artistMatch[1]);
      if (artistMatch[2] && request.method === 'POST') {
        const artist = (await db.select('app_artists', 'select=*&id=eq.' + id + '&limit=1'))?.[0];
        if (!artist) return json({ error: 'Not found.' }, 404);
        await kickWorkflow(env, 'channels.yml', { artist: String(id) });
        try { return json({ added: await syncArtist(env, artist), deep: true }); }
        catch { return json({ added: 0, deep: true }); }
      }
      if (request.method === 'PUT') {
        const data = await body(request);
        const row = artistRow(data);
        const was = (await db.select('app_artists', 'select=channel_url,topic_url,spotify_id,audio_ok&id=eq.' + id + '&limit=1'))?.[0];
        const turnedOn = Boolean(row.audio_ok && was && !Number(was.audio_ok));
        // New links are read before they're saved, and can't be another artist's.
        if (was && ((row.channel_url && row.channel_url !== was.channel_url) || (row.topic_url && row.topic_url !== was.topic_url) || (row.spotify_id && row.spotify_id !== was.spotify_id))) {
          const read = row.channel_url || row.topic_url ? await readArtistLinks(env, row) : { ids: [] };
          if (read.error) return json({ error: read.error }, 400);
          const same = await sameArtist(db, { ids: read.ids, row, self: id });
          if (same) return json({ error: 'That channel already belongs to another artist: ' + same.name }, 400);
          if (read.videos && !Number(data.sure)) return json({ confirm: { name: read.name, avatar: read.avatar, channel_url: row.channel_url, topic_url: row.topic_url } });
        }
        // The @username typed in the editor (no app rules here); someone else holding it is asked about first.
        const handle = String(data.username || '').trim() ? await setArtistHandle(db, id, data.username, false) : null;
        if (handle?.error) return json({ error: handle.error }, 400);
        // The name comes from the links now; an empty one keeps what is there (or is read again below).
        if (!row.name) delete row.name;
        if (!row.channel_url && !row.topic_url && !row.spotify_id) return json({ error: 'Add a YouTube channel, a YouTube Music (Topic) link or a Spotify link.' }, 400);
        const before = (await db.select('app_artists', 'select=channel_url,topic_url,spotify_id,verified&id=eq.' + id + '&limit=1'))?.[0];
        row.verified = markAs(row.verified, before?.verified); // still on, it stays the colour it was
        if (row.published) await letGo(db, 'artist', id);
        await db.update('app_artists', 'id=eq.' + id, row, { returning: false });
        if (turnedOn) await db.insert('app_artist_permits', { artist_id: id, ok: true, by_artist: false, who: 'LuKa Studio', note: '' }, { returning: false });
        const { added, spotify } = await artistLinked(env, db, id, before, row);
        return json({ ok: true, added, spotify, username: handle?.username, taken: handle?.taken });
      }
      if (request.method === 'DELETE') {
        if (!manager) return json({ error: 'Only the owner or an admin can do this.' }, 403);
        await db.remove('app_artists', 'id=eq.' + id, { returning: false });
        return json({ ok: true });
      }
    }

    // Songs, frequencies and videos of the app.
    if (path === '/api/admin/app/tracks' && request.method === 'GET') {
      const artist = url.searchParams.get('artist');
      // Removed artists' songs would fill the first page: they are left out.
      const gone = artist ? [] : ((await db.select('app_artists', 'select=id&removed=is.true')) || []).map((a) => Number(a.id));
      const query = 'select=*' + (artist ? '&artist_id=eq.' + Number(artist) : gone.length ? '&or=(artist_id.is.null,artist_id.not.in.(' + gone.join(',') + '))' : '') + '&order=published.asc,released_at.desc.nullslast,created_at.desc&limit=500';
      return json({ tracks: (await db.select('app_tracks', query)) || [] });
    }
    if (path === '/api/admin/app/tracks' && request.method === 'POST') {
      const row = trackRow(await body(request));
      if (!row.title) return json({ error: 'Write a title.' }, 400);
      if (row.published && !row.media_url && !row.youtube_id) return json({ error: 'Add the audio file or a YouTube link before publishing.' }, 400);
      if (row.youtube_id && unwantedTitle(row.title)) return json({ error: 'Shorts, live streams and festival or play recordings are not added to the app.' }, 400);
      // A YouTube link that is already in the app: update that one instead of failing on the duplicate.
      if (row.youtube_id) {
        const existing = (await db.select('app_tracks', 'select=id,artist_id,media_url&youtube_id=eq.' + encodeURIComponent(row.youtube_id) + '&limit=1'))?.[0];
        if (existing) {
          if (row.artist_id && existing.artist_id && Number(existing.artist_id) !== Number(row.artist_id)) {
            const owner = (await db.select('app_artists', 'select=name&id=eq.' + Number(existing.artist_id) + '&limit=1'))?.[0]?.name || '';
            return json({ error: 'This YouTube video is already in the app under ' + owner + '.' }, 409);
          }
          const patch = { ...row };
          if (!patch.media_url) delete patch.media_url;
          await db.update('app_tracks', 'id=eq.' + Number(existing.id), patch, { returning: false });
          if (!existing.media_url && !row.media_url) await pullSoon(env, db, existing.id, row.artist_id || existing.artist_id);
          return json({ track: { id: existing.id, ...patch }, updated: true });
        }
      }
      const created = await db.insert('app_tracks', row);
      if (row.published && row.kind !== 'video') await announceRelease(env, { ...created[0], app: true, artist: (await db.select('app_artists', 'select=name&id=eq.' + Number(created[0].artist_id) + '&limit=1'))?.[0]?.name });
      // From a YouTube link without a file: its sound is pulled right away.
      if (row.youtube_id && !row.media_url) await pullSoon(env, db, created[0].id, row.artist_id);
      return json({ track: created[0] });
    }
    const trackMatch = path.match(/^\/api\/admin\/app\/tracks\/(\d+)$/);
    if (trackMatch) {
      const id = Number(trackMatch[1]);
      if (request.method === 'PUT') {
        const before = (await db.select('app_tracks', 'select=published,youtube_id&id=eq.' + id + '&limit=1'))?.[0];
        const row = trackRow(await body(request));
        if (!row.youtube_id) delete row.youtube_id;
        if (!row.title) return json({ error: 'Write a title.' }, 400);
        if (row.published && !row.media_url && !(row.youtube_id || before?.youtube_id)) return json({ error: 'Add the audio file or a YouTube link before publishing.' }, 400);
        if (row.published && before && !Number(before.published)) await letGo(db, 'track', id);
        await db.update('app_tracks', 'id=eq.' + id, row, { returning: false });
        if ((row.youtube_id || before?.youtube_id) && !row.media_url) await pullSoon(env, db, id, row.artist_id);
        // Publishing a draft counts as a new release.
        if (row.published && before && !Number(before.published) && row.kind !== 'video') await announceRelease(env, { id, title: row.title, app: true });
        return json({ ok: true });
      }
      if (request.method === 'DELETE') {
        // (Never brought in again from where it came.)
        const gone = (await db.select('app_tracks', 'select=artist_id,title,youtube_id&id=eq.' + id + '&limit=1'))?.[0]; const skip = gone ? [gone.youtube_id, skipKey(gone.artist_id, gone.title)].filter(Boolean) : [];
        if (skip.length) await db.upsert('app_skipped_videos', skip.map((k) => ({ youtube_id: k, reason: 'Deleted' })), { onConflict: 'youtube_id', returning: false });
        await db.remove('app_tracks', 'id=eq.' + id, { returning: false });
        return json({ ok: true });
      }
    }

    // A song's words, with their times or without.
    const wordsOf = path.match(/^\/api\/admin\/app\/tracks\/(\d+)\/words$/);
    if (wordsOf && request.method === 'PATCH') {
      const { lyrics } = await body(request);
      if (typeof lyrics !== 'string') return json({ error: 'Nothing to change.' }, 400);
      await db.update('app_tracks', 'id=eq.' + Number(wordsOf[1]), { lyrics: text(lyrics, 12000) }, { returning: false });
      return json({ ok: true });
    }

    if (path === '/api/admin/app/notify' && request.method === 'POST') {
      if (!manager) return json({ error: 'Only the owner or an admin can do this.' }, 403);
      const data = await body(request);
      const message = text(data.body, 180);
      if (!message) return json({ error: 'Write the message.' }, 400);
      const sent = await sendAlert(env, { title: text(data.title, 60) || 'LuKaWaves', body: message, data: data.itemId ? { itemId: Number(data.itemId) } : {} });
      return json({ ok: true, sent });
    }
    return json({ error: 'Not found.' }, 404);
  } catch (error) {
    console.error('App admin failed:', error && error.stack ? error.stack : error);
    if (error && (error.code === '42P01' || error.code === 'PGRST205')) return json({ error: 'The app tables are not set up yet. Run the app SQL file in Supabase.', setup: false }, 503);
    return json({ error: 'Something went wrong. Try again.' }, 500);
  }
}

const clean = (value, max) => String(value ?? '').trim().slice(0, max);
const safeLink = (value) => { const v = clean(value, 1000); return /^(https:\/\/|\/media\/)/.test(v) ? v : ''; };

// Share links carry tracking bits (?si=…); keep only the address and the playlist id.
function tidyLink(link) {
  try {
    const url = new URL(link.trim());
    const video = videoOf(link.trim()); if (video) return 'https://www.youtube.com/watch?v=' + video;
    const list = url.searchParams.get('list');
    return url.origin + url.pathname.replace(/\/$/, '') + (list ? '?list=' + list : '');
  } catch { return ''; }
}

/** After an artist's links changed: a new channel or Spotify link is read straight away. */
async function artistLinked(env, db, id, before, row) {
  let added = 0; let spotify = null;
  const fresh = async () => (await db.select('app_artists', 'select=*&id=eq.' + id + '&limit=1'))?.[0];
  if ((row.channel_url && row.channel_url !== before?.channel_url) || (row.topic_url && row.topic_url !== before?.topic_url)) {
    await db.update('app_artists', 'id=eq.' + id, { channel_id: '' }, { returning: false });
    const artist = await fresh();
    if (artist) added = await syncArtist(env, artist).catch(() => 0);
    await kickWorkflow(env, 'channels.yml', { artist: String(id) });
  }
  if (row.spotify_id && row.spotify_id !== before?.spotify_id) {
    const artist = await fresh();
    if (artist) { spotify = await syncSpotify(env, db, artist).catch((e) => ({ error: e.message })); if (spotify?.added) await kickWorkflow(env, 'spotify-match.yml'); }
  }
  return { added, spotify };
}
/** Published again by hand from LuKa Studio: what kept it hidden is let go of first. */
/** What the control panel's songs need of the dashboard's. */
export const songTools = { kick: (...a) => kickWorkflow(...a), pullSoon: (...a) => pullSoon(...a), letGo: (...a) => letGo(...a), skipKey: (...a) => skipKey(...a), youtubeIdOf: (...a) => youtubeIdOf(...a), storage: createSupabaseStorage, bump: (...a) => bumpCatalog(...a) };
const letGo = (db, kind, id) => db.rpc('app_full_let_go', { p_kind: kind, p_ref: Number(id) }).catch(() => null);

function artistRow(data) {
  return {
    name: clean(data.name, 80),
    bio: clean(data.bio, 1500),
    avatar_url: safeLink(data.avatar_url),
    cover_url: safeLink(data.cover_url),
    spotify_url: musicLink(data.spotify_url)?.url || '',
    spotify_id: musicLink(data.spotify_url)?.id || '',
    topic_url: String(data.topic_url || '').split(/\s+/).map(tidyLink).filter((l, i, all) => /^https:\/\/((www|m|music)\.)?youtube\.com\//.test(l) && all.indexOf(l) === i).slice(0, 8).join('\n'),
    channel_url: String(data.channel_url || '').split(/\s+/).map(tidyLink).filter((l, i, all) => all.indexOf(l) === i).filter((l) => /^https:\/\/((www|m|music)\.)?youtube\.com\//.test(l)).slice(0, 8).join('\n').slice(0, 2000),
    verified: Number(data.verified) ? 1 : 0,
    owner: Number(data.owner) ? 1 : 0,
    auto_publish: Number(data.auto_publish ?? 1) ? 1 : 0,
    sort_order: Number(data.sort_order) || 0,
    published: Number(data.published ?? 1) ? 1 : 0,
    audio_ok: Number(data.audio_ok) ? 1 : 0,
  };
}

const REACTIONS = ['🔥', '❤️', '💔', '😮‍💨', '🎧'];
let topCache = null;
/** A post as the app shows it. */
function postOut(env, url, r) {
  return { id: Number(r.id), artistId: Number(r.artist_id), body: r.body || '', image: r.image_url ? mediaUrl(env, url, r.image_url) : '', trackId: r.track_id ? Number(r.track_id) : null, at: r.created_at || '', poll: Array.isArray(r.poll?.options) ? r.poll.options : null };
}

/**
 * Never added to the app: Shorts, live streams, and festival / play / theatre recordings
 * (مهرجان، مسرحية، مسرح) — from any channel.
 */
export function unwantedTitle(title) {
  return /(مهرجان|مسرح|festival|theat(er|re)|بث مباشر|بث حي|live\s?stream|\blive now\b|\bstreaming live\b|#shorts|\bshorts\b)/i.test(String(title || ''));
}

function youtubeIdOf(value) {
  const v = String(value || '').trim();
  if (/^[\w-]{11}$/.test(v)) return v;
  try {
    const url = new URL(v);
    if (url.hostname === 'youtu.be') return url.pathname.slice(1, 12);
    if (/youtube\.com$/.test(url.hostname)) return url.searchParams.get('v') || url.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1] || '';
  } catch { /* not a link */ }
  return '';
}

function trackRow(data) {
  return {
    artist_id: Number(data.artist_id) || null,
    kind: ['audio', 'frequency', 'video'].includes(data.kind) ? data.kind : 'frequency',
    title: clean(data.title, 160),
    description: clean(data.description, 1000),
    media_url: savedLink(safeLink(data.media_url)),
    artwork_url: safeLink(data.artwork_url),
    ...(data.canvas_url === undefined ? {} : { canvas_url: safeLink(data.canvas_url) }),
    youtube_id: youtubeIdOf(data.youtube_url || data.youtube_id) || null,
    published: Number(data.published) ? 1 : 0,
    sort_order: Number(data.sort_order) || 0,
  };
}

/** Finds the channel id behind any YouTube channel address (/channel/UC…, /@name, /c/name, /user/name). */
async function channelIdOf(env, link) {
  const url = new URL(link);
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] === 'channel' && /^UC[\w-]{22}$/.test(parts[1] || '')) return parts[1];
  if (env.YOUTUBE_API_KEY) {
    const target = parts[0]?.startsWith('@') ? { forHandle: parts[0].slice(1) } : parts[0] === 'user' ? { forUsername: parts[1] } : { forHandle: parts[1] || parts[0] };
    const found = await (await ytFetch('https://www.googleapis.com/youtube/v3/channels?' + new URLSearchParams({ part: 'id', key: env.YOUTUBE_API_KEY, ...target }))).json();
    if (found.items?.[0]?.id) return found.items[0].id;
  }
  const answer = await ytFetch('https://www.youtube.com' + url.pathname, { headers: { 'accept-language': 'en' } });
  if (!answer.ok && answer.status !== 404) throw new Error('YouTube did not answer.');
  const page = await answer.text();
  return page.match(/"externalId":"(UC[\w-]{22})"/)?.[1] || page.match(/"channelId":"(UC[\w-]{22})"/)?.[1] || page.match(/channel\/(UC[\w-]{22})/)?.[1] || '';
}

/** The channel a video is on. */
async function channelOfVideo(env, id) {
  if (env.YOUTUBE_API_KEY) {
    const found = await (await ytFetch('https://www.googleapis.com/youtube/v3/videos?' + new URLSearchParams({ part: 'snippet', id, key: env.YOUTUBE_API_KEY }))).json().catch(() => ({}));
    if (found.items?.[0]?.snippet?.channelId) return found.items[0].snippet.channelId;
  }
  const answer = await ytFetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
  if ([400, 401, 403, 404].includes(answer.status)) return '';
  if (!answer.ok) throw new Error('YouTube did not answer.');
  const by = (await answer.json().catch(() => ({}))).author_url;
  return by ? channelIdOf(env, by) : '';
}

/**
 * Before an artist is saved: every link is read, a video's link becomes its channel's, and the name is known.
 * Gives { error } or { ids, name, avatar, videos } and puts the channels' links in the row.
 */
async function readArtistLinks(env, row) {
  ytLeft = 26;
  const ids = []; let videos = false; let from = '';
  try {
    for (const box of ['channel_url', 'topic_url']) {
      const links = [];
      for (const link of splitLinks(row[box])) {
        if (playlistOf(link)) { links.push(link); continue; }
        const video = videoOf(link);
        const id = video ? await channelOfVideo(env, video) : await channelIdOf(env, link);
        if (!id) return { error: video ? 'That video isn’t on YouTube, or it’s private.' : 'There is no YouTube channel at that link.', link };
        ids.push(id); if (video) videos = true;
        const kept = video ? 'https://www.youtube.com/channel/' + id : link; if (!links.includes(kept)) links.push(kept);
      }
      row[box] = links.join('\n');
    }
    from = ids[0] || '';
    if (!from) {
      // Only playlists: the artist is whoever their first song is by.
      const list = playlistOf(artistLinks(row)[0] || ''); const first = list ? (await listVideos(env, list))[0] : null;
      from = first ? await channelOfVideo(env, first.id) : '';
      if (!from) return { error: 'That playlist is empty, or it’s private.' };
    }
    const info = await channelInfo(env, '', from);
    if (!info.name) throw new Error('YouTube did not answer.');
    if (ids.length && info.handle) ids.push('youtube.com/' + info.handle);
    return { ids, videos, handle: info.handle || '', name: info.name.slice(0, 80), avatar: info.avatar };
  } catch { return { error: 'YouTube didn’t answer. Nothing was saved; try again in a minute.' }; }
}

/** The channel's name, picture, description and banner, to fill an artist's empty fields. */
async function channelInfo(env, link, channelId) {
  const info = { name: '', avatar: '', bio: '', banner: '' };
  if (env.YOUTUBE_API_KEY) {
    try {
      const res = await (await ytFetch('https://www.googleapis.com/youtube/v3/channels?' + new URLSearchParams({ part: 'snippet,brandingSettings', id: channelId, key: env.YOUTUBE_API_KEY }))).json();
      const ch = res.items?.[0];
      if (ch) {
        const th = ch.snippet?.thumbnails || {};
        // YouTube Music artist channels are called "Name - Topic"; the app shows just the name.
        info.name = (ch.snippet?.title || '').replace(/\s*-\s*Topic$/i, '');
        info.bio = ch.snippet?.description || '';
        info.handle = ch.snippet?.customUrl || '';
        info.avatar = (th.high || th.medium || th.default || {}).url || '';
        info.banner = ch.brandingSettings?.image?.bannerExternalUrl ? ch.brandingSettings.image.bannerExternalUrl + '=w2120-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj' : '';
        if (info.name && info.avatar) return info;
      }
    } catch { /* fall back to the page */ }
  }
  try {
    const page = await (await ytFetch('https://www.youtube.com/channel/' + channelId, { headers: { 'accept-language': 'ar,en' } })).text();
    const meta = (prop) => page.match(new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)"`))?.[1] || '';
    const decode = (v) => v.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    info.name ||= decode(meta('og:title'));
    info.bio ||= decode(meta('og:description'));
    info.avatar ||= meta('og:image').replace(/=s\d+-/, '=s800-');
    // The banner sits in the page data; the biggest copy is listed last.
    const banners = [...page.matchAll(/"url":"(https:\/\/yt3\.googleusercontent\.com\/[^"]+?=w\d+[^"]*)"/g)].map((m) => m[1].replace(/\\u0026/g, '&'));
    info.banner ||= banners.length ? banners[banners.length - 1] : '';
  } catch { /* keep what we have */ }
  void link;
  return info;
}

/** How many subscribers a YouTube channel has (0 when hidden or unknown). */
async function channelSubscribers(env, channelId) {
  if (env.YOUTUBE_API_KEY) {
    try {
      const res = await (await ytFetch('https://www.googleapis.com/youtube/v3/channels?' + new URLSearchParams({ part: 'statistics', id: channelId, key: env.YOUTUBE_API_KEY }))).json();
      const st = res.items?.[0]?.statistics;
      if (st && !st.hiddenSubscriberCount && Number(st.subscriberCount) > 0) return Number(st.subscriberCount);
    } catch { /* the page below */ }
  }
  const page = await (await ytFetch('https://www.youtube.com/channel/' + channelId + '?hl=en', { headers: { 'accept-language': 'en-US,en' } })).text();
  const m = page.match(/"(?:content|simpleText)":"([\d.,]+)\s*([KMB]?)\s+subscribers?"/i);
  if (!m) return 0;
  const n = parseFloat(m[1].replace(/,/g, ''));
  return Math.round(n * ({ K: 1e3, M: 1e6, B: 1e9 }[m[2].toUpperCase()] || 1));
}

// A Worker request may only make a limited number of outside calls. Big channels (thousands of videos,
// dozens of albums) used to run past it and the whole save failed. Each sync gets a budget instead:
// the newest videos come first, and the rest is picked up by the next hourly check.
let ytLeft = 30;
function ytFetch(url, options) {
  if (ytLeft-- <= 0) return Promise.reject(new Error('YouTube budget used up for this run'));
  return fetch(url, options);
}

/** Each video's real shape (width / height) and its sharpest thumbnail that actually exists. */
async function videoDetails(env, ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const res = await (await ytFetch('https://www.googleapis.com/youtube/v3/videos?' + new URLSearchParams({ part: 'snippet,player', id: ids.slice(i, i + 50).join(','), maxWidth: '1280', key: env.YOUTUBE_API_KEY }))).json();
    for (const item of res.items || []) {
      const w = Number(item.player?.embedWidth);
      const h = Number(item.player?.embedHeight);
      const th = item.snippet?.thumbnails || {};
      // YouTube only lists the sizes that exist, so this never points at a missing picture.
      const best = (th.maxres || th.standard || th.high || th.medium || {}).url || '';
      out[item.id] = { ratio: w > 0 && h > 0 ? Math.round((w / h) * 1000) / 1000 : null, art: best };
    }
  }
  return out;
}

/** Saves the shape and the sharpest cover of every track of the artist that does not have them yet. */
async function fillRatios(env, db, artistId) {
  if (!env.YOUTUBE_API_KEY) return;
  const rows = (await db.select('app_tracks', `select=youtube_id&artist_id=eq.${Number(artistId)}&youtube_id=not.is.null&artwork_ratio=is.null&limit=300`)) || [];
  if (!rows.length) return;
  const details = await videoDetails(env, rows.map((r) => r.youtube_id));
  const items = Object.entries(details).filter(([, d]) => d.ratio).map(([youtube_id, d]) => ({ youtube_id, ratio: d.ratio, art: d.art }));
  if (items.length) await db.rpc('app_set_artwork_ratios', { items });
}

/** The playlists a channel shows (for Topic channels: its releases). */
async function channelPlaylists(env, channelId) {
  const ids = [];
  let pageToken = '';
  for (let page = 0; page < 4; page++) {
    if (ytLeft <= 2) break;
    const res = await (await ytFetch('https://www.googleapis.com/youtube/v3/playlists?' + new URLSearchParams({ part: 'id', channelId, maxResults: '50', key: env.YOUTUBE_API_KEY, ...(pageToken ? { pageToken } : {}) }))).json();
    ids.push(...(res.items || []).map((p) => p.id));
    if (!res.nextPageToken) break;
    pageToken = res.nextPageToken;
  }
  return ids.slice(0, 60);
}

/** The auto-made "Name - Topic" channel that holds an artist's released songs, if there is one. */
async function findTopicChannel(env, channelId) {
  const key = env.YOUTUBE_API_KEY;
  const own = await (await ytFetch('https://www.googleapis.com/youtube/v3/channels?' + new URLSearchParams({ part: 'snippet', id: channelId, key }))).json();
  const name = own.items?.[0]?.snippet?.title;
  if (!name) return '';
  const found = await (await ytFetch('https://www.googleapis.com/youtube/v3/search?' + new URLSearchParams({ part: 'snippet', type: 'channel', q: name + ' - Topic', maxResults: '5', key }))).json();
  const wanted = (name + ' - Topic').toLowerCase();
  const hit = (found.items || []).find((item) => String(item.snippet?.title || '').toLowerCase() === wanted);
  return hit?.id?.channelId || hit?.snippet?.channelId || '';
}

/** Every video on the channel (all of them with an API key, the latest 15 without). */
async function channelVideos(env, channelId) {
  return listVideos(env, 'UU' + channelId.slice(2), 'channel_id=' + channelId);
}

/** Every video in a playlist (a channel's uploads are a playlist too). */
async function listVideos(env, playlistId, feed = 'playlist_id=' + playlistId) {
  if (env.YOUTUBE_API_KEY) {
    const uploads = playlistId;
    const videos = [];
    let pageToken = '';
    for (let page = 0; page < 10; page++) {
      if (ytLeft <= 2) break;
      const res = await (await ytFetch('https://www.googleapis.com/youtube/v3/playlistItems?' + new URLSearchParams({ part: 'snippet', maxResults: '50', playlistId: uploads, key: env.YOUTUBE_API_KEY, ...(pageToken ? { pageToken } : {}) }))).json();
      for (const item of res.items || []) {
        const sn = item.snippet || {};
        const id = sn.resourceId?.videoId;
        if (!id || /^(Private|Deleted) video$/.test(sn.title || '')) continue;
        const th = sn.thumbnails || {};
        videos.push({ id, title: sn.title || '', published: sn.publishedAt || null, thumb: th.maxres?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, description: sn.description || '' });
      }
      if (!res.nextPageToken) break;
      pageToken = res.nextPageToken;
    }
    if (videos.length) return videos;
  }
  const xml = await (await ytFetch('https://www.youtube.com/feeds/videos.xml?' + feed)).text();
  const decode = (v) => v.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, entry]) => {
    const id = entry.match(/<yt:videoId>([^<]+)</)?.[1] || '';
    return {
      id,
      title: decode(entry.match(/<title>([^<]*)</)?.[1] || ''),
      published: entry.match(/<published>([^<]+)</)?.[1] || null,
      thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      description: decode(entry.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] || '').slice(0, 1000),
    };
  }).filter((v) => v.id);
}

/** A song from a YouTube link without a file: tries reset, its artist first in line, pullers started. */
async function pullSoon(env, db, trackId, artistId) {
  await db.update('app_tracks', 'id=eq.' + Number(trackId) + '&or=(media_url.is.null,media_url.eq.)', { audio_tries: 0, audio_error: '' }, { returning: false }).catch(() => {});
  if (artistId) await db.update('app_artists', 'id=eq.' + Number(artistId), { audio_priority: new Date().toISOString() }, { returning: false }).catch(() => {});
  await kickPuller(env);
}

/** Starts the audio pullers on GitHub now (a run already going finishes first; then this one follows). */
async function kickPuller(env) { return kickWorkflow(env, 'pull-audio.yml'); }
/** Starts one of the repository's workflows on GitHub (needs GITHUB_DISPATCH_TOKEN). */
/** All rows of a query, 1000 at a time, read side by side (up to 30,000). */
/** One after another, a thousand at a time (the database gives no more): the first page alone for nearly everyone. A page
 *  that couldn't be read is a failure, never a shorter list. */
async function pagesOf(db, table, query) {
  const out = [];
  for (let from = 0; from < 50000; from += 1000) { const rows = (await db.select(table, query + '&limit=1000' + (from ? '&offset=' + from : ''))) || []; out.push(...rows); if (rows.length < 1000) break; }
  return out;
}
const OUR_COVER = /^\/media\/covers\/track-\d+-[0-9a-f]{8}\.jpg$/;
/** Where a cover's small copy is kept (the app works out the same name: app/src/lib/coverSize.ts). */
const smallKey = (cover) => 'covers/small/' + String(cover).split('/').pop();
async function allRows(db, table, query) {
  const out = [];
  for (let start = 0; start < 30000; start += 5000) {
    const pages = await Promise.all([0, 1000, 2000, 3000, 4000].map((o) => db.select(table, query + '&limit=1000&offset=' + (start + o)).then((r) => r || []).catch(() => [])));
    for (const p of pages) out.push(...p);
    if (pages.some((p) => p.length < 1000)) break;
  }
  return out;
}

export async function kickWorkflow(env, file, inputs) {
  if (!env.GITHUB_DISPATCH_TOKEN) return;
  const res = await fetch('https://api.github.com/repos/' + (env.GITHUB_REPO || 'f7ly/luka-website') + '/actions/workflows/' + file + '/dispatches', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env.GITHUB_DISPATCH_TOKEN, accept: 'application/vnd.github+json', 'user-agent': 'luka-studio', 'content-type': 'application/json' },
    body: JSON.stringify({ ref: 'main', ...(inputs ? { inputs } : {}) }),
  }).catch((e) => ({ ok: false, status: 0, text: async () => String(e?.message || e) }));
  // The last answer is kept, so a refused key (expired token) shows up instead of failing quietly.
  try {
    const note = { file, ok: res.ok, status: res.status, at: new Date().toISOString(), error: res.ok ? '' : String(await res.text()).slice(0, 300) };
    await createSupabase(env).upsert('settings', { key: 'github_dispatch', value: JSON.stringify(note) }, { onConflict: 'key', returning: false });
  } catch { /* nothing */ }
}

/**
 * Adds songs to an artist from any YouTube or YouTube Music (Topic) link: one video, or a whole
 * playlist / album. They go live in the app and the artist is pulled first, so the sound files
 * follow within minutes. Returns { added, already, other } counts and the new track ids.
 */
/** Songs in a Spotify, Apple Music or Deezer link (a song, an album or a playlist): names, covers,
 *  dates and lengths only. Spotify's own API needs Premium now, so its public embed player is read. */
async function musicLinkSongs(env, raw) {
  let m = raw.match(/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(track|album|playlist)\/([A-Za-z0-9]{22})/);
  if (m) {
    const [, kind, id] = m;
    const html = await (await fetch('https://open.spotify.com/embed/' + kind + '/' + id, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept-language': 'en' } })).text();
    const json = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
    let data = null;
    try { data = JSON.parse(json || 'null'); } catch { data = null; }
    const find = (o, ok, depth = 0) => { if (!o || typeof o !== 'object' || depth > 12) return null; if (ok(o)) return o; for (const v of Object.values(o)) { const r = find(v, ok, depth + 1); if (r) return r; } return null; };
    const entity = find(data, (o) => typeof o.uri === 'string' && o.uri.includes(':' + kind + ':') && (o.name || o.title));
    if (!entity) throw new Error('Spotify did not show that link. Check it opens in the browser.');
    const cover = (entity.coverArt?.sources || entity.visualIdentity?.image || []).sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || '';
    const date = dayOf(entity.releaseDate?.isoString || entity.releaseDate || '');
    const title = entity.name || entity.title || '';
    if (kind === 'track') {
      return { title, songs: [{ id: id, album: '', title, duration_ms: Number(entity.duration) || null, cover, date, albumName: '' }] };
    }
    const list = entity.trackList || [];
    return { title, songs: list.map((t) => ({ id: String(t.uri || '').split(':').pop(), album: kind === 'album' ? id : '', title: t.title, duration_ms: Number(t.duration) || null, cover, date, albumName: kind === 'album' ? title : '' })).filter((t) => t.id && t.title) };
  }
  m = raw.match(/music\.apple\.com\/.*\/(album|song|playlist)\/[^/?#]*\/?(?:[^/?#]*\/)?((?:pl\.)?[\w.-]+)/);
  if (m) {
    const trackId = (raw.match(/[?&]i=(\d+)/) || [])[1];
    const id = trackId || m[2];
    const r = await jsonOf('https://itunes.apple.com/lookup?entity=song&limit=200&country=sa&id=' + encodeURIComponent(id));
    const songs = (r.results || []).filter((x) => x.wrapperType === 'track' && (!trackId || String(x.trackId) === trackId)).map((x) => ({ id: 'am:' + x.trackId, album: 'am:' + x.collectionId, title: x.trackName, duration_ms: x.trackTimeMillis, cover: String(x.artworkUrl100 || '').replace(/\/\d+x\d+bb\./, '/1000x1000bb.'), date: dayOf(x.releaseDate), albumName: x.collectionName }));
    return { title: songs.length === 1 ? songs[0].title : (r.results?.[0]?.collectionName || ''), songs };
  }
  m = raw.match(/deezer\.com\/(?:[a-z]{2}\/)?(track|album|playlist)\/(\d+)/);
  if (m) {
    const [, kind, id] = m;
    const r = await jsonOf('https://api.deezer.com/' + kind + '/' + id);
    if (kind === 'track') return { title: r.title, songs: [{ id: 'dz:' + r.id, album: 'dz:' + (r.album?.id || ''), title: r.title, duration_ms: (Number(r.duration) || 0) * 1000, cover: r.album?.cover_xl || '', date: dayOf(r.release_date || r.album?.release_date), albumName: r.album?.title || '' }] };
    return { title: r.title, songs: (r.tracks?.data || []).map((t) => ({ id: 'dz:' + t.id, album: kind === 'album' ? 'dz:' + id : '', title: t.title, duration_ms: (Number(t.duration) || 0) * 1000, cover: r.cover_xl || t.album?.cover_xl || '', date: dayOf(r.release_date), albumName: kind === 'album' ? r.title : '' })) };
  }
  return null;
}

async function addFromLink(env, db, artistId, link, { release = false } = {}) {
  ytLeft = Math.max(ytLeft, 12);
  const raw = String(link || '').trim();
  // Spotify, Apple Music or Deezer: the songs come in with their real details, and their sound is
  // found on YouTube by the matcher (then pulled for artists who agreed).
  const music = /open\.spotify\.com|music\.apple\.com|deezer\.com/.test(raw) ? await musicLinkSongs(env, raw) : null;
  if (music) {
    if (!music.songs.length) throw new Error('No songs found in that link.');
    const have = (await db.select('app_tracks', 'select=id,title,spotify_id,media_url&artist_id=eq.' + Number(artistId) + '&limit=5000')) || [];
    const known = new Map(have.filter((r) => r.spotify_id).map((r) => [r.spotify_id, r]));
    const byTitle = new Map(have.map((r) => [foldTitle(r.title), r]));
    let already = 0, ready = 0;
    const rows = [];
    for (const song of music.songs.slice(0, 200)) {
      const twin = known.get(song.id) || byTitle.get(foldTitle(song.title));
      if (twin) { already++; if (twin.media_url) ready++; continue; }
      byTitle.set(foldTitle(song.title), { id: 0 });
      rows.push({ artist_id: Number(artistId), kind: 'frequency', title: String(song.title).slice(0, 200), description: String(song.albumName || '').slice(0, 200), artwork_url: song.cover || '', artwork_ratio: song.cover ? 1 : null, from_release: release || song.album ? 1 : 0, released_at: song.date || new Date().toISOString(), published: 1, spotify_id: song.id, spotify_album: song.album || null, duration_ms: Number(song.duration_ms) || null, youtube_id: null, cover_checked: true, short_checked: true });
    }
    if (rows.length) await db.insert('app_tracks', rows, { returning: false });
    if (rows.length) await kickWorkflow(env, 'spotify-match.yml').catch(() => {});
    return { added: rows.length, already, ready, waiting: rows.length, other: 0, title: music.songs.length === 1 ? music.songs[0].title : music.title, ids: [] };
  }
  let list = '';
  try { list = new URL(raw).searchParams.get('list') || ''; } catch { /* not a link */ }
  const single = youtubeIdOf(raw);
  let videos = [];
  if (list && !/^RD/.test(list)) videos = await listVideos(env, list).catch(() => []);
  if (!videos.length && single) videos = [{ id: single, title: '', published: null, thumb: `https://i.ytimg.com/vi/${single}/hqdefault.jpg` }];
  if (!videos.length) throw new Error('Paste a link from YouTube, YouTube Music, Spotify, Apple Music or Deezer (a song, a playlist or an album).');
  videos = videos.filter((v) => !unwantedTitle(v.title)).slice(0, 200);
  if (!videos.length) throw new Error('Nothing to add: Shorts, live streams and festival or play recordings are left out.');
  const ids = videos.map((v) => v.id);
  const existing = (await db.select('app_tracks', 'select=id,artist_id,youtube_id,title,media_url,published&youtube_id=in.(' + ids.map((id) => '"' + id + '"').join(',') + ')')) || [];
  const fresh = videos.filter((v) => !existing.some((e) => e.youtube_id === v.id));
  // Titles and the sharpest covers for single links (playlists already carry them).
  const details = env.YOUTUBE_API_KEY && fresh.length ? await videoDetails(env, fresh.map((v) => v.id)).catch(() => ({})) : {};
  let titles = {};
  if (fresh.some((v) => !v.title) && env.YOUTUBE_API_KEY) {
    const res = await (await ytFetch('https://www.googleapis.com/youtube/v3/videos?' + new URLSearchParams({ part: 'snippet', id: fresh.filter((v) => !v.title).map((v) => v.id).join(','), key: env.YOUTUBE_API_KEY }))).json().catch(() => ({}));
    titles = Object.fromEntries((res.items || []).map((it) => [it.id, { title: it.snippet?.title || '', published: it.snippet?.publishedAt || null }]));
  }
  if (fresh.some((v) => !v.title && !titles[v.id])) {
    for (const v of fresh.filter((x) => !x.title && !titles[x.id])) {
      const o = await (await ytFetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + v.id))).json().catch(() => null);
      if (o?.title) titles[v.id] = { title: o.title, published: null };
    }
  }
  const rows = fresh.filter((v) => !unwantedTitle(v.title || titles[v.id]?.title)).map((v) => ({
    artist_id: artistId, kind: 'frequency', youtube_id: v.id,
    title: (v.title || titles[v.id]?.title || 'Untitled').slice(0, 200),
    artwork_url: details[v.id]?.art || v.thumb || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
    artwork_ratio: details[v.id]?.ratio || null,
    released_at: v.published || titles[v.id]?.published || new Date().toISOString(),
    published: 1, from_release: release ? 1 : 0,
  }));
  const created = rows.length ? (await db.insert('app_tracks', rows)) || [] : [];
  // Already in the app for this artist but without sound: try again.
  const mine = existing.filter((e) => Number(e.artist_id) === Number(artistId)).map((e) => e.id);
  if (mine.length) await db.update('app_tracks', 'id=in.(' + mine.join(',') + ')&or=(media_url.is.null,media_url.eq.)', { audio_tries: 0, audio_error: '' }, { returning: false }).catch(() => {});
  await db.update('app_artists', 'id=eq.' + Number(artistId), { audio_priority: new Date().toISOString() }, { returning: false }).catch(() => {});
  const mineRows = existing.filter((e) => Number(e.artist_id) === Number(artistId));
  const ready = mineRows.filter((e) => e.media_url).length;
  // Already there with its sound and showing: nothing to pull, say so plainly (with the title when it is one song).
  if (mineRows.some((e) => !Number(e.published))) await db.update('app_tracks', 'id=in.(' + mineRows.map((e) => e.id).join(',') + ')', { published: 1 }, { returning: false }).catch(() => {});
  return { added: created.length, already: mineRows.length, ready, waiting: mineRows.length - ready + created.length, other: existing.length - mineRows.length, title: mineRows.length === 1 && !created.length ? mineRows[0].title : '', ids: created.map((r) => r.id) };
}

/** Links saved for an artist: channels (main, Topic) and playlists (albums, releases), one per line. */
const splitLinks = (text) => String(text || '').split(/\s+/).filter((l, i, all) => /^https:\/\//.test(l) && all.indexOf(l) === i);
const artistLinks = (artist) => [...splitLinks(artist.channel_url), ...splitLinks(artist.topic_url)];
const playlistOf = (link) => { try { return new URL(link).searchParams.get('list') || ''; } catch { return ''; } };

/** Adds new videos from every link of the artist. New ones are published at once when the artist is set to. Returns how many were added. */
/** The albums and singles on a channel's Releases tab (YouTube Music / Topic artists), newest first. */
async function releasePlaylists(channelId) {
  try {
    const page = await (await ytFetch('https://www.youtube.com/channel/' + channelId + '/releases', { headers: { 'accept-language': 'en', 'user-agent': 'Mozilla/5.0' } })).text();
    return [...new Set([...page.matchAll(/"playlistId":"(OLAK5uy_[\w-]{30,})"/g)].map((m) => m[1]))].slice(0, 12);
  } catch {
    return [];
  }
}

async function syncArtist(env, artist, budget = 26) {
  ytLeft = budget;
  const links = artistLinks(artist);
  if (!links.length) return 0;
  const db = createSupabase(env);
  let channelId = '';
  // The first channel read from any link (a Topic / YouTube Music link alone is enough for the name and picture).
  let anyId = '';
  const videos = [];
  const problems = [];
  for (const link of links) {
    try {
      const list = playlistOf(link);
      // Playlists (albums, singles, music videos) count as releases.
      if (list) { videos.push(...(await listVideos(env, list)).map((v) => ({ ...v, release: true }))); continue; }
      const id = await channelIdOf(env, link);
      if (!id) { problems.push(link); continue; }
      // YouTube Music artist pages and Topic channels hold the distributor's releases.
      const isTopic = splitLinks(artist.topic_url).includes(link) || /music\.youtube\.com/.test(link);
      if (!isTopic) channelId ||= id;
      anyId ||= id;
      let uploads = [];
      try { uploads = await channelVideos(env, id); } catch { /* Topic channels often have no public uploads list */ }
      videos.push(...uploads.map((v) => ({ ...v, release: isTopic })));
      // Their songs live in release playlists (albums, singles), listed on the channel's Releases tab.
      if (isTopic || !uploads.length) {
        for (const list of await releasePlaylists(id)) if (ytLeft > 3) videos.push(...(await listVideos(env, list).catch(() => [])).map((v) => ({ ...v, release: true })));
        if (env.YOUTUBE_API_KEY) for (const list of await channelPlaylists(env, id).catch(() => [])) if (ytLeft > 3) videos.push(...(await listVideos(env, list).catch(() => [])).map((v) => ({ ...v, release: true })));
      }
    } catch { problems.push(link); }
  }
  if (!anyId && !videos.length) throw new Error('Could not read that YouTube link.');
  // Songs from distributors sit on the artist's "- Topic" channel. Look for it once and keep the link.
  if (channelId && env.YOUTUBE_API_KEY && !Number(artist.topic_checked)) {
    const topic = await findTopicChannel(env, channelId).catch(() => '');
    const extra = topic && !links.some((l) => l.includes(topic)) ? 'https://www.youtube.com/channel/' + topic : '';
    if (extra) {
      try { videos.push(...await channelVideos(env, topic)); } catch { /* releases below */ }
      for (const list of await releasePlaylists(topic)) if (ytLeft > 3) videos.push(...(await listVideos(env, list).catch(() => [])).map((v) => ({ ...v, release: true })));
      for (const list of await channelPlaylists(env, topic).catch(() => [])) if (ytLeft > 3) videos.push(...await listVideos(env, list).catch(() => []));
    }
    await db.update('app_artists', 'id=eq.' + Number(artist.id), { topic_checked: 1, ...(extra ? { topic_url: [...splitLinks(artist.topic_url), extra].join('\n') } : {}) }, { returning: false });
  }
  const candidates = [...new Set(videos.map((v) => v.id))];
  const known = new Set();
  for (let i = 0; i < candidates.length; i += 150) {
    const chunk = candidates.slice(i, i + 150).map((x) => '"' + x + '"').join(',');
    for (const row of (await db.select('app_tracks', 'select=youtube_id&youtube_id=in.(' + chunk + ')')) || []) known.add(row.youtube_id);
    // Live streams and videos YouTube blocks, taken out once: never added again.
    for (const row of (await db.select('app_skipped_videos', 'select=youtube_id&youtube_id=in.(' + chunk + ')').catch(() => [])) || []) known.add(row.youtube_id);
  }
  const seen = new Set();
  // Live streams (and their long recordings) are not songs: never added.
  const isStream = (v) => unwantedTitle(v.title);
  const fresh = videos.filter((v) => !isStream(v) && !known.has(v.id) && !seen.has(v.id) && seen.add(v.id));
  const live = Number(artist.auto_publish ?? 1) ? 1 : 0;
  if (fresh.length) {
    await db.upsert('app_tracks', fresh.map((v) => ({
      artist_id: artist.id, kind: 'frequency', title: v.title.slice(0, 160), description: v.description.slice(0, 1000),
      artwork_url: v.thumb, youtube_id: v.id, released_at: v.published, published: live, from_release: v.release ? 1 : 0,
    })), { onConflict: 'youtube_id', returning: false });
  }
  // Fill whatever the artist is missing from the channel itself (name, picture, banner, bio) before
  // anything else uses up the call budget. Anything typed in the dashboard stays.
  const patch = { channel_id: channelId || artist.channel_id || '', synced_at: new Date().toISOString() };
  const infoId = channelId || anyId;
  const infoLink = links.find((l) => !playlistOf(l)) || links[0];
  if (infoId && (!artist.avatar_url || !artist.cover_url || !artist.bio || !artist.name || artist.name === '…')) {
    ytLeft = Math.max(ytLeft, 3);
    const info = await channelInfo(env, infoLink, infoId).catch(() => ({}));
    if ((!artist.name || artist.name === '…') && info.name) patch.name = info.name.slice(0, 80);
    if (!artist.avatar_url && info.avatar) patch.avatar_url = info.avatar;
    if (!artist.cover_url && info.banner) patch.cover_url = info.banner;
    if (!artist.bio && info.bio) patch.bio = info.bio.slice(0, 1500);
  }
  // YouTube subscribers of the artist's own channel, shown on their page and refreshed each sync.
  if (channelId) {
    ytLeft = Math.max(ytLeft, 2);
    const subs = await channelSubscribers(env, channelId).catch(() => 0);
    if (subs > 0) { patch.subscribers = subs; patch.subscribers_at = new Date().toISOString(); }
  }
  await db.update('app_artists', 'id=eq.' + Number(artist.id), patch, { returning: false });
  ytLeft = Math.max(ytLeft, 4); // a little for the shapes and sharp covers of the new videos
  await fillRatios(env, db, artist.id).catch(() => {});
  return fresh.length;
}

/** Checks every artist's channel for new videos. Used by the scheduled run. */
/**
 * Is this YouTube video a real Short? Only what YouTube itself serves as a Short counts: an upright
 * music video is still a frequency. /shorts/<id> answers 200 for a Short and redirects to /watch
 * for anything else; any other answer (a consent page, a block) means "don't know" and changes nothing.
 */
async function youtubeShort(id) {
  try {
    const res = await fetch('https://www.youtube.com/shorts/' + encodeURIComponent(id), { redirect: 'manual', headers: { 'accept-language': 'en-US,en', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' } });
    if (res.status === 200) return true;
    if (res.status >= 300 && res.status < 400 && /\/watch/.test(res.headers.get('location') || '')) return false;
  } catch { /* don't know */ }
  return null;
}

/** Saves what was found out about upright videos: real Shorts leave the app and are remembered. */
async function markShorts(db, results) {
  // In three requests whatever the number (the Worker may only make a limited number of requests).
  const known = results.filter((x) => x.short === true || x.short === false);
  const shorts = known.filter((x) => x.short);
  const kept = known.filter((x) => !x.short);
  for (let i = 0; i < shorts.length; i += 150) {
    const part = shorts.slice(i, i + 150);
    await db.update('app_tracks', 'id=in.(' + part.map((x) => Number(x.id)).join(',') + ')', { short_checked: true, published: 0 }, { returning: false });
    await db.upsert('app_skipped_videos', part.map((x) => ({ youtube_id: x.youtubeId, reason: 'short' })), { onConflict: 'youtube_id', returning: false });
  }
  for (let i = 0; i < kept.length; i += 150) {
    await db.update('app_tracks', 'id=in.(' + kept.slice(i, i + 150).map((x) => Number(x.id)).join(',') + ')', { short_checked: true }, { returning: false });
  }
  return { shorts: shorts.length, kept: kept.length };
}

// ---------- Spotify: the full list of an artist's releases (names, covers, dates). ----------
// Only facts about the music come from Spotify (its official Web API, app keys in Cloudflare
// secrets); the sound is found on YouTube and pulled like everything else, for artists who agreed.
let spotifyKey = { token: '', until: 0 };
async function spotifyToken(env) {
  if (spotifyKey.token && Date.now() < spotifyKey.until) return spotifyKey.token;
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) throw new Error('Spotify keys are not set in Cloudflare yet.');
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + btoa(env.SPOTIFY_CLIENT_ID + ':' + env.SPOTIFY_CLIENT_SECRET) },
    body: 'grant_type=client_credentials',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error('Spotify refused the keys (check SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET).');
  spotifyKey = { token: data.access_token, until: Date.now() + (Number(data.expires_in || 3600) - 120) * 1000 };
  return spotifyKey.token;
}
async function spotifyGet(env, pathOrUrl) {
  const res = await fetch(pathOrUrl.startsWith('http') ? pathOrUrl : 'https://api.spotify.com/v1' + pathOrUrl, { headers: { authorization: 'Bearer ' + (await spotifyToken(env)) } });
  if (res.status === 429) throw new Error('Spotify asked to slow down. Try again in a minute.');
  if (res.status === 403) {
    const why = (await res.json().catch(() => ({})))?.error?.message || '';
    throw new Error('Spotify refused (403)' + (why ? ': ' + why : '') + '. Its apps in Development Mode need the owner\'s account to have Spotify Premium.');
  }
  if (!res.ok) throw new Error('Spotify answered ' + res.status + '.');
  return res.json();
}
export const spotifyArtistId = (link) => (String(link || '').match(/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?artist\/([A-Za-z0-9]{22})/) || [])[1] || '';
/** An artist's page on Spotify, Apple Music or Deezer: { id, url } (Apple ids start "am:", Deezer "dz:"). */
export function musicLink(link) {
  const s = String(link || '');
  let m = s.match(/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?artist\/([A-Za-z0-9]{22})/);
  if (m) return { id: m[1], url: 'https://open.spotify.com/artist/' + m[1] };
  m = s.match(/music\.apple\.com\/(?:[a-z]{2}\/)?artist\/(?:[^/?#]+\/)?(\d{4,})/);
  if (m) return { id: 'am:' + m[1], url: 'https://music.apple.com/artist/' + m[1] };
  m = s.match(/deezer\.com\/(?:[a-z]{2}\/)?artist\/(\d+)/);
  if (m) return { id: 'dz:' + m[1], url: 'https://www.deezer.com/artist/' + m[1] };
  return null;
}
const foldTitle = (v) => String(v || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const skipKey = (artist, title) => (artist && foldTitle(title) ? 'song:' + Number(artist) + ':' + foldTitle(title) : '');
const jsonOf = async (u) => { const r = await fetch(u, { headers: { 'user-agent': 'LuKaWaves/1.0 (lukahere.com)' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
const dayOf = (v) => { const d = String(v || ''); return /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : /^\d{4}-\d{2}$/.test(d) ? d + '-01' : /^\d{4}$/.test(d) ? d + '-01-01' : null; };

/** Spotify's public card for a link (no keys, no Premium): the artist's name and picture. */
async function spotifyCard(id) {
  try { const r = await jsonOf('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/artist/' + id)); return { name: String(r.title || ''), picture: String(r.thumbnail_url || '') }; } catch { return null; }
}

// Each source gives songs as { id, album, title, duration_ms, cover, date, albumName }.
async function spotifySongs(env, sid, done) {
  const albums = [];
  let next = '/artists/' + sid + '/albums?include_groups=album,single&limit=50';
  for (let page = 0; next && page < 6; page++) { const data = await spotifyGet(env, next); albums.push(...(data.items || [])); next = data.next || ''; }
  const todo = albums.filter((a) => !done.has(a.id)).slice(0, 40);
  const songs = [];
  for (const one of todo) {
    const album = await spotifyGet(env, '/albums/' + one.id).catch(() => null);
    if (!album) continue;
    for (const tr of album.tracks?.items || []) {
      if (!(tr.artists || []).some((a) => a.id === sid)) continue;
      songs.push({ id: tr.id, album: album.id, title: tr.name, duration_ms: tr.duration_ms, cover: album.images?.[0]?.url || '', date: dayOf(album.release_date), albumName: album.name });
    }
  }
  return { songs, releases: albums.length, left: Math.max(0, albums.filter((a) => !done.has(a.id)).length - todo.length) };
}
/** The artist's popular songs as Spotify's own embed player lists them (public): used to be sure
 *  the artist found on Apple Music or Deezer under the same name is the same person. */
async function spotifyTopTitles(id) {
  try {
    const res = await fetch('https://open.spotify.com/embed/artist/' + id, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept-language': 'en' } });
    const html = await res.text();
    const block = html.match(/"trackList":\[(.*?)\]/s)?.[1] || '';
    return [...block.matchAll(/"title":"((?:[^"\\]|\\.)*)"/g)].map((m) => { try { return JSON.parse('"' + m[1] + '"'); } catch { return m[1]; } }).filter(Boolean).slice(0, 10);
  } catch { return []; }
}
/** Of several artists with the same name, the one whose songs match the Spotify artist's songs. */
function pickByTitles(candidates, titles) {
  if (!candidates.length) return null;
  const want = titles.map(foldTitle).filter(Boolean);
  if (!want.length) return candidates.length === 1 ? candidates[0] : null;
  let best = null, top = 0;
  for (const c of candidates) {
    const have = new Set(c.songs.map((x) => foldTitle(x.title)));
    const hits = want.filter((w) => have.has(w) || [...have].some((h) => h.includes(w) || w.includes(h))).length;
    if (hits > top) { top = hits; best = c; }
  }
  return best;
}
async function appleCandidates(name) {
  const want = foldTitle(name);
  const r = await jsonOf('https://itunes.apple.com/search?entity=musicArtist&country=sa&limit=15&term=' + encodeURIComponent(name)).catch(() => ({ results: [] }));
  return (r.results || []).filter((a) => foldTitle(a.artistName) === want).slice(0, 4).map((a) => a.artistId);
}
async function appleSongs(id) {
  const r = await jsonOf('https://itunes.apple.com/lookup?entity=song&limit=200&country=sa&id=' + id);
  const songs = (r.results || []).filter((x) => x.wrapperType === 'track' && String(x.artistId) === String(id)).map((x) => ({
    id: 'am:' + x.trackId, album: 'am:' + x.collectionId, title: x.trackName, duration_ms: x.trackTimeMillis,
    cover: String(x.artworkUrl100 || '').replace(/\/\d+x\d+bb\./, '/1000x1000bb.'), date: dayOf(x.releaseDate), albumName: x.collectionName,
  }));
  const albums = new Set(songs.map((x) => x.album));
  return { songs, releases: albums.size, left: 0 };
}
async function deezerCandidates(name) {
  const want = foldTitle(name);
  const r = await jsonOf('https://api.deezer.com/search/artist?limit=15&q=' + encodeURIComponent(name)).catch(() => ({ data: [] }));
  return (r.data || []).filter((a) => foldTitle(a.name) === want).sort((a, b) => (b.nb_fan || 0) - (a.nb_fan || 0)).slice(0, 4).map((a) => ({ id: a.id, picture: a.picture_xl || '' }));
}
async function deezerTop(id) {
  const r = await jsonOf('https://api.deezer.com/artist/' + id + '/top?limit=50').catch(() => ({ data: [] }));
  return (r.data || []).map((x) => ({ title: x.title }));
}
async function deezerSongs(id, done) {
  const list = await jsonOf('https://api.deezer.com/artist/' + id + '/albums?limit=200');
  const albums = (list.data || []).filter((a) => a.record_type !== 'compile');
  const todo = albums.filter((a) => !done.has('dz:' + a.id)).slice(0, 40);
  const songs = [];
  for (const one of todo) {
    const album = await jsonOf('https://api.deezer.com/album/' + one.id).catch(() => null);
    if (!album) continue;
    for (const tr of album.tracks?.data || []) {
      if (String(tr.artist?.id) !== String(id) && !(album.contributors || []).some((c) => String(c.id) === String(id))) continue;
      songs.push({ id: 'dz:' + tr.id, album: 'dz:' + album.id, title: tr.title, duration_ms: (Number(tr.duration) || 0) * 1000, cover: album.cover_xl || album.cover_big || '', date: dayOf(album.release_date), albumName: album.title });
    }
  }
  return { songs, releases: albums.length, left: Math.max(0, albums.filter((a) => !done.has('dz:' + a.id)).length - todo.length) };
}

/**
 * Reads the artist's releases and adds the songs not in the app yet. With a Spotify link, Spotify's
 * own API is used when it answers; otherwise (Spotify now needs Premium for new developer apps) the
 * artist's name is taken from Spotify's public card and the same artist is read from Apple Music,
 * then Deezer. Apple Music and Deezer links are read directly.
 */
export async function syncSpotify(env, db, artist) {
  const sid = artist.spotify_id || musicLink(artist.spotify_url)?.id || '';
  if (!sid) return { added: 0, linked: 0 };
  const done = new Set(((await db.select('app_tracks', 'select=spotify_album&artist_id=eq.' + Number(artist.id) + '&spotify_album=not.is.null&limit=5000').catch(() => [])) || []).map((r) => r.spotify_album));
  let got = null, source = '';
  if (sid.startsWith('am:')) { got = await appleSongs(sid.slice(3)); source = 'Apple Music'; }
  else if (sid.startsWith('dz:')) { got = await deezerSongs(sid.slice(3), done); source = 'Deezer'; }
  else {
    try { got = await spotifySongs(env, sid, done); source = 'Spotify'; }
    catch (problem) {
      const card = await spotifyCard(sid);
      const name = card?.name || String(artist.name || '').split('|')[0].trim();
      // The page's empty name and picture come from Spotify's public card.
      if (card?.name && (!artist.name || artist.name === '…')) {
        await db.update('app_artists', 'id=eq.' + Number(artist.id), { name: card.name.slice(0, 80), ...(!artist.avatar_url && card.picture ? { avatar_url: card.picture } : {}) }, { returning: false }).catch(() => {});
      }
      // Same name is not enough (many artists share one): the songs must match Spotify's too.
      const titles = await spotifyTopTitles(sid);
      const apple = [];
      for (const id of name ? await appleCandidates(name) : []) { const r = await appleSongs(id).catch(() => null); if (r?.songs?.length) apple.push(r); }
      const a = pickByTitles(apple, titles);
      if (a) { got = a; source = 'Apple Music'; }
      if (!got) {
        const dz = [];
        for (const c of name ? await deezerCandidates(name) : []) dz.push({ id: c.id, songs: await deezerTop(c.id) });
        const d = pickByTitles(dz, titles);
        if (d) { got = await deezerSongs(d.id, done).catch(() => null); source = 'Deezer'; }
      }
      if (!got) throw new Error('"' + (name || '?') + '" could not be found for sure on Apple Music or Deezer (Spotify itself needs Premium). Paste the artist\'s Apple Music or Deezer link instead.');
    }
  }
  // Songs already in the app: by their id, then by the same title (a release read from YouTube Music).
  const have = (await db.select('app_tracks', 'select=id,title,spotify_id&artist_id=eq.' + Number(artist.id) + '&limit=5000')) || [];
  const known = new Set(have.map((r) => r.spotify_id).filter(Boolean));
  const byTitle = new Map(have.filter((r) => !r.spotify_id).map((r) => [foldTitle(r.title), r]));
  const seen = new Set(have.filter((r) => r.spotify_id).map((r) => foldTitle(r.title)));
  // Deleted for good: never brought in again.
  const start = 'song:' + Number(artist.id) + ':';
  for (const r of (await db.select('app_skipped_videos', 'select=youtube_id&youtube_id=like.' + encodeURIComponent(start) + '*&limit=1000').catch(() => [])) || []) seen.add(String(r.youtube_id).slice(start.length));
  let added = 0, linked = 0;
  const fresh = [];
  for (const song of got.songs) {
    const key = foldTitle(song.title);
    if (!key || known.has(song.id) || seen.has(key)) continue;
    seen.add(key);
    const same = byTitle.get(key);
    if (same) {
      // The same song read from YouTube: it gets the real name, cover and date.
      await db.update('app_tracks', 'id=eq.' + Number(same.id), { spotify_id: song.id, spotify_album: song.album, duration_ms: Number(song.duration_ms) || null, ...(song.date ? { released_at: song.date } : {}), ...(song.cover ? { artwork_url: song.cover, artwork_ratio: 1 } : {}), from_release: 1 }, { returning: false }).catch(() => {});
      linked++;
      continue;
    }
    fresh.push({ artist_id: Number(artist.id), kind: 'frequency', title: String(song.title).slice(0, 200), description: String(song.albumName || '').slice(0, 200), artwork_url: song.cover, artwork_ratio: 1, from_release: 1, released_at: song.date, published: Number(artist.auto_publish ?? 1) ? 1 : 0, spotify_id: song.id, spotify_album: song.album, duration_ms: Number(song.duration_ms) || null, youtube_id: null, cover_checked: true, short_checked: true });
  }
  for (let i = 0; i < fresh.length; i += 200) {
    await db.insert('app_tracks', fresh.slice(i, i + 200), { returning: false }).then(() => { added += Math.min(200, fresh.length - i); }).catch((e) => console.error('Release insert failed', e?.message));
  }
  await db.update('app_artists', 'id=eq.' + Number(artist.id), { spotify_id: sid, spotify_synced_at: new Date().toISOString() }, { returning: false }).catch(() => {});
  return { added, linked, releases: got.releases, left: got.left, source };
}

/** Scheduled: a couple of artists' Spotify pages per run (the oldest read first). */
export async function spotifyRound(env) {
  const db = createSupabase(env);
  const rows = (await db.select('app_artists', 'select=*&spotify_id=neq.&removed=not.is.true&order=spotify_synced_at.asc.nullsfirst&limit=2').catch(() => [])) || [];
  let added = 0;
  for (const artist of rows) added += (await syncSpotify(env, db, artist).catch((e) => { console.error('Spotify sync failed', artist.name, e?.message); return { added: 0 }; })).added;
  if (added) await kickWorkflow(env, 'spotify-match.yml');
}

export async function syncAllArtists(env) {
  try {
    const db = createSupabase(env);
    // A few artists per run, the ones checked longest ago first, so every run stays within the Worker's limits.
    const artists = await db.select('app_artists', 'select=*&removed=not.is.true&or=(channel_url.neq.,topic_url.neq.)&order=synced_at.asc.nullsfirst&limit=2');
    for (const artist of artists || []) await syncArtist(env, artist, 18).catch((error) => console.error('Channel sync failed for', artist.name, error?.message));
    // Subscriber counts on artists' pages: a few more each run, the oldest first (one call each).
    const stale = await db.select('app_artists', 'select=id,channel_id&channel_id=neq.&removed=not.is.true&order=subscribers_at.asc.nullsfirst&limit=6');
    for (const artist of stale || []) {
      ytLeft = Math.max(ytLeft, 2);
      const subs = await channelSubscribers(env, artist.channel_id).catch(() => 0);
      await db.update('app_artists', 'id=eq.' + Number(artist.id), subs > 0 ? { subscribers: subs, subscribers_at: new Date().toISOString() } : { subscribers_at: new Date().toISOString() }, { returning: false }).catch(() => {});
    }
    // Upright videos not checked yet: only real Shorts leave the app (a few each run).
    const upright = await db.select('app_tracks', 'select=id,youtube_id&youtube_id=neq.&artwork_ratio=lt.0.9&short_checked=eq.false&order=id.desc&limit=10').catch(() => []);
    const results = [];
    for (const track of upright || []) results.push({ id: track.id, youtubeId: track.youtube_id, short: await youtubeShort(track.youtube_id) });
    await markShorts(db, results);
  } catch (error) {
    console.error('Channel sync failed:', error && error.stack ? error.stack : error);
  }
}

async function sendAlert(env, { title, body: message, data }) {
  const db = createSupabase(env);
  // Every alert also goes in the list the app reads, so it shows on phones without a push service.
  // One alert per song (a second announcement of the same song is ignored).
  const itemId = Number(data?.itemId) || null;
  try {
    const already = itemId ? (await db.select('app_alerts', 'select=id&item_id=eq.' + itemId + '&limit=1'))?.length : 0;
    if (already) return 0;
    await db.insert('app_alerts', { title: String(title || 'LuKaWaves').slice(0, 60), body: String(message).slice(0, 180), item_id: itemId }, { returning: false });
  } catch (error) { console.error('Saving alert failed:', error); }
  const rows = await db.select('app_push_tokens', 'select=token');
  const tokens = (rows || []).map((row) => row.token);
  for (let i = 0; i < tokens.length; i += 100) {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(tokens.slice(i, i + 100).map((to) => ({ to, title, body: message, sound: 'default', data }))),
    });
  }
  return tokens.length;
}

/** Tells every app install that a new song is out. Never throws. */
export async function announceRelease(env, item) {
  try {
    // Songs of the app open in the app; the website's own songs only announce themselves.
    const who = item.artist ? ' — ' + String(item.artist).slice(0, 40) : '';
    await sendAlert(env, { title: 'LuKaWaves', body: 'نزل جديد: ' + String(item.title || '').slice(0, 80) + who, data: item.app ? { itemId: item.id } : {} });
  } catch (error) {
    console.error('Release announcement failed:', error && error.stack ? error.stack : error);
  }
}
