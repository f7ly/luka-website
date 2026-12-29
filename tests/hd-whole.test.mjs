// LuKa HD: a clip that has to be made again comes out whole, wherever its list of pictures sits in the file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as Mp4Muxer from 'mp4-muxer';
import { SMALL } from './hd-small.mjs';

class Chunk { constructor(o) { Object.assign(this, o); } copyTo() {} }
const at = (p) => readFileSync(new URL('../public/js/' + p, import.meta.url), 'utf8');
/** A clip of 120 pictures and 3 seconds of sound, over 8 MB, its list first or last. */
function clip(front) {
  const target = new Mp4Muxer.ArrayBufferTarget();
  const m = new Mp4Muxer.Muxer({ target, video: { codec: 'avc', width: 1440, height: 2560 }, audio: { codec: 'aac', numberOfChannels: 2, sampleRate: 48000 }, fastStart: front ? 'in-memory' : false });
  const avcC = new Uint8Array([1, 0x64, 0, 0x33, 0xff, 0xe1, 0, 4, 0x67, 0x64, 0, 0x33, 1, 0, 2, 0x68, 0xee]);
  for (let i = 0; i < 120; i += 1) {
    m.addVideoChunkRaw(new Uint8Array(72000).fill(i), i % 30 ? 'delta' : 'key', i * 33333, 33333, i ? undefined : { decoderConfig: { codec: 'avc1.640033', codedWidth: 1440, codedHeight: 2560, description: avcC } });
    m.addAudioChunkRaw(new Uint8Array(200), 'key', i * 21333, 21333, i ? undefined : { decoderConfig: { codec: 'mp4a.40.2', numberOfChannels: 2, sampleRate: 48000, description: new Uint8Array([0x11, 0x90]) } });
  }
  m.finalize(); return new Blob([target.buffer], { type: 'video/mp4' });
}
/** The tool with a pretend decoder and encoder: one picture in, one picture out. `drop`: the phone loses some. */
function tool({ drop = false } = {}) {
  let pictures = 0; const none = () => {};
  class Frame { constructor(x, o) { this.timestamp = o?.timestamp ?? x.timestamp; this.duration = o?.duration ?? x.duration; } close() {} }
  class Decoder { static async isConfigSupported() { return { supported: true }; } constructor(o) { this.o = o; this.decodeQueueSize = 0; this.n = 0; } configure() {} decode(c) { if (!drop || this.n++ < 30) this.o.output(new Frame(c)); } async flush() {} close() { this.state = 'closed'; } }
  class Encoder { static async isConfigSupported() { return { supported: true }; } constructor(o) { this.o = o; this.encodeQueueSize = 0; } configure() {}
    encode(f, k) { pictures += 1; this.o.output(new Chunk({ type: k.keyFrame ? 'key' : 'delta', timestamp: f.timestamp, duration: f.duration, byteLength: 10 }), { decoderConfig: { codec: 'avc1.640028', codedWidth: 1080, codedHeight: 1920, description: new Uint8Array([1, 0x64, 0, 0x28]) } }); } async flush() {} close() { this.state = 'closed'; } }
  const g = { console: { ...console, log: none }, setTimeout, clearTimeout, Blob, URL, TextEncoder, TextDecoder, crypto, EncodedAudioChunk: Chunk, VideoDecoder: Decoder, VideoEncoder: Encoder, VideoFrame: Frame, EncodedVideoChunk: Chunk,
    OffscreenCanvas: class { getContext() { return { save: none, restore: none, fillRect: none, translate: none, rotate: none, drawImage: none }; } } };
  g.window = g; vm.createContext(g); vm.runInContext(at('vendor/mp4box.min.js'), g); vm.runInContext(at('vendor/mp4-muxer.js'), g); vm.runInContext(at('hd-insta.js'), g);
  return { g, video: (b) => g.LukaInsta.video(b, none, {}), count: () => pictures };
}

for (const front of [true, false]) test('every picture is kept: the list ' + (front ? 'first' : 'last, the way cameras write it'), async () => {
  const t = tool(); const file = clip(front); assert.ok(file.size > 8e6);
  await t.video(file); assert.equal(t.count(), 120);
});
test('a file that was itself cut short still goes through', async () => {
  const t = tool(); const file = clip(true); await t.video(file.slice(0, 5e6)); assert.ok(t.count() >= 30 && t.count() < 120);
});
test('part of a clip is never handed over as all of it', async () => {
  await assert.rejects(tool({ drop: true }).video(clip(true)), /cant-encode/);
});

// ---- what cameras and phones really hand over ----
/** The tool, telling when each picture and sound of what it made begins. */
const small = (name) => new File([Buffer.from(SMALL[name], 'base64')], name + '.mp4', { type: 'video/mp4' });
async function times(blob) {
  const g = tool().g, mp4 = g.MP4Box.createFile(), b = await blob.arrayBuffer(); b.fileStart = 0; let info; mp4.onReady = (i) => { info = i; }; mp4.appendBuffer(b); mp4.flush();
  const of = (t) => t && mp4.getTrackById(t.id).samples.map((x) => x.cts / x.timescale);
  return { info, v: of(info.videoTracks[0]), a: of(info.audioTracks[0]) };
}
test('a clip trimmed on the phone: the part cut off stays off, and sound stays with its picture', async () => {
  const r = await tool().video(small('cut')); const { v, a } = await times(r.blob);
  // 3 seconds less 0.95: 62 pictures are shown, not the 90 in the file.
  assert.ok(Math.abs(v.length - 62) <= 1, `${v.length} pictures`); assert.ok(Math.abs(a.length - 89) <= 2, `${a.length} sounds`);
  assert.ok(v[0] < 0.034 && a[0] < 0.034); assert.ok(Math.abs(v.at(-1) - a.at(-1)) < 0.05);
});
test('240 pictures a second come down to an even 60', async () => {
  const r = await tool().video(small('fast')); const { v } = await times(r.blob); assert.ok(Math.abs(v.length - 60) <= 1, `${v.length} pictures`);
  v.slice(1).forEach((x, i) => assert.ok(Math.abs(x - v[i] - 1 / 60) < 0.002));
});
test('a clip saved in pieces becomes one ordinary file, every picture and sound as it was', async () => {
  const g = tool().g; vm.runInContext(at('hd-core.js'), g); const file = small('pieces');
  await assert.rejects(g.LukaHD.inspect(file), /fragmented/);
  const whole = await g.LukaInsta.rewrap(file), s = await g.LukaHD.inspect(whole); assert.equal(s.info.problems.length, 0); assert.equal(s.info.notes.includes('cut'), false);
  const t = await times(whole); assert.equal(t.v.length, 90); assert.ok(t.a.length >= 129); g.LukaHD.build(whole, s);
});
test('a clip without sound is taken: it gets a silent one as long as it is, its picture untouched', async () => {
  const g = tool().g; vm.runInContext(at('hd-core.js'), g); const file = small('fast');
  const made = await g.LukaHD.hush(file), s = await g.LukaHD.inspect(made); assert.equal(s.info.problems.length, 0); assert.equal(s.info.audio.rate, 44100);
  const t = await times(made); assert.equal(t.v.length, 240); assert.ok(Math.abs(t.a.length * 1024 / 44100 - 1) < 0.03);
  const pic = async (f) => { const r = await g.LukaHD.ranges(f, 'vide'); return Buffer.concat(await Promise.all(r.list.map(async ([x, y]) => Buffer.from(await f.slice(x, y).arrayBuffer())))); };
  assert.deepEqual(await pic(made), await pic(file)); const out = g.LukaHD.build(made, s); assert.deepEqual(await pic(out), await pic(file));
});
