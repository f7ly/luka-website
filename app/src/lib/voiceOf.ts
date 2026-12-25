// The talking in a video, taken out of its file as it is (nothing is played or made again): the sound's own
// pieces are read one after another and written as a small sound file, a megabyte or so for a minute.
export type Read = (from: number, length: number) => Promise<Uint8Array>;
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
export const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
export const name = (b: Uint8Array, i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
type Box = { kind: string; from: number; to: number };
/** The boxes inside a part of the file already read. */
export function boxes(b: Uint8Array, from: number, to: number): Box[] {
  const out: Box[] = [];
  for (let i = from; i + 8 <= to;) {
    let size = u32(b, i); let head = 8;
    if (size === 1) { size = u32(b, i + 8) * 2 ** 32 + u32(b, i + 12); head = 16; } else if (size === 0) size = to - i;
    if (size < head) break;
    out.push({ kind: name(b, i + 4), from: i + head, to: Math.min(to, i + size) }); i += size;
  }
  return out;
}
const find = (b: Uint8Array, box: Box | undefined, ...kinds: string[]): Box | undefined => { let at = box; for (const k of kinds) { if (!at) return undefined; at = boxes(b, at.from, at.to).find((x) => x.kind === k); } return at; };

/** How the sound is written: its kind, how many times a second, how many sides. Only the common kind (AAC). */
function settings(b: Uint8Array, stsd: Box): { kind: number; rate: number; sides: number } | null {
  const entry = boxes(b, stsd.from + 8, stsd.to).find((x) => x.kind === 'mp4a'); if (!entry) return null;
  // The note about it sits after a head of 28 bytes (longer in files from QuickTime, and sometimes inside "wave").
  for (let i = entry.from + 20; i + 8 < entry.to; i++) {
    if (name(b, i) !== 'esds') continue;
    let p = i + 8; const end = entry.to;
    const tag = () => { const t = b[p++]; let n = 0; for (let k = 0; k < 4; k++) { const c = b[p++]; n = (n << 7) | (c & 127); if (!(c & 128)) break; } return { t, n }; };
    while (p < end) {
      const { t, n } = tag();
      if (t === 3) { const flags = b[p + 2]; p += 3 + (flags & 128 ? 2 : 0) + (flags & 64 ? 1 + b[p + 3] : 0) + (flags & 32 ? 2 : 0); }
      else if (t === 4) p += 13;
      else if (t === 5) { const kind = b[p] >> 3; const rate = ((b[p] & 7) << 1) | (b[p + 1] >> 7); const sides = (b[p + 1] >> 3) & 15; return rate < RATES.length && sides > 0 && sides < 8 ? { kind: kind === 5 || kind === 29 ? 2 : kind, rate, sides } : null; }
      else p += n;
    }
  }
  return null;
}

/** The sound of a video as one small file. null: it has none (or it's written in a way that can't be taken out like this). */
export async function voiceOf(read: Read, size: number, seconds = 65): Promise<Uint8Array | null> {
  let moov: Uint8Array | null = null;
  for (let i = 0, k = 0; i + 8 <= size && k < 60; k++) {
    const h = await read(i, 16); let n = u32(h, 0); if (n === 1) n = u32(h, 8) * 2 ** 32 + u32(h, 12); else if (n === 0) n = size - i;
    if (n < 8) return null;
    if (name(h, 4) === 'moov') { if (n > 12e6) return null; moov = await read(i, n); break; }
    i += n;
  }
  if (!moov) return null; const b = moov; const root: Box = { kind: '', from: 8, to: b.length };
  for (const trak of boxes(b, root.from, root.to).filter((x) => x.kind === 'trak')) {
    const mdia = find(b, trak, 'mdia'); const kind = find(b, mdia, 'hdlr'); if (!kind || name(b, kind.from + 8) !== 'soun') continue;
    const table = find(b, mdia, 'minf', 'stbl'); const stsd = find(b, table, 'stsd'); const how = stsd && settings(b, stsd); if (!how) continue;
    const sizes = find(b, table, 'stsz'); const runs = find(b, table, 'stsc'); const near = find(b, table, 'stco'); const far = find(b, table, 'co64'); const places = near || far;
    if (!sizes || !runs || !places) continue;
    const same = u32(b, sizes.from + 4); const count = u32(b, sizes.from + 8); const chunks = u32(b, places.from + 4); const turns = u32(b, runs.from + 4);
    const sizeOf = (i: number) => same || u32(b, sizes.from + 12 + i * 4);
    const most = Math.min(count, Math.ceil((seconds * RATES[how.rate]) / 1024));
    const out: Uint8Array[] = []; let total = 0; let at = 0; let turn = 0;
    for (let c = 0; c < chunks && at < most; c++) {
      while (turn + 1 < turns && u32(b, runs.from + 8 + (turn + 1) * 12) <= c + 1) turn++;
      const inIt = Math.min(u32(b, runs.from + 8 + turn * 12 + 4), most - at); let bytes = 0; for (let k = 0; k < inIt; k++) bytes += sizeOf(at + k);
      const from = near ? u32(b, places.from + 8 + c * 4) : u32(b, places.from + 8 + c * 8) * 2 ** 32 + u32(b, places.from + 12 + c * 8);
      const data = await read(from, bytes); if (data.length < bytes) return null;
      const part = new Uint8Array(bytes + inIt * 7); let r = 0, w = 0;
      for (let k = 0; k < inIt; k++) {
        const n = sizeOf(at + k); const whole = n + 7;
        part[w] = 0xff; part[w + 1] = 0xf1; part[w + 2] = ((how.kind - 1) << 6) | (how.rate << 2) | (how.sides >> 2); part[w + 3] = ((how.sides & 3) << 6) | (whole >> 11); part[w + 4] = (whole >> 3) & 255; part[w + 5] = ((whole & 7) << 5) | 31; part[w + 6] = 0xfc;
        part.set(data.subarray(r, r + n), w + 7); r += n; w += whole;
      }
      out.push(part); total += part.length; at += inIt;
    }
    if (!total) continue;
    const all = new Uint8Array(total); let w = 0; for (const p of out) { all.set(p, w); w += p.length; }
    return all;
  }
  return null;
}
