// The app's own server: app.lukahere.com (part of the LuKa project, separate from the website).
// The app never holds database keys.
import { heardStatus } from './closed';
import { inWords, noNet } from './serverWords';
import { withKey } from './songKey';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from './storage';
import { database, quietly, sqliteReady } from './db';
import { timeRequest } from './metrics';
import { forgetWaves, keepWaves } from './wavesDb';
import { forgetLines } from './messagesDb';
import * as SecureStore from './secure';

const extra = (Constants.expoConfig?.extra as any) || {};
const configured: string = extra.apiBase || 'https://app.lukahere.com';
// Used only if the app's address can't be reached (so the app never stops working).
const FALLBACK = 'https://lukahere.com';
// Song files and pictures come straight from storage, not through any website.
const MEDIA_BASE: string = extra.mediaBase || 'https://zqahlelnmxknwunixknl.supabase.co/storage/v1/object/public/luka-media/';
const preview = Platform.OS === 'web' && typeof window !== 'undefined' && /lukahere\.com$/.test(window.location.hostname);
/** Where links people keep point (a QR code, printed or saved): always the app's own address. */
export const LINK_BASE = configured;
// In the Studio preview the app runs on the website itself, so it asks the same address.
export let API_BASE: string = preview ? window.location.origin : configured;

// Checked once at launch: the app's own address answers, or the fallback is used.
const reachable = preview || configured === FALLBACK ? Promise.resolve() : (async () => {
  try {
    const answer = await Promise.race([
      fetch(configured + '/api/app/ping', { headers: { accept: 'application/json' } }),
      new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), 3500)),
    ]);
    if (!(answer as Response).ok) throw new Error('down');
  } catch {
    API_BASE = FALLBACK;
  }
})();
/** Resolves once the app knows which address to use. */
export const apiReady = () => reachable;

export class ApiError extends Error {
  status: number;
  /** As the server said it (the message is in the app's language). */ said: string;
  constructor(message: string, status: number) { super(inWords(message)); this.said = message; this.status = status; }
}

// This phone's own random id, kept in the Keychain (it stays after reinstalling). The server keeps
// only its hash, to list the accounts used here on "Who's listening?".
let device: Promise<string> | null = null;
export function deviceId(): Promise<string> {
  device ||= (async () => {
    const saved = await SecureStore.getItemAsync('luka.device').catch(() => null);
    if (saved) return saved;
    const bytes = new Uint8Array(24);
    const c = (globalThis as any).crypto;
    if (c?.getRandomValues) c.getRandomValues(bytes); else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    await SecureStore.setItemAsync('luka.device', id).catch(() => {});
    return id;
  })();
  return device;
}

// What each GET last answered (per account), so a page opened again shows at once while it
// refreshes behind. Two screens asking the same thing at the same moment share one request.
const answers = new Map<string, unknown>();
const flying = new Map<string, Promise<unknown>>();
// The mark each answer came with: told to the server when asking again, so what hasn't changed isn't sent again.
const marks = new Map<string, string>();
const have = (path: string, token?: string | null) => { const key = keyOf(path, token); return (answers.has(key) && marks.get(key)) || '0'; };
type Got = { data: any; mark?: string; same?: boolean };
const keyOf = (path: string, token?: string | null) => (token ? token.slice(-12) : '-') + ' ' + path;
/** The last answer for this GET, or undefined (nothing is fetched). With the phone's database it
 *  also finds answers from earlier launches, read on the spot, so any screen opened before opens at once. */
export function peek<T = any>(path: string, token?: string | null): T | undefined {
  path = withKey(path);
  const key = keyOf(path, token);
  if (answers.has(key)) return answers.get(key) as T;
  if (!sqliteReady || !KEEP.test(path)) return undefined;
  const d = database();
  try {
    const row = d?.getFirstSync<{ data: string }>('SELECT data FROM answers WHERE key = ?', key);
    if (!row) return undefined;
    const data = JSON.parse(row.data);
    answers.set(key, data);
    return data as T;
  } catch { return undefined; }
}

// Kept on the phone too, so after a restart screens show at once (then refresh). With the phone's
// database: every screen's answer, one row each (the 600 most recent), written in batches. Without it:
// profiles, messages, settings and Waves, the 80 latest, in one stored list.
const KEEP = sqliteReady
  ? /^\/api\/app\/(?!alerts|catalog|batch|ping|version|username|device|errors|code|panel|w\/(export|upload|comment-upload|search|feed|badge)|support\/upload)/
  : /^\/api\/app\/(w\/(profile|settings|activity|sounds|feed|manage|close-friends)|s\/(inbox|messages)|me\b|people\/)/;
const STORE = 'luka.answers.v1';
let order: string[] = [];
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const pendingRows = new Map<string, string>();
let rowTimer: ReturnType<typeof setTimeout> | null = null;
let writes = 0;
const writeRows = () => {
  rowTimer = null;
  const rows = [...pendingRows]; pendingRows.clear();
  quietly((d) => d.withTransactionSync(() => {
    const now = Date.now();
    for (const [k, v] of rows) d.runSync('INSERT OR REPLACE INTO answers (key, data, at) VALUES (?, ?, ?)', k, v, now);
    // Now and then, only the 600 most recent are kept.
    if ((writes += rows.length) > 100) { writes = 0; d.runSync('DELETE FROM answers WHERE key NOT IN (SELECT key FROM answers ORDER BY at DESC LIMIT 600)'); }
  }));
};
// The waves inside an answer go in their own table too (see wavesDb), whichever page they came with.
const takeWaves = (path: string, data: any, token?: string | null) => {
  if (!sqliteReady || !path.startsWith('/api/app/w/') || !data || /\/w\/(manage|scheduled)/.test(path)) return;
  for (const list of [data.waves, data.privateWaves, data.reposts, data.saved, data.liked]) if (Array.isArray(list)) keepWaves(token, list);
  if (data.wave) keepWaves(token, [data.wave]);
};
/** What a page shows after something changed on the phone (a comment written, one deleted), so opening it
 *  again starts from there and not from the server's older answer. */
export function keepAnswer(path: string, token: string | null | undefined, data: unknown) {
  const key = keyOf(path, token);
  answers.set(key, data); marks.delete(key);
  remember(key, path, data);
}
const remember = (key: string, path: string, data: unknown) => {
  if (!KEEP.test(path) || /\/open\/\d+$/.test(path)) return; // (what can be looked at once isn't written down)
  if (sqliteReady && database()) {
    try { pendingRows.set(key, JSON.stringify(data)); } catch { return; }
    if (!rowTimer) rowTimer = setTimeout(writeRows, 800);
    return;
  }
  order = [key, ...order.filter((k) => k !== key)].slice(0, 80);
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const out: Record<string, unknown> = {};
    for (const k of order) if (answers.has(k)) out[k] = answers.get(k);
    AsyncStorage.setItem(STORE, JSON.stringify({ order, out })).catch(() => {});
  }, 1500);
};
/** Reads the kept answers back at launch (before the first screen asks). With the phone's database
 *  they're read when a screen asks instead; the old stored list is moved into it once. */
export const answersReady: Promise<void> = AsyncStorage.getItem(STORE).then((raw) => {
  if (!raw) return;
  const saved = JSON.parse(raw) as { order: string[]; out: Record<string, unknown> };
  if (sqliteReady && database()) {
    for (const k of saved.order || []) if (saved.out?.[k] !== undefined) { try { pendingRows.set(k, JSON.stringify(saved.out[k])); } catch { /* skip */ } }
    writeRows();
    AsyncStorage.removeItem(STORE).catch(() => {});
    return;
  }
  for (const k of saved.order || []) if (!answers.has(k) && saved.out?.[k] !== undefined) answers.set(k, saved.out[k]);
  order = (saved.order || []).slice(0, 80);
}).catch(() => {});

const send = async <T>(base: string, path: string, method: string, body: unknown, token?: string | null): Promise<T> => (await sendAll(base, path, method, body, token)).data as T;
async function sendAll(base: string, path: string, method: string, body: unknown, token?: string | null, mark?: string): Promise<Got> {
  const began = Date.now();
  let response: Response;
  try {
    response = await sendRaw(base, path, method, body, token, mark);
  } catch (problem) { timeRequest(method, path, Date.now() - began, true); throw noNet(problem); }
  timeRequest(method, path, Date.now() - began, response.status >= 500); heardStatus(response.status);
  let data: any = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) throw new ApiError(data?.error || `Request failed (${response.status})`, response.status);
  return { data, mark: response.headers?.get?.('x-mark') || undefined, same: Boolean(mark && response.headers?.get?.('x-same')) };
}
async function sendRaw(base: string, path: string, method: string, body: unknown, token?: string | null, mark?: string): Promise<Response> {
  return fetch(base + path, {
    method,
    headers: {
      accept: 'application/json',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      'x-luka-device': await deviceId().catch(() => ''),
      ...(mark ? { 'x-have': mark } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

// ---- The outbox: things done with no connection wait on the phone and go up when it's back ----
// Likes, saves, follows, reposts, views, shares, plays, downloads and messages. Done in order; something the
// server turns down (4xx) is dropped; after 20 failed tries it's dropped too.
const QUEUE_ABLE = /^\/api\/app\/(w\/waves\/\d+\/(like|save|repost|not-interested|view|share|vote)|w\/comments\/\d+\/(like|dislike)|people\/\d+\/follow|likes\/\d+|follows\/\d+|tracks\/\d+\/reaction|w\/less|w\/searched|w\/tags\/[^/]+\/follow|x\/(later|hidden)\/\d+|s\/downloads|s\/messages\/\d+|w\/stories\/\d+\/(view|like|vote)|plays)$/;
type Waiting = { id?: number; method: string; path: string; body?: string | null; token?: string | null; tries: number };
const OUTBOX = 'luka.outbox';
async function readOutbox(): Promise<Waiting[]> {
  const d = sqliteReady ? database() : null;
  if (d) { try { return d.getAllSync<Waiting>('SELECT id, method, path, body, token, tries FROM outbox ORDER BY id LIMIT 200'); } catch { return []; } }
  try { return JSON.parse((await AsyncStorage.getItem(OUTBOX)) || '[]'); } catch { return []; }
}
/** Things this account sent to this address, still waiting on the phone to go up (e.g. messages written with no
 *  connection), oldest first: shown on screen as on their way, even after the app was closed. */
export function waitingFor(path: string, token: string | null): { id: number; body: any; at: number }[] {
  const d = sqliteReady ? database() : null;
  if (!d || !token) return [];
  try {
    return d.getAllSync<{ id: number; body: string | null; at: number }>("SELECT id, body, at FROM outbox WHERE path = ? AND token = ? AND method = 'POST' ORDER BY id LIMIT 50", path, token)
      .map((r) => { let body: any = null; try { body = r.body ? JSON.parse(r.body) : null; } catch { body = null; } return { id: Number(r.id), body, at: Number(r.at) }; });
  } catch { return []; }
}
async function addToOutbox(w: Waiting) {
  if (quietly((d) => d.runSync('INSERT INTO outbox (method, path, body, token, at, tries) VALUES (?, ?, ?, ?, ?, 0)', w.method, w.path, w.body ?? null, w.token ?? null, Date.now()))) return;
  const list = await readOutbox();
  await AsyncStorage.setItem(OUTBOX, JSON.stringify([...list, { ...w, id: Date.now() + Math.random() }].slice(-200))).catch(() => {});
}
async function dropFromOutbox(ids: number[], bump: number[] = []) {
  if (quietly((d) => d.withTransactionSync(() => {
    for (const id of ids) d.runSync('DELETE FROM outbox WHERE id = ?', id);
    for (const id of bump) d.runSync('UPDATE outbox SET tries = tries + 1 WHERE id = ?', id);
  }))) return;
  const list = (await readOutbox()).filter((w) => !ids.includes(w.id as number)).map((w) => (bump.includes(w.id as number) ? { ...w, tries: w.tries + 1 } : w));
  await AsyncStorage.setItem(OUTBOX, JSON.stringify(list)).catch(() => {});
}
// ---- Asked together ----
// Everything asked for in the same moment (opening the app, a profile, a tab) goes up as one request and
// comes back as one answer, instead of one trip each. Slow or big ones go on their own, so they never
// hold the rest up. If the batch can't be had, each is asked for by itself as before.
const TOGETHER = /^\/api\/app\/(w\/(?!upload|comment-upload|export|feed)|s\/(?!upload)|x\/|people(\/|$)|follows$|likes$|playlists$|alerts(\?|$)|me$|jam\/mine|posts\/|charts\/|device\/accounts$)/;
type Asked = { path: string; ok: (data: Got) => void; no: (problem: any) => void };
const waitingRoom = new Map<string, Asked[]>();
let batchOff = 0; // not before this time (the server has none, or it failed)
function together(path: string, token?: string | null): Promise<Got> {
  return new Promise<Got>((ok, no) => {
    const who = token || '';
    const room = waitingRoom.get(who);
    if (room && room.length < 24) { room.push({ path, ok, no }); return; }
    const mine: Asked[] = [{ path, ok, no }];
    waitingRoom.set(who, mine);
    setTimeout(async () => {
      if (waitingRoom.get(who) === mine) waitingRoom.delete(who);
      const alone = () => mine.forEach((a) => { sendAll(API_BASE, a.path, 'GET', undefined, token, have(a.path, token)).then(a.ok, a.no); });
      if (mine.length === 1) { alone(); return; }
      let answers: { status: number; data: any; mark?: string; same?: boolean }[] | undefined;
      try { answers = (await send<any>(API_BASE, '/api/app/batch', 'POST', { paths: mine.map((a) => a.path), have: mine.map((a) => have(a.path, token)) }, token))?.answers; } catch { answers = undefined; }
      if (!Array.isArray(answers) || answers.length !== mine.length) { batchOff = Date.now() + 60000; alone(); return; }
      mine.forEach((a, i) => {
        const r = answers![i];
        if (r.status >= 200 && r.status < 300) a.ok({ data: r.data, mark: r.mark, same: r.same });
        else a.no(new ApiError(r.data?.error || `Request failed (${r.status})`, r.status));
      });
    }, 6);
  });
}

let flushing: Promise<void> | null = null;
/** Sends what waited. Runs at launch, when the app comes back, every half minute, and after a request goes through.
 *  Asked again while it's at it: the same one, so waiting for it is waiting for what waited to be there. */
export const flushOutbox = () => (flushing ||= sendWaiting().finally(() => { flushing = null; }));
async function sendWaiting() {
  const list = await readOutbox();
  const done: number[] = []; const failed: number[] = [];
  for (const w of list) {
    try {
      await send(API_BASE, w.path, w.method, w.body ? JSON.parse(w.body) : undefined, w.token);
      done.push(w.id as number);
    } catch (problem) {
      // (Too many at once isn't a no: it waits its turn.)
      if (problem instanceof ApiError && problem.status < 500 && problem.status !== 429) { done.push(w.id as number); continue; }
      if (w.tries >= 20) { done.push(w.id as number); continue; }
      failed.push(w.id as number);
      break; // still offline, or too quick: the rest wait, in order
    }
  }
  if (done.length || failed.length) await dropFromOutbox(done, failed);
}
if (Platform.OS !== 'web') {
  setTimeout(() => { flushOutbox(); }, 4000);
  setInterval(() => { flushOutbox(); }, 30000);
  try { require('react-native').AppState.addEventListener('change', (s: string) => { if (s === 'active') flushOutbox(); }); } catch { /* fine */ }
}

// Told each time something you did went through (see fresh.ts).
const makers = new Set<(path: string) => void>();
export const onMade = (f: (path: string) => void) => { makers.add(f); return () => { makers.delete(f); }; };
const QUIETLY = /\/(here|typing|view|views|seen|watched|plays|metrics|errors|batch|searched|repost-offer|read|less|alerts|rest|listen|steps|not-interested|upload|comment-upload|tracks\/\d+\/play)(\/|$)/;
let madeAt = 0; let going = 0;
/** Something you did is still on its way: what's read now may not have it yet. */
export const making = () => going > 0;
/** When you last changed something: numbers that were on their way before it don't count. */
export const lastMade = () => madeAt;
const made = (path: string) => { if (QUIETLY.test(path)) return; madeAt = Date.now(); makers.forEach((f) => f(path)); };

export async function api<T = any>(path: string, { method = 'GET', body, token, keep = true }: { method?: string; body?: unknown; token?: string | null; /** With no connection the phone keeps it and sends it later (what can be kept); false: it fails, and whoever asked tries again. */ keep?: boolean } = {}): Promise<T> {
  path = withKey(path);
  const key = keyOf(path, token);
  if (method === 'GET' && flying.has(key)) return flying.get(key) as Promise<T>;
  const get = method === 'GET' && path !== '/api/app/version' && !path.startsWith('/api/app/catalog');
  const run: Promise<Got> = (async () => {
    // No waiting for the launch check: ask the app's address straight away, and only if it can't be
    // reached at all, wait for the check and ask the fallback.
    try {
      if (method === 'GET' && TOGETHER.test(path) && Date.now() > batchOff) return await together(path, token);
      return await sendAll(API_BASE, path, method, body, token, get ? have(path, token) : undefined);
    } catch (problem) {
      if (problem instanceof ApiError || preview) throw problem;
      await reachable;
      if (API_BASE === configured) throw problem;
      return sendAll(API_BASE, path, method, body, token, get ? have(path, token) : undefined);
    }
  })();
  if (method !== 'GET') {
    if (!QUIETLY.test(path)) { madeAt = Date.now(); going++; const end = () => { going = Math.max(0, going - 1); made(path); }; run.then(end, end); }
    // No connection: things that can wait go in the outbox and count as done on the screen.
    if (keep && Platform.OS !== 'web' && QUEUE_ABLE.test(path)) {
      return run.then((r) => { flushOutbox(); return r.data as T; }).catch(async (problem) => {
        if (problem instanceof ApiError) throw problem;
        await addToOutbox({ method, path, body: body !== undefined ? JSON.stringify(body) : null, token, tries: 0 });
        return { ok: true, queued: true } as unknown as T;
      });
    }
    return run.then((r) => r.data as T);
  }
  const whole = (async () => {
    const r = await run;
    if (r.same) {
      if (answers.has(key)) return answers.get(key) as T;
      // Gone from here meanwhile: the whole of it.
      return (await sendAll(API_BASE, path, method, body, token)).data as T;
    }
    const data = r.data as T;
    answers.set(key, data);
    if (r.mark) marks.set(key, r.mark); else marks.delete(key);
    if (marks.size > 800) marks.delete(marks.keys().next().value as string);
    remember(key, path, data);
    takeWaves(path, data, token);
    return data;
  })();
  flying.set(key, whole);
  try { return await whole; } finally {
    flying.delete(key);
  }
}

/** An account removed from this phone (deleted, or forgotten on "Who's listening?"): what the
 *  server answered for it goes too. */
export function forgetAnswers(token?: string | null) {
  if (!token) return;
  const prefix = keyOf('', token);
  for (const k of [...answers.keys()]) if (k.startsWith(prefix)) { answers.delete(k); marks.delete(k); }
  for (const k of [...pendingRows.keys()]) if (k.startsWith(prefix)) pendingRows.delete(k);
  quietly((d) => d.runSync('DELETE FROM answers WHERE substr(key, 1, ?) = ?', prefix.length, prefix));
  quietly((d) => d.runSync('DELETE FROM outbox WHERE token = ?', token));
  forgetWaves(token);
  forgetLines(token);
}

/** Start fetching a page's data as a finger touches its link, so it is ready when it opens. */
export function warm(path: string, token?: string | null) { if (!peek(path, token)) api(path, { token }).catch(() => {}); }
// Pages likely to be opened next (the comments and maker of the wave on screen): asked for ahead even when
// the phone has an older copy, at most once every few minutes each.
const warmedAt = new Map<string, number>();
export function warmNow(path: string, token?: string | null, every = 180000) {
  const key = keyOf(path, token);
  if (Date.now() - (warmedAt.get(key) || 0) < every) return;
  warmedAt.set(key, Date.now());
  if (warmedAt.size > 400) warmedAt.delete(warmedAt.keys().next().value as string);
  api(path, { token }).catch(() => { warmedAt.delete(key); });
}

/** Links saved on the server can be site-relative (/media/...). */
export function absolute(url?: string | null) {
  if (!url) return '';
  // Songs come through LuKa's own address: Cloudflare keeps each one at the edge near the listener
  // (the storage server itself is in Sydney, far from the Gulf), so a song starts at once.
  if (url.startsWith('/media/audio/') && !preview) return API_BASE + url;
  // (One that isn't for everyone has its mark: only LuKa's own address opens it.)
  if (/^\/media\/.*\?k=/.test(url)) return API_BASE + url;
  if (url.startsWith('/media/') && !preview) return MEDIA_BASE + url.slice('/media/'.length);
  try { return new URL(url, API_BASE).href; } catch { return ''; }
}
