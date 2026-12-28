// The photo of an ID, on the phone: cut to its frame, looked at, covered, sent, and deleted. It's never kept, and the one from
// before it was covered never leaves the phone.
import { Platform } from 'react-native';
import { API_BASE, ApiError, deviceId } from './api';
import { noNet } from './serverWords';
import { blackAt, bytesOf, greyOf, readable } from './photoLook';
import type { Links } from './verifyLinks';

export type IdKind = 'national' | 'residence' | 'passport' | 'licence';
export type IdPhoto = { uri: string; width: number; height: number; look: 'dark' | 'blurry' | 'fine' };
/** The shape it's shown and sent in. */
export const ID_SHAPE = 341 / 215;
const WIDE = 1600;

const change = async (uri: string, how: any[], more: any = {}) => { const { manipulateAsync, SaveFormat } = require('expo-image-manipulator'); return manipulateAsync(uri, how, { compress: 0.9, format: SaveFormat.JPEG, ...more }); };
/** Deletes a file of ours from the phone. */
export function forget(uri?: string) { if (!uri || Platform.OS === 'web' || !/^file:/.test(uri)) return; try { require('expo-file-system/legacy').deleteAsync(uri, { idempotent: true }).catch(() => {}); } catch { /* gone */ } }

const greys = async (uri: string, width: number) => {
  const { SaveFormat } = require('expo-image-manipulator'); const small = await change(uri, [{ resize: { width } }], { format: SaveFormat.PNG, base64: true, compress: 1 });
  forget(small.uri); return greyOf(bytesOf(small.base64));
};
/** What stood in the frame, out of the whole photo (which filled the screen). */
export async function cutToFrame(uri: string, screen: { width: number; height: number }, frame: { x: number; y: number; width: number; height: number }): Promise<IdPhoto> {
  const up = await change(uri, [], { compress: 0.95 }); if (up.uri !== uri) forget(uri);
  const scale = Math.max(screen.width / up.width, screen.height / up.height); const left = (up.width * scale - screen.width) / 2, top = (up.height * scale - screen.height) / 2;
  const width = Math.min(up.width, (frame.width * 1.04) / scale), height = Math.min(up.height, width / ID_SHAPE);
  const originX = Math.max(0, Math.min(up.width - width, (frame.x + frame.width / 2 + left) / scale - width / 2)), originY = Math.max(0, Math.min(up.height - height, (frame.y + frame.height / 2 + top) / scale - height / 2));
  const out = await change(up.uri, [{ crop: { originX: Math.round(originX), originY: Math.round(originY), width: Math.floor(width), height: Math.floor(height) } }, ...(width > WIDE ? [{ resize: { width: WIDE } }] : [])]);
  forget(up.uri);
  return { uri: out.uri, width: out.width, height: out.height, look: await greys(out.uri, Math.min(480, out.width)).then(readable, () => 'fine' as const) };
}
/** Whether the covering is really in the picture that's about to go. */
export const isCovered = (uri: string, places: [number, number][]) => greys(uri, 480).then((g) => blackAt(g, places), () => false);

/** Sends the request: the accounts, and the photo unless it isn't needed again. */
export async function sendVerify(token: string | null, links: Links, id: IdKind | '', uri?: string) {
  const url = API_BASE + '/api/app/verify'; let status = 0; let said: any = null;
  const headers: Record<string, string> = { accept: 'application/json', authorization: 'Bearer ' + token, 'x-luka-device': await deviceId().catch(() => ''), 'x-verify': encodeURIComponent(JSON.stringify({ links, id })), 'content-type': 'image/jpeg' };
  try {
    if (uri && Platform.OS !== 'web') {
      const FS = require('expo-file-system/legacy'); const r = await FS.uploadAsync(url, uri, { httpMethod: 'POST', uploadType: FS.FileSystemUploadType.BINARY_CONTENT, headers, sessionType: FS.FileSystemSessionType?.FOREGROUND ?? 1 });
      status = r.status; try { said = JSON.parse(r.body); } catch { said = null; }
    } else { const r = await fetch(url, { method: 'POST', headers, body: uri ? await (await fetch(uri)).blob() : undefined }); status = r.status; said = await r.json().catch(() => null); }
  } catch (e) { throw noNet(e); }
  if (status < 200 || status > 299) throw new ApiError(said?.error || `Request failed (${status})`, status);
  return said;
}
