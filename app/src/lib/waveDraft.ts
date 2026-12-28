// What's being made into a wave, passed from the camera or the gallery to the editor, and drafts
// kept on the phone (copied into the app's own folder so they stay after a restart).
import AsyncStorage, { readNow } from './storage';
import type { Edits } from '../components/WaveLook';
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { firstKnown, isMine, isOld, whoNow } from './who';

/** The camera and in-app gallery need the parts added in 1.7.0; older builds use the system picker. */
export const cameraReady = Platform.OS !== 'web' && Boolean(requireOptionalNativeModule('ExpoCamera')) && Boolean(requireOptionalNativeModule('ExpoMediaLibrary'));

export type Media = { uri: string; type: 'video' | 'photo'; width: number; height: number; duration: number };
export type Overlay = { /** A moving picture in place of the emoji: one of the app's (`s/…`) or a GIF's address, and its shape. */ pic?: { u: string; w: number; h: number }; /** Its own name in the editor (never sent on). */ k?: string; /** The size its lines were set at (waves): made bigger or smaller by the fingers, they break in the same places. */ base?: number; text: string; x: number; y: number; color: string; style: 'plain' | 'box' | 'outline' | 'soft' | 'lift' | 'emoji'; size: number; /** How the words come on (waves). */ move?: 'fade' | 'rise' | 'pop' | 'type' | 'beat' | 'swing'; /** A text style (stories): modern, classic, signature… */ font?: string; align?: 'left' | 'center' | 'right'; /** Turned, in degrees (stories). */ rotate?: number; /** On a video wave: when it shows, in seconds from the start (all the way through when not set). */ from?: number; to?: number };
export type Draft = {
  /** The account that made it (none: kept before accounts had their own). */ owner?: number;
  id: string; media: Media[]; trackId: number | null; soundStart: number; soundVolume: number; videoVolume: number;
  title: string; caption: string; location: string; visibility: 'everyone' | 'followers' | 'friends' | 'me'; allowComments: boolean;
  allowDownload: boolean; ai: boolean; overlays: Overlay[]; cover: string | null; savedAt: string;
  edits?: Edits;
  poll?: { question: string; options: string[]; x: number; y: number } | null;
  partners?: { id: number; artistId?: number; name: string; username: string; avatar: string }[];
  people?: { id: number; artistId?: number; name: string; username: string; avatar: string }[];
  /** The comment this wave answers. */
  replyTo?: { id: number; name: string; avatar: string; text: string } | null;
  /** When it goes up, who it's posted as, and where its link is sent. */ publishAt?: string | null; asArtist?: boolean; shareTo?: 'whatsapp' | 'telegram' | null;
};
/** Drafts each account may keep. */
export const MOST_DRAFTS = 30;

let pending: Media[] | null = null;
let pendingDraft: Draft | null = null;
/** The camera or gallery hands the chosen media to the editor (with the camera's filter and speed). */
let pendingEdits: Draft['edits'] | null = null;
export const handOver = (media: Media[], edits: Draft['edits'] | null = null) => { pending = media; pendingDraft = null; pendingEdits = edits; };
// Taken by the editor as it opens. It may be drawn twice before it's on screen, so what's handed over
// stays a moment longer, then goes.
const soon = (clear: () => void) => { setTimeout(clear, 1200); };
export const takeEdits = () => { const e = pendingEdits; if (e) soon(() => { if (pendingEdits === e) pendingEdits = null; }); return e; };
export const handOverDraft = (d: Draft) => { pendingDraft = d; pending = null; };
// Back from the editor to the gallery, still open under it: the same ones chosen again carry on as they were left.
let chosenAs = ''; let left: { as: string; d: Draft } | null = null;
export const carryOn = (as: string) => { const it = left?.as === as ? left.d : null; left = null; chosenAs = as; if (it) handOverDraft(it); return Boolean(it); };
export const leaveAs = (d: Draft | null) => { left = d && chosenAs ? { as: chosenAs, d } : null; };
export const takeHandOver = () => { const m = pending; if (m) soon(() => { if (pending === m) pending = null; }); return m; };
export const hasHandOver = () => Boolean(pending || pendingDraft);
// More videos and photos for the one being edited: the gallery opens over it, and what's chosen goes back to who asked.
let wanting: ((more: Media[]) => void) | null = null;
export const askMore = (got: (more: Media[]) => void) => { wanting = got; };
export const giveMore = (more: Media[]) => { const got = wanting; wanting = null; got?.(more); };
/** Where making a wave starts: the camera in the app, or the photo library on builds without it. */
export const createPath = () => (cameraReady ? '/wave-create' : '/wave-post');

/** Making a wave: first the system asks for the camera, microphone and photos (each once), then the
 *  camera opens — or the gallery when the camera was refused. Builds without the camera use the library. */
export async function startWave(go: (to: any) => void, params: Record<string, string> = {}) {
  if (!cameraReady) { go({ pathname: '/wave-post', params }); return; }
  let camera = false;
  try {
    const { Camera } = require('expo-camera');
    const ML = require('expo-media-library/legacy');
    const cam = await Camera.requestCameraPermissionsAsync();
    camera = Boolean(cam?.granted);
    if (camera) await Camera.requestMicrophonePermissionsAsync().catch(() => null);
    await ML.requestPermissionsAsync(false, ['photo', 'video']).catch(() => null);
  } catch { /* asked again on the screen */ }
  go({ pathname: camera ? '/wave-create' : '/wave-gallery', params });
}
export const takeDraft = () => { const d = pendingDraft; if (d) soon(() => { if (pendingDraft === d) pendingDraft = null; }); return d; };

/** The app's folder moves when the app is installed again: a file kept in it is found where it is now. */
export const here = (uri: string) => {
  const at = Platform.OS === 'web' ? -1 : uri.search(/\/(wave-drafts|wave-keep|story-keep|story-drafts)\//);
  return at < 0 ? uri : require('expo-file-system/legacy').documentDirectory + uri.slice(at + 1);
};
const KEY = 'luka.waveDrafts';
/** This account's drafts. */
export const listDrafts = async () => (await allDrafts()).filter((d) => isMine(d, d.savedAt));
/** The same without waiting, for a page that's opening (none when the storage can't be read at once). */
export const draftsNow = () => read(readNow(KEY)).filter((d) => isMine(d, d.savedAt));
/** How many bytes these take on the phone. */
export async function draftsSize(list: Draft[]): Promise<number> {
  if (Platform.OS === 'web') return 0;
  try { const FS = require('expo-file-system/legacy'); const all = await Promise.all([...new Set(list.flatMap(filesOf))].map((f) => FS.getInfoAsync(f, { size: true }).catch(() => null))); return all.reduce((n: number, i: any) => n + (i?.exists ? Number(i.size) || 0 : 0), 0); } catch { return 0; }
}
const allDrafts = async () => read(await AsyncStorage.getItem(KEY));
function read(kept: string | null): Draft[] {
  try {
    const list: Draft[] = JSON.parse(kept || '[]');
    return list.map((d) => ({ ...d, media: d.media.map((m) => ({ ...m, uri: here(m.uri) })), ...(d.cover ? { cover: here(d.cover) } : {}), ...(d.edits?.voice?.uri ? { edits: { ...d.edits, voice: { ...d.edits.voice, uri: here(d.edits.voice.uri) } } } : {}) }));
  } catch { return []; }
}
// One change to the drafts at a time: two at once would each write over the other's.
let line: Promise<unknown> = Promise.resolve();
const inTurn = <R>(run: () => Promise<R>): Promise<R> => { const mine = line.then(run, run); line = mine.catch(() => {}); return mine; };
const filesOf = (d?: Draft) => [...(d?.media || []).map((m) => m.uri), d?.cover, d?.edits?.voice?.uri].filter((u): u is string => Boolean(u?.includes('/wave-drafts/')));
/** The files no draft uses any more go. */
async function clearFiles(was: string[], left: Draft[]) {
  const used = new Set(left.flatMap(filesOf));
  try { const FS = require('expo-file-system/legacy'); for (const f of was) if (!used.has(f)) await FS.deleteAsync(f, { idempotent: true }); } catch { /* fine */ }
}
export const saveDraft = (d: Draft, owner = whoNow(), force = true) => inTurn(() => writeDraft(d, owner, force));
async function writeDraft(d: Draft, owner: number, force: boolean) {
  // Thirty for each account. None is ever thrown away for a new one: saving says it's full (a post that couldn't go up
  // is kept all the same).
  const all = await allDrafts(); const before = all.find((x) => x.id === d.id); const list = all.filter((x) => x.id !== d.id);
  if (!force && list.filter((x) => x.owner === owner || (owner === whoNow() && isMine(x, x.savedAt))).length >= MOST_DRAFTS) throw new Error('draftsFull');
  let media = d.media;
  try {
    const FS = require('expo-file-system/legacy');
    if (FS?.documentDirectory) {
      const dir = FS.documentDirectory + 'wave-drafts/';
      await FS.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
      // Each file has a name of its own: one added to a kept draft never lands on another that's still in it.
      const name = dir + d.id + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '-';
      media = await Promise.all(d.media.map(async (m, i) => {
        if (!/^file:/.test(m.uri) || m.uri.startsWith(dir)) return m;
        const to = name + i + (m.type === 'video' ? '.mp4' : '.jpg');
        await FS.copyAsync({ from: m.uri, to });
        return { ...m, uri: to };
      }));
      // The cover picked for it.
      if (d.cover && /^file:/.test(d.cover) && !d.cover.startsWith(dir)) { const to = name + 'cover.jpg'; await FS.copyAsync({ from: d.cover.split('#')[0], to }); d = { ...d, cover: to }; }
      const v = d.edits?.voice;
      if (v?.uri && /^file:/.test(v.uri) && !v.uri.startsWith(dir)) { const to = name + 'voice.m4a'; await FS.copyAsync({ from: v.uri, to }); d = { ...d, edits: { ...d.edits, voice: { ...v, uri: to } } }; }
    }
  } catch { /* kept where they are */ }
  const kept: Draft = { ...d, media, owner, savedAt: new Date().toISOString() };
  await AsyncStorage.setItem(KEY, JSON.stringify([kept, ...list]));
  await clearFiles(filesOf(before), [kept, ...list]);
}
// The wave being made right now, written down as it changes: if the app closes by itself, it can be carried on.
const UNSAVED = 'luka.waveUnsaved'; const unsavedKey = () => UNSAVED + (whoNow() ? '.' + whoNow() : '');
export const noteUnsaved = (d: Draft | null, /** When it was left (now, when not said). */ at?: string) => (d ? AsyncStorage.setItem(unsavedKey(), JSON.stringify({ ...d, savedAt: at || new Date().toISOString() })) : AsyncStorage.removeItem(unsavedKey())).catch(() => {});
/** The one left behind in the last day, if its files are still on the phone. */
export async function takeUnsaved(): Promise<Draft | null> {
  try {
    // Its own; or one written down before each account had its own, for the first account only (anyone else leaves it there).
    const who = whoNow(); let key = unsavedKey(); let kept = await AsyncStorage.getItem(key);
    if (!kept) {
      kept = await AsyncStorage.getItem(UNSAVED); if (!kept) return null;
      await firstKnown(); key = UNSAVED;
      if (whoNow() !== who || !isOld(JSON.parse(kept)?.savedAt)) return null;
    }
    const d: Draft | null = JSON.parse(kept);
    await AsyncStorage.removeItem(key);
    if (!d?.media?.length || Date.now() - Date.parse(d.savedAt) > 864e5) return null;
    const FS = require('expo-file-system/legacy');
    for (const m of d.media) if (/^file:/.test(m.uri) && !(await FS.getInfoAsync(m.uri)).exists) return null;
    return d;
  } catch { return null; }
}
export const removeDraft = (id: string) => inTurn(async () => {
  const list = await allDrafts();
  const gone = list.find((x) => x.id === id);
  const left = list.filter((x) => x.id !== id);
  await AsyncStorage.setItem(KEY, JSON.stringify(left));
  await clearFiles(filesOf(gone), left);
});
