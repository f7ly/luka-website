// Whether a photo of an ID can be read, worked out on the phone before it's sent: too dark, or shaken. The photo comes as a
// small PNG, which is opened here (no library for it). When it can't be told, nothing is said.

/** Unpacks what a PNG keeps its dots in. */
export function inflate(src: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size); let at = 0; let i = 2; let hold = 0; let held = 0;
  const bits = (n: number) => { while (held < n) { hold |= src[i++] << held; held += 8; } const v = hold & ((1 << n) - 1); hold >>>= n; held -= n; return v; };
  const table = (lengths: number[]) => {
    const count = new Uint16Array(16); const from = new Uint16Array(16); const names = new Uint16Array(lengths.length);
    for (const l of lengths) count[l]++; count[0] = 0; for (let l = 1; l < 16; l++) from[l] = from[l - 1] + count[l - 1];
    lengths.forEach((l, n) => { if (l) names[from[l]++] = n; }); return { count, names };
  };
  type Table = ReturnType<typeof table>;
  const read = (t: Table) => { let code = 0, first = 0, index = 0; for (let l = 1; l < 16; l++) { code |= bits(1); const c = t.count[l]; if (code - c < first) return t.names[index + (code - first)]; index += c; first = (first + c) << 1; code <<= 1; } throw new Error('png'); };
  const LEN = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LEX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const FAR = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], FEX = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  for (let last = 0; !last;) {
    last = bits(1); const kind = bits(2);
    if (kind === 0) { hold = 0; held = 0; const n = src[i] | (src[i + 1] << 8); i += 4; out.set(src.subarray(i, i + n), at); at += n; i += n; continue; }
    if (kind === 3) throw new Error('png');
    let words: Table, places: Table;
    if (kind === 1) { words = table([...Array(144).fill(8), ...Array(112).fill(9), ...Array(24).fill(7), ...Array(8).fill(8)]); places = table(Array(30).fill(5)); }
    else {
      const a = bits(5) + 257, b = bits(5) + 1, c = bits(4) + 4; const small = Array(19).fill(0); const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
      for (let k = 0; k < c; k++) small[ORDER[k]] = bits(3); const key = table(small); const all: number[] = [];
      while (all.length < a + b) { const s = read(key); if (s < 16) all.push(s); else { const v = s === 16 ? all[all.length - 1] : 0; for (let n = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); n > 0; n--) all.push(v); } }
      words = table(all.slice(0, a)); places = table(all.slice(a, a + b));
    }
    for (;;) {
      if (i > src.length + 4 || at > size) throw new Error('png');
      const s = read(words); if (s === 256) break; if (s < 256) { out[at++] = s; continue; }
      let n = LEN[s - 257] + bits(LEX[s - 257]); const f = read(places); const far = FAR[f] + bits(FEX[f]); for (; n > 0; n--, at++) out[at] = out[at - far];
    }
  }
  return out;
}

export type Light = { width: number; height: number; /** How light each dot is, 0 to 255. */ dots: Uint8Array };
/** The dots of a PNG as shades of grey. */
export function greyOf(png: Uint8Array): Light {
  const n32 = (o: number) => ((png[o] << 24) | (png[o + 1] << 16) | (png[o + 2] << 8) | png[o + 3]) >>> 0;
  let width = 0, height = 0, each = 0, deep = 8; const parts: Uint8Array[] = [];
  for (let o = 8; o + 8 <= png.length;) {
    const long = n32(o); const kind = String.fromCharCode(png[o + 4], png[o + 5], png[o + 6], png[o + 7]); const d = o + 8;
    if (kind === 'IHDR') { width = n32(d); height = n32(d + 4); deep = png[d + 8]; each = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[png[d + 9]] || 0; if (!each || (deep !== 8 && deep !== 16) || png[d + 12]) throw new Error('png'); }
    else if (kind === 'IDAT') parts.push(png.subarray(d, d + long)); else if (kind === 'IEND') break;
    o = d + long + 4;
  }
  const packed = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { packed.set(p, at); at += p.length; }
  const wide = deep / 8; const step = each * wide; const line = width * step; const raw = inflate(packed, (line + 1) * height); const dots = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const how = raw[y * (line + 1)]; const row = y * (line + 1) + 1; const up = row - line - 1;
    for (let x = 0; x < line; x++) {
      const a = x >= step ? raw[row + x - step] : 0, b = y ? raw[up + x] : 0, c = y && x >= step ? raw[up + x - step] : 0; let add = 0;
      if (how === 1) add = a; else if (how === 2) add = b; else if (how === 3) add = (a + b) >> 1; else if (how === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      raw[row + x] = raw[row + x] + add;
    }
    for (let x = 0; x < width; x++) { const o = row + x * step; dots[y * width + x] = each < 3 ? raw[o] : (raw[o] * 77 + raw[o + wide] * 150 + raw[o + 2 * wide] * 29) >> 8; }
  }
  return { width, height, dots };
}

/** Too dark, shaken, or fine. (Meant for a photo about 480 wide; only sure ones are told.) */
export function readable({ width, height, dots }: Light): 'dark' | 'blurry' | 'fine' {
  const share = (counts: Uint32Array, all: number, part: number) => { let n = 0; for (let v = 0; v < 256; v++) { n += counts[v]; if (n >= all * part) return v; } return 255; };
  const light = new Uint32Array(256); for (const v of dots) light[v]++;
  if (share(light, dots.length, 0.95) < 80) return 'dark';
  // How much the light changes from one dot to the next, beside how much it does over five: close in a sharp photo, far
  // apart in a shaken one, whatever its light.
  const change = (far: number, down: number) => {
    const steps = new Uint32Array(256); let all = 0; const go = far * (down ? width : 1);
    for (let y = 0; y < height - far * down; y++) for (let x = 0; x < width - far * (1 - down); x++) { const o = y * width + x; steps[Math.abs(dots[o + go] - dots[o])]++; all++; }
    return share(steps, all, 0.985);
  };
  // (Across and down apart: a hand mostly shakes one way.)
  return [0, 1].some((down) => { const wide = change(5, down); return wide < 10 || change(1, down) / wide < 0.33; }) ? 'blurry' : 'fine';
}
/** Whether what was drawn over really is black in the picture. Places are parts of its width and height. */
export const blackAt = ({ width, height, dots }: Light, places: [number, number][]) => places.every(([x, y]) => { const px = Math.min(width - 1, Math.max(0, Math.round(x * width))), py = Math.min(height - 1, Math.max(0, Math.round(y * height))); return dots[py * width + px] < 40; });

export function bytesOf(base64: string): Uint8Array {
  const words = atob(base64.replace(/^data:[^,]*,/, '').replace(/\s/g, '')); const out = new Uint8Array(words.length); for (let i = 0; i < words.length; i++) out[i] = words.charCodeAt(i); return out;
}
