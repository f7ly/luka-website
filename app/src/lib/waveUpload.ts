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
import { firstKnown, isOld, onWho, whoNow } from './who';
import { isDrop, whenBack } from './net';
import { isUp, noteUp, sendResumed } from './resume';
import { forgetPost, sendDrops } from './postDrops';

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
  /** More videos and photos of the same wave, made one with the first by our workflow. */ joins?: (File & { ext: string; seconds: number })[];
  body: Record<string, any>;
  /** How often it has carried on by itself. */ tried?: number;
  /** Where its files go: the next try carries on there. */ slots?: { at: number; got: any } | null;
  /** The account posting it. */ owner?: number;
  /** This post's own number, the same however often it's tried: the server never puts it up twice. */ key?: string;
};

// Each account's own: what one is posting isn't shown to, or sent by, another account on this phone.
const jobs = new Map<number, UploadJob>(); const lasts = new Map<number, Input>();
const watchers = new Set<() => void>();
const set = (owner: number, next: UploadJob | null) => { if (next) jobs.set(owner, next); else jobs.delete(owner); watchers.forEach((f) => f()); };
const setLast = (owner: number, next: Input | null) => { if (next) lasts.set(owner, next); else lasts.delete(owner); return keepLast(owner); };
const jobNow = () => jobs.get(whoNow()) || null;
export const useUpload = () => useSyncExternalStore((f) => { watchers.add(f); const off = onWho(f); return () => { watchers.delete(f); off(); }; }, jobNow, jobNow);
export const dismissUpload = () => { const owner = whoNow(); const job = jobNow(); if (job && job.state !== 'up' && job.state !== 'checking') { if (job.state === 'failed') setLast(owner, null).then(cleanCopies); set(owner, null); } };
export const newKey = () => Date.now().toString(36) + Array.from({ length: 3 }, () => Math.random().toString(36).slice(2, 8)).join('');

/** One post on its way: it can be stopped at any moment, and one that hasn't moved for a minute stops by itself. */
export const pace = { stuck: 60e3 };
export type Trip = {
  why: '' | 'cancelled' | 'stuck'; stop: (why: 'cancelled' | 'stuck') => void;
  /** Something went. */ moved: () => void;
  /** What to undo when it's stopped (gives the way to take that back). */ on: (undo: () => void) => () => void;
  /** Waits for this, or until it's stopped. */ race: <R>(p: Promise<R>) => Promise<R>;
  end: () => void;
};
export function trip(): Trip {
  const each = Math.min(5000, pace.stuck / 4); let last = Date.now(); let tick = last;
  const undo = new Set<() => void>(); let stopNow: (e: Error) => void = () => {};
  const gate = new Promise<never>((_, no) => { stopNow = no; }); gate.catch(() => {});
  const me: Trip = {
    why: '',
    stop(why) { if (me.why) return; me.why = why; clearInterval(every); stopNow(new Error(why)); for (const f of undo) { try { f(); } catch { /* over already */ } } undo.clear(); },
    moved() { last = Date.now(); },
    on(f) { undo.add(f); return () => { undo.delete(f); }; },
    race: (p) => Promise.race([p, gate]),
    end() { clearInterval(every); },
  };
  const every = setInterval(() => {
    const now = Date.now();
    // The phone had the app asleep: that time doesn't count (the upload goes on by itself meanwhile).
    if (now - tick > each * 3) last = now;
    tick = now;
    if (now - last > pace.stuck) me.stop('stuck');
  }, each);
  return me;
}

/** How long the addresses the server gives for files last (two hours; a little less, to be sure). */
export const SLOTS_LAST = 105 * 60e3;
/** A video heavier than one file may be goes up in pieces (our workflow joins and shrinks it). */
export const ONE_FILE = 48 * 1024 * 1024;
export const PIECE = 40 * 1024 * 1024;
/** Sends the file in pieces, one at a time: each is cut into a small file, sent, then thrown away. */
export async function putInPieces(file: File, slots: { url: string }[], onPart: (part: number) => void = () => {}, go?: Trip) {
  for (let i = 0; i < slots.length; i++) {
    if (await isUp(slots[i].url)) { onPart((i + 1) / slots.length); continue; }
    const piece = await cut(file, i * PIECE, PIECE);
    try { await steady(() => put(slots[i].url, piece.file, (p) => onPart((i + p) / slots.length), go), go); } finally { piece.done(); }
  }
}
/** A part of a file, as a file of its own (thrown away after). */
async function cut(file: File, from: number, length: number): Promise<{ file: File; done: () => void }> {
  const type = 'application/octet-stream';
  if (Platform.OS === 'web') { const whole = file.blob || (await (await fetch(file.uri!)).blob()); return { file: { blob: whole.slice(from, from + length), type }, done: () => {} }; }
  const FS = require('expo-file-system'); const handle = new FS.File(file.uri!).open();
  try {
    handle.offset = from;
    const bytes: Uint8Array = typeof handle.readBytes === 'function' ? await handle.readBytes(length) : handle.readBytesSync(length);
    const piece = new FS.File(FS.Paths.cache, 'piece-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
    piece.create({ overwrite: true }); await piece.write(bytes);
    return { file: { uri: piece.uri, type }, done: () => { try { piece.delete(); } catch { /* gone */ } } };
  } finally { try { handle.close(); } catch { /* closed */ } }
}

/** One request with a file in it: gives the status it was answered with. */
async function sendFile(method: 'PUT' | 'PATCH', url: string, file: File, headers: Record<string, string>, onPart: (part: number) => void, go?: Trip): Promise<number> {
  if (Platform.OS !== 'web' && file.uri && /^file:/.test(file.uri)) {
    const FS = require('expo-file-system/legacy');
    // A background session: the upload carries on when you leave the app or lock the phone.
    const task = FS.createUploadTask(url, file.uri, { httpMethod: method, uploadType: FS.FileSystemUploadType.BINARY_CONTENT, headers, sessionType: FS.FileSystemSessionType?.BACKGROUND ?? 0 },
      (p: { totalBytesSent: number; totalBytesExpectedToSend: number }) => { if (p.totalBytesExpectedToSend > 0) onPart(p.totalBytesSent / p.totalBytesExpectedToSend); });
    const off = go?.on(() => { task.cancelAsync().catch(() => {}); });
    try { return Number((await (go ? go.race(task.uploadAsync() as Promise<any>) : task.uploadAsync()))?.status) || 0; } finally { off?.(); }
  }
  const body = file.blob || (await (await fetch(file.uri!)).blob());
  // The browser's older way of sending is the one that says how much has gone.
  const x = new XMLHttpRequest(); const off = go?.on(() => x.abort());
  const sent = new Promise<number>((ok, no) => {
    x.open(method, url);
    Object.entries(headers).forEach(([k, v]) => x.setRequestHeader(k, v));
    x.upload.onprogress = (e) => { if (e.lengthComputable && e.total) onPart(e.loaded / e.total); };
    x.onload = () => ok(x.status);
    x.onerror = () => no(new Error('upload '));
    x.send(body);
  });
  try { return await (go ? go.race(sent) : sent); } finally { off?.(); }
}
/** One file up to its signed address, telling how much has gone. A big one goes in small pieces, carried on from the last that arrived. */
export async function put(url: string, file: File, tell: (part: number) => void, go?: Trip) {
  if (go?.why) throw new Error(go.why);
  if (await isUp(url)) { tell(1); return; }
  let most = -1; const onPart = (part: number) => { if (part > most) { most = part; go?.moved(); } if (!go?.why) tell(part); };
  const wait = <R>(p: Promise<R>) => (go ? go.race(p) : p);
  const ask = async (method: string, to: string, headers: Record<string, string>) => { const r = await wait(fetch(to, { method, headers })); return { status: r.status, header: (n: string) => r.headers.get(n) }; };
  const piece = async (at: number, length: number, to: string, headers: Record<string, string>, on: (p: number) => void) => { const c = await cut(file, at, length); try { return await sendFile('PATCH', to, c.file, headers, on, go); } finally { c.done(); } };
  if (!(await sendResumed(url, file.type, await sizeOf(file), ask, piece, onPart))) {
    const status = await sendFile('PUT', url, file, { 'content-type': file.type, 'x-upsert': 'true', 'cache-control': 'max-age=31536000' }, onPart, go);
    if (status < 200 || status >= 300) throw Object.assign(new Error('upload ' + (status || '')), { status: status >= 400 && status < 500 ? status : 0 });
  }
  await noteUp(url); onPart(1);
}

/** The network drops: tried again, waiting longer each time. One with a trip goes on until that says it's stuck (a
 *  minute with nothing going); without one, a few times. What the server turned down is not asked again. */
export async function steady<R>(run: () => Promise<R>, go?: Trip): Promise<R> {
  for (let n = 0; ; n++) {
    try { const r = await run(); go?.moved(); return r; } catch (e: any) {
      if (go?.why || !isDrop(e) || (!go && n >= 4)) throw e;
      const wait = new Promise((ok) => setTimeout(ok, Math.min(15e3, 1500 * 2 ** n))); await (go ? go.race(wait) : wait);
    }
  }
}

/** How big each file is, so the percentage follows the bytes (a video outweighs its cover). */
async function sizeOf(file: File) {
  try {
    if (file.blob) return file.blob.size || 1;
    if (Platform.OS === 'web' && file.uri) return (await (await fetch(file.uri)).blob()).size || 1;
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
/** The copies nobody is waiting on go; the ones of a post still kept (by any account here) stay. */
const cleanCopies = async () => {
  if (Platform.OS === 'web') return;
  try {
    const store = require('./storage').default; const FS = require('expo-file-system/legacy'); const dir = FS.documentDirectory + 'wave-keep/';
    const kept = [...lasts.values()].map((x) => x.draft.id);
    for (const k of await store.getAllKeys()) if (k === LAST || k.startsWith(LAST + '.')) { const id = JSON.parse((await store.getItem(k)) || 'null')?.draft?.id; if (id) kept.push(id); }
    for (const name of await FS.readDirectoryAsync(dir)) if (!kept.some((id) => name.startsWith(id + '-'))) FS.deleteAsync(dir + name, { idempotent: true }).catch(() => {});
  } catch { /* none, or tried again next time */ }
};

/** Told when a wave of yours has gone up (the feed puts it on screen). */
const up = new Set<(w: Wave) => void>();
export const onWaveUp = (f: (w: Wave) => void) => { up.add(f); return () => { up.delete(f); }; };

/** Asks how the check is going until it ends (up to a quarter of an hour; it carries on without the app). */
export async function gateOf(id: number, token: string | null) {
  const began = Date.now();
  while (Date.now() - began < 15 * 60e3) {
    await new Promise((ok) => setTimeout(ok, Date.now() - began < 60e3 ? 2000 : 6000));
    try { const s = (await api<{ state: string }>(`/api/app/w/waves/${id}/checks?at=${Math.floor(Date.now() / 1000)}`, { token })).state; if (s !== 'checking') return s; } catch { /* asked again */ }
  }
  return 'later';
}

const trips = new Map<Input, Trip>();
async function run(input: Input) {
  const go = trip(); trips.set(input, go);
  const id = input.draft.id; const owner = input.owner!; const job = () => jobs.get(owner);
  set(owner, { id, cover: input.cover, progress: 0.02, state: 'up' });
  try {
    input.main = await ownCopy(input.main, id + '-0');
    input.extra = await Promise.all(input.extra.map((f, i) => ownCopy(f, id + '-' + (i + 1))));
    if (input.joins) input.joins = await Promise.all(input.joins.map(async (f, i) => ({ ...f, ...(await ownCopy(f, id + '-j' + i)) })));
    if (input.poster && !input.poster.blob) input.poster = await ownCopy(input.poster, id + '-cover');
    const said = input.body.edits?.voice;
    if (said?.uri) { const mine = await ownCopy({ uri: said.uri, type: 'audio/mp4' }, id + '-voice'); input.body = { ...input.body, edits: { ...input.body.edits, voice: { ...said, uri: mine.uri } } }; }
    keepLast(owner);
    type Slot = { url: string; path: string };
    const heavy = await sizeOf(input.main);
    const parts = input.extra.length === 0 && heavy > ONE_FILE ? Math.ceil(heavy / PIECE) : 0;
    const joins = await Promise.all((input.joins || []).map(async (f) => { const size = await sizeOf(f); return { ext: f.ext, parts: size > ONE_FILE ? Math.ceil(size / PIECE) : 0 }; }));
    const still = input.slots && Date.now() - input.slots.at < SLOTS_LAST;
    const slots: { video: Slot; poster: Slot; more?: Slot[]; parts?: Slot[]; joins?: { path: string; url?: string; parts?: Slot[] }[]; posted?: Wave; scheduled?: string } = still ? input.slots!.got : await steady(() => go.race(api<any>('/api/app/w/upload', { method: 'POST', body: { key: input.key, ext: input.ext, more: input.extra.length, parts, ...(joins.length ? { joins } : {}) }, token: input.token })), go);
    if (!still && !slots.posted) { input.slots = { at: Date.now(), got: slots }; keepLast(owner); }
    // (Up already: the last try got there, only its answer was lost.)
    if (!slots.posted && parts && (slots.parts?.length || 0) < parts) throw new Error('This video is too long to post.');
    if (!slots.posted && (slots.joins?.length || 0) < joins.length) throw new Error('This video is too long to post.');
    const files: { file: File; slot: Slot; parts?: Slot[] }[] = slots.posted ? [] : [
      { file: input.main, slot: slots.video, ...(parts ? { parts: slots.parts } : {}) },
      ...(input.joins || []).map((file, i) => ({ file, slot: { url: slots.joins![i].url || '', path: slots.joins![i].path }, parts: slots.joins![i].parts })),
      ...input.extra.map((file, i) => ({ file, slot: slots.more![i] })),
      ...(input.poster ? [{ file: input.poster, slot: slots.poster }] : []),
    ];
    const sizes = await Promise.all(files.map((f) => sizeOf(f.file)));
    const total = sizes.reduce((a, b) => a + b, 0) || 1;
    const done = files.map(() => 0);
    const tell = () => { const p = done.reduce((a, d, i) => a + d * sizes[i], 0) / total; const j = job(); if (j?.id === id) set(owner, { ...j, progress: Math.min(0.97, 0.03 + p * 0.94) }); };
    // Three at a time.
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        if (files[i].parts) await putInPieces(files[i].file, files[i].parts!, (part) => { done[i] = part; tell(); }, go);
        else await steady(() => put(files[i].slot.url, files[i].file, (part) => { done[i] = part; tell(); }, go), go);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    // A voice recorded over it goes up first, as its own small file.
    const voice = input.body.edits?.voice;
    if (voice?.uri && !slots.posted) {
      const slot = await go.race(api<{ url: string; path: string }>('/api/app/w/comment-upload', { method: 'POST', body: { ext: 'm4a' }, token: input.token }));
      await put(slot.url, { uri: voice.uri, type: 'audio/mp4' }, () => {}, go);
      input.body = { ...input.body, edits: { ...input.body.edits, voice: { path: slot.path, from: voice.from, seconds: voice.seconds, volume: voice.volume, effect: voice.effect } } };
    }
    const r = slots.posted ? { wave: slots.posted, scheduled: slots.scheduled } : await steady(() => go.race(api<{ wave: Wave; scheduled?: string }>('/api/app/w/waves', { method: 'POST', token: input.token, body: {
      ...input.body, key: input.key,
      video: slots.video.path, parts, ...(joins.length ? { joins: joins.map((f, i) => ({ path: slots.joins![i].path, parts: f.parts, seconds: input.joins![i].seconds })) } : {}), poster: input.poster ? slots.poster.path : '',
      photos: (slots.more || []).slice(0, input.extra.length).map((s) => s.path),
    } })), go);
    go.end();
    removeDraft(id).catch(() => {});
    setLast(owner, null);
    // It plays from the phone's own copies (they go the next time the app opens): nothing black while it's fetched back.
    const w = r.wave;
    if (w.kind === 'photo') (w.photos?.length ? w.photos : [w.video]).forEach((u, i) => keepPosted(u, (i ? input.extra[i - 1] : input.main)?.uri));
    else keepPosted(w.video, parts ? null : input.main.uri);
    keepPosted(w.poster, input.poster?.uri);
    // Up: it plays for you straight away. It's checked behind the scenes (its pictures and words, then its
    // sound); once it passes it's out for everyone, and the card offers to share it.
    const mine = () => { const j = job(); return !j || j.id === id || j.state !== 'up'; };
    const tellUp = () => { if (whoNow() === owner) up.forEach((f) => f(r.wave)); };
    if (r.wave.state === 'checking' && !r.scheduled) {
      set(owner, { id, cover: input.cover, progress: 1, state: 'checking', wave: r.wave, list: input.list });
      tellUp();
      const end = await gateOf(r.wave.id, input.token);
      if (go.why === 'cancelled') return;
      if (end === 'blocked' || end === 'review') { patchWave(r.wave.id, { state: end }); if (mine()) set(owner, { id, cover: input.cover, progress: 1, state: 'blocked', wave: { ...r.wave, state: end }, list: input.list }); return; }
      if (end !== 'live') { if (job()?.id === id) set(owner, null); return; }
      r.wave = { ...r.wave, state: undefined };
      patchWave(r.wave.id, { state: undefined });
      // Made one there: from now on it's that.
      if (input.joins?.length) await api<{ wave: Wave }>('/api/app/w/waves/' + r.wave.id, { token: input.token }).then((x) => { if (!x?.wave) return; r.wave = x.wave; const { video, edits, words, width, height, duration } = x.wave; patchWave(x.wave.id, { video, edits, words, width, height, duration }); }).catch(() => {});
    } else if (!r.scheduled) tellUp();
    if (input.shareTo && !r.scheduled) {
      const link = `${API_BASE}/wave?id=${r.wave.id}`;
      const text = encodeURIComponent((input.shareText ? input.shareText + '\n' : '') + link);
      Linking.openURL(input.shareTo === 'whatsapp' ? `whatsapp://send?text=${text}` : `tg://msg?text=${text}`).catch(() => Share.share({ message: link }).catch(() => {}));
    }
    if (mine()) set(owner, { id, cover: input.cover, progress: 1, state: 'done', wave: r.wave, list: input.list, scheduled: r.scheduled });
    if (r.scheduled) setTimeout(() => { if (job()?.id === id && job()?.state === 'done') set(owner, null); }, 7000);
  } catch (problem: any) {
    // Cancelled: everything was seen to there.
    if (go.why === 'cancelled') return;
    // Its addresses ran out, or it was turned down: new ones the next time.
    if (/^upload 4/.test(String(problem?.message))) input.slots = null;
    if (go.why === 'stuck') problem = new Error('Network dropped');
    require('./errors').reportError(problem, { place: 'wave upload' });
    // The network: it carries on by itself when that's back.
    if (isDrop(problem)) { const n = input.tried || 0; whenBack(() => { if (lasts.get(owner) === input && job()?.state === 'failed') { input.tried = n + 1; run(input); } }, n); }
    // Nothing lost: it waits in Drafts, and the card can try again.
    saveDraft(input.draft, owner).catch(() => {});
    set(owner, { id, cover: input.cover, progress: job()?.progress || 0, state: 'failed', error: isDrop(problem) ? undefined : problem?.message });
  } finally { go.end(); if (trips.get(input) === go) trips.delete(input); }
}
/** The way to cancel the wave going up now, or null. It stops at once and its draft stays; one that reached the
 *  server at the last moment (while you were being asked) is deleted there. */
export function uploadToCancel(): (() => void) | null {
  const owner = whoNow(); const input = lasts.get(owner);
  if (!input || jobs.get(owner)?.state !== 'up') return null;
  return () => {
    trips.get(input)?.stop('cancelled');
    const job = jobs.get(owner); const wave = job?.id === input.draft.id ? job.wave : undefined;
    if (job?.id === input.draft.id) set(owner, null);
    if (lasts.get(owner) === input) setLast(owner, null);
    if (wave) require('./wavesDb').dropWave(wave.id);
    forgetPost(owner, input.key, input.token);
    saveDraft(input.draft, owner).catch(() => {}).then(cleanCopies);
  };
}

// Written down until it's up: one that failed, or was cut short by closing the app, is there the next time with "try again".
const LAST = 'luka.waveUpload'; const lastKey = (owner: number) => LAST + (owner ? '.' + owner : '');
const keepLast = (owner: number): Promise<void> => {
  if (Platform.OS === 'web') return Promise.resolve();
  const store = require('./storage').default; const last = lasts.get(owner);
  return (last ? store.setItem(lastKey(owner), JSON.stringify({ ...last, token: null, at: Date.now(), cover: typeof last.cover === 'string' ? last.cover : last.poster?.uri || '' })) : store.removeItem(lastKey(owner))).catch(() => {});
};
/** One written down before each account had its own goes to the account that made it; anyone else leaves it where it is. */
async function takeOld(owner: number, artistId?: number | null) {
  const store = require('./storage').default; const old = await store.getItem(LAST); if (!old) return;
  const was = JSON.parse(old); const list = String(was?.list || '');
  if (/^(person|artist):\d/.test(list)) { if (list !== 'person:' + owner && !(artistId && list === 'artist:' + artistId)) return; }
  // It doesn't say whose it is: the first account's.
  else { await firstKnown(); if (whoNow() !== owner || !isOld(was?.at)) return; }
  if (!(await store.getItem(lastKey(owner)))) await store.setItem(lastKey(owner), old);
  await store.removeItem(LAST);
}
const woke = new Set<number>();
export async function wakeUpload(token: string | null, artistId?: number | null) {
  const owner = whoNow();
  if (!owner || woke.has(owner) || !token) return; woke.add(owner);
  sendDrops(owner, token);
  if (Platform.OS === 'web') return;
  try {
    await takeOld(owner, artistId);
    const kept = JSON.parse((await require('./storage').default.getItem(lastKey(owner))) || 'null');
    if (!kept?.main?.uri) { cleanCopies(); return; }
    if (jobs.get(owner) || lasts.get(owner) || Date.now() - kept.at > 7 * 864e5) return;
    const FS = require('expo-file-system/legacy'); const at = (f: File) => ({ ...f, uri: here(f.uri || '') });
    const input: Input = { ...kept, token, owner, key: kept.key || newKey(), main: at(kept.main), extra: (kept.extra || []).map(at), ...(kept.joins ? { joins: kept.joins.map((f: any) => ({ ...f, ...at(f) })) } : {}), poster: kept.poster?.uri ? at(kept.poster) : null };
    const said = input.body?.edits?.voice; if (said?.uri) input.body = { ...input.body, edits: { ...input.body.edits, voice: { ...said, uri: here(said.uri) } } };
    for (const f of [input.main, ...input.extra, ...(input.joins || [])]) if (!(await FS.getInfoAsync(f.uri)).exists) { setLast(owner, null); return; }
    lasts.set(owner, input); set(owner, { id: input.draft.id, cover: input.poster?.uri || input.cover, progress: 0, state: 'failed' });
  } catch { /* nothing left behind */ }
}
export function startUpload(input: Input) { const mine = { ...input, owner: whoNow(), key: newKey() }; lasts.set(mine.owner, mine); run(mine); }
export function retryUpload() { const last = lasts.get(whoNow()); if (last && jobNow()?.state === 'failed') run(last); }
/** This account's wave is on its way (one at a time). */
export const uploading = () => jobNow()?.state === 'up';
/** Anyone's on this phone: the app isn't opened again by an update meanwhile. */
export const anyUploading = () => [...jobs.values()].some((j) => j.state === 'up');
