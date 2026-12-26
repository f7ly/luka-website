// Your pictures in Waves (the round one and the background), changed from the editor or from the picture opened big.
import { Image } from 'expo-image';
import { Platform } from 'react-native';
import type { useAccount } from './account';
import { absolute, api } from './api';
import { myArtist } from './myProfile';
import { pickPicture, type Picked, type Shape } from './pictureFile';

type Account = ReturnType<typeof useAccount>;
type Slot = { url: string; path: string };
/** The fitting page (see PhotoCropper), and what's said when a file can't be used. */
export type Asked = { fit: (photo: Picked, shape: Shape) => Promise<string>; gifTooBig: string; photosOnly: string };
/** Sends a picture up; its path on the server. A drop in the network is tried once more, with a new address. */
async function sendPicture(uri: string, gif: boolean, token: string | null) {
  const file = await (await fetch(uri)).blob();
  const once = async () => {
    const slots = await api<{ video: Slot; poster: Slot }>('/api/app/w/upload', { method: 'POST', body: { ext: gif ? 'gif' : 'jpg', what: 'background' }, token });
    const slot = gif ? slots.video : slots.poster;
    // A new picture is always a new file, so phones keep the one they have instead of downloading it again.
    const sent = await fetch(slot.url, { method: 'PUT', headers: { 'content-type': gif ? 'image/gif' : 'image/jpeg', 'x-upsert': 'true', 'cache-control': 'max-age=31536000' }, body: file });
    if (!sent.ok) throw new Error('Upload failed');
    return slot.path;
  };
  try { return await once(); } catch (problem: any) { if (problem?.status && problem.status < 500) throw problem; await new Promise((ok) => setTimeout(ok, 1200)); return once(); }
}
/** Picks one and fits it (a GIF goes as it is); null when it was closed. */
async function choose(shape: Shape, asked: Asked) {
  const p = await pickPicture(asked); if (!p) return null;
  const uri = p.gif ? p.uri : await asked.fit(p, shape);
  return uri ? { uri, gif: Boolean(p.gif) } : null;
}
/** Picks a new round picture and puts it up (an artist's Waves picture only); true once it's done. */
export async function changePicture(account: Account, asked: Asked, busy: (on: boolean) => void = () => {}) {
  const got = await choose('round', asked); if (!got) return false;
  busy(true);
  try {
    if (myArtist(account.listener)) await account.setInWaves({ avatar: await sendPicture(got.uri, got.gif, account.token) }, got.uri); else await account.setPhoto(got.uri, got.gif);
    return true;
  } finally { busy(false); }
}
/** Picks a new background; `shown` gets it at once, then null if it doesn't go up (what was there is put back). */
export async function changeBackground(account: Account, asked: Asked, shown: (uri: string | null) => void, busy: (on: boolean) => void = () => {}) {
  const got = await choose('wide', asked); if (!got) return false;
  busy(true); shown(got.uri);
  try {
    const path = await sendPicture(got.uri, got.gif, account.token);
    const said = await api<{ background?: string }>('/api/app/w/settings', { method: 'PATCH', body: { background: path }, token: account.token });
    // The server's copy is on the phone before it takes over, so nothing flashes.
    await Image.prefetch(said?.background || absolute('/media/' + path)).catch(() => false);
    return true;
  } catch (problem) { shown(null); throw problem; } finally { busy(false); }
}
export const removeBackground = (account: Account) => api('/api/app/w/settings', { method: 'PATCH', body: { background: '' }, token: account.token });
/** Saves a picture to the phone's photos. */
export async function keepPicture(url: string) {
  if (Platform.OS === 'web') return false;
  const FS = require('expo-file-system/legacy'); const ML = require('expo-media-library/legacy');
  if (!(await ML.requestPermissionsAsync(true))?.granted) return false;
  const got = await FS.downloadAsync(url, FS.cacheDirectory + 'picture-' + Date.now() + (/\.gif($|\?)/i.test(url) ? '.gif' : '.jpg'));
  await ML.saveToLibraryAsync(got.uri);
  return true;
}
/** A picture picked, fitted and sent up, for something that isn't yours; null when it was closed. */
export async function newPicture(account: Account, shape: Shape, asked: Asked, busy: (on: boolean) => void = () => {}) {
  const got = await choose(shape, asked); if (!got) return null;
  busy(true); try { return { uri: got.uri, path: await sendPicture(got.uri, got.gif, account.token) }; } finally { busy(false); }
}
