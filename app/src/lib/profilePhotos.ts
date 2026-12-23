// Your pictures in Waves (the round one and the background), changed from the editor or from the picture opened big.
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { useAccount } from './account';
import { api } from './api';

type Account = ReturnType<typeof useAccount>;
/** Sends a picture up; its path on the server. */
export async function sendPicture(uri: string, token: string | null) {
  const slots = await api<{ poster: { url: string; path: string } }>('/api/app/w/upload', { method: 'POST', body: { ext: 'jpg' }, token });
  const blob = await (await fetch(uri)).blob();
  const sent = await fetch(slots.poster.url, { method: 'PUT', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true' }, body: blob });
  if (!sent.ok) throw new Error('Upload failed');
  return slots.poster.path;
}
const pick = async (aspect: [number, number]) => {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect, quality: 0.9 } as any);
  return r.canceled ? '' : r.assets?.[0]?.uri || '';
};
/** Picks a new round picture and puts it up (an artist's Waves picture only); true once it's done. */
export async function changePicture(account: Account) {
  const uri = await pick([1, 1]); if (!uri) return false;
  if (account.asArtist) await account.setInWaves({ avatar: await sendPicture(uri, account.token) }, uri); else await account.setPhoto(uri);
  return true;
}
/** Picks a new background; `shown` gets it at once, and what was there again if it doesn't go up. */
export async function changeBackground(account: Account, shown: (uri: string | null) => void) {
  const uri = await pick([16, 9]); if (!uri) return false;
  shown(uri);
  try { await api('/api/app/w/settings', { method: 'PATCH', body: { background: await sendPicture(uri, account.token) }, token: account.token }); return true; }
  catch (problem) { shown(null); throw problem; }
}
/** Saves a picture to the phone's photos. */
export async function keepPicture(url: string) {
  if (Platform.OS === 'web') return false;
  const FS = require('expo-file-system/legacy'); const ML = require('expo-media-library/legacy');
  if (!(await ML.requestPermissionsAsync(true))?.granted) return false;
  const got = await FS.downloadAsync(url, FS.cacheDirectory + 'picture-' + Date.now() + '.jpg');
  await ML.saveToLibraryAsync(got.uri);
  return true;
}
