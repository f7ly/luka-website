// A QR code from a short link (up to 84 letters), made on the phone: the squares as rows of true/false.
// Byte mode, medium error correction, versions 1 to 5 of ISO 18004.
const SPEC = [[16, 10, 1], [28, 16, 1], [44, 26, 1], [32, 18, 2], [43, 24, 2]]; // letters per block, check letters, blocks
const EXP = new Array<number>(512); const LOG = new Array<number>(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function check(data: number[], n: number) {
  let gen = [1];
  for (let i = 0; i < n; i++) { const next = new Array(gen.length + 1).fill(0); gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); }); gen = next; }
  const rest = [...data, ...new Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = rest[i]; if (f) gen.forEach((g, j) => { rest[i + j] ^= mul(g, f); }); }
  return rest.slice(data.length);
}
const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (_, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];
/** How hard a pattern is to read (long runs, blocks, finder look-alikes, too dark or light). */
function hard(g: boolean[][]) {
  const n = g.length; let bad = 0; let dark = 0;
  for (let i = 0; i < n; i++) for (const line of [g[i], g.map((r) => r[i])]) {
    let run = 1;
    for (let j = 1; j <= n; j++) { if (j < n && line[j] === line[j - 1]) run++; else { if (run >= 5) bad += run - 2; run = 1; } }
    const s = line.map((x) => (x ? '1' : '0')).join('');
    for (let j = 0; j + 11 <= n; j++) { const p = s.slice(j, j + 11); if (p === '10111010000' || p === '00001011101') bad += 40; }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (g[r][c]) dark++;
    if (r && c && g[r][c] === g[r - 1][c] && g[r][c] === g[r][c - 1] && g[r][c] === g[r - 1][c - 1]) bad += 3;
  }
  return bad + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}
export function qr(text: string): boolean[][] {
  const bytes = [...unescape(encodeURIComponent(text))].map((c) => c.charCodeAt(0));
  const v = SPEC.findIndex(([d, , b]) => bytes.length <= d * b - 2) + 1;
  if (!v) throw new Error('too long');
  const [per, ec, blocks] = SPEC[v - 1]; const room = per * blocks;
  const bits: number[] = []; const put = (x: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((x >> i) & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8)); put(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < room; i++) data.push(i % 2 ? 0x11 : 0xec);
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * per, (i + 1) * per)); const checks = parts.map((p) => check(p, ec));
  const all: number[] = [];
  for (let i = 0; i < per; i++) parts.forEach((p) => all.push(p[i]));
  for (let i = 0; i < ec; i++) checks.forEach((p) => all.push(p[i]));
  // The fixed parts: finders, timing lines, the small square, and the room for the format.
  const n = 17 + v * 4;
  const g = Array.from({ length: n }, () => new Array<boolean>(n).fill(false)); const fixed = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const set = (r: number, c: number, on: boolean) => { if (r >= 0 && c >= 0 && r < n && c < n) { g[r][c] = on; fixed[r][c] = true; } };
  for (const [R, C] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) set(R + r, C + c, r >= 0 && c >= 0 && r <= 6 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4)));
  for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  if (v > 1) for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) set(n - 7 + r, n - 7 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  const spots: [number, number][][] = [[], []];
  for (let i = 0; i < 6; i++) spots[0].push([8, i]);
  spots[0].push([8, 7], [8, 8], [7, 8]);
  for (let i = 5; i >= 0; i--) spots[0].push([i, 8]);
  for (let i = 0; i < 7; i++) spots[1].push([n - 1 - i, 8]);
  for (let i = 0; i < 8; i++) spots[1].push([8, n - 8 + i]);
  spots.flat().forEach(([r, c]) => set(r, c, false)); set(n - 8, 8, true);
  let at = 0; let up = true;
  for (let c = n - 1; c > 0; c -= 2) {
    if (c === 6) c--;
    for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const x of [c, c - 1]) if (!fixed[r][x]) { g[r][x] = at < all.length * 8 && Boolean((all[at >> 3] >> (7 - (at & 7))) & 1); at++; } }
    up = !up;
  }
  let best: boolean[][] = g; let least = Infinity;
  MASKS.forEach((mask, m) => {
    const t = g.map((row, r) => row.map((on, c) => (fixed[r][c] ? on : on !== mask(r, c))));
    let f = m << 10; for (let i = 14; i >= 10; i--) if ((f >> i) & 1) f ^= 0x537 << (i - 10);
    const format = ((m << 10) | f) ^ 0x5412;
    for (const list of spots) list.forEach(([r, c], i) => { t[r][c] = Boolean((format >> (14 - i)) & 1); });
    const score = hard(t); if (score < least) { least = score; best = t; }
  });
  return best;
}
