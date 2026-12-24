// What a file really is, from its own bytes: never from its name, nor from what the phone says it is.
const text = (b, from, n) => String.fromCharCode(...b.subarray(from, from + n));
const PICTURE = /^(jpe?g|png|webp|gif|heic|heif|avif)$/;
const SOUND = /^(mp3|m4a|m4b|aac|wav|aiff?|flac|caf|ogg|oga|opus)$/;
const VIDEO = /^(mp4|mov|m4v|webm)$/;
/** picture, sound, video, or '' for something else (the pieces of a big video count as the video). */
export function familyOf(path) {
  const ext = (String(path || '').toLowerCase().replace(/\.part\d+$/, '').match(/\.([a-z0-9]+)$/) || [])[1] || '';
  return PICTURE.test(ext) ? 'picture' : SOUND.test(ext) ? 'sound' : VIDEO.test(ext) ? 'video' : '';
}

/** What the first bytes say: picture, media (a box that holds sound or video), sound, danger, or ''. */
export function readKind(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'picture';
  if (text(b, 0, 8) === '\x89PNG\r\n\x1a\n' || /^GIF8[79]a/.test(text(b, 0, 6)) || (text(b, 0, 4) === 'RIFF' && text(b, 8, 4) === 'WEBP')) return 'picture';
  if (text(b, 4, 4) === 'ftyp') return /^(hei[cxms]|hev[cxms]|mif1|msf1|avi[fs])/.test(text(b, 8, 4)) ? 'picture' : 'media';
  if (['moov', 'mdat', 'wide', 'free', 'skip'].includes(text(b, 4, 4)) || (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) || text(b, 0, 4) === 'OggS') return 'media';
  if (text(b, 0, 3) === 'ID3' || (text(b, 0, 4) === 'RIFF' && text(b, 8, 4) === 'WAVE') || text(b, 0, 4) === 'fLaC' || text(b, 0, 4) === 'caff' || (text(b, 0, 4) === 'FORM' && /^AIF/.test(text(b, 8, 4))) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x18) !== 0x08 && b[1] < 0xfe)) return 'sound';
  // Programs, archives, documents and scripts.
  if (/^(MZ|\x7fELF|PK[\x03\x05\x07]|%PDF|%!PS|Rar!|7z\xbc\xaf|\x1f\x8b|BZh|#!|\xca\xfe\xba\xbe|[\xce\xcf]\xfa\xed\xfe|\xd0\xcf\x11\xe0|FWS|CWS|ZWS|!<arch>|dex\n|\0asm)/.test(text(b, 0, 8))) return 'danger';
  // Plain words: a page, a script, a list. No picture, sound or video begins with this many letters.
  const start = b.subarray(0, 512);
  if (start.length >= 16 && start.every((x) => x === 9 || x === 10 || x === 13 || (x >= 32 && x !== 127))) return 'danger';
  return '';
}

const PAGE = /<script[\s>\/]|<\?php|<!doctype\s+html|<html[\s>]|<iframe[\s>]|<svg[\s>]/i;
const letters = (b) => new TextDecoder('latin1').decode(b);

/** Width and height a picture says it opens to (png, gif, jpeg), or null. */
function measure(b) {
  const two = (i) => (b[i] << 8) | b[i + 1];
  if (b[0] === 0x89) return [two(16) * 65536 + two(18), two(20) * 65536 + two(22)];
  if (b[0] === 0x47) return [b[6] | (b[7] << 8), b[8] | (b[9] << 8)];
  if (b[0] === 0xff) for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
    const mark = b[i + 1]; if (mark === 0xff) { i += 1; continue; }
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return [two(i + 7), two(i + 5)];
    i += 2 + two(i + 2);
  }
  return null;
}

export const HEAD = 65536, TAIL = 4096;
/**
 * What's wrong with a file, or ''. `head` is its beginning and `tail` its end, `path` its name here.
 * page: it carries a web page or a script; danger: a program, an archive or a document; other: not the kind it says it
 * is; huge: a small file that opens to more than a phone can hold.
 */
export function wrongWith(path, head, tail = new Uint8Array(0)) {
  const b = head instanceof Uint8Array ? head : new Uint8Array(head); const want = familyOf(path); const kind = readKind(b);
  if (PAGE.test(letters(b.subarray(0, HEAD))) || PAGE.test(letters(tail instanceof Uint8Array ? tail : new Uint8Array(tail)))) return 'page';
  if (kind === 'danger') return 'danger';
  if (want === 'picture') {
    if (kind !== 'picture') return 'other';
    const [w, h] = measure(b) || [0, 0]; if (w > 30000 || h > 30000 || w * h > 200e6) return 'huge';
  } else if (want && kind === 'picture') return 'other';
  return '';
}
/** The same for a whole file in memory (bytes, or a Blob). */
export async function wrongWithWhole(path, body) {
  if (typeof Blob !== 'undefined' && body instanceof Blob) return wrongWith(path, new Uint8Array(await body.slice(0, HEAD).arrayBuffer()), new Uint8Array(await body.slice(-TAIL).arrayBuffer()));
  if (!(body instanceof ArrayBuffer) && !ArrayBuffer.isView(body)) return '';
  const b = body instanceof ArrayBuffer ? new Uint8Array(body) : new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  return wrongWith(path, b.subarray(0, HEAD), b.subarray(-TAIL));
}
