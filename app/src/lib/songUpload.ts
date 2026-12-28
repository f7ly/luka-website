// A song's sound file going up from LuKa Studio. It belongs to the song, not to the screen: you can leave
// the page (or the app, for a while) and it carries on; the bar shows on the song and in the studio.
// up (with how much has gone) → processing (made ready to play) → ready, or failed with the reason and a
// way to try again. Kept on the phone, so one that was cut short can be carried on later.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from './storage';
import { api } from './api';
import { put, type File } from './waveUpload';
import { firstKnown, firstNow, isMine, onWho, whoNow } from './who';

export type SongJob = { /** Its own address, when it isn't in the artist's studio. */ at?: string; /** The account sending it (none: kept before accounts had their own). */ owner?: number; id: number; title: string; uri: string; name: string; ext: string; type: string; size: number; publish: boolean; state: 'up' | 'processing' | 'ready' | 'failed'; part: number; note?: string; /** Bytes a second, lately. */ speed?: number };
const KEY = 'luka.songUploads';
let jobs: Record<number, SongJob> = {};
const watchers = new Set<() => void>();
const running = new Set<number>();
// Each one is sent, and finished, by the account it belongs to, whichever is in use meanwhile.
const tokens = new Map<number, string | null>();
const tokenOf = (id: number) => tokens.get(jobs[id]?.owner || 0) || null;
const roadOf = (id: number) => jobs[id]?.at || `/api/app/artist/studio/tracks/${id}`;
const keep = () => AsyncStorage.setItem(KEY, JSON.stringify(Object.values(jobs).filter((j) => j.state !== 'ready'))).catch(() => {});
const set = (id: number, patch: Partial<SongJob> | null, save = true) => {
  jobs = { ...jobs };
  if (patch === null) delete jobs[id]; else jobs[id] = { ...jobs[id], ...patch } as SongJob;
  watchers.forEach((f) => f());
  if (save) keep();
};
let seen: { of: Record<number, SongJob>; who: number; first: number; list: Record<number, SongJob> } | null = null;
const mineNow = () => {
  if (!seen || seen.of !== jobs || seen.who !== whoNow() || seen.first !== firstNow()) seen = { of: jobs, who: whoNow(), first: firstNow(), list: Object.fromEntries(Object.entries(jobs).filter(([, j]) => isMine(j))) };
  return seen.list;
};
/** This account's. */
export const useSongJobs = () => useSyncExternalStore((f) => { watchers.add(f); const off = onWho(f); return () => { watchers.delete(f); off(); }; }, mineNow, mineNow);
const finished = new Set<() => void>();
/** Told when one is ready (the studio reads its list again). */
export const onSongReady = (f: () => void) => { finished.add(f); return () => { finished.delete(f); }; };

const fs = () => require('expo-file-system/legacy');
/** A copy of its own, that stays until it's up (the picker's copy can be cleared at any time). */
async function ownCopy(uri: string, id: number, ext: string) {
  if (Platform.OS === 'web') return uri;
  const dir = fs().documentDirectory + 'songs/';
  await fs().makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const to = dir + id + '.' + ext;
  if (uri.split('#')[0] === to) return to;
  await fs().deleteAsync(to, { idempotent: true }).catch(() => {});
  await fs().copyAsync({ from: uri.split('#')[0], to });
  return to;
}
const forget = (j: SongJob) => { if (Platform.OS !== 'web' && /\/songs\//.test(j.uri)) fs().deleteAsync(j.uri, { idempotent: true }).catch(() => {}); };
export const EXT: Record<string, string> = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'aac', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/vnd.wave': 'wav', 'audio/aiff': 'aiff', 'audio/x-aiff': 'aiff', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/x-caf': 'caf', 'audio/ogg': 'ogg', 'video/mp4': 'mp4', 'video/quicktime': 'mov' };
export const extOf = (name: string, type: string) => (name.match(/\.([a-z0-9]{2,5})$/i)?.[1] || EXT[type] || 'm4a').toLowerCase();
export async function sizeOfFile(uri: string) {
  try { return Platform.OS === 'web' ? (await (await fetch(uri)).blob()).size : Number((await fs().getInfoAsync(uri.split('#')[0], { size: true }))?.size) || 0; } catch { return 0; }
}

/** Cuts one piece out of the file, sends it, throws it away. */
async function sendPiece(uri: string, at: number, piece: number, url: string, onPart: (p: number) => void) {
  if (Platform.OS === 'web') { const whole = await (await fetch(uri)).blob(); return put(url, { blob: whole.slice(at * piece, (at + 1) * piece), type: 'application/octet-stream' }, onPart); }
  const FS = require('expo-file-system');
  const handle = new FS.File(uri).open(); let small: any = null;
  try {
    handle.offset = at * piece;
    const bytes: Uint8Array = typeof handle.readBytes === 'function' ? await handle.readBytes(piece) : handle.readBytesSync(piece);
    small = new FS.File(FS.Paths.cache, 'song-piece-' + Date.now() + '-' + at);
    small.create({ overwrite: true }); await small.write(bytes);
    await put(url, { uri: small.uri, type: 'application/octet-stream' } as File, onPart);
  } finally { try { handle.close(); } catch { /* closed */ } try { small?.delete(); } catch { /* gone */ } }
}
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** The network can drop for a moment: three tries before it counts as failed. */
async function tries<R>(go: () => Promise<R>) { for (let n = 0; ; n++) { try { return await go(); } catch (e) { if (n >= 2) throw e; await wait(1500 * (n + 1)); } } }

async function run(id: number) {
  if (running.has(id)) return; running.add(id);
  const token = tokenOf(id);
  try {
    let j = jobs[id];
    if (j.state !== 'processing') {
      set(id, { state: 'up', part: 0, note: undefined });
      const uri = await ownCopy(j.uri, id, j.ext); const size = (await sizeOfFile(uri)) || j.size;
      set(id, { uri, size });
      const slots = await tries(() => api<{ parts: string[]; piece: number }>(`${roadOf(id)}/file`, { method: 'POST', body: { ext: j.ext, size, publish: j.publish }, token }));
      const began = Date.now(); let told = 0;
      const tell = (part: number) => { const now = Date.now(); if (part < 1 && now - told < 200) return; told = now; set(id, { part, speed: now - began > 1500 ? (part * size) / ((now - began) / 1000) : undefined }, false); };
      const n = slots.parts.length;
      for (let i = 0; i < n; i++) await tries(() => (n === 1 ? put(slots.parts[0], { uri, type: j.type || 'application/octet-stream' }, tell) : sendPiece(uri, i, slots.piece, slots.parts[i], (p) => tell((i + p) / n))));
      j = jobs[id];
      const r = await tries(() => api<{ state: SongJob['state'] }>(`${roadOf(id)}/file/done`, { method: 'POST', body: { publish: j.publish }, token }));
      set(id, { state: r.state, part: 1, speed: undefined });
    }
    // Made ready to play: asked every few seconds (it carries on without the app).
    const since = Date.now();
    while (jobs[id]?.state === 'processing' && Date.now() - since < 20 * 60e3) {
      await wait(Date.now() - since < 90e3 ? 3000 : 8000);
      const r = await api<{ state: string; note: string }>(`${roadOf(id)}/file?at=${Math.floor(Date.now() / 1000)}`, { token }).catch(() => null);
      if (r?.state === 'ready') set(id, { state: 'ready' }); else if (r?.state === 'failed') set(id, { state: 'failed', note: r.note || 'broken' });
    }
    if (jobs[id]?.state === 'ready') { forget(jobs[id]); finished.forEach((f) => f()); setTimeout(() => { if (jobs[id]?.state === 'ready') set(id, null); }, 60000); }
  } catch (problem: any) {
    require('./errors').reportError(problem, { place: 'song upload' });
    if (jobs[id]) set(id, { state: 'failed', note: problem?.message && !/^upload /.test(problem.message) ? problem.message : 'network', speed: undefined });
  } finally { running.delete(id); }
}

export function sendSong(as: string | null, j: Omit<SongJob, 'state' | 'part'>) { tokens.set(whoNow(), as); set(j.id, { ...j, owner: whoNow(), state: 'up', part: 0 }); return run(j.id); }
export function retrySong(as: string | null, id: number) { const j = jobs[id]; if (!j || !isMine(j)) return; tokens.set(whoNow(), as); if (!j.owner) set(id, { owner: whoNow() }); run(id); }
export function dropSong(as: string | null, id: number) { const j = jobs[id]; if (!j || !isMine(j)) return; const road = roadOf(id); forget(j); set(id, null); api(`${road}/file`, { method: 'DELETE', token: as }).catch(() => {}); }
let read = false;
/** What was on its way when the app closed: one being made ready is followed again, one cut short waits to be carried on. */
export async function wakeSongs(as: string | null) {
  if (!as) return; const who = whoNow(); tokens.set(who, as);
  if (!read) { read = true; try { for (const j of JSON.parse((await AsyncStorage.getItem(KEY)) || '[]') as SongJob[]) if (!jobs[j.id]) set(j.id, j.state === 'processing' ? j : { ...j, state: 'failed', note: 'cut' }, false); } catch { /* nothing kept */ } }
  // One kept with no owner waits until it's known whose it is.
  if (Object.values(jobs).some((j) => !j.owner)) await firstKnown();
  Object.values(jobs).forEach((j) => { if (j.state !== 'processing' || !isMine(j) || whoNow() !== who) return; if (!j.owner) set(j.id, { owner: who }); run(j.id); });
}
