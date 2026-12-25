// Phones write a video's index at the end of its file, so whoever watches it has to reach the end before the first
// picture. Here it's moved to the front as the video goes up (nothing is made again): it plays while it's still coming.
import { Platform } from 'react-native';
import { boxes, name, u32, type Read } from './mp4Boxes';

const put32 = (b: Uint8Array, i: number, v: number) => { b[i] = (v >>> 24) & 255; b[i + 1] = (v >>> 16) & 255; b[i + 2] = (v >>> 8) & 255; b[i + 3] = v & 255; };
export type Plan = { /** The file written over: either new bytes, or a part of the old one (from, to). */ parts: (Uint8Array | [number, number])[]; size: number };
/** How to write it with the index in front. null: it's there already, or this isn't a file to touch. */
export async function planFront(read: Read, size: number): Promise<Plan | null> {
  const top: { kind: string; from: number; to: number; head: number }[] = [];
  for (let i = 0; i + 8 <= size;) {
    if (top.length > 60) return null;
    const h = await read(i, 16); let n = u32(h, 0); let head = 8; if (n === 1) { n = u32(h, 8) * 2 ** 32 + u32(h, 12); head = 16; } else if (n === 0) n = size - i;
    if (n < head || i + n > size) return null;
    top.push({ kind: name(h, 4), from: i, to: i + n, head }); i += n;
  }
  const moov = top.find((x) => x.kind === 'moov'); const data = top.find((x) => x.kind === 'mdat');
  if (!moov || !data || moov.from < data.from || top[top.length - 1].to !== size || top.some((x) => x.kind === 'moof')) return null;
  const length = moov.to - moov.from; if (length > 12e6) return null;
  const b = Uint8Array.from(await read(moov.from, length)); if (b.length < length) return null;
  const place = top[0].kind === 'ftyp' ? top[0].to : 0; let fine = true;
  // Every place it points to that sat before the index is now further along by the index's own length.
  const walk = (from: number, to: number) => {
    for (const x of boxes(b, from, to)) {
      if (x.kind === 'cmov') fine = false;
      else if (['trak', 'mdia', 'minf', 'stbl'].includes(x.kind)) walk(x.from, x.to);
      else if (x.kind === 'stco') { const many = u32(b, x.from + 4); if (x.from + 8 + many * 4 > x.to) { fine = false; continue; } for (let i = 0; i < many; i++) { const at = x.from + 8 + i * 4; const v = u32(b, at); if (v >= place && v < moov.from) { if (v + length >= 2 ** 32) fine = false; put32(b, at, v + length); } } }
      else if (x.kind === 'co64') { const many = u32(b, x.from + 4); if (x.from + 8 + many * 8 > x.to) { fine = false; continue; } for (let i = 0; i < many; i++) { const at = x.from + 8 + i * 8; const v = u32(b, at) * 2 ** 32 + u32(b, at + 4); if (v >= place && v < moov.from) { const w = v + length; put32(b, at, Math.floor(w / 2 ** 32)); put32(b, at + 4, w % 2 ** 32); } } }
    }
  };
  walk(moov.head, b.length); if (!fine) return null;
  const parts: Plan['parts'] = [[0, place], b, [place, moov.from], [moov.to, size]];
  return { parts: parts.filter((p) => p instanceof Uint8Array || p[1] > p[0]), size };
}

const STEP = 1024 * 1024;
/** This video ready to go up: a copy with its index in front, or itself when nothing has to change. */
export async function frontOf(uri: string): Promise<{ uri: string; done: () => void }> {
  const same = { uri, done: () => {} }; if (Platform.OS === 'web' || !/^file:/.test(uri)) return same;
  let from: any = null; let to: any = null; let copy: any = null;
  const shut = () => { for (const h of [from, to]) try { h?.close(); } catch { /* closed */ } from = to = null; }; const away = () => { try { copy?.delete(); } catch { /* gone */ } };
  try {
    const FS = require('expo-file-system'); const file = new FS.File(uri.split('#')[0]); from = file.open(); const size = Number(file.size) || 0;
    const read = async (at: number, n: number): Promise<Uint8Array> => { from.offset = at; return typeof from.readBytes === 'function' ? await from.readBytes(n) : from.readBytesSync(n); };
    const plan = await planFront(read, size); if (!plan) { shut(); return same; }
    copy = new FS.File(FS.Paths.cache, 'front-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '.' + (/\.mov($|\?)/i.test(uri) ? 'mov' : 'mp4'));
    copy.create({ overwrite: true }); to = copy.open(); let sent = 0;
    const write = async (b: Uint8Array) => { if (typeof to.writeBytes === 'function') await to.writeBytes(b); else to.writeBytesSync(b); sent += b.length; };
    for (const p of plan.parts) { if (p instanceof Uint8Array) await write(p); else for (let at = p[0]; at < p[1]; at += STEP) await write(await read(at, Math.min(STEP, p[1] - at))); }
    shut(); if (sent !== size || Number(copy.size) !== size) { away(); return same; }
    return { uri: copy.uri, done: away };
  } catch { shut(); away(); return same; }
}
