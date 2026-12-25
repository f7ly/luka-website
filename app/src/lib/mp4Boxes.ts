// The boxes an MP4 or MOV file is made of.
export type Read = (from: number, length: number) => Promise<Uint8Array>;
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
