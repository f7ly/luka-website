// Waves kept on the phone to watch with no connection, like TikTok's offline videos: you pick how many, they come
// from your For You (video, cover and sound), and they go by themselves after a week or when their maker removes them.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { api, ApiError } from './api';
import { database, quietly } from './db';
import { keepSong } from './songCache';
import storage from './storage';
import { feed, type Wave } from './waves';
import { accOf } from './wavesDb';

const FS: any = Platform.OS === 'web' ? null : (() => { try { return require('expo-file-system/legacy'); } catch { return null; } })();
const DIR: string = FS?.documentDirectory ? FS.documentDirectory + 'waves/' : '';
export const offlineReady = Boolean(DIR);
const WEEK = 7 * 864e5;
const KEY = 'luka.offlineWaves';
type Kept = { id: number; at: number; size: number; files: string[]; wave: Wave };
let list: Kept[] = [];
let owner = '';
let job: { done: number; total: number; stop: boolean } | null = null;
let version = 0;
const watchers = new Set<() => void>();
const tell = () => { version++; watchers.forEach((f) => f()); };
export const useOffline = () => { useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => version, () => version); return { list, job }; };

let made = false;
function table() {
  const d = database();
  if (d && !made) { try { d.execSync('CREATE TABLE IF NOT EXISTS wave_offline (acc TEXT NOT NULL, id INTEGER NOT NULL, at INTEGER NOT NULL, size INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (acc, id));'); made = true; } catch { return null; } }
  return d;
}
const persist = (k: Kept) => { if (!(table() && quietly((d) => d.runSync('INSERT OR REPLACE INTO wave_offline (acc, id, at, size, data) VALUES (?, ?, ?, ?, ?)', owner, k.id, k.at, k.size, JSON.stringify(k))))) storage.setItem(KEY + owner, JSON.stringify(list)).catch(() => {}); };
const erase = (id: number) => { if (!(table() && quietly((d) => d.runSync('DELETE FROM wave_offline WHERE acc = ? AND id = ?', owner, id)))) storage.setItem(KEY + owner, JSON.stringify(list)).catch(() => {}); };

/** Reads what's kept for this account; the ones past a week go. */
export async function loadOffline(token: string | null) {
  if (!DIR) return;
  const acc = accOf(token);
  if (owner !== acc) {
    owner = acc;
    try {
      const d = table();
      list = d ? d.getAllSync<{ data: string }>('SELECT data FROM wave_offline WHERE acc = ? ORDER BY at', acc).map((r) => JSON.parse(r.data)) : JSON.parse((await storage.getItem(KEY + acc)) || '[]');
    } catch { list = []; }
  }
  for (const k of [...list]) {
    // (One with a file missing can't be watched.)
    const there = await Promise.all(k.files.map((f) => FS.getInfoAsync(DIR + f, { size: true }).then((i: any) => Boolean(i?.exists && i.size)).catch(() => false)));
    if (Date.now() - k.at > WEEK || there.includes(false)) await dropOffline(k.id);
  }
  tell();
}
export async function dropOffline(id: number) {
  const k = list.find((x) => x.id === id);
  list = list.filter((x) => x.id !== id); erase(id); tell();
  for (const f of k?.files || []) await FS.deleteAsync(DIR + f, { idempotent: true }).catch(() => {});
}
export async function clearOffline() { stopOffline(); for (const k of [...list]) await dropOffline(k.id); }
/** Removed or hidden by its maker since: gone from here too (checked when there's a connection). */
export async function checkOffline(token: string | null) {
  await Promise.all(list.map((k) => api(`/api/app/w/waves/${k.id}`, { token }).catch((e) => { if (e instanceof ApiError && [403, 404, 410].includes(e.status)) dropOffline(k.id); })));
}

// Kept by name inside the folder: the app's own folder can move between updates.
async function bring(url: string, name: string) {
  const to = DIR + name; const part = to + '.part';
  const r = await FS.downloadAsync(url, part);
  if (!r || r.status < 200 || r.status >= 300) { await FS.deleteAsync(part, { idempotent: true }).catch(() => {}); throw new Error('download'); }
  await FS.moveAsync({ from: part, to });
  return Number((await FS.getInfoAsync(to, { size: true }))?.size) || 0;
}
const extOf = (url: string, or: string) => (url.split('?')[0].match(/\.([a-z0-9]{2,5})$/i)?.[1] || or).toLowerCase();

export const stopOffline = () => { if (job) job.stop = true; };
/** Fetches `count` more waves for later. Resolves with how many were kept. */
export async function fetchOffline(count: number, token: string | null, soundOf: (id: number) => string | undefined) {
  if (!DIR || job) return 0;
  const mine = { done: 0, total: count, stop: false }; job = mine; tell();
  // (Another account in use since: the rest isn't its.)
  const by = owner; const over = () => mine.stop || owner !== by;
  let kept = 0;
  try {
    const at = await FS.getInfoAsync(DIR); if (!at.exists) await FS.makeDirectoryAsync(DIR, { intermediates: true });
    const have = new Set(list.map((k) => k.id));
    for (let page = 0; page < 12 && kept < count && !over(); page++) {
      const r = await feed('foryou', token, { skip: [...have] });
      const fresh = (r.waves || []).filter((w) => !have.has(w.id));
      if (!fresh.length) break;
      for (const w of fresh) {
        have.add(w.id);
        // Makers who turned downloads off: theirs stay online.
        if (w.allowDownload === false || /\.m3u8(\?|$)/.test(w.video) || kept >= count || over()) continue;
        const files: string[] = []; let size = 0;
        try {
          const local: Wave = { ...w };
          const take = async (url: string, tag: string, or: string) => { const name = `${w.id}-${tag}.${extOf(url, or)}`; size += await bring(url, name); files.push(name); return name; };
          local.video = await take(w.video, 'v', w.kind === 'photo' ? 'jpg' : 'mp4');
          if (w.poster) local.poster = await take(w.poster, 'p', 'jpg').catch(() => '');
          if (w.photos?.length) { const out: string[] = []; for (let i = 0; i < w.photos.length; i++) out.push(await take(w.photos[i], 'f' + i, 'jpg')); local.photos = out; }
          if (owner !== by) throw new Error('another account');
          const sound = w.trackId ? soundOf(w.trackId) : ''; if (sound) keepSong(sound);
          const k = { id: w.id, at: Date.now(), size, files, wave: local };
          list = [...list, k]; persist(k); kept++; mine.done = kept; tell();
        } catch { if (!list.some((k) => k.id === w.id)) for (const f of files) await FS.deleteAsync(DIR + f, { idempotent: true }).catch(() => {}); }
      }
    }
  } finally { job = null; tell(); }
  return kept;
}
/** Ready to play: their files where they are on this phone now. */
export const offlineWaves = (): Wave[] => list.map((k) => ({ ...k.wave, video: DIR + k.wave.video, poster: k.wave.poster ? DIR + k.wave.poster : '', photos: (k.wave.photos || []).map((p) => DIR + p) }));
export const offlineSize = () => list.reduce((n, k) => n + k.size, 0);
