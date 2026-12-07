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

/** The phone's own copy of a song, if there is one (instant start). */
export function localSong(url: string): string | null {
  if (!DIR || !url) return null;
  const name = nameOf(url);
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
