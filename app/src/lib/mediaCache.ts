// Pictures and videos fetched ahead of time and kept on the phone (stories first): they play from the
// phone the moment they're opened, with no loading and no network. The list of what's kept lives in
// the phone's database (SQLite), or in the app's storage on builds without it. Up to about 300 MB,
// the least used going first; each file can also have an end (a story's 24 hours).
import { Platform } from 'react-native';
import { database, quietly } from './db';
import { wholeFile } from './onPhone';
import { isOnline } from './online';
import { songSaverOn } from './songCache';
import storage from './storage';

const FS: any = Platform.OS === 'web' ? null : (() => { try { return require('expo-file-system/legacy'); } catch { return null; } })();
const DIR: string = FS?.cacheDirectory ? FS.cacheDirectory + 'media/' : '';
const LIMIT = 300 * 1024 * 1024;
const INDEX = 'luka.media.index';
/** `path` is only the file's name: the folder it's in can move with an update. */
type Entry = { path: string; size: number; used: number; expires: number };
/** A link's mark changes through the day (`?k=`), the file doesn't: it's kept under its address alone. */
const bare = (url: string) => url.replace(/\?k=[\w.-]+$/, '');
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
  // Past their end: gone. So are the ones the phone cleared; and older lists kept the whole path.
  const now = Date.now();
  for (const [url, e] of [...kept]) {
    const name = e.path.split('/').pop() || '';
    if (name !== e.path) { e.path = name; persist(url, e); }
    if (!name || (e.expires && e.expires < now)) { drop(url); continue; }
    const info = await FS.getInfoAsync(DIR + name, { size: true }).catch(() => null);
    if (!info?.exists || (info.size ?? 0) < 1024 || (e.size && info.size !== e.size)) drop(url);
  }
  // Files nobody lists (a download that was cut) only take room.
  try { const names = new Set([...kept.values()].map((e) => e.path)); for (const f of await FS.readDirectoryAsync(DIR)) if (!names.has(f)) FS.deleteAsync(DIR + f, { idempotent: true }).catch(() => {}); } catch { /* next time */ }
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
  if (e?.path) FS?.deleteAsync(DIR + e.path.split('/').pop(), { idempotent: true }).catch(() => {});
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
  url = bare(url);
  const e = kept.get(url);
  if (!e) return null;
  const path = DIR + e.path.split('/').pop();
  if ((e.expires && e.expires < Date.now()) || !wholeFile(path, e.size)) { drop(url); return null; }
  e.used = Date.now();
  persist(url, e);
  return path;
}
/** The phone's copy didn't play: gone, and fetched again another time. */
export const forgetFile = (url: string) => { url = bare(url); if (kept.has(url)) drop(url); };

const nameOf = (url: string) => {
  let h = 2166136261;
  for (let i = 0; i < url.length; i++) { h ^= url.charCodeAt(i); h = Math.imul(h, 16777619); }
  const ext = (url.split('?')[0].match(/\.(mp4|mov|m4v|jpg|jpeg|png|webp)$/i)?.[1] || 'bin').toLowerCase();
  return (h >>> 0).toString(36) + '-' + url.length.toString(36) + '.' + ext;
};

/** Fetches a file onto the phone (once, even if asked twice); resolves with its path, or null. */
export function keepMedia(link: string, until = 0): Promise<string | null> {
  const url = bare(link || '');
  if (!DIR || !url || !/^https?:/.test(url)) return Promise.resolve(null);
  const have = cachedFile(url);
  if (have) return Promise.resolve(have);
  const going = flying.get(url);
  if (going) return going;
  const job = (async () => {
    await ready;
    const had = cachedFile(url); if (had) return had;
    const path = DIR + nameOf(url);
    const part = path + '.part';
    try {
      const res = await FS.downloadAsync(link, part);
      if (!res || res.status < 200 || res.status >= 300) { await FS.deleteAsync(part, { idempotent: true }).catch(() => {}); return null; }
      const info = await FS.getInfoAsync(part, { size: true });
      const said = Number(res.headers?.['Content-Length'] ?? res.headers?.['content-length']) || 0; const packed = res.headers?.['Content-Encoding'] ?? res.headers?.['content-encoding'];
      if (!info?.exists || (info.size ?? 0) < 1024 || (said && !packed && info.size !== said)) { await FS.deleteAsync(part, { idempotent: true }).catch(() => {}); return null; }
      await FS.deleteAsync(path, { idempotent: true }).catch(() => {});
      await FS.moveAsync({ from: part, to: path });
      const e = { path: nameOf(url), size: info.size || 0, used: Date.now(), expires: until };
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
export async function adoptMedia(link: string, from: string, until = 0) {
  const url = bare(link || '');
  if (!DIR || !url || !/^file:/.test(from) || kept.has(url)) return;
  try {
    await ready;
    const path = DIR + nameOf(url);
    await FS.copyAsync({ from, to: path });
    const e = { path: nameOf(url), size: (await FS.getInfoAsync(path, { size: true }))?.size || 0, used: Date.now(), expires: until };
    kept.set(url, e); persist(url, e); trim();
  } catch { /* it's downloaded when it's watched */ }
}

/** Many files ahead of time, two at a time; not with Data Saver on or with no network. */
export async function keepAhead(items: { url: string; until?: number }[]) {
  if (!DIR || songSaverOn() || !isOnline()) return;
  await ready;
  const todo = items.filter((x) => x.url && !cachedFile(x.url));
  let next = 0;
  const worker = async () => { while (next < todo.length) { const x = todo[next++]; await keepMedia(x.url, x.until || 0); } };
  await Promise.all([worker(), worker()]);
}

/** Everything kept removed (Settings › Storage). */
export async function clearMedia() {
  for (const url of [...kept.keys()]) drop(url);
}
export const mediaSpace = () => [...kept.values()].reduce((n, e) => n + e.size, 0);
