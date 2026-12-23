// Pictures and videos fetched ahead of time and kept on the phone (stories first): they play from the
// phone the moment they're opened, with no loading and no network. The list of what's kept lives in
// the phone's database (SQLite), or in the app's storage on builds without it. Up to about 300 MB,
// the least used going first; each file can also have an end (a story's 24 hours).
import { Platform } from 'react-native';
import { database, quietly } from './db';
import { isOnline } from './online';
import { songSaverOn } from './songCache';
import storage from './storage';

const FS: any = Platform.OS === 'web' ? null : (() => { try { return require('expo-file-system/legacy'); } catch { return null; } })();
const DIR: string = FS?.cacheDirectory ? FS.cacheDirectory + 'media/' : '';
const LIMIT = 300 * 1024 * 1024;
const INDEX = 'luka.media.index';
type Entry = { path: string; size: number; used: number; expires: number };
const kept = new Map<string, Entry>();
const flying = new Map<string, Promise<string | null>>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

// The list, read once at launch (from the database, or the old storage).
const ready: Promise<void> = (async () => {
  if (!DIR) return;
  try { const info = await FS.getInfoAsync(DIR); if (!info.exists) await FS.makeDirectoryAsync(DIR, { intermediates: true }); } catch { /* none */ }
  const db = database();
  try {
    if (db) for (const r of db.getAllSync<{ url: string; path: string; size: number; used: number; expires: number }>('SELECT url, path, size, used, expires FROM media')) kept.set(r.url, { path: r.path, size: r.size, used: r.used, expires: r.expires });
    else for (const [url, e] of JSON.parse((await storage.getItem(INDEX)) || '[]') as [string, Entry][]) kept.set(url, e);
  } catch { /* start empty */ }
  // Past their end: gone.
  const now = Date.now();
  for (const [url, e] of [...kept]) if (e.expires && e.expires < now) drop(url);
})();

function persist(url: string, e: Entry | null) {
  const saved = quietly((d) => {
    if (e) d.runSync('INSERT OR REPLACE INTO media (url, path, size, used, expires) VALUES (?, ?, ?, ?, ?)', url, e.path, e.size, e.used, e.expires);
    else d.runSync('DELETE FROM media WHERE url = ?', url);
  });
  if (saved) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { storage.setItem(INDEX, JSON.stringify([...kept])).catch(() => {}); }, 800);
}
function drop(url: string) {
  const e = kept.get(url);
  kept.delete(url);
  persist(url, null);
  if (e) FS?.deleteAsync(e.path, { idempotent: true }).catch(() => {});
}
function trim() {
  let total = [...kept.values()].reduce((n, e) => n + e.size, 0);
  if (total <= LIMIT) return;
  for (const [url, e] of [...kept].sort((a, b) => a[1].used - b[1].used)) {
    if (total <= LIMIT * 0.85) break;
    total -= e.size;
    drop(url);
  }
}

/** The phone's copy of a file, if it has one (and marks it used). */
export function cachedFile(url?: string | null): string | null {
  if (!url) return null;
  const e = kept.get(url);
  if (!e) return null;
  if (e.expires && e.expires < Date.now()) { drop(url); return null; }
  e.used = Date.now();
  persist(url, e);
  return e.path;
}

const nameOf = (url: string) => {
  let h = 2166136261;
  for (let i = 0; i < url.length; i++) { h ^= url.charCodeAt(i); h = Math.imul(h, 16777619); }
  const ext = (url.split('?')[0].match(/\.(mp4|mov|m4v|jpg|jpeg|png|webp)$/i)?.[1] || 'bin').toLowerCase();
  return (h >>> 0).toString(36) + '-' + url.length.toString(36) + '.' + ext;
};

/** Fetches a file onto the phone (once, even if asked twice); resolves with its path, or null. */
export function keepMedia(url: string, until = 0): Promise<string | null> {
  if (!DIR || !url || !/^https?:/.test(url)) return Promise.resolve(null);
  const have = kept.get(url);
  if (have) return Promise.resolve(have.path);
  const going = flying.get(url);
  if (going) return going;
  const job = (async () => {
    await ready;
    if (kept.has(url)) return kept.get(url)!.path;
    const path = DIR + nameOf(url);
    const part = path + '.part';
    try {
      const res = await FS.downloadAsync(url, part);
      if (!res || res.status < 200 || res.status >= 300) { await FS.deleteAsync(part, { idempotent: true }).catch(() => {}); return null; }
      const info = await FS.getInfoAsync(part, { size: true });
      if (!info?.exists || (info.size ?? 0) < 1024) { await FS.deleteAsync(part, { idempotent: true }).catch(() => {}); return null; }
      await FS.moveAsync({ from: part, to: path });
      const e = { path, size: info.size || 0, used: Date.now(), expires: until };
      kept.set(url, e);
      persist(url, e);
      trim();
      return path;
    } catch {
      await FS.deleteAsync(part, { idempotent: true }).catch(() => {});
      return null;
    } finally {
      flying.delete(url);
    }
  })();
  flying.set(url, job);
  return job;
}

/** A file already on the phone (one you just posted) kept as the copy of its address: nothing to download. */
export async function adoptMedia(url: string, from: string, until = 0) {
  if (!DIR || !url || !/^file:/.test(from) || kept.has(url)) return;
  try {
    await ready;
    const path = DIR + nameOf(url);
    await FS.copyAsync({ from, to: path });
    const e = { path, size: (await FS.getInfoAsync(path, { size: true }))?.size || 0, used: Date.now(), expires: until };
    kept.set(url, e); persist(url, e); trim();
  } catch { /* it's downloaded when it's watched */ }
}

/** Many files ahead of time, two at a time; not with Data Saver on or with no network. */
export async function keepAhead(items: { url: string; until?: number }[]) {
  if (!DIR || songSaverOn() || !isOnline()) return;
  await ready;
  const todo = items.filter((x) => x.url && !kept.has(x.url));
  let next = 0;
  const worker = async () => { while (next < todo.length) { const x = todo[next++]; await keepMedia(x.url, x.until || 0); } };
  await Promise.all([worker(), worker()]);
}

/** Everything kept removed (Settings › Storage). */
export async function clearMedia() {
  for (const url of [...kept.keys()]) drop(url);
}
export const mediaSpace = () => [...kept.values()].reduce((n, e) => n + e.size, 0);
