// The talking taken out of a video's file: the sound's own pieces, nothing else, whole and in order.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newPhone, openApp } from './app-lib.mjs';
const { voiceOf } = await (await openApp(newPhone())).lib('voiceOf');
const n32 = (v) => [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255]; const box = (kind, ...inside) => { const b = inside.flat(); return [...n32(b.length + 8), ...[...kind].map((c) => c.charCodeAt(0)), ...b]; };
const zeros = (n) => new Array(n).fill(0); const four = (s) => [...s].map((c) => c.charCodeAt(0));
/** A small video file: the pieces of its sound in two places, with the picture's bytes between them. */
function film({ last = false, sound = true } = {}) {
  const parts = [[1, 2, 3], [4, 5], [6, 7, 8, 9]]; const between = [99, 99, 99, 99];
  const make = (start) => box('moov', box('trak', box('mdia', box('hdlr', zeros(8), four('vide'), zeros(12)))), ...(sound ? [box('trak', box('mdia', box('hdlr', zeros(8), four('soun'), zeros(12)), box('minf', box('stbl',
    box('stsd', zeros(4), n32(1), box('mp4a', zeros(28), box('esds', zeros(4), [3, 25, 0, 0, 0, 4, 17, 0x40, 0x15], zeros(11), [5, 2, 0x12, 0x10]))),
    box('stsz', zeros(4), n32(0), n32(3), ...parts.map((p) => n32(p.length))), box('stsc', zeros(4), n32(2), n32(1), n32(2), n32(1), n32(2), n32(1), n32(1)), box('stco', zeros(4), n32(2), n32(start), n32(start + 9))))))] : []));
  const data = box('mdat', parts[0], parts[1], between, parts[2]); const top = box('ftyp', four('isom'));
  return Uint8Array.from(last ? [...top, ...data, ...make(top.length + 8)] : [...top, ...make(top.length + make(0).length + 8), ...data]);
}
const heard = (b) => voiceOf(async (from, n) => b.slice(from, from + n), b.length);
const pieces = (b) => { const out = []; for (let i = 0; i < b.length;) { assert.equal(b[i], 0xff); assert.equal(b[i + 1], 0xf1); const n = ((b[i + 3] & 3) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5); out.push([...b.slice(i + 7, i + n)]); i += n; } return out; };
test('its pieces come out whole, wherever the list of them sits in the file', async () => {
  for (const last of [false, true]) { const v = await heard(film({ last })); assert.deepEqual(pieces(v), [[1, 2, 3], [4, 5], [6, 7, 8, 9]]); assert.equal((v[2] >> 2) & 15, 4); assert.equal(((v[2] & 1) << 2) | (v[3] >> 6), 2); }
});
test('a video with no sound, or a file that is not one, gives nothing', async () => {
  assert.equal(await heard(film({ sound: false })), null); assert.equal(await heard(Uint8Array.from(zeros(64))), null); assert.equal(await heard(Uint8Array.from([1, 2])), null);
});
