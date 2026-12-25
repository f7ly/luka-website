// The ring drawing itself: what was there is wiped away clockwise from the top, dots follow behind, and each grows into a
// dash until they meet. Everything here is only numbers, so the picture inside never has to move.
/** One turn, how far behind the wipe a dot comes up, and how long it takes to close the gap to the next. */
export const TURN = 560; export const BEHIND = 110; export const GROW = 340; export const RING_TIME = TURN + BEHIND + GROW;
export const DASHES = 30;

/** How much of its place a dash fills (0 to 1) at a moment, for one that sits `at` (0 to 1) of the way round. `fresh`: there was no ring before. */
export function dashAt(ms: number, at: number, fresh: boolean): number {
  'worklet';
  const since = ms - at * TURN;
  if (since < 0) return fresh ? 0 : 1;
  if (since < BEHIND) return 0;
  const k = Math.min(1, (since - BEHIND) / GROW);
  return 0.3 + 0.7 * k * k * (3 - 2 * k);
}

/** The middle of each place along a ring `box` wide whose line is `edge` thick, clockwise from the top; `corner` for a rounded square. */
export function placesOf(box: number, edge: number, corner?: number, n = DASHES) {
  const half = (box - edge) / 2; const r = corner === undefined ? half : Math.min(half, Math.max(0, corner - edge / 2)); const side = (half - r) * 2; const arc = (Math.PI / 2) * r; const all = 4 * (side + arc);
  return Array.from({ length: n }, (_, i) => {
    const at = (i + 0.5) / n; let d = at * all + side / 2; // from the start of the top side
    const quarter = Math.floor(d / (side + arc)); d -= quarter * (side + arc);
    // On the top side and its right corner, then turned to its own side.
    let x: number; let y: number; let turn: number;
    if (d <= side) { x = d - side / 2; y = -half; turn = 0; } else { const a = (d - side) / (r || 1); x = side / 2 + r * Math.sin(a); y = -half + r - r * Math.cos(a); turn = (a * 180) / Math.PI; }
    for (let q = 0; q < quarter % 4; q++) [x, y] = [-y, x];
    return { at, /** The middle of the dash it's a third of. */ dash: (Math.floor(i / 3) * 3 + 1.5) / n, x: box / 2 + x, y: box / 2 + y, turn: turn + quarter * 90, long: all / n };
  });
}

const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** The colour the whole ring has at a point (its colours run from the bottom left to the top right). */
export function shadeAt(shades: readonly string[], x: number, y: number, box: number) {
  const p = Math.max(0, Math.min(1, (x / box + 1 - y / box) / 2)) * (shades.length - 1); const i = Math.min(shades.length - 2, Math.floor(p)); const a = parts(shades[i]); const b = parts(shades[i + 1]);
  return 'rgb(' + a.map((v, k) => Math.round(v + (b[k] - v) * (p - i))).join(',') + ')';
}

// Whose ring has drawn itself, and for which story: once for each new one, then it only stands there.
const drawnFor = new Map<string, string>();
/** What to draw the ring for: a number for a story not drawn yet, 0 for one that has been (or isn't known yet). */
export const ringTurn = (who: string, latest?: string) => (!latest || drawnFor.get(who) === latest ? 0 : Date.parse(latest) || 1);
export const ringDrawn = (who: string, latest?: string) => { if (latest) drawnFor.set(who, latest); };

/** A see-through colour as a solid one and how much of it shows (so dashes that touch don't darken each other). */
export function solidOf(color: string) {
  const m = /^rgba?\(([^)]+)\)$/.exec(color); if (!m) return { color, opacity: 1 };
  const [r, g, b, a = 1] = m[1].split(',').map(Number);
  return { color: '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''), opacity: a };
}
