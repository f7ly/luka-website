// The sums behind the timeline: a video cut into clips, each with its own part, speed, loudness and look.
// Nothing is cut from the file: the player goes from clip to clip. Times are of two kinds: `src` is a moment
// in the file, and `t` is a moment of the wave as it plays.
import { playedSeconds } from './waveEdit';

export type Crop = { x: number; y: number; w: number; h: number };
/** Only a shape of the picture shows: about this point of it (0–1, as it's seen), this big. */
export type Mask = { kind: 'circle' | 'box' | 'band' | 'pillar'; x: number; y: number; size: number };
export const MASKS: Mask['kind'][] = ['circle', 'box', 'band', 'pillar'];
export type Clip = {
  /** Its part of the file, in seconds. */ a: number; b: number;
  /** One speed all through, or several spread evenly over it. */ speed?: number; curve?: number[];
  /** Its own loudness (1 = as it was). */ volume?: number;
  /** A picture held still, this many seconds (at `a`). */ hold?: number;
  /** Which part of the picture shows (0–1), quarter turns, and how see-through. */ crop?: Crop; turn?: 0 | 90 | 180 | 270; opacity?: number; mask?: Mask;
  /** How it comes on, goes, and moves all through. */ in?: string; out?: string; combo?: string;
};
export const MOST_CLIPS = 30;
export const LEAST_CLIP = 0.3;
export const SLOWEST = 0.1; export const FASTEST = 10;
/** Ready-made speed changes, like the ones people know. */
export const CURVES: Record<string, number[]> = {
  montage: [1, 5, 5, 0.5, 0.5, 5, 1], hero: [1, 4, 0.5, 0.5, 0.5, 4, 1], bullet: [5, 5, 0.5, 0.5, 5, 5], jump: [0.6, 0.6, 5, 5, 0.6, 0.6], flashIn: [5, 5, 2, 1, 1], flashOut: [1, 1, 2, 5, 5],
};
const near = (n: number) => Math.round(n * 1000) / 1000;
const sane = (s: number | undefined) => Math.max(SLOWEST, Math.min(FASTEST, Number(s) || 1));

type Piece = { a: number; b: number; speed: number };
/** The parts of a clip that play at one speed each. */
export function pieces(c: Clip): Piece[] {
  if (c.hold) return [];
  if (!c.curve?.length) return [{ a: c.a, b: c.b, speed: sane(c.speed) }];
  const step = (c.b - c.a) / c.curve.length;
  return c.curve.map((s, i) => ({ a: c.a + step * i, b: i === c.curve!.length - 1 ? c.b : c.a + step * (i + 1), speed: sane(s) }));
}
/** How long a clip plays for. */
export const clipSeconds = (c: Clip) => c.hold || pieces(c).reduce((n, p) => n + (p.b - p.a) / p.speed, 0);
export const totalSeconds = (list: Clip[]) => list.reduce((n, c) => n + clipSeconds(c), 0);
/** When a clip begins. */
export const startOf = (list: Clip[], i: number) => totalSeconds(list.slice(0, i));
/** How far into a clip a moment of the file is. */
export function intoClip(c: Clip, src: number) {
  let n = 0;
  for (const p of pieces(c)) { if (src < p.b) return n + Math.max(0, src - p.a) / p.speed; n += (p.b - p.a) / p.speed; }
  return n;
}
/** The moment of the file showing this far into a clip. */
export function srcAt(c: Clip, into: number) {
  if (c.hold) return c.a;
  let left = Math.max(0, into);
  for (const p of pieces(c)) { const long = (p.b - p.a) / p.speed; if (left < long) return p.a + left * p.speed; left -= long; }
  return c.b;
}
/** The speed at a moment of the file. */
export const speedAt = (c: Clip, src: number) => { const all = pieces(c); return (all.find((p) => src < p.b) || all[all.length - 1])?.speed || 1; };
/** Which clip plays at a moment of the wave, and where in the file that is. */
export function placeAt(list: Clip[], t: number) {
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const long = clipSeconds(list[i]);
    if (t < start + long - 1e-6 || i === list.length - 1) { const into = Math.max(0, Math.min(long, t - start)); return { i, into, start, src: srcAt(list[i], into) }; }
    start += long;
  }
  return { i: 0, into: 0, start: 0, src: 0 };
}
/** The player went round by itself at the end of its file, in between two looks at it: it was near the clip's end and is back at the file's start. */
export const wentRound = (c: Clip, was: number, at: number, pace: number) => { const room = 0.2 + Math.max(1, pace) * 0.2; return was >= 0 && was - at > 0.2 && was >= c.b - room && at < room && c.b - c.a > 0.2; };
/** Two clips that follow on from each other in the file: the player carries on with no jump. */
export const follows = (a: Clip | undefined, b: Clip | undefined) => Boolean(a && b && !a.hold && !b.hold && Math.abs(a.b - b.a) < 0.02);

const part = (curve: number[] | undefined, from: number, to: number) => {
  if (!curve?.length) return undefined;
  const n = curve.length; const out = curve.slice(Math.floor(from * n + 1e-6), Math.max(Math.floor(from * n + 1e-6) + 1, Math.ceil(to * n - 1e-6)));
  return out.length ? out : undefined;
};
/** Cut in two at this moment (nothing changes too close to an edge). */
export function splitAt(list: Clip[], t: number): Clip[] {
  if (list.length >= MOST_CLIPS) return list;
  const { i, into, src } = placeAt(list, t); const c = list[i];
  if (!c || into < LEAST_CLIP || clipSeconds(c) - into < LEAST_CLIP) return list;
  if (c.hold) return [...list.slice(0, i), { ...c, hold: near(into), out: undefined }, { ...c, hold: near(c.hold - into), in: undefined }, ...list.slice(i + 1)];
  const where = (src - c.a) / (c.b - c.a);
  return [...list.slice(0, i), { ...c, b: near(src), curve: part(c.curve, 0, where), out: undefined }, { ...c, a: near(src), curve: part(c.curve, where, 1), in: undefined }, ...list.slice(i + 1)];
}
export const change = (list: Clip[], i: number, by: Partial<Clip>) => list.map((c, k) => (k === i ? tidy({ ...c, ...by }) : c));
/** Taken out; the last one left stays. */
export const without = (list: Clip[], i: number) => (list.length > 1 ? list.filter((_, k) => k !== i) : list);
export const doubled = (list: Clip[], i: number) => (list[i] && list.length < MOST_CLIPS ? [...list.slice(0, i + 1), { ...list[i] }, ...list.slice(i + 1)] : list);
/** The picture at this moment held still for a while, in between. */
export function frozen(list: Clip[], t: number, seconds = 3): Clip[] {
  if (list.length + 2 > MOST_CLIPS) return list;
  const { i, into, src } = placeAt(list, t); const c = list[i]; if (!c || c.hold) return list;
  const look = { crop: c.crop, turn: c.turn, opacity: c.opacity, mask: c.mask }; const still = tidy({ a: near(src), b: near(src), hold: seconds, ...look });
  const cut = splitAt(list, t);
  const at = cut.length > list.length ? i + 1 : into < clipSeconds(c) / 2 ? i : i + 1;
  return [...cut.slice(0, at), still, ...cut.slice(at)];
}
/** An end of a clip pulled by `by` seconds as they play: never past its file (`from`–`duration`), never shorter than the least. */
export function pulled(c: Clip, side: 'a' | 'b', by: number, duration: number, from = 0): Clip {
  if (c.hold) return { ...c, hold: near(Math.max(LEAST_CLIP, Math.min(10, c.hold + (side === 'b' ? by : -by)))) };
  const pace = (c.b - c.a) / Math.max(0.001, clipSeconds(c)); const least = Math.min(c.b - c.a, LEAST_CLIP * pace);
  if (side === 'a') return { ...c, a: near(Math.max(Math.min(from, c.a), Math.min(c.b - least, c.a + by * pace))) };
  return { ...c, b: near(Math.min(Math.max(duration, c.b), Math.max(c.a + least, c.b + by * pace))) };
}
/** Settings that change nothing are left out. */
export function tidy(c: Clip): Clip {
  const out: Clip = { a: c.a, b: c.b };
  if (c.hold) out.hold = c.hold; else if (c.curve?.length && c.curve.some((s) => s !== 1)) out.curve = c.curve; else if (c.speed && c.speed !== 1) out.speed = c.speed;
  if (c.volume !== undefined && c.volume !== 1) out.volume = c.volume;
  if (c.crop && (c.crop.w < 0.995 || c.crop.h < 0.995)) out.crop = c.crop;
  if (c.turn) out.turn = c.turn; if (c.opacity !== undefined && c.opacity < 1) out.opacity = c.opacity; if (c.mask) out.mask = c.mask;
  if (c.in) out.in = c.in; if (c.out) out.out = c.out; if (c.combo) out.combo = c.combo;
  return out;
}

type Kept = { trimStart?: number; trimEnd?: number; speed?: number; clips?: Clip[] };
type Timed = { from?: number; to?: number };
const scaled = <O extends Timed>(list: O[], by: number): O[] => (by === 1 ? list : list.map((o) => (Number(o.to) > 0 ? { ...o, from: near((o.from || 0) * by), to: near(Number(o.to) * by) } : o)));
/** Opened in the editor: always as clips, and the words' times as they play. */
export function opened<O extends Timed>(e: Kept | null | undefined, words: O[], duration: number): { clips: Clip[]; words: O[] } {
  if (e?.clips?.length) return { clips: e.clips, words };
  const speed = e?.speed || 1;
  return { clips: [tidy({ a: e?.trimEnd ? e.trimStart || 0 : 0, b: e?.trimEnd || duration, speed })], words: scaled(words, 1 / speed) };
}
/** Kept: clips only when there's something a plain part can't say. The outer part and speed go too, for apps without clips. */
export function packed(clips: Clip[], duration: number): Kept {
  const one = clips.length === 1 ? tidy(clips[0]) : null;
  const plain = one && Object.keys(one).length === 2;
  const a = Math.min(...clips.map((c) => c.a)); const b = Math.max(...clips.map((c) => c.b));
  const all = a < 0.05 && b > duration - 0.05;
  return { ...(all || b - a < 0.5 ? {} : { trimStart: near(a), trimEnd: near(b) }), ...(one?.speed ? { speed: one.speed } : {}), ...(plain ? {} : { clips: clips.map(tidy) }) };
}
/** Its maker took a part out. (The file still has it: only they may save it.) */
export function takenOut(e: Kept | null | undefined) {
  if (e?.trimEnd) return true;
  let at = 0; for (const c of [...(e?.clips || [])].sort((x, y) => x.a - y.a)) { if (c.a - at > 0.3) return true; at = Math.max(at, c.b); }
  return false;
}
/** From the first to the last moment of the file that plays. */
export const spanOf = (duration: number, e: Kept | null | undefined) => (e?.clips?.length ? { from: Math.min(...e.clips.map((c) => c.a)), to: Math.max(...e.clips.map((c) => c.b), 0.1) } : { from: e?.trimEnd ? e.trimStart || 0 : 0, to: e?.trimEnd || duration * (e?.speed || 1) });
/** How long a wave plays for, whichever way it was cut. */
export const waveSeconds = (duration: number, e: Kept | null | undefined) => (e?.clips?.length ? totalSeconds(e.clips) : playedSeconds(duration, e));

/** Where a clip's picture goes in a box: `outer` is what shows (turned about its middle), `inner` the whole picture inside it. */
export function pictureBox(shape: { width: number; height: number }, c: Pick<Clip, 'crop' | 'turn'> | undefined, w: number, h: number, fill = false) {
  const crop = c?.crop || { x: 0, y: 0, w: 1, h: 1 }; const side = c?.turn === 90 || c?.turn === 270;
  const pw = (shape.width || 9) * crop.w; const ph = (shape.height || 16) * crop.h;
  const [bw, bh] = side ? [h, w] : [w, h];
  const k = fill ? Math.max(bw / pw, bh / ph) : Math.min(bw / pw, bh / ph);
  const ow = pw * k; const oh = ph * k;
  return { outer: { left: (w - ow) / 2, top: (h - oh) / 2, width: ow, height: oh }, inner: { left: -crop.x * (ow / crop.w), top: -crop.y * (oh / crop.h), width: ow / crop.w, height: oh / crop.h } };
}

/** Where a mask is on a picture `w` by `h` (as it stands before it's turned); all of it when there's none. Never past an edge. */
export function maskBox(m: Mask | undefined, turn: number | undefined, w: number, h: number) {
  if (!m) return { left: 0, top: 0, width: w, height: h, radius: 0 };
  const side = turn === 90 || turn === 270; const W = side ? h : w; const H = side ? w : h; const size = Math.max(0.1, Math.min(1, m.size)); const least = Math.min(W, H);
  const mw = m.kind === 'circle' ? least * size : m.kind === 'band' ? W : W * size; const mh = m.kind === 'circle' ? least * size : m.kind === 'pillar' ? H : H * size;
  const x = Math.max(mw / 2, Math.min(W - mw / 2, m.x * W)); const y = Math.max(mh / 2, Math.min(H - mh / 2, m.y * H));
  const [u, v] = turn === 90 ? [y, W - x] : turn === 180 ? [W - x, H - y] : turn === 270 ? [H - y, x] : [x, y]; const [bw, bh] = side ? [mh, mw] : [mw, mh];
  return { left: u - bw / 2, top: v - bh / 2, width: bw, height: bh, radius: m.kind === 'circle' ? least * size / 2 : m.kind === 'box' ? Math.min(mw, mh) * 0.1 : 0 };
}

/** Steps back and forward, each with what it did. */
export type Steps<S> = { past: { was: S; said: string }[]; next: { will: S; said: string }[] };
export const noSteps = <S,>(): Steps<S> => ({ past: [], next: [] });
export const stepped = <S,>(s: Steps<S>, was: S, said: string): Steps<S> => ({ past: [...s.past, { was, said }].slice(-60), next: [] });
export function stepBack<S>(s: Steps<S>, now: S) { const last = s.past[s.past.length - 1]; return last ? { steps: { past: s.past.slice(0, -1), next: [...s.next, { will: now, said: last.said }] }, now: last.was, said: last.said } : null; }
export function stepOn<S>(s: Steps<S>, now: S) { const last = s.next[s.next.length - 1]; return last ? { steps: { past: [...s.past, { was: now, said: last.said }], next: s.next.slice(0, -1) }, now: last.will, said: last.said } : null; }

const TICKS = [0.1, 1, 2, 5, 10];
/** Along the speed bar (0–1): 0.1x, 1x, 2x, 5x and 10x stand evenly apart. */
export const speedPlace = (s: number) => { for (let i = 1; i < TICKS.length; i++) if (s <= TICKS[i]) return (i - 1 + (s - TICKS[i - 1]) / (TICKS[i] - TICKS[i - 1])) / 4; return 1; };
export const speedFrom = (p: number) => { const x = Math.max(0, Math.min(1, p)) * 4; const i = Math.min(3, Math.floor(x)); return Math.max(SLOWEST, Math.round((TICKS[i] + (TICKS[i + 1] - TICKS[i]) * (x - i)) * 10) / 10); };
/** A crop of this shape (width / height; 0 = the whole picture), as big as fits, about the middle of the one there was. */
export function cropTo(ratio: number, shape: { width: number; height: number }, was?: Crop): Crop {
  if (!ratio) return { x: 0, y: 0, w: 1, h: 1 };
  const own = (shape.width || 9) / (shape.height || 16); const w = ratio > own ? 1 : ratio / own; const h = ratio > own ? own / ratio : 1;
  const cx = was ? was.x + was.w / 2 : 0.5; const cy = was ? was.y + was.h / 2 : 0.5;
  return { x: Math.max(0, Math.min(1 - w, cx - w / 2)), y: Math.max(0, Math.min(1 - h, cy - h / 2)), w, h };
}
