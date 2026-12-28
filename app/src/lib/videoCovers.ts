// The picture that stands for a video that has none of its own: taken out of it on the phone, one video at a time, and kept
// while the app is open.
import { Platform } from 'react-native';
import { framesOf, stillOf } from './videoStill';

const made = new Map<string, string>(); const going = new Map<string, Promise<string>>(); let line: Promise<unknown> = Promise.resolve();
const keyOf = (uri: string, at: number) => uri + '|' + at.toFixed(1);
const take = (uri: string, at: number, width: number) => (Platform.OS !== 'web' ? stillOf(uri, at, width) : new Promise<string>((ok) => { const off = framesOf(null, uri, [at], (_i, x) => ok(x?.uri || ''), width); setTimeout(() => { off(); ok(''); }, 5000); }));
/** Already taken, or ''. */
export const madeCover = (uri: string, at: number) => made.get(keyOf(uri, at)) || '';
/** Its picture at this second; '' when the phone can't (asked again the next time). */
export function coverOf(uri: string, at: number, width = 480): Promise<string> {
  const key = keyOf(uri, at); const had = made.get(key); if (had) return Promise.resolve(had);
  const now = going.get(key); if (now) return now;
  const mine = line.then(() => take(uri, at, width)).catch(() => '').then((x) => { going.delete(key); if (x) made.set(key, x); return x; });
  going.set(key, mine); line = mine; return mine;
}
