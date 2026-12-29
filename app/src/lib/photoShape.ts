// A photo put on a story as a sticker: the shape it's cut to, and where the photo sits inside that shape.
export const PHOTO_SHAPES = ['full', 'circle', 'square', 'heart'] as const;
export type PhotoShape = (typeof PHOTO_SHAPES)[number];
export type PhotoCut = { /** Width / height. */ ratio: number; shape: PhotoShape; /** Closer than filling the shape. */ zoom?: number; /** Off the middle, in the shape's own width and height. */ dx?: number; dy?: number; /** Turned inside it (degrees). */ turn?: number };

export const nextShape = (s: PhotoShape): PhotoShape => PHOTO_SHAPES[(PHOTO_SHAPES.indexOf(s) + 1) % PHOTO_SHAPES.length];

const WIDE = 242; const TALL = 430;
/** The heart is this much of its width tall (two round-topped pieces, turned towards each other). */
export const HEART = 0.9142;
/** Its size on the frame every story is measured by. */
export function shapeBox(cut: Pick<PhotoCut, 'ratio' | 'shape'>) {
  if (cut.shape === 'heart') return { w: WIDE, h: WIDE * HEART };
  if (cut.shape !== 'full') return { w: WIDE, h: WIDE };
  const h = Math.min(TALL, WIDE / cut.ratio);
  return { w: h * cut.ratio, h };
}

/** Where the photo lies in a w × h shape: always covering it, however it's moved, pinched or turned. */
export function photoIn(cut: PhotoCut, w: number, h: number) {
  const turn = cut.turn || 0; const a = (turn * Math.PI) / 180; const c = Math.cos(a), s = Math.sin(a);
  const baseW = Math.max(w, h * cut.ratio), baseH = baseW / cut.ratio;
  // What the shape's box takes of the photo, seen from the photo.
  const needW = w * Math.abs(c) + h * Math.abs(s), needH = w * Math.abs(s) + h * Math.abs(c);
  const zoom = Math.max(1, Math.min(6, cut.zoom || 1), needW / baseW, needH / baseH);
  const W = baseW * zoom, H = baseH * zoom; const roomX = Math.max(0, (W - needW) / 2), roomY = Math.max(0, (H - needH) / 2);
  const ox = (cut.dx || 0) * w, oy = (cut.dy || 0) * h;
  const px = Math.max(-roomX, Math.min(roomX, ox * c + oy * s)), py = Math.max(-roomY, Math.min(roomY, -ox * s + oy * c));
  return { w: W, h: H, x: px * c - py * s, y: px * s + py * c, turn, zoom };
}

/** Moved, pinched or turned by the fingers: what it's kept as, never leaving a gap. */
export function moveCut<C extends PhotoCut>(cut: C, by: { x: number; y: number; scale: number; turn: number }, w: number, h: number): C {
  const now = photoIn(cut, w, h);
  let turn = (((now.turn + by.turn + 540) % 360) + 360) % 360 - 180;
  if (Math.abs(turn - Math.round(turn / 90) * 90) < 4) turn = Math.round(turn / 90) * 90;
  const next = { ...cut, zoom: Math.max(1, Math.min(6, now.zoom * by.scale)), turn: Math.round(turn * 10) / 10, dx: (now.x + by.x) / w, dy: (now.y + by.y) / h };
  const p = photoIn(next, w, h); const keep = (n: number) => Math.round(n * 1e4) / 1e4;
  return { ...next, zoom: keep(p.zoom), dx: keep(p.x / w), dy: keep(p.y / h) };
}

/** The heart's two pieces: how big, where their middles are (from the heart's middle), and how they're turned. */
export function heartPieces(w: number) {
  const a = w / 1.7071; const up = 0.8536 * a - (w * HEART) / 2; const r = (a / 4) * Math.SQRT1_2;
  return [-45, 45].map((turn) => ({ w: a, h: a * 1.5, turn, x: Math.sign(turn) * r, y: up - r }));
}

/** The dashes round a shape: the middle of each and which way it lies. */
export function dashes(shape: PhotoShape, w: number, h: number, step = 9) {
  const line: [number, number][] = []; const arc = (cx: number, cy: number, r: number, from: number, to: number) => { for (let i = 0; i <= 60; i++) { const t = ((from + ((to - from) * i) / 60) * Math.PI) / 180; line.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } };
  if (shape === 'circle') arc(0, 0, w / 2, 0, 360);
  else if (shape === 'heart') {
    const a = w / 1.7071; const mid = 0.8536 * a - h / 2; const o = 0.35355 * a;
    line.push([0, mid + a * Math.SQRT1_2]); arc(-o, mid - o, a / 2, 135, 315); arc(o, mid - o, a / 2, 225, 405); line.push([0, mid + a * Math.SQRT1_2]);
  } else line.push([-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2]);
  const parts = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1])); const all = parts.reduce((x, y) => x + y, 0);
  const n = Math.max(8, Math.round(all / step)); const out: { x: number; y: number; turn: number }[] = [];
  let i = 0, gone = 0;
  for (let k = 0; k < n; k++) {
    const at = ((k + 0.5) * all) / n; while (i < parts.length - 1 && gone + parts[i] < at) { gone += parts[i]; i += 1; }
    const f = parts[i] ? (at - gone) / parts[i] : 0; const [x0, y0] = line[i], [x1, y1] = line[i + 1];
    out.push({ x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f, turn: (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI });
  }
  return out;
}
