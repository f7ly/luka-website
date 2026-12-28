// One picture out of a video, saved as a file (nothing when the phone can't).
import { Platform } from 'react-native';

export async function stillOf(uri: string, at: number, maxWidth = 1080): Promise<string> {
  if (Platform.OS === 'web') return '';
  try {
    const { createVideoPlayer } = require('expo-video'); const { ImageManipulator, SaveFormat } = require('expo-image-manipulator'); const player = createVideoPlayer(uri);
    // The video isn't in the player yet when it has just been made, and asking then gives nothing: asked again until it is.
    const first = async () => { for (let n = 0; n < (/^https?:/.test(uri) ? 160 : 40); n++) { const [x] = await player.generateThumbnailsAsync([at], { maxWidth }); if (x || player.status === 'error') return x; await new Promise((ok) => setTimeout(ok, 50)); } return null; };
    try { const x = await first(); return x ? (await (await ImageManipulator.manipulate(x).renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.92 })).uri : ''; } finally { player.release(); }
  } catch { return ''; }
}

/** A row of small pictures out of a video, one for each moment, told as they come. */
export function framesOf(player: any, uri: string, times: number[], got: (at: number, picture: any) => void, maxWidth = 130): () => void {
  let on = true;
  (async () => {
    if (Platform.OS === 'web') {
      const el = document.createElement('video'); el.src = uri; el.muted = true; el.playsInline = true;
      await new Promise((ok, no) => { el.onloadeddata = ok; el.onerror = no; });
      const canvas = document.createElement('canvas'); canvas.width = maxWidth; canvas.height = Math.round((maxWidth * el.videoHeight) / Math.max(1, el.videoWidth));
      for (let i = 0; i < times.length && on; i++) { el.currentTime = times[i]; await new Promise((ok) => { el.onseeked = ok; setTimeout(ok, 1500); }); canvas.getContext('2d')!.drawImage(el, 0, 0, canvas.width, canvas.height); if (on) got(i, { uri: canvas.toDataURL('image/jpeg', 0.7) }); }
      return;
    }
    for (let i = 0; i < times.length && on; i += 8) { const some = await player.generateThumbnailsAsync(times.slice(i, i + 8), { maxWidth }); if (on) some.forEach((x: any, k: number) => got(i + k, x)); }
  })().catch(() => {});
  return () => { on = false; };
}
