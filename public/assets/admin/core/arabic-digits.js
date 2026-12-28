/**
 * Arabic digits (٠ to ٩) in a row of a picture, which the text reader doesn't know: each shape is set beside the same digits drawn
 * in several typefaces. A shape that isn't clearly one of them is '?', so a date with a doubt in it is no date.
 */
const W = 20; const H = 26; const FACES = ['"Luka digits"', '"IBM Plex Sans Arabic"', '"Geeza Pro"', '"Al Nile"', 'Damascus', 'Arial', 'Tahoma', '"Times New Roman"', '"Segoe UI"', '"Noto Naskh Arabic"', '"Noto Sans Arabic"', '"DejaVu Sans"'];

/** The dark parts of a grey picture: darker than what's around them. */
export function inkOf(grey, w, h) {
  const sum = new Float64Array((w + 1) * (h + 1)); for (let y = 0; y < h; y += 1) { let row = 0; for (let x = 0; x < w; x += 1) { row += grey[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
  const ink = new Uint8Array(w * h); const r = Math.round(w / 40);
  for (let y = 0; y < h; y += 1) { const t = Math.max(0, y - r); const b = Math.min(h, y + r + 1); for (let x = 0; x < w; x += 1) { const l = Math.max(0, x - r); const e = Math.min(w, x + r + 1);
    const mean = (sum[b * (w + 1) + e] - sum[t * (w + 1) + e] - sum[b * (w + 1) + l] + sum[t * (w + 1) + l]) / ((b - t) * (e - l)); if (grey[y * w + x] < mean - 26) ink[y * w + x] = 1; } }
  return ink;
}
/** The shapes inside a box: { x0, y0, x1, y1, dots }. */
export function shapesIn(ink, w, box) {
  const seen = new Set(); const out = [];
  for (let y = box.y0; y < box.y1; y += 1) for (let x = box.x0; x < box.x1; x += 1) {
    const at = y * w + x; if (!ink[at] || seen.has(at)) continue; seen.add(at); const dots = [at]; const s = { x0: x, y0: y, x1: x, y1: y, dots };
    for (let i = 0; i < dots.length; i += 1) { const px = dots[i] % w; const py = (dots[i] - px) / w; s.x0 = Math.min(s.x0, px); s.x1 = Math.max(s.x1, px); s.y0 = Math.min(s.y0, py); s.y1 = Math.max(s.y1, py);
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) { const nx = px + dx; const ny = py + dy; if (nx < box.x0 || nx >= box.x1 || ny < box.y0 || ny >= box.y1) continue; const n = ny * w + nx; if (ink[n] && !seen.has(n)) { seen.add(n); dots.push(n); } } }
    out.push(s);
  }
  return out;
}
/** A shape at one size, a little soft, its middle in the middle. */
function sized(s, w) {
  const tall = s.y1 - s.y0 + 1; const wide = s.x1 - s.x0 + 1; const by = Math.min(H / tall, W / wide); const dx = (W - wide * by) / 2; const dy = (H - tall * by) / 2; const g = new Float32Array(W * H); const has = new Set(s.dots);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) { let n = 0; for (let k = 0; k < 9; k += 1) { const px = Math.floor((x + (k % 3) / 3 + 0.16 - dx) / by); const py = Math.floor((y + Math.floor(k / 3) / 3 + 0.16 - dy) / by); if (px >= 0 && py >= 0 && px < wide && py < tall && has.has((s.y0 + py) * w + s.x0 + px)) n += 1; } g[y * W + x] = n / 9; }
  const soft = new Float32Array(W * H); let mean = 0;
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) { let n = 0; let c = 0; for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) if (x + i >= 0 && x + i < W && y + j >= 0 && y + j < H) { n += g[(y + j) * W + x + i]; c += 1; } soft[y * W + x] = n / c; mean += n / c; }
  mean /= W * H; let len = 0; for (let i = 0; i < soft.length; i += 1) { soft[i] -= mean; len += soft[i] ** 2; } len = Math.sqrt(len) || 1; for (let i = 0; i < soft.length; i += 1) soft[i] /= len; return soft;
}
const alike = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 1) n += a[i] * b[i]; return n; };

let drawn = null;
async function faces() {
  if (drawn) return drawn; const own = new FontFace('Luka digits', 'url(/assets/fonts/cairo-700bold.woff2)'); await own.load().then((f) => document.fonts.add(f)).catch(() => {});
  const c = document.createElement('canvas'); c.width = 160; c.height = 160; const pen = c.getContext('2d', { willReadFrequently: true }); drawn = [];
  for (const face of FACES) for (const heavy of ['400', '700']) for (const sign of '١٢٣٤٥٦٧٨٩/') {
    pen.fillStyle = '#fff'; pen.fillRect(0, 0, 160, 160); pen.fillStyle = '#000'; pen.font = `${heavy} 90px ${face}`; pen.fillText(sign, 50, 110);
    const d = pen.getImageData(0, 0, 160, 160).data; const ink = new Uint8Array(160 * 160); for (let i = 0; i < ink.length; i += 1) ink[i] = d[i * 4] < 128 ? 1 : 0;
    const s = shapesIn(ink, 160, { x0: 0, y0: 0, x1: 160, y1: 160 }).sort((a, b) => b.dots.length - a.dots.length)[0]; if (s) drawn.push([sign === '/' ? '/' : String(sign.charCodeAt(0) - 0x660), sized(s, 160), (s.x1 - s.x0 + 1) / (s.y1 - s.y0 + 1)]);
  }
  return drawn;
}
function signOf(s, w, tall, all) {
  const high = s.y1 - s.y0 + 1; const wide = s.x1 - s.x0 + 1; if (high < tall * 0.45) return wide < tall * 0.5 && wide > high * 0.5 && wide < high * 1.9 && high > tall * 0.1 ? '0' : '?';
  const g = sized(s, w); const best = new Map(); for (const [sign, other, shape] of all) { const far = Math.abs(Math.log(wide / high / shape)); const n = alike(g, other) - Math.max(0, far - 0.25) * 0.35; if (n > (best.get(sign) ?? -1)) best.set(sign, n); }
  const [[one, a], [, b]] = [...best].sort((x, y) => y[1] - x[1]); return a > 0.7 && a - b > (a > 0.93 ? 0.04 : 0.08) ? one : '?';
}
/** What a row's shapes say, from left to right, with a space where there's a gap. */
export async function digitsIn(shapes, w, tall) {
  const all = await faces(); let last = null;
  return shapes.sort((a, b) => a.x0 - b.x0).map((s) => { const gap = last !== null && s.x0 - last > tall * 0.9 ? ' ' : ''; last = s.x1; return gap + signOf(s, w, tall, all); }).join('');
}
