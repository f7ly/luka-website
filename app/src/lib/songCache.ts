// Songs kept on the phone, so they start at once (no network at all): the ones played, the next
// in the queue, and the ones most likely to be tapped. About 200 songs at most; the ones not played
// for the longest go first. Nothing is kept with Data Saver on.
import AsyncStorage from '@react-native-async-storage/async-storage';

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
    for (const file of await FS.readDirectoryAsync(DIR)) if (!file.endsWith('.part')) local.set(file, DIR + file);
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
  if (saved) return saved;
  const file = local.get(name);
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

export const downloadsReady: Promise<void> = (async () => {
  if (!SAVED_DIR) return;
  try {
    const info = await FS.getInfoAsync(SAVED_DIR);
    if (!info.exists) await FS.makeDirectoryAsync(SAVED_DIR, { intermediates: true });
    for (const file of await FS.readDirectoryAsync(SAVED_DIR)) if (!file.endsWith('.part')) downloaded.set(file, SAVED_DIR + file);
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

export const downloadsSupported = Boolean(SAVED_DIR);
export const isDownloaded = (url: string) => Boolean(url && downloaded.has(nameOf(url)) && (!owned || owned.has(nameOf(url))));
export const subscribeDownloads = (l: () => void) => { downloadListeners.add(l); return () => { downloadListeners.delete(l); }; };
export const downloadsVersion = () => downloadVersion;

/** Downloads songs for listening with no network (one after another, even with Data Saver). */
export async function downloadSongs(urls: string[], onProgress?: (done: number, total: number) => void, quiet = false) {
  if (!SAVED_DIR) return 0;
  await downloadsReady;
  const wanted = urls.filter((u) => /^https?:/.test(u));
  if (owned) wanted.forEach((u) => owned!.add(nameOf(u)));
  if (!quiet && wanted.length) hooks.add?.(wanted);
  changed();
  const todo = urls.filter((u) => /^https?:/.test(u) && !downloaded.has(nameOf(u)));
  let done = 0;
  for (const url of todo) {
    const name = nameOf(url);
    try {
      // Already kept in the quick cache: copied, not downloaded again.
      const quick = local.get(name);
      if (quick) await FS.copyAsync({ from: quick, to: SAVED_DIR + name });
      else {
        const res = await FS.downloadAsync(url, SAVED_DIR + name + '.part');
        if (!(res?.status === 200 || res?.status === 206)) { await FS.deleteAsync(SAVED_DIR + name + '.part', { idempotent: true }); continue; }
        await FS.moveAsync({ from: SAVED_DIR + name + '.part', to: SAVED_DIR + name });
      }
      downloaded.set(name, SAVED_DIR + name);
      changed();
    } catch { /* skipped; can be tried again */ }
    done++;
    onProgress?.(done, todo.length);
  }
  return done;
}

export async function removeDownloads(urls: string[]) {
  if (urls.length) hooks.remove?.(urls);
  for (const url of urls) {
    const name = nameOf(url);
    owned?.delete(name);
    if (!downloaded.has(name)) continue;
    downloaded.delete(name);
    await FS.deleteAsync(SAVED_DIR + name, { idempotent: true }).catch(() => {});
  }
  changed();
}
export const downloadedNames = () => [...downloaded.keys()];
export const nameOfSong = nameOf;
