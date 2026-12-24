// Your pictures in Waves (the round one and the background), changed from the editor or from the picture opened big.
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { sizeOf, UPLOAD_LIMIT } from './videoShrink';
import type { useAccount } from './account';
import { api } from './api';
import { myArtist } from './myProfile';

type Account = ReturnType<typeof useAccount>;
// A new picture is always a new file, so phones keep the one they have instead of downloading it again.
const KEEP = 'max-age=31536000';
/** Sends a picture up; its path on the server. */
export async function sendPicture(uri: string, token: string | null) {
  const slots = await api<{ poster: { url: string; path: string } }>('/api/app/w/upload', { method: 'POST', body: { ext: 'jpg' }, token });
  const blob = await (await fetch(uri)).blob();
  const sent = await fetch(slots.poster.url, { method: 'PUT', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true', 'cache-control': KEEP }, body: blob });
  if (!sent.ok) throw new Error('Upload failed');
  return slots.poster.path;
}
/** Picks a picture and makes it no wider than it's ever shown (a moving one stays as it is). */
const pick = async (aspect: [number, number], width: number) => {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect, quality: 0.9 } as any);
  const a = r.canceled ? null : r.assets?.[0]; if (!a?.uri) return '';
  if (a.mimeType === 'image/gif' || /\.gif($|\?)/i.test(a.uri)) return a.uri;
  const { manipulateAsync, SaveFormat } = require('expo-image-manipulator');
  return (await manipulateAsync(a.uri, (a.width || width + 1) > width ? [{ resize: { width } }] : [], { compress: 0.82, format: SaveFormat.JPEG })).uri as string;
};
/** Picks a new round picture and puts it up (an artist's Waves picture only); true once it's done. */
export async function changePicture(account: Account) {
  const uri = await pick([1, 1], 640); if (!uri) return false;
  if (myArtist(account.listener)) await account.setInWaves({ avatar: await sendPicture(uri, account.token) }, uri); else await account.setPhoto(uri);
  return true;
}
export type Back = { uri: string; video?: string };
const BACK_SECONDS = 15;
/** Pictures out of a video on the phone: its first one, and a few more for the look at the rules. */
async function frames(uri: string, seconds: number) {
  const { createVideoPlayer } = require('expo-video'); const { ImageManipulator, SaveFormat } = require('expo-image-manipulator');
  const player = createVideoPlayer(uri); const out: string[] = [];
  try {
    const list = await player.generateThumbnailsAsync([0.05, seconds * 0.35, seconds * 0.65, Math.max(0.1, seconds - 0.3)], { maxWidth: 1080 });
    for (const x of list || []) { const drawn = await ImageManipulator.manipulate(x).renderAsync(); out.push((await drawn.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 })).uri); }
  } finally { try { player.release(); } catch { /* gone */ } }
  if (!out.length) throw new Error('No picture');
  return out;
}
const put = async (slot: { url: string }, uri: string, type: string) => {
  const sent = await fetch(slot.url, { method: 'PUT', headers: { 'content-type': type, 'x-upsert': 'true', 'cache-control': KEEP }, body: await (await fetch(uri)).blob() });
  if (!sent.ok) throw new Error('Upload failed');
};
/** Picks a new background, a picture or a short video; `shown` gets it at once, and null if it doesn't go up (put back
 *  what was there). `tooBig` is said when a video is over what can be sent. */
export async function changeBackground(account: Account, kind: 'photo' | 'video', shown: (back: Back | null) => void, tooBig = 'Too big') {
  if (kind === 'photo') {
    const uri = await pick([16, 9], 1440); if (!uri) return false;
    shown({ uri });
    try { await api('/api/app/w/settings', { method: 'PATCH', body: { background: await sendPicture(uri, account.token) }, token: account.token }); return true; }
    catch (problem) { shown(null); throw problem; }
  }
  const IP: any = ImagePicker;
  const r = await IP.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsEditing: true, videoMaxDuration: BACK_SECONDS, videoExportPreset: IP.VideoExportPreset?.H264_1280x720 });
  const v = r.canceled ? null : r.assets?.[0]; if (!v) return false;
  if (await sizeOf(v.uri) > UPLOAD_LIMIT) throw new Error(tooBig);
  const ext = /\.mov($|\?|#)/i.test(v.uri) ? 'mov' : 'mp4';
  const shots = await frames(v.uri, Math.min(BACK_SECONDS, (Number(v.duration) || 3000) / 1000));
  shown({ uri: shots[0], video: v.uri });
  try {
    const slots = await api<any>('/api/app/w/upload', { method: 'POST', body: { ext, what: 'background', more: shots.length - 1 }, token: account.token });
    await Promise.all([put(slots.video, v.uri, ext === 'mov' ? 'video/quicktime' : 'video/mp4'), put(slots.poster, shots[0], 'image/jpeg'), ...slots.more.map((m: any, i: number) => put(m, shots[i + 1], 'image/jpeg'))]);
    await api('/api/app/w/settings', { method: 'PATCH', body: { background: slots.poster.path, background_video: slots.video.path, looks: slots.more.map((m: any) => m.path) }, token: account.token });
    return true;
  } catch (problem) { shown(null); throw problem; }
}
export const removeBackground = (account: Account) => api('/api/app/w/settings', { method: 'PATCH', body: { background: '' }, token: account.token });
/** Saves a picture (or a background's video) to the phone's photos. */
export async function keepPicture(url: string) {
  if (Platform.OS === 'web') return false;
  const FS = require('expo-file-system/legacy'); const ML = require('expo-media-library/legacy');
  if (!(await ML.requestPermissionsAsync(true))?.granted) return false;
  const got = await FS.downloadAsync(url, FS.cacheDirectory + 'picture-' + Date.now() + (/\.(mp4|mov|m4v)($|\?)/i.test(url) ? '.mp4' : '.jpg'));
  await ML.saveToLibraryAsync(got.uri);
  return true;
}
