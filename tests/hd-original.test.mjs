// LuKa HD: a clip the phone made again while its album was open is told apart from the original.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { SMALL } from './hd-small.mjs';

const at = (p) => readFileSync(new URL('../public/' + p, import.meta.url), 'utf8');
const g = { Blob, File, TextEncoder, TextDecoder, crypto, console }; g.window = g; vm.createContext(g); vm.runInContext(at('js/hd-core.js'), g);
const name = Object.keys(SMALL).find((k) => Buffer.from(SMALL[k], 'base64').includes('mdhd') && !Buffer.from(SMALL[k], 'base64').includes('moof'));
const OPENED = Date.parse('2026-12-30T20:28:40Z'), mac = (t) => Date.parse(t) / 1000 + 2082844800;
const box = (type, ...parts) => { const b = Buffer.concat(parts), h = Buffer.alloc(8); h.writeUInt32BE(b.length + 8); h.write(type, 4, 'latin1'); return Buffer.concat([h, b]); };
const be = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((x, i) => b.writeUInt32BE(x, i * 4)); return b; };
/** A clip whose tracks were made at `made`, and which says it was filmed at `shot`. */
function clip(made, shot, key = 'com.apple.quicktime.creationdate') {
  const b = Buffer.from(SMALL[name], 'base64');
  for (let i = b.indexOf('mdhd'); i >= 0; i = b.indexOf('mdhd', i + 1)) b.writeUInt32BE(mac(made), i + 8);
  if (!shot) return new Blob([b]);
  const k = Buffer.from(key), v = Buffer.from(shot), one = be(24 + v.length, 1), keyHead = be(k.length + 8);
  const meta = box('meta', box('keys', be(0, 1), keyHead, Buffer.from('mdta'), k), box('ilst', one, be(16 + v.length), Buffer.from('data'), be(1, 0), v));
  const i = b.indexOf('moov') - 4, n = b.readUInt32BE(i); b.writeUInt32BE(n + meta.length, i);
  return new Blob([b.subarray(0, i + n), meta, b.subarray(i + n)]);
}
const remade = (...a) => g.LukaHD.remade(clip(...a), OPENED);

test('made while the album was open, filmed long before: the phone\'s copy', async () => {
  assert.equal(await remade('2026-12-30T20:28:52Z', '2026-07-24T18:48:50Z', 'creation_time'), true);
  assert.equal(await remade('2026-12-30T20:28:52Z', '2026-07-24T21:48:50+0300'), true);
  assert.equal(await remade('2026-12-30T20:28:52Z'), true);
});
test('the original, a clip filmed just now, and one that was dropped in go straight on', async () => {
  assert.equal(await remade('2026-07-24T18:48:59Z', '2026-07-24T18:48:50Z', 'creation_time'), false);
  assert.equal(await remade('2026-12-30T20:28:52Z', '2026-12-30T23:28:50+0300'), false);
  assert.equal(await g.LukaHD.remade(clip('2026-12-30T20:28:52Z'), 0), false);
});
test('the page asks before anything is made from a copy, on both sides, and lets the person go on', () => {
  const page = at('hd.html'), take = page.slice(page.indexOf('async function take(file, sure)'));
  assert.ok(take.indexOf('LukaHD.remade(') < take.indexOf("if (plat === 'insta') return takeInsta"));
  assert.match(page, /take\(file, true\)/); assert.match(page, /opened = Date\.now\(\)/);
});
