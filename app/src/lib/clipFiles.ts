// A video made out of several files: they stand one after another on one line of seconds, a second apart, so every
// clip is still a part of that one line and nothing else has to know there's more than one file. Going up, only the
// ones in use are sent, and our workflow makes them into one video.
import { clipSeconds, type Clip, type Crop, LEAST_CLIP, MOST_CLIPS, tidy, totalSeconds } from './waveClips';
import type { Media } from './waveDraft';

/** Files in one video, the first with them. */
export const MOST_FILES = 9;
/** Between one file and the next on the line. */
export const APART = 1;
/** A picture among them: where it stands on the line (its clip holds it still), and how long it shows at first. */
const PICTURE = 1; const SHOWN = 3; const LONGEST_HOLD = 10;
const near = (n: number) => Math.round(n * 1000) / 1000;
type Shape = { width: number; height: number };

export const secondsOf = (m: Media) => (m.type === 'photo' ? PICTURE : near(Math.max(0.1, m.duration || 0)));
export function startsOf(files: Media[]) { let at = 0; return files.map((m) => { const s = near(at); at = s + secondsOf(m) + APART; return s; }); }
/** Which file a moment of the line is in, and where in it. */
export function fileAt(files: Media[], src: number) {
  const starts = startsOf(files); let i = starts.length - 1; while (i > 0 && src < starts[i] - 0.001) i--;
  i = Math.max(0, i); const m = files[i]; return { i, at: m ? Math.max(0, Math.min(secondsOf(m), src - starts[i])) : 0, start: starts[i] || 0, end: m ? near((starts[i] || 0) + secondsOf(m)) : 0 };
}
/** The whole line's length. */
export const lineSeconds = (files: Media[]) => { const s = startsOf(files); return files.length ? near(s[s.length - 1] + secondsOf(files[files.length - 1])) : 0; };

const ratio = (m: Shape) => (m.width && m.height ? m.width / m.height : 9 / 16);
/** The shape they're all put in: the first one's own when they're alike, a phone's screen when they aren't. */
export function canvasOf(files: Media[]): Shape {
  const own = files[0] ? { width: files[0].width, height: files[0].height } : { width: 1080, height: 1920 };
  return files.length < 2 || files.every((m) => Math.abs(ratio(m) / ratio(files[0]) - 1) < 0.03) ? own : { width: 1080, height: 1920 };
}
/** Where a picture stands in that shape (whole, in the middle). */
function placeIn(m: Shape, c: Shape): Crop {
  const r = ratio(m) / ratio(c); if (Math.abs(r - 1) < 0.03) return { x: 0, y: 0, w: 1, h: 1 };
  // (A hair inside its edge, so nothing of what's behind it shows.)
  const w = Math.min(1, r) * (r < 1 ? 0.997 : 1); const h = Math.min(1, 1 / r) * (r > 1 ? 0.997 : 1);
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}
/** A clip's part of the picture, said again for another shape. */
function said(crop: Crop | undefined, m: Media, was: Shape, now: Shape): Crop | undefined {
  const a = placeIn(m, was); const b = placeIn(m, now); const c = crop || a; const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const x = clamp((c.x - a.x) / a.w); const y = clamp((c.y - a.y) / a.h); const x2 = clamp((c.x + c.w - a.x) / a.w); const y2 = clamp((c.y + c.h - a.y) / a.h);
  const out = { x: b.x + x * b.w, y: b.y + y * b.h, w: Math.max(0.05, (x2 - x) * b.w), h: Math.max(0.05, (y2 - y) * b.h) };
  return out.w > 0.995 && out.h > 0.995 ? undefined : out;
}
const again = (clips: Clip[], files: Media[], was: Shape, now: Shape) => (was.width === now.width && was.height === now.height ? clips : clips.map((c) => tidy({ ...c, crop: said(c.crop, files[fileAt(files, c.a).i], was, now) })));

/** More of them put in: before clip `at`, or in the place of clip `instead`. `most`: how long it may all play for.
 *  Null when there's no room for any. */
export function withMore(files: Media[], clips: Clip[], more: Media[], most: number, where: { at: number } | { instead: number }): { files: Media[]; clips: Clip[]; first: number } | null {
  const out = [...files]; const fresh: Clip[] = []; const old = 'instead' in where ? clips[where.instead] : null;
  let room = most - totalSeconds(clips) + (old ? clipSeconds(old) : 0); const places = MOST_CLIPS - clips.length + (old ? 1 : 0);
  for (const m of old ? more.slice(0, 1) : more) {
    if (fresh.length >= places || room < LEAST_CLIP) break;
    let i = out.findIndex((x) => x.uri === m.uri); if (i < 0) { if (out.length >= MOST_FILES) break; out.push(m); i = out.length - 1; }
    const start = startsOf(out)[i]; const want = Math.min(room, old ? clipSeconds(old) : Infinity);
    const c: Clip = m.type === 'photo' ? { a: near(start + PICTURE / 2), b: near(start + PICTURE / 2), hold: near(Math.min(LONGEST_HOLD, want, old ? want : SHOWN)) } : { a: start, b: near(start + Math.min(secondsOf(m), want)) };
    if (clipSeconds(c) < 0.1) continue;
    fresh.push(old ? { ...c, in: old.in, out: old.out, combo: old.combo, opacity: old.opacity, mask: old.mask } : c); room -= clipSeconds(c);
  }
  if (!fresh.length) return null;
  const at = 'instead' in where ? where.instead : Math.max(0, Math.min(clips.length, where.at)); const was = canvasOf(files); const now = canvasOf(out);
  const dressed = fresh.map((c) => tidy({ ...c, crop: said(undefined, out[fileAt(out, c.a).i], now, now) }));
  const all = again(clips, files, was, now);
  return { files: out, clips: [...all.slice(0, at), ...dressed, ...all.slice(at + (old ? 1 : 0))], first: at };
}

/** A change that makes it longer than it may be isn't made (one already longer can still be made shorter). */
export const tooLong = (was: Clip[], next: Clip[], most: number) => totalSeconds(next) > Math.max(most, totalSeconds(was)) + 0.05;

type Line = { f: number; t: number; w: string };
/** As it goes up: only the files in use, a video first, and the clips and what's said moved to where those stand. */
export function goingUp(files: Media[], clips: Clip[], lines: Line[]): { files: Media[]; clips: Clip[]; lines: Line[]; canvas: Shape } {
  const used = files.map((_, i) => clips.some((c) => fileAt(files, c.a).i === i)); const first = files.findIndex((m, i) => used[i] && m.type === 'video');
  const order = [Math.max(0, first), ...files.map((_, i) => i).filter((i) => used[i] && i !== Math.max(0, first))];
  const list = order.map((i) => files[i]); const from = startsOf(files); const to = startsOf(list); const by = (i: number) => to[order.indexOf(i)] - from[i];
  // One file left: it's that file's own shape again.
  const was = canvasOf(files); const now = list.length < 2 ? canvasOf(list) : was;
  const moved = clips.map((c) => { const i = fileAt(files, c.a).i; const d = by(i); return tidy({ ...c, a: near(c.a + d), b: near(c.b + d), crop: said(c.crop, files[i], was, now) }); });
  const kept = lines.flatMap((l) => { const i = fileAt(files, l.f).i; return order.includes(i) ? [{ ...l, f: near(l.f + by(i)), t: near(l.t + by(i)) }] : []; }).sort((a, b) => a.f - b.f);
  return { files: list, clips: moved, lines: kept, canvas: now };
}
/** The part of one file the clips use (for what can only take one: a story). */
export function partOf(files: Media[], clips: Clip[], i: number) {
  const s = startsOf(files)[i]; const mine = clips.filter((c) => fileAt(files, c.a).i === i); const long = secondsOf(files[i]);
  return mine.length ? { from: near(Math.max(0, Math.min(...mine.map((c) => c.a)) - s)), to: near(Math.min(long, Math.max(...mine.map((c) => Math.max(c.b, c.a + 0.5))) - s)) } : { from: 0, to: long };
}
