// The page a voice note is made clear in (public/assets/voice): the app hands it a recording, it hands back the same words
// without what was round them. Nothing leaves the phone. Built into public/assets/voice/page.js by
// npx esbuild page.mjs --bundle --minify --format=esm --splitting --outdir=… (mediabunny and @mediabunny/aac-encoder 1.66.8).
import { AudioSample, AudioSampleSource, BufferTarget, canEncodeAudio, Mp4OutputFormat, Output } from 'mediabunny';
const told = (m) => { const s = JSON.stringify(m); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else window.parent.postMessage({ voice: m }, location.origin); };
// Kept on the phone after the first time.
const get = async (name) => {
  const url = new URL(name, location.href).href; const shelf = await caches.open('luka-voice-1').catch(() => null); const had = await shelf?.match(url).catch(() => null);
  if (had) return had.arrayBuffer(); const r = await fetch(url); if (!r.ok) throw new Error(name + ' ' + r.status); const copy = r.clone(); const got = await r.arrayBuffer(); await shelf?.put(url, copy).catch(() => {}); return got;
};
let worker; const waiting = new Map(); let n = 0;
const ask = (what, move = []) => new Promise((ok, no) => { const id = ++n; waiting.set(id, [ok, no]); worker.postMessage({ id, ...what }, move); });
const ready = (async () => {
  const [code, model] = await Promise.all([get('df3.wasm'), get('df3-model.bin')]);
  worker = new Worker(new URL('clean.js', location.href)); worker.onmessage = (e) => { const w = waiting.get(e.data.id); waiting.delete(e.data.id); if (w) (e.data.problem ? w[1](new Error(e.data.problem)) : w[0](e.data)); }; worker.onerror = (e) => { for (const w of waiting.values()) w[1](new Error(e.message || 'worker')); waiting.clear(); };
  await ask({ code, model }, [code, model]);
})();
ready.then(() => told({ ready: true }), (p) => told({ ready: false, problem: String(p?.message || p) }));
const bytesOf = (b64) => { const s = atob(b64); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };
const wordsOf = (u) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
async function clean(id, b64) {
  try {
    await ready; const began = Date.now();
    const heard = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytesOf(b64).buffer);
    const pcm = new Float32Array(heard.length); for (let c = 0; c < heard.numberOfChannels; c++) { const d = heard.getChannelData(c); for (let i = 0; i < d.length; i++) pcm[i] += d[i] / heard.numberOfChannels; }
    const out = (await ask({ pcm }, [pcm.buffer])).pcm;
    const how = { codec: 'aac', bitrate: 96000 };
    if (!(await canEncodeAudio('aac', { numberOfChannels: 1, sampleRate: 48000, bitrate: 96000 }).catch(() => false))) (await import('@mediabunny/aac-encoder')).registerAacEncoder();
    const target = new BufferTarget(); const file = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }); const source = new AudioSampleSource(how); file.addAudioTrack(source); await file.start();
    for (let i = 0; i < out.length; i += 48000) { const s = new AudioSample({ data: out.slice(i, i + 48000), format: 'f32-planar', numberOfChannels: 1, sampleRate: 48000, timestamp: i / 48000 }); await source.add(s); s.close(); }
    await file.finalize(); told({ id, file: wordsOf(new Uint8Array(target.buffer)), seconds: out.length / 48000, took: Date.now() - began });
  } catch (p) { told({ id, problem: String(p?.message || p) }); }
}
window.clean = clean;
if (!window.ReactNativeWebView) window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.clean) clean(e.data.clean, e.data.file); });
