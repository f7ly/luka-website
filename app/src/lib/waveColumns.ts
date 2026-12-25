// Where each wave stands in the two columns: always under the shorter one, its picture as tall as it was made (within reason).
import type { Wave } from './waves';

export type Cell = { x: number; y: number; width: number; height: number; picture: number; lines: number };
export const wordsOn = (w: Wave) => (w.title || w.caption || '').replace(/\s+/g, ' ').trim();
export function columnsOf(waves: Wave[], width: number, edge = 8, gap = 8, /** Reads from the right. */ rtl = false): { cells: Cell[]; tall: number } {
  const wide = (width - edge * 2 - gap) / 2; const ends = [0, 0];
  const cells = waves.map((w) => {
    const shape = w.width > 0 && w.height > 0 ? w.height / w.width : w.kind === 'photo' ? 1.25 : 1.45;
    const picture = Math.round(wide * Math.min(1.5, Math.max(0.8, shape)));
    const said = wordsOn(w).length; const lines = !said ? 0 : said * 6.9 > wide ? 2 : 1;
    const height = picture + (lines ? 7 + lines * 18 : 0) + 26; const col = ends[1] < ends[0] ? 1 : 0;
    const cell = { x: edge + (rtl ? 1 - col : col) * (wide + gap), y: ends[col], width: wide, height, picture, lines };
    ends[col] += height + 14; return cell;
  });
  return { cells, tall: Math.max(...ends) };
}
