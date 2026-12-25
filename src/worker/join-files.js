// A wave made out of several files: they go up one by one, our workflow makes one video of the parts in use, and the
// clips are moved to where those parts are in it. On the line the app cuts along, the files stand one after another, a
// second apart (the app's clipFiles.ts says the same).
import { cleanLines } from './wave-words.js';
import { clipsOf } from './waves-more.js';

export const MOST_FILES = 9;
const APART = 1;
const PICTURE = 1;
const near = (n) => Math.round(n * 1000) / 1000;
// Lengths go by the sixtieth and the thirtieth of a second alike, so each part ends on a whole picture.
const whole = (s) => Math.max(1, Math.ceil(near(s) * 30 - 0.01)) / 30;
const startsOf = (files) => { let at = 0; return files.map((f) => { const s = near(at); at = s + f.seconds + APART; return s; }); };
const fileOf = (starts, src) => { let i = starts.length - 1; while (i > 0 && src < starts[i] - 0.001) i--; return i; };

/** What was sent about the files after the first, checked; null when it isn't right. `me`: whose they are. */
export function joinsIn(data, { me, main, seconds, parts, bigParts }) {
  const list = data.joins; if (!Array.isArray(list) || !list.length || list.length >= MOST_FILES) return null;
  const mine = new RegExp('^waves/' + me + '/[a-z0-9]+j[0-9]\\.(mp4|mov|m4v|webm|jpg)$');
  const files = [{ path: main, kind: 'video', seconds: near(Math.max(0.1, Math.min(600, Number(seconds) || 0))), ...(parts > 1 ? { parts } : {}) }];
  for (const f of list) {
    const path = String(f?.path || ''); if (!mine.test(path) || files.some((x) => x.path === path)) return null;
    const kind = path.endsWith('.jpg') ? 'photo' : 'video'; const n = Math.min(bigParts, Math.max(0, Math.round(Number(f.parts) || 0))); const s = Number(f.seconds);
    if (kind === 'video' && !(s > 0 && s <= 600)) return null;
    files.push({ path, kind, seconds: kind === 'photo' ? PICTURE : near(Math.max(0.1, s)), ...(kind === 'video' && n > 1 ? { parts: n } : {}) });
  }
  const clips = clipsOf(data.edits?.clips); if (!clips) return null;
  const [w, h] = Array.isArray(data.canvas) ? data.canvas : []; const side = (v, or) => Math.round(Math.max(16, Math.min(10000, Number(v) || or)));
  const back = String(data.edits?.back || '');
  return { files, clips, lines: Array.isArray(data.words) ? cleanLines(data.words) : [], width: side(w, 1080), height: side(h, 1920), ...(/^#[0-9a-f]{6}$/i.test(back) ? { back: back.toLowerCase() } : {}) };
}
/** Until they're one: its maker sees the part of it that's in the first file. */
export function meanwhile(join, shape) {
  // (Clips say their part of the shape they'll all be in: not of the first file's own.)
  const own = shape.width * join.height === shape.height * join.width;
  const long = join.files[0].seconds; const clips = join.clips.filter((c) => c.a < long + 0.001).map((c) => { if (own) return c; const { crop: _c, ...rest } = c; return rest; }); const lines = join.lines.filter((l) => l.f < long);
  return { clips: clips.length ? clips : null, lines };
}
/** The parts to be made into one, in order, and the clips and words as they are in that. */
export function joinPlan(join) {
  const starts = startsOf(join.files); const parts = []; const by = new Map(); let at = 0;
  join.files.forEach((f, i) => {
    const mine = join.clips.filter((c) => fileOf(starts, c.a) === i); if (!mine.length) return;
    const from = f.kind === 'photo' ? 0 : near(Math.max(0, Math.min(...mine.map((c) => c.a)) - starts[i]));
    // (A picture held still still needs a moment of the file around it.)
    const to = f.kind === 'photo' ? PICTURE : near(Math.min(f.seconds, Math.max(from + 0.2, ...mine.map((c) => (c.hold ? c.a + 0.2 : c.b) - starts[i]))));
    const seconds = whole(to - from); parts.push({ i, kind: f.kind, from, seconds }); by.set(i, { move: near(at - starts[i] - from), from: at, to: at + seconds }); at += seconds;
  });
  const put = (n, m) => near(Math.max(m.from, Math.min(m.to, n + m.move)));
  const clips = join.clips.map((c) => { const m = by.get(fileOf(starts, c.a)); return { ...c, a: put(c.a, m), b: put(c.b, m) }; });
  const lines = join.lines.flatMap((l) => { const m = by.get(fileOf(starts, l.f)); if (!m) return []; const f = put(l.f, m); const t = put(l.t, m); return t > f + 0.05 ? [{ ...l, f, t }] : []; }).sort((a, b) => a.f - b.f);
  return { parts, clips, lines, seconds: at };
}
/** Everything it went up as, thrown away once it's one. */
export const joinPaths = (join) => (join?.files || []).flatMap((f) => (f.parts > 1 ? Array.from({ length: f.parts }, (_, i) => f.path + '.part' + i) : [f.path]));
