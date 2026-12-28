// Makes a voice note clear, on the phone itself: DeepFilterNet3 (MIT / Apache-2.0, github.com/Rikorose/DeepFilterNet) takes the
// noise and the music round the voice away, then the voice is brought to one even, comfortable level. Runs as a worker.
let wasm; let state = 0;
const text = new TextDecoder(); let bytes = null; let floats = null;
const u8 = () => (bytes && bytes.byteLength ? bytes : (bytes = new Uint8Array(wasm.memory.buffer)));
const f32 = () => (floats && floats.byteLength ? floats : (floats = new Float32Array(wasm.memory.buffer)));
const imports = { './df_bg.js': {
  __wbg___wbindgen_throw_6b64449b9b9ed33c: (p, n) => { throw new Error(text.decode(u8().subarray(p >>> 0, (p >>> 0) + n))); },
  __wbg_getRandomValues_cc7f052a444bb2ce: (p, n) => { crypto.getRandomValues(u8().subarray(p >>> 0, (p >>> 0) + n)); },
  __wbg_new_from_slice_b6858b485924da4e: (p, n) => new Float32Array(f32().subarray((p >>> 0) / 4, (p >>> 0) / 4 + n)),
  __wbindgen_init_externref_table: () => { const t = wasm.__wbindgen_externrefs; const o = t.grow(4); t.set(0, undefined); t.set(o, undefined); t.set(o + 1, null); t.set(o + 2, true); t.set(o + 3, false); },
} };
// While someone speaks, what's round them goes down this much (dB): all of it gone would leave holes between the words.
const LESS = 30; const HOP = 480; const LATE = 1440;
let model;
async function load(code, m) {
  wasm = (await WebAssembly.instantiate(code, imports)).instance.exports; bytes = floats = null; wasm.__wbindgen_start(); model = new Uint8Array(m);
}
const step = (frame) => { const p = wasm.__wbindgen_malloc_command_export(HOP * 4, 4) >>> 0; f32().set(frame, p / 4); return wasm.df_process_frame(state, p, HOP); };
// Made once; between two notes it hears a moment of silence, so nothing of the last one is left in it.
const begin = () => {
  if (state) { const quiet = new Float32Array(HOP); for (let i = 0; i < 60; i++) step(quiet); return; }
  const p = wasm.__wbindgen_malloc_command_export(model.length, 1) >>> 0; u8().set(model, p); state = wasm.df_create(p, model.length, LESS) >>> 0; model = null;
};
/** 48 kHz, one channel, in and out. */
function denoise(pcm) {
  begin();
  const out = new Float32Array(pcm.length); const frame = new Float32Array(HOP); const all = Math.ceil((pcm.length + LATE) / HOP);
  for (let i = 0; i < all; i++) {
    frame.fill(0); if (i * HOP < pcm.length) frame.set(pcm.subarray(i * HOP, Math.min(pcm.length, (i + 1) * HOP)));
    const got = step(frame); const at = i * HOP - LATE;
    // (It says each piece a little late: put back where it was.)
    for (let j = 0; j < HOP; j++) { const k = at + j; if (k >= 0 && k < out.length) out[k] = got[j]; }
  }
  return out;
}
/** Rumble under the voice goes; then it's as loud as other voices, slowly followed, never clipping. */
function level(pcm) {
  const w = 2 * Math.PI * 85 / 48000; const cs = Math.cos(w); const al = Math.sin(w) / 1.414; const a0 = 1 + al; const b0 = (1 + cs) / 2 / a0, b1 = -(1 + cs) / a0, a1 = -2 * cs / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const N = 960; const loud = [];
  for (let i = 0; i < pcm.length; i++) { const x = pcm[i]; const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; pcm[i] = y; }
  for (let i = 0; i < pcm.length; i += N) { let s = 0; const e = Math.min(pcm.length, i + N); for (let j = i; j < e; j++) s += pcm[j] * pcm[j]; loud.push(Math.sqrt(s / (e - i))); }
  const top = [...loud].sort((a, b) => b - a)[Math.floor(loud.length * 0.05)] || 0; const said = loud.filter((v) => v > top * 0.18); if (!said.length || top < 1e-4) return pcm;
  const mean = Math.sqrt(said.reduce((s, v) => s + v * v, 0) / said.length); const whole = Math.min(12, 0.13 / mean);
  let gain = whole; let near = mean;
  for (let k = 0; k < loud.length; k++) {
    if (loud[k] > top * 0.18) near += (loud[k] - near) * 0.03;
    const want = whole * Math.max(0.7, Math.min(1.6, mean / near)); const from = gain; gain += (want - gain) * 0.1; const e = Math.min(pcm.length, (k + 1) * N);
    for (let j = k * N; j < e; j++) { const v = pcm[j] * (from + (gain - from) * ((j - k * N) / N)); const a = Math.abs(v); pcm[j] = a < 0.7 ? v : Math.sign(v) * (0.7 + 0.26 * Math.tanh((a - 0.7) / 0.26)); }
  }
  return pcm;
}
if (typeof self !== 'undefined' && self.postMessage && typeof document === 'undefined') {
  self.onmessage = async (e) => {
    const { id, pcm, code, model: m } = e.data;
    try { if (code) { await load(code, m); self.postMessage({ id }); return; } const out = level(denoise(pcm)); self.postMessage({ id, pcm: out }, [out.buffer]); } catch (p) { self.postMessage({ id, problem: String((p && p.message) || p) }); }
  };
}
if (typeof module !== 'undefined') module.exports = { load, denoise, level, HOP };
