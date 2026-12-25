// The picture tuned by hand: its light, contrast, colour, warmth, fade and dark corners, -50 to 50 each (0: as it was).
// Nothing is written into the video: thin layers are laid over it, the same in the editor and in the feed.
export const TUNES = ['light', 'contrast', 'color', 'heat', 'fade', 'edge'] as const;
export type TuneKey = (typeof TUNES)[number];
export type Tune = Partial<Record<TuneKey, number>>;
/** These only go one way. */
export const ONE_WAY: TuneKey[] = ['fade', 'edge'];

/** One of them changed; null once nothing is. */
export function tuned(was: Tune | undefined, key: TuneKey, v: number): Tune | undefined {
  const n = Math.round(Math.max(ONE_WAY.includes(key) ? 0 : -50, Math.min(50, Number(v) || 0))); const next = { ...was, [key]: n };
  if (!n) delete next[key];
  return Object.keys(next).length ? next : undefined;
}

export type Layer = { color: string; mode?: 'soft-light' | 'color-burn' | 'color-dodge' | 'saturation' | 'screen' };
const near = (n: number) => Math.round(n * 1000) / 1000;
const gray = (s: number) => { const v = Math.round(s * 255); return `rgb(${v},${v},${v})`; };
/** What's laid over the picture, in order. (The dark corners are drawn on their own.) */
export function layersOf(t: Tune | undefined): Layer[] {
  const out: Layer[] = []; if (!t) return out; const k = (key: TuneKey) => Math.abs(t[key] || 0) / 50;
  if (t.light) out.push({ color: `rgba(${t.light > 0 ? '255,255,255' : '0,0,0'},${near(k('light') * 0.85)})`, mode: 'soft-light' });
  // Darks go down and lights go up about the middle, which stays; less of it is plain grey over it.
  if (Number(t.contrast) > 0) { const s = 1 - 0.22 * k('contrast'); out.push({ color: gray(s), mode: 'color-burn' }, { color: gray(1 / s - 1), mode: 'color-dodge' }); }
  if (Number(t.contrast) < 0) out.push({ color: `rgba(128,128,128,${near(k('contrast') * 0.5)})` });
  if (t.color) out.push({ color: Number(t.color) > 0 ? `rgba(0,0,255,${near(k('color') * 0.45)})` : `rgba(128,128,128,${near(k('color'))})`, mode: 'saturation' });
  if (t.heat) out.push({ color: `rgba(${Number(t.heat) > 0 ? '255,140,0' : '0,110,255'},${near(k('heat') * 0.55)})`, mode: 'soft-light' });
  if (t.fade) out.push({ color: gray(0.26 * k('fade')), mode: 'screen' });
  return out;
}
/** Where the picture is in its box: the bars beside it stay as they are. */
export function pictureArea(w: number, h: number, shape: { width: number; height: number }, fill: boolean) {
  if (fill || !shape.width || !shape.height) return { left: 0, top: 0, width: w, height: h };
  const k = Math.min(w / shape.width, h / shape.height); const width = shape.width * k; const height = shape.height * k;
  return { left: (w - width) / 2, top: (h - height) / 2, width, height };
}
