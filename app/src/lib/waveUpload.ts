// Posting a wave carries on after the post screen closes, like TikTok: you're back on the feed
// straight away with a small cover and how far it has got (45%), then "Posted" with a way to see it.
// The files go up side by side (three at a time) with real progress on the phone. If it fails, the
// post is kept in Drafts and the card offers to try again.
import { Linking, Platform, Share } from 'react-native';
import { useSyncExternalStore } from 'react';
import { API_BASE, api } from './api';
import { here, removeDraft, saveDraft, type Draft } from './waveDraft';
import { patchWave, type Wave } from './waves';
import { keepPosted } from './justPosted';

export type File = { uri?: string; blob?: Blob | null; type: string };
export type UploadJob = {
  id: string; cover: any; progress: number; state: 'up' | 'checking' | 'blocked' | 'done' | 'failed';
  wave?: Wave; list?: string; error?: string;
  /** Posted later: when it goes up. */
  scheduled?: string;
};
type Input = {
  draft: Draft; cover: any; token: string | null; list: string;
  /** Opened with the link once it's up (chosen under Share to). */
  shareTo?: 'whatsapp' | 'telegram' | null; shareText?: string;
  ext: string; main: File; extra: File[]; poster: File | null;
  body: Record<string, any>;
};

let job: UploadJob | null = null;
let last: Input | null = null;
const watchers = new Set<() => void>();
const set = (next: UploadJob | null) => { job = next; watchers.forEach((f) => f()); };
export const useUpload = () => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => job, () => job);
export const dismissUpload = () => { if (job && job.state !== 'up' && job.state !== 'checking') { if (job.state === 'failed') { last = null; keepLast(); cleanCopies(); } set(null); } };

/** A video heavier than one file may be goes up in pieces (our workflow joins and shrinks it). */
export const ONE_FILE = 48 * 1024 * 1024;
export const PIECE = 40 * 1024 * 1024;
/** Sends the file in pieces, one at a time: each is cut into a small file, sent, then thrown away. */
export async function putInPieces(uri: string, slots: { url: string }[], onPart: (part: number) => void = () => {}) {
  const FS = require('expo-file-system');
  const handle = new FS.File(uri).open();
  try {
    for (let i = 0; i < slots.length; i++) {
      const bytes: Uint8Array = typeof handle.readBytes === 'function' ? await handle.readBytes(PIECE) : handle.readBytesSync(PIECE);
      const piece = new FS.File(FS.Paths.cache, 'piece-' + Date.now() + '-' + i);
      try {
        piece.create({ overwrite: true });
        await piece.write(bytes);
        await steady(() => put(slots[i].url, { uri: piece.uri, type: 'application/octet-stream' } as File, (p) => onPart((i + p) / slots.length)));
      } finally { try { piece.delete(); } catch { /* gone */ } }
    }
  } finally { try { handle.close(); } catch { /* closed */ } }
}

/** One file up to its signed address, telling how much has gone. */
export async function put(url: string, file: File, onPart: (part: number) => void) {
  const headers = { 'content-type': file.type, 'x-upsert': 'true', 'cache-control': 'max-age=31536000' };
  if (Platform.OS !== 'web' && file.uri && /^file:/.test(file.uri)) {
    const FS = require('expo-file-system/legacy');
    // A background session: the upload carries on when you leave the app or lock the phone.
    const task = FS.createUploadTask(url, file.uri, { httpMethod: 'PUT', uploadType: FS.FileSystemUploadType.BINARY_CONTENT, headers, sessionType: FS.FileSystemSessionType?.BACKGROUND ?? 0 },
      (p: { totalBytesSent: number; totalBytesExpectedToSend: number }) => { if (p.totalBytesExpectedToSend > 0) onPart(p.totalBytesSent / p.totalBytesExpectedToSend); });
    const r = await task.uploadAsync();
    if (!r || r.status < 200 || r.status >= 300) throw new Error('upload ' + (r?.status || ''));
  } else {
    const body = file.blob || (await (await fetch(file.uri!)).blob());
    // The browser's older way of sending is the one that says how much has gone.
    await new Promise<void>((ok, no) => {
      const x = new XMLHttpRequest();
      x.open('PUT', url);
      Object.entries(headers).forEach(([k, v]) => x.setRequestHeader(k, v));
      x.upload.onprogress = (e) => { if (e.lengthComputable && e.total) onPart(e.loaded / e.total); };
      x.onload = () => (x.status >= 200 && x.status < 300 ? ok() : no(new Error('upload ' + x.status)));
      x.onerror = () => no(new Error('upload '));
      x.send(body);
    });
  }
  onPart(1);
}

/** The network can drop for a moment: three tries before it counts as failed. */
export async function steady<R>(go: () => Promise<R>): Promise<R> {
  for (let n = 0; ; n++) { try { return await go(); } catch (e: any) { if (n >= 2 || (e?.status >= 400 && e.status < 500)) throw e; await new Promise((ok) => setTimeout(ok, 1500 * (n + 1))); } }
}

/** How big each file is, so the percentage follows the bytes (a video outweighs its cover). */
async function sizeOf(file: File) {
  try {
    if (file.blob) return file.blob.size || 1;
    if (Platform.OS !== 'web' && file.uri && /^file:/.test(file.uri)) {
      const info = await require('expo-file-system/legacy').getInfoAsync(file.uri, { size: true });
      return Number(info?.size) || 1;
    }
  } catch { /* unknown */ }
  return 1;
}

/** iOS lets an upload read only the app's own files: one still in Photos is copied over first. */
export async function ownCopy(file: File, name: string, folder = 'wave-keep/'): Promise<File> {
  if (Platform.OS === 'web' || file.blob || !file.uri || !/^file:/.test(file.uri)) return file;
  const FS = require('expo-file-system/legacy');
  const from = here(file.uri.split('#')[0]);
  // Kept where the phone doesn't clear it, until it's up: closing the app loses nothing.
  const dir = FS.documentDirectory + folder;
  if (from.startsWith(dir)) return { ...file, uri: from };
  await FS.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const to = dir + name + '.' + (from.match(/\.([a-z0-9]{2,5})$/i)?.[1] || 'mp4').toLowerCase();
  await FS.deleteAsync(to, { idempotent: true }).catch(() => {});
  await FS.copyAsync({ from, to });
  return { ...file, uri: to };
}
const cleanCopies = () => { if (Platform.OS === 'web') return; const FS = require('expo-file-system/legacy'); FS.deleteAsync(FS.documentDirectory + 'wave-keep/', { idempotent: true }).catch(() => {}); };

/** Told when a wave of yours has gone up (the feed puts it on screen). */
const up = new Set<(w: Wave) => void>();
export const onWaveUp = (f: (w: Wave) => void) => { up.add(f); return () => { up.delete(f); }; };

/** Asks how the check is going until it ends (up to a quarter of an hour; it carries on without the app). */
export async function gateOf(id: number, token: string | null) {
  const began = Date.now();
  while (Date.now() - began < 15 * 60e3) {
    await new Promise((ok) => setTimeout(ok, Date.now() - began < 60e3 ? 2000 : 6000));
    try { const s = (await api<{ state: string }>(`/api/app/w/waves/${id}/checks?at=${Math.floor(Date.now() / 1000)}`, { token })).state; if (s !== 'checking') return s === 'review' ? 'blocked' : s; } catch { /* asked again */ }
  }
  return 'later';
}

async function run(input: Input) {
  const id = input.draft.id;
  set({ id, cover: input.cover, progress: 0.02, state: 'up' });
  try {
    input.main = await ownCopy(input.main, id + '-0');
    input.extra = await Promise.all(input.extra.map((f, i) => ownCopy(f, id + '-' + (i + 1))));
    if (input.poster && !input.poster.blob) input.poster = await ownCopy(input.poster, id + '-cover');
    keepLast();
    type Slot = { url: string; path: string };
    const heavy = await sizeOf(input.main);
    const parts = input.extra.length === 0 && heavy > ONE_FILE ? Math.ceil(heavy / PIECE) : 0;
    const slots = await api<{ video: Slot; poster: Slot; more?: Slot[]; parts?: Slot[] }>('/api/app/w/upload', { method: 'POST', body: { ext: input.ext, more: input.extra.length, parts }, token: input.token });
    if (parts && (slots.parts?.length || 0) < parts) throw new Error('This video is too long to post.');
    const files: { file: File; slot: Slot }[] = [
      { file: input.main, slot: slots.video },
      ...input.extra.map((file, i) => ({ file, slot: slots.more![i] })),
      ...(input.poster ? [{ file: input.poster, slot: slots.poster }] : []),
    ];
    const sizes = await Promise.all(files.map((f) => sizeOf(f.file)));
    const total = sizes.reduce((a, b) => a + b, 0) || 1;
    const done = files.map(() => 0);
    const tell = () => { const p = done.reduce((a, d, i) => a + d * sizes[i], 0) / total; if (job?.id === id) set({ ...job, progress: Math.min(0.97, 0.03 + p * 0.94) }); };
    // Three at a time.
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        if (parts && i === 0) await putInPieces(files[i].file.uri!, slots.parts!, (part) => { done[i] = part; tell(); });
        else await steady(() => put(files[i].slot.url, files[i].file, (part) => { done[i] = part; tell(); }));
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    // A voice recorded over it goes up first, as its own small file.
    const voice = input.body.edits?.voice;
    if (voice?.uri) {
      const slot = await api<{ url: string; path: string }>('/api/app/w/comment-upload', { method: 'POST', body: { ext: 'm4a' }, token: input.token });
      await put(slot.url, { uri: voice.uri, type: 'audio/mp4' }, () => {});
      input.body = { ...input.body, edits: { ...input.body.edits, voice: { path: slot.path, from: voice.from, seconds: voice.seconds, volume: voice.volume, effect: voice.effect } } };
    }
    const r = await api<{ wave: Wave; scheduled?: string }>('/api/app/w/waves', { method: 'POST', token: input.token, body: {
      ...input.body,
      video: slots.video.path, parts, poster: input.poster ? slots.poster.path : '',
      photos: (slots.more || []).slice(0, input.extra.length).map((s) => s.path),
    } });
    removeDraft(id).catch(() => {});
    last = null; keepLast();
    // It plays from the phone's own copies (they go the next time the app opens): nothing black while it's fetched back.
    const w = r.wave;
    if (w.kind === 'photo') (w.photos?.length ? w.photos : [w.video]).forEach((u, i) => keepPosted(u, (i ? input.extra[i - 1] : input.main)?.uri));
    else keepPosted(w.video, parts ? null : input.main.uri);
    keepPosted(w.poster, input.poster?.uri);
    // Up: it plays for you straight away. It's checked behind the scenes (its pictures and words, then its
    // sound); once it passes it's out for everyone, and the card offers to share it.
    const mine = () => !job || job.id === id || job.state !== 'up';
    if (r.wave.state === 'checking' && !r.scheduled) {
      set({ id, cover: input.cover, progress: 1, state: 'checking', wave: r.wave, list: input.list });
      up.forEach((f) => f(r.wave));
      const end = await gateOf(r.wave.id, input.token);
      if (end === 'blocked') { patchWave(r.wave.id, { state: 'blocked' }); if (mine()) set({ id, cover: input.cover, progress: 1, state: 'blocked', wave: { ...r.wave, state: 'blocked' }, list: input.list }); return; }
      if (end !== 'live') { if (job?.id === id) set(null); return; }
      r.wave = { ...r.wave, state: undefined };
      patchWave(r.wave.id, { state: undefined });
    } else if (!r.scheduled) up.forEach((f) => f(r.wave));
    if (input.shareTo && !r.scheduled) {
      const link = `${API_BASE}/wave?id=${r.wave.id}`;
      const text = encodeURIComponent((input.shareText ? input.shareText + '\n' : '') + link);
      Linking.openURL(input.shareTo === 'whatsapp' ? `whatsapp://send?text=${text}` : `tg://msg?text=${text}`).catch(() => Share.share({ message: link }).catch(() => {}));
    }
    if (mine()) set({ id, cover: input.cover, progress: 1, state: 'done', wave: r.wave, list: input.list, scheduled: r.scheduled });
    if (r.scheduled) setTimeout(() => { if (job?.id === id && job.state === 'done') set(null); }, 7000);
  } catch (problem: any) {
    require('./errors').reportError(problem, { place: 'wave upload' });
    // Nothing lost: it waits in Drafts, and the card can try again.
    saveDraft(input.draft).catch(() => {});
    set({ id, cover: input.cover, progress: job?.progress || 0, state: 'failed', error: problem?.message });
  }
}

// Written down until it's up: one that failed, or was cut short by closing the app, is there the next time with "try again".
const LAST = 'luka.waveUpload';
const keepLast = () => {
  if (Platform.OS === 'web') return;
  const store = require('./storage').default;
  (last ? store.setItem(LAST, JSON.stringify({ ...last, token: null, at: Date.now(), cover: typeof last.cover === 'string' ? last.cover : last.poster?.uri || '' })) : store.removeItem(LAST)).catch(() => {});
};
let woke = false;
export async function wakeUpload(token: string | null) {
  if (woke || !token || Platform.OS === 'web') return; woke = true;
  try {
    const kept = JSON.parse((await require('./storage').default.getItem(LAST)) || 'null');
    if (!kept?.main?.uri) { cleanCopies(); return; }
    if (job || last || Date.now() - kept.at > 7 * 864e5) return;
    const FS = require('expo-file-system/legacy'); const at = (f: File) => ({ ...f, uri: here(f.uri || '') });
    const input: Input = { ...kept, token, main: at(kept.main), extra: (kept.extra || []).map(at), poster: kept.poster?.uri ? at(kept.poster) : null };
    for (const f of [input.main, ...input.extra]) if (!(await FS.getInfoAsync(f.uri)).exists) { require('./storage').default.removeItem(LAST); return; }
    last = input; set({ id: input.draft.id, cover: input.poster?.uri || input.cover, progress: 0, state: 'failed' });
  } catch { /* nothing left behind */ }
}
export function startUpload(input: Input) { last = input; run(input); }
export function retryUpload() { if (last && job?.state === 'failed') run(last); }
export const uploading = () => job?.state === 'up';
