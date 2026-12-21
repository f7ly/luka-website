/* SHA-256 of a clip, read in small pieces so a 4 GB file never sits in memory. Runs in its own thread.
   In: { id, blob, ranges? } where ranges = [[start, end], …] (only those bytes). Out: { id, at } while going, { id, hex } at the end. */
const K = new Int32Array(64);
{
  let n = 0;
  const frac = (x) => ((x - Math.floor(x)) * 4294967296) | 0;
  for (let c = 2; n < 64; c++) { let p = true; for (let i = 2; i * i <= c; i++) if (c % i === 0) { p = false; break; } if (p) K[n++] = frac(Math.cbrt(c)); }
}
const W = new Int32Array(64);
function sha() {
  const h = new Int32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const rest = new Uint8Array(128); let held = 0, total = 0;
  function blocks(d, p, end) {
    let h0 = h[0], h1 = h[1], h2 = h[2], h3 = h[3], h4 = h[4], h5 = h[5], h6 = h[6], h7 = h[7];
    for (; p < end; p += 64) {
      for (let i = 0, q = p; i < 16; i++, q += 4) W[i] = d[q] << 24 | d[q + 1] << 16 | d[q + 2] << 8 | d[q + 3];
      for (let i = 16; i < 64; i++) {
        const x = W[i - 15], y = W[i - 2];
        W[i] = (W[i - 16] + W[i - 7] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10)) | 0;
      }
      let a = h0, b = h1, c = h2, e = h4, f = h5, g = h6, k = h7, m = h3;
      for (let i = 0; i < 64; i++) {
        const t1 = (k + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (g ^ e & (f ^ g)) + K[i] + W[i]) | 0;
        const t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b | c & (a | b))) | 0;
        k = g; g = f; f = e; e = (m + t1) | 0; m = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + m) | 0; h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + k) | 0;
    }
    h[0] = h0; h[1] = h1; h[2] = h2; h[3] = h3; h[4] = h4; h[5] = h5; h[6] = h6; h[7] = h7;
  }
  return {
    add(d) {
      total += d.length; let p = 0;
      if (held) {
        const n = Math.min(64 - held, d.length); rest.set(d.subarray(0, n), held); held += n; p = n;
        if (held < 64) return;
        blocks(rest, 0, 64); held = 0;
      }
      const end = p + ((d.length - p) & ~63); blocks(d, p, end);
      rest.set(d.subarray(end), 0); held = d.length - end;
    },
    hex() {
      const len = held < 56 ? 64 : 128; rest.fill(0, held); rest[held] = 0x80;
      const v = new DataView(rest.buffer); v.setUint32(len - 8, Math.floor(total / 536870912)); v.setUint32(len - 4, (total * 8) >>> 0);
      blocks(rest, 0, len);
      return Array.from(h, (x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
    }
  };
}
const STEP = 4194304;
self.onmessage = async ({ data: { id, blob, ranges } }) => {
  try {
    const s = sha(), list = ranges || [[0, blob.size]], all = list.reduce((n, r) => n + r[1] - r[0], 0);
    let done = 0, told = 0, from = 0, win = new Uint8Array(0);
    for (const [a, b] of list) for (let p = a; p < b;) {
      // One read covers many small neighbouring ranges (picture and sound are woven together).
      if (p < from || p >= from + win.length) { from = p; win = new Uint8Array(await blob.slice(p, Math.min(blob.size, p + STEP)).arrayBuffer()); if (!win.length) throw new Error('cut'); }
      const e = Math.min(b, from + win.length); s.add(win.subarray(p - from, e - from)); done += e - p; p = e;
      if (done - told > 16777216) { told = done; self.postMessage({ id, at: done / all }); }
    }
    self.postMessage({ id, hex: s.hex() });
  } catch (e) { self.postMessage({ id, hex: null }); }
};
