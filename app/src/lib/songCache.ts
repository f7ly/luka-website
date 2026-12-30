// Songs kept on the phone, so they start at once (no network at all): the ones played, the next
// in the queue, and the ones most likely to be tapped. About 200 songs at most; the ones not played
// for the longest go first. Nothing is kept with Data Saver on.
import { wholeFile } from './onPhone';
import AsyncStorage from './storage';

// The file module is part of Expo; if this build somehow lacks it, everything streams as before.
let FS: any = null;
try { FS = require('expo-file-system/legacy'); } catch { FS = null; }

const DIR: string = FS?.cacheDirectory ? FS.cacheDirectory + 'songs/' : '';
const LIMIT = 200;
const USED_KEY = 'luka.songCache.used';
const local = new Map<string, string>(); // song address -> file on the phone
let used: Record<string, number> = {};
const busy = new Set<string>();
const waiting: string[] = [];
let running = 0;
let saver = false;

const nameOf = (url: string) => (url.split('?')[0].split('/').pop() || '').replace(/[^\w.-]/g, '_');

export const songCacheReady: Promise<void> = (async () => {
  if (!DIR) return;
  try {
    const info = await FS.getInfoAsync(DIR);
    if (!info.exists) await FS.makeDirectoryAsync(DIR, { intermediates: true });
    used = JSON.parse((await AsyncStorage.getItem(USED_KEY)) || '{}');
    for (const file of await FS.readDirectoryAsync(DIR)) {
      if (file.endsWith('.part')) FS.deleteAsync(DIR + file, { idempotent: true }).catch(() => {});
      else local.set(file, DIR + file);
    }
  } catch { /* no cache this time */ }
})();

/** Data Saver on: nothing more is kept. */
export function setSongCacheSaver(on: boolean) { saver = on; }
export const songSaverOn = () => saver;

/** The phone's own copy of a song, if there is one (instant start). */
export function localSong(url: string): string | null {
  if (!DIR || !url) return null;
  const name = nameOf(url);
  const saved = downloaded.get(name);
  if (saved) { if (wholeFile(saved, 0, MIN_SIZE)) return saved; downloaded.delete(name); Promise.resolve().then(changed); }
  const file = local.get(name);
  // The phone clears these when it needs the room.
  if (file && !wholeFile(file)) { local.delete(name); FS.deleteAsync(file, { idempotent: true }).catch(() => {}); return null; }
  if (file) { used[name] = Date.now(); saveUsed(); }
  return file || null;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function saveUsed() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; AsyncStorage.setItem(USED_KEY, JSON.stringify(used)).catch(() => {}); }, 2000);
}

/** Keep a song on the phone (downloaded quietly, two at a time). */
export function keepSong(url: string) {
  if (!DIR || !url || saver || !/^https?:/.test(url)) return;
  const name = nameOf(url);
  if (!name || local.has(name) || busy.has(name)) return;
  busy.add(name);
  waiting.push(url);
  pump();
}

function pump() {
  while (running < 2 && waiting.length) {
    const url = waiting.shift()!;
    const name = nameOf(url);
    running++;
    (async () => {
      try {
        // Downloaded to a temporary name and moved when complete, so a half file is never played.
        const part = DIR + name + '.part';
        const res = await FS.downloadAsync(url, part);
        if (res?.status === 200 || res?.status === 206) {
          await FS.moveAsync({ from: part, to: DIR + name });
          local.set(name, DIR + name);
          used[name] = Date.now();
          saveUsed();
          await trim();
        } else {
          await FS.deleteAsync(part, { idempotent: true });
        }
      } catch { /* try again another time */ }
      busy.delete(name);
      running--;
      pump();
    })();
  }
}

async function trim() {
  if (local.size <= LIMIT) return;
  const oldest = [...local.keys()].sort((a, b) => (used[a] || 0) - (used[b] || 0)).slice(0, local.size - LIMIT);
  for (const name of oldest) {
    local.delete(name);
    delete used[name];
    await FS.deleteAsync(DIR + name, { idempotent: true }).catch(() => {});
  }
  saveUsed();
}

// ---------- Downloads: songs the listener chose to keep (never cleared by the phone or the limit) ----------
const SAVED_DIR: string = FS?.documentDirectory ? FS.documentDirectory + 'downloads/' : '';
const downloaded = new Map<string, string>();
const downloadListeners = new Set<() => void>();
let downloadVersion = 0;
const changed = () => { downloadVersion++; downloadListeners.forEach((l) => l()); };
const isWeb = (u: string) => /^https?:/.test(u || '');
const drop = (file: string) => FS.deleteAsync(file, { idempotent: true }).catch(() => {});

export const downloadsReady: Promise<void> = (async () => {
  if (!SAVED_DIR) return;
  try {
    const info = await FS.getInfoAsync(SAVED_DIR);
    if (!info.exists) await FS.makeDirectoryAsync(SAVED_DIR, { intermediates: true });
    for (const file of await FS.readDirectoryAsync(SAVED_DIR)) {
      // A half file left by a download that was stopped: removed, it starts over when asked again.
      if (file.endsWith('.part')) drop(SAVED_DIR + file);
      else downloaded.set(file, SAVED_DIR + file);
    }
    changed();
  } catch { /* no downloads this time */ }
})();

// Downloads belong to the account, not the phone: `owned` is the signed-in account's list (null when
// signed out: then the phone's files show as before). Files are shared on the phone, so switching
// accounts never downloads a song twice.
let owned: Set<string> | null = null;
let hooks: { add?: (urls: string[]) => void; remove?: (urls: string[]) => void } = {};
/** The account's list (file names), from the sync; null = no account. */
export function setOwnedDownloads(names: string[] | null) { owned = names ? new Set(names) : null; changed(); }
/** Called with what the listener adds or removes, so the account's list on the server follows. */
export function onDownloadChange(next: typeof hooks) { hooks = next; }
/** The signed-in account's downloads (file names). */
export const ownedNames = () => (owned ? [...owned] : []);
export const hasFile = (url: string) => Boolean(url && downloaded.has(nameOf(url)));
/** The phone has this song (downloaded or in the quick cache): it plays with no network. */
export const onPhone = (url: string) => Boolean(url && (downloaded.has(nameOf(url)) || local.has(nameOf(url))));

export const downloadsSupported = Boolean(SAVED_DIR);
export const isDownloaded = (url: string) => Boolean(url && downloaded.has(nameOf(url)) && (!owned || owned.has(nameOf(url))));
export const subscribeDownloads = (l: () => void) => { downloadListeners.add(l); return () => { downloadListeners.delete(l); }; };
export const downloadsVersion = () => downloadVersion;

// The queue: two songs at a time, each saved under a temporary name and moved when complete and
// checked, so a half or broken file is never played. Asking twice for the same song waits for the one
// download. Stops when the phone is nearly full.
const MIN_FREE = 300 * 1024 * 1024;
const MIN_SIZE = 16 * 1024;
type Job = { url: string; name: string };
const queue: Job[] = [];
const pending = new Map<string, Promise<boolean>>();
const settle = new Map<string, (ok: boolean) => void>();
const progress = new Map<string, number>();
const tasks = new Map<string, any>();
const dropped = new Set<string>();
let active = 0;
let problem: '' | 'space' = '';

/** Why the last downloads stopped, if they did ('space': the phone is nearly full). */
export const downloadProblem = () => problem;

/** A song's download, for its row: 'done', 'wait' (in line), a number 0–9 (saving, tenths) or ''. */
export function downloadMark(url: string): string {
  if (!url) return '';
  const name = nameOf(url);
  if (downloaded.has(name) && (!owned || owned.has(name))) return 'done';
  if (!pending.has(name)) return '';
  const part = progress.get(name);
  return part === undefined ? 'wait' : String(Math.min(9, Math.floor(part * 10)));
}

function finish(name: string, ok: boolean) {
  pending.delete(name);
  progress.delete(name);
  tasks.delete(name);
  settle.get(name)?.(ok);
  settle.delete(name);
  changed();
}

function enqueue(url: string): Promise<boolean> {
  const name = nameOf(url);
  const had = pending.get(name);
  if (had) return had;
  dropped.delete(name);
  const waiting = new Promise<boolean>((resolve) => settle.set(name, resolve));
  pending.set(name, waiting);
  queue.push({ url, name });
  pumpSaved();
  return waiting;
}

function pumpSaved() {
  while (active < 2 && queue.length) {
    const job = queue.shift()!;
    active++;
    saveOne(job).then((ok) => { active--; finish(job.name, ok); pumpSaved(); });
  }
}

async function saveOne({ url, name }: Job): Promise<boolean> {
  if (downloaded.has(name)) return true;
  if (dropped.has(name) || problem === 'space') return false;
  const part = SAVED_DIR + name + '.part';
  try {
    const free = await (FS.getFreeDiskStorageAsync?.() ?? Promise.resolve(Infinity)).catch(() => Infinity);
    if (typeof free === 'number' && free < MIN_FREE) { problem = 'space'; return false; }
    const quick = local.get(name);
    if (quick) await FS.copyAsync({ from: quick, to: part });
    else {
      let last = 0;
      const task = FS.createDownloadResumable(url, part, {}, (p: { totalBytesWritten: number; totalBytesExpectedToWrite: number }) => {
        const total = p.totalBytesExpectedToWrite;
        const now = Date.now();
        if (!total || total <= 0 || now - last < 300) return;
        last = now;
        const before = progress.get(name);
        const next = p.totalBytesWritten / total;
        progress.set(name, next);
        if (before === undefined || Math.floor(before * 10) !== Math.floor(next * 10)) changed();
      });
      tasks.set(name, task);
      progress.set(name, 0);
      changed();
      const res = await task.downloadAsync();
      if (!res || !(res.status === 200 || res.status === 206)) { await drop(part); return false; }
    }
    const info = await FS.getInfoAsync(part, { size: true });
    if (!info?.exists || (info.size ?? 0) < MIN_SIZE || dropped.has(name)) { await drop(part); return false; }
    await FS.moveAsync({ from: part, to: SAVED_DIR + name });
    downloaded.set(name, SAVED_DIR + name);
    return true;
  } catch {
    await drop(part);
    return false;
  }
}

/** Downloads songs for listening with no network (even with Data Saver). Resolves with how many are on the phone. */
export async function downloadSongs(urls: string[], onProgress?: (done: number, total: number) => void, quiet = false) {
  if (!SAVED_DIR) return 0;
  await downloadsReady;
  const wanted = urls.filter(isWeb);
  if (owned) wanted.forEach((u) => owned!.add(nameOf(u)));
  if (!quiet && wanted.length) hooks.add?.(wanted);
  problem = '';
  const seen = new Set<string>();
  const todo = wanted.filter((u) => { const name = nameOf(u); if (seen.has(name) || downloaded.has(name)) return false; seen.add(name); return true; });
  changed();
  let done = 0;
  const results = await Promise.all(todo.map((url) => enqueue(url).then((ok) => { done++; onProgress?.(done, todo.length); return ok; })));
  return results.filter(Boolean).length;
}

export async function removeDownloads(urls: string[]) {
  // (Out of the account's list first: it's written down as it is now.)
  for (const url of urls) owned?.delete(nameOf(url));
  if (urls.length) hooks.remove?.(urls);
  for (const url of urls) {
    const name = nameOf(url);
    // Still in line or on its way: stopped.
    const at = queue.findIndex((job) => job.name === name);
    if (at >= 0) { queue.splice(at, 1); finish(name, false); }
    if (pending.has(name)) { dropped.add(name); tasks.get(name)?.cancelAsync?.().catch?.(() => {}); }
    if (!downloaded.has(name)) continue;
    downloaded.delete(name);
    await drop(SAVED_DIR + name);
  }
  changed();
}

/** Every download on the phone removed (all accounts' files: they are shared). */
export async function removeAllDownloads() {
  const urls = [...downloaded.keys()].map((name) => SAVED_DIR + name);
  queue.splice(0).forEach((job) => finish(job.name, false));
  pending.forEach((_, name) => { dropped.add(name); tasks.get(name)?.cancelAsync?.().catch?.(() => {}); });
  const mine = ownedNames(); owned?.clear();
  if (mine.length) hooks.remove?.(mine);
  downloaded.clear();
  await Promise.all(urls.map(drop));
  changed();
}

/** Room the songs take on the phone, in bytes: downloads, and the quick cache. */
export async function songSpace(): Promise<{ downloads: number; count: number; cache: number }> {
  const sizeOf = async (files: string[]) => {
    let total = 0;
    for (const file of files) {
      const info = await FS.getInfoAsync(file, { size: true }).catch(() => null);
      total += info?.size || 0;
    }
    return total;
  };
  if (!FS) return { downloads: 0, count: 0, cache: 0 };
  await downloadsReady;
  return {
    downloads: await sizeOf([...downloaded.values()]),
    count: downloaded.size,
    cache: await sizeOf([...local.values()]),
  };
}

/** The quick cache emptied (downloads stay). */
export async function clearSongCache() {
  const files = [...local.values()];
  local.clear();
  used = {};
  saveUsed();
  await Promise.all(files.map(drop));
}

export const downloadedNames = () => [...downloaded.keys()];
export const nameOfSong = nameOf;
