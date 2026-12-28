/**
 * Reads the age from the picture of an ID, here in the owner's browser: nothing of it goes anywhere else. The reader and its
 * two languages come from our own site. What it read is let go of at once; only the age comes out, and only when two readings
 * of the picture agree on it.
 */
import { digitsIn, inkOf, shapesIn } from './arabic-digits.js';
import { ageAt, birthFrom, isBirth, isOther } from './birth-date.js';

const HOME = '/assets/tesseract/';
/** The picture in grey, as big as asked; `hard`: its light and dark further apart. */
async function drawn(picture, width, hard) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = Math.round((picture.height / picture.width) * width);
  const pen = canvas.getContext('2d', { willReadFrequently: true }); pen.imageSmoothingQuality = 'high'; pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const all = pen.getImageData(0, 0, canvas.width, canvas.height); const d = all.data; const count = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) { d[i] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8; count[d[i]] += 1; }
  const at = (part) => { let n = 0; for (let v = 0; v < 256; v += 1) { n += count[v]; if (n >= (d.length / 4) * part) return v; } return 255; };
  const low = hard ? at(0.02) : 0; const high = hard ? Math.max(low + 1, at(0.6)) : 255;
  for (let i = 0; i < d.length; i += 4) { const v = ((d[i] - low) * 255) / (high - low); d[i] = d[i + 1] = d[i + 2] = v; }
  pen.putImageData(all, 0, 0); return canvas;
}

// Year first or last. A letter may touch the year (it's four digits already), but not the day, which could be missing one.
const DATE = /(?<![\d/])\d{4}\/\d\d?\/\d\d?(?![\d/?])|(?<![\d/?])\d\d?\/\d\d?\/\d{4}(?![\d/])/;
/** Beside every "date of birth": what's written on the same row of the card, however far away, and its Arabic digits. */
async function rowsOf(canvas, blocks) {
  const lines = (blocks || []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).filter((l) => l.text.trim()); const labels = lines.filter((l) => isBirth(l.text)); if (!labels.length) return [];
  const { width: w, height: h } = canvas; const d = canvas.getContext('2d').getImageData(0, 0, w, h).data; const grey = new Uint8Array(w * h); for (let i = 0; i < grey.length; i += 1) grey[i] = d[i * 4]; const ink = inkOf(grey, w, h); const out = [];
  for (const line of labels) {
    // Only the label's own words: a line can hold the date too.
    const said = line.words.filter((x) => /[a-z\u0621-\u064a]{2}/i.test(x.text) && !/\d/.test(x.text)); if (!said.length) continue;
    const x0 = Math.min(...said.map((x) => x.bbox.x0)); const x1 = Math.max(...said.map((x) => x.bbox.x1)); const y0 = Math.min(...said.map((x) => x.bbox.y0)); const y1 = Math.max(...said.map((x) => x.bbox.y1)); const tall = y1 - y0; const lean = line.baseline?.x1 > line.baseline?.x0 ? Math.max(-0.12, Math.min(0.12, (line.baseline.y1 - line.baseline.y0) / (line.baseline.x1 - line.baseline.x0))) : 0;
    const off = (b) => (b.y0 + b.y1) / 2 - ((y0 + y1) / 2 + lean * ((b.x0 + b.x1) / 2 - (x0 + x1) / 2)); const apart = (b) => b.x1 < x0 || b.x0 > x1;
    const beside = lines.filter((l) => l !== line && !isOther(l.text) && !isBirth(l.text) && apart(l.bbox) && Math.abs(off(l.bbox)) < tall * 0.6); if (beside.length) out.push(line.text.trim() + ' ' + beside.map((l) => l.text.trim()).join(' '));
    for (const [from, to, box] of [[-0.6, 0.6, [[0, x0 - 4], [x1 + 4, w]]], [0.7, 2.3, [[Math.max(0, x0 - tall * 4), Math.min(w, x1 + tall * 4)]]]]) {
      const shapes = box.flatMap(([a, b]) => (b - a < tall ? [] : shapesIn(ink, w, { x0: Math.round(a), x1: Math.round(b), y0: Math.max(0, Math.round(y0 - tall * 1.6)), y1: Math.min(h, Math.round(y1 + tall * 3.2)) }))).filter((s) => s.dots.length > 5 && s.y1 - s.y0 < tall * 2 && s.x1 - s.x0 < tall * 2 && off(s) > tall * from && off(s) < tall * to);
      const sizes = shapes.map((s) => s.y1 - s.y0 + 1).sort((a, b) => b - a); if (sizes.length < 8 || sizes.length > 60) continue;
      const read = new Set(); for (const size of new Set([sizes[2], sizes[Math.floor(sizes.length / 4)], sizes[Math.floor(sizes.length / 2)]])) read.add(await digitsIn(shapes, w, size));
      for (const text of read) { const hit = text.match(DATE); if (hit) { out.push(line.text.trim().replace(/\d/g, '') + ' ' + hit[0]); break; } }
    }
  }
  return out;
}

/** { age } when it's sure, else null. */
export async function ageFrom(blob, now = Date.now()) {
  const { createWorker } = (await import(HOME + 'tesseract.js')).default; const picture = await createImageBitmap(blob);
  const worker = await createWorker(['ara', 'eng'], 1, { workerPath: HOME + 'worker.js', corePath: HOME + 'core.wasm.js', langPath: HOME.slice(0, -1), workerBlobURL: false, cacheMethod: 'none', errorHandler: () => {} });
  try {
    const said = [];
    for (const [width, hard, how] of [[1600, false, '3'], [1600, true, '3'], [2000, true, '11'], [2000, false, '6']]) {
      await worker.setParameters({ tessedit_pageseg_mode: how }); const canvas = await drawn(picture, width, hard);
      const { text, blocks } = (await worker.recognize(canvas, {}, { text: true, blocks: true })).data; const born = birthFrom([text, ...await rowsOf(canvas, blocks)].join('\n'), now); canvas.width = 0; if (born === null) continue;
      if (said.includes(born)) return { age: ageAt(born, now) }; said.push(born);
    }
    return null;
  } finally { picture.close(); await worker.terminate(); }
}
