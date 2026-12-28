import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const at = (p) => new URL('../' + p, import.meta.url); const read = (p) => readFileSync(at(p), 'utf8');
const loud = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return 10 * Math.log10(s / (b - a) + 1e-12); };

test('what is round a voice goes, on the phone, and the voice keeps its place', async () => {
  const mod = { exports: {} }; vm.runInThisContext('(function(module){' + read('public/assets/voice/clean.js') + '\n})')(mod); const { load, denoise, level } = mod.exports;
  await load(readFileSync(at('public/assets/voice/df3.wasm')), readFileSync(at('public/assets/voice/df3-model.bin')));
  // A room's hiss for three seconds.
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5; const n = 48000 * 3; const room = Float32Array.from({ length: n }, () => rnd() * 0.12);
  const out = denoise(room); assert.equal(out.length, n); assert.ok(loud(room, 48000) - loud(out, 48000) > 15, 'only ' + (loud(room, 48000) - loud(out, 48000)));
  // The next one starts clean, silence stays silence, and nothing breaks on a very short one.
  const none = level(denoise(new Float32Array(48000))); assert.ok(loud(none) < -60); assert.equal(level(denoise(new Float32Array(100))).length, 100);
  // A quiet voice and a loud one come out alike, and never past the top.
  const said = (k) => Float32Array.from({ length: n }, (_, i) => (Math.sin(i / 9000) > 0 ? k * Math.sin((2 * Math.PI * 220 * i) / 48000) : 0)); const [low, high] = [level(said(0.03)), level(said(0.6))];
  assert.ok(Math.abs(loud(low) - loud(high)) < 3); assert.ok(high.every((v) => Math.abs(v) <= 0.97) && low.every(Number.isFinite));
});
test('both places clear it before it goes, and send what was recorded if they cannot', () => {
  assert.match(read('app/src/lib/chatSend.ts'), /uri = await clearVoice\(f\.uri, f\.seconds\)/); assert.match(read('app/src/components/WaveComments.tsx'), /upload\(await clearVoice\(recorder\.uri, seconds\)/);
  assert.match(read('app/src/lib/voiceClean.ts'), /catch \{ return uri; \}/); assert.match(read('app/src/app/_layout.tsx'), /<VoiceRoom \/>/);
});
test('the wave is quiet while someone talks or is heard', () => {
  const c = read('app/src/components/WaveComments.tsx'); assert.match(c, /useHush\(readying \|\| rec !== null \|\| hearing !== null\)/); assert.ok(c.indexOf('setReadying(true)') < c.indexOf('recorder.prepareToRecordAsync()'));
  assert.match(read('app/src/components/WaveFeed.tsx'), /const awake = seen && !hushed;/); assert.equal(read('app/src/app/wave-detail.tsx').split('paused={held || hushed}').length, 3);
  assert.match(read('app/src/components/MessageParts.tsx'), /useHush\(Boolean\(status\.playing\)\)/);
});
