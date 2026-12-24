// LuKa HD: a clip that has to be made again comes out whole, wherever its list of pictures sits in the file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as Mp4Muxer from 'mp4-muxer';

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
  const g = { console: { ...console, log: none }, setTimeout, clearTimeout, Blob, URL, EncodedAudioChunk: Chunk, VideoDecoder: Decoder, VideoEncoder: Encoder, VideoFrame: Frame, EncodedVideoChunk: Chunk,
    OffscreenCanvas: class { getContext() { return { save: none, restore: none, fillRect: none, translate: none, rotate: none, drawImage: none }; } } };
  g.window = g; vm.createContext(g); vm.runInContext(at('vendor/mp4box.min.js'), g); vm.runInContext(at('vendor/mp4-muxer.js'), g); vm.runInContext(at('hd-insta.js'), g);
  return { video: (b) => g.LukaInsta.video(b, none, {}), count: () => pictures };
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
