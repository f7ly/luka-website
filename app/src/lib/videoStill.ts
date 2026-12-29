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
    // Small ones, a few at a time. Nothing yet (the video isn't in the player): asked again. One the video can't give takes
    // its whole group with it, so that group is asked for one by one, and a moment that has none takes the one beside it.
    const ask = async (at: number[]): Promise<any[]> => { for (let n = 0; n < 40 && on; n++) { const some = await player.generateThumbnailsAsync(at, { maxWidth }); if (some?.length) return some; await new Promise((ok) => setTimeout(ok, 50)); } return []; };
    let last: any = null;
    for (let i = 0; i < times.length && on; i += 8) {
      const group = times.slice(i, i + 8); let some = await ask(group).catch(() => [] as any[]);
      if (some.length < group.length) { some = []; for (const at of group) { const [x] = on ? await ask([at]).catch(() => ask([Math.max(0, at - 0.3)])).catch(() => []) : []; some.push(x || null); } }
      if (on) some.forEach((x: any, k: number) => { last = x || last; if (last) got(i + k, last); });
    }
  })().catch(() => {});
  return () => { on = false; };
}
