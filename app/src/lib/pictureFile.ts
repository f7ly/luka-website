// The file behind a profile photo or background: picked (a photo or a GIF, never a video), and cut to the size it's shown at.
import * as ImagePicker from 'expo-image-picker';
import { sizeOf } from './videoShrink';

export type Picked = { uri: string; width: number; height: number; gif?: boolean };
export type Shape = 'round' | 'wide' | 'square';
export type Window = { x: number; y: number; width: number; height: number };
/** The most a GIF may weigh: it goes up as it is, so it keeps moving. */
export const GIF_LIMIT = 5 * 1024 * 1024;
const WIDTH: Record<Shape, number> = { round: 800, wide: 1440, square: 1200 };
const EDITOR = 2400; // Bigger than this only makes the fitting page slow.

export const isGif = (a: { uri: string; mimeType?: string | null; fileName?: string | null }) => a.mimeType === 'image/gif' || /\.gif($|\?)/i.test(a.fileName || a.uri);
/** Picks one from Photos; null when nothing was picked. */
export async function pickPicture(words: { gifTooBig: string; photosOnly: string }): Promise<Picked | null> {
  // "Current" keeps a GIF as the GIF (otherwise iOS hands back a still picture).
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current });
  const a = r.canceled ? null : r.assets?.[0]; if (!a?.uri) return null;
  if (a.type === 'video' || /^video\//.test(a.mimeType || '')) throw new Error(words.photosOnly);
  if (isGif(a)) {
    if ((a.fileSize || await sizeOf(a.uri)) > GIF_LIMIT) throw new Error(words.gifTooBig);
    return { uri: a.uri, width: a.width || 1, height: a.height || 1, gif: true };
  }
  const { manipulateAsync, SaveFormat } = require('expo-image-manipulator');
  // Turned the right way up and light enough to move smoothly.
  const wide = (a.width || 0) >= (a.height || 0); const most = Math.max(a.width || 0, a.height || 0);
  // (Photos needs a moment to close: the fitting page can't open over it while it does.)
  const closed = new Promise((ok) => setTimeout(ok, 600));
  const out = await manipulateAsync(a.uri, most > EDITOR ? [{ resize: wide ? { width: EDITOR } : { height: EDITOR } }] : [], { compress: 0.95, format: SaveFormat.JPEG });
  await closed;
  return { uri: out.uri, width: out.width, height: out.height };
}
/** Whole pixels of the picture under the window, never outside it. */
export function cutOf(p: { width: number; height: number }, win: Window) {
  const width = Math.max(1, Math.min(p.width, Math.round(win.width))), height = Math.max(1, Math.min(p.height, Math.round(win.height)));
  return { originX: Math.max(0, Math.min(p.width - width, Math.round(win.x))), originY: Math.max(0, Math.min(p.height - height, Math.round(win.y))), width, height };
}
export async function cutPicture(p: Picked, win: Window, shape: Shape): Promise<string> {
  const { manipulateAsync, SaveFormat } = require('expo-image-manipulator');
  const crop = cutOf(p, win);
  return (await manipulateAsync(p.uri, [{ crop }, ...(crop.width > WIDTH[shape] ? [{ resize: { width: WIDTH[shape] } }] : [])], { compress: 0.82, format: SaveFormat.JPEG })).uri;
}
