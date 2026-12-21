// Instagram's DASH versions of a public post (separate video and audio files), joined into one MP4
// without re-encoding: mp4box reads each track, mp4-muxer writes them side by side. Used by /ig only
// when Instagram's answer to a logged-out post request lists them; otherwise /ig keeps its usual file.
import { MP4Box } from './media-merge.js';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

const DataStream = MP4Box.DataStream;
const CDN = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i;
const MAX_FILE = 60 * 1024 * 1024;

const unxml = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function attrs(s) {
  const o = {};
  for (const m of String(s).matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*"([^"]*)"/g)) o[m[1]] = unxml(m[2]);
  return o;
}
const num = (v) => (v == null || v === '' ? null : (/^\d+\/\d+$/.test(v) ? (() => { const [a, b] = v.split('/').map(Number); return b ? a / b : null; })() : (Number.isFinite(+v) ? +v : null)));

// Every MPD string anywhere in Instagram's answer (it may be nested or JSON-escaped).
export function findMpds(raw) {
  const found = [];
  let j = null;
  try { j = JSON.parse(String(raw).replace(/^for \(;;\);/, '')); } catch {}
  const walk = (v, d = 0) => {
    if (d > 40 || v == null) return;
    if (typeof v === 'string') { if (v.includes('<MPD')) found.push(v); return; }
    if (typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], d + 1);
  };
  if (j) walk(j);
  if (!found.length) { const m = String(raw).match(/<MPD[\s\S]*?<\/MPD>/); if (m) found.push(m[0]); }
  return { json: j, mpds: found };
}

export function parseMpd(xml) {
  const reps = [];
  const dur = (xml.match(/mediaPresentationDuration="PT([\d.]+)S"/) || [])[1];
  for (const set of xml.matchAll(/<AdaptationSet\b([^>]*)>([\s\S]*?)<\/AdaptationSet>/g)) {
    const sa = attrs(set[1]);
    for (const r of set[2].matchAll(/<Representation\b([^>]*)>([\s\S]*?)<\/Representation>/g)) {
      const a = attrs(r[1]);
      const mime = a.mimeType || sa.mimeType || '';
      const kind = /video/.test(mime) || sa.contentType === 'video' || a.width ? 'video' : /audio/.test(mime) || sa.contentType === 'audio' || a.audioSamplingRate ? 'audio' : 'other';
      const base = unxml(((r[2].match(/<BaseURL[^>]*>([\s\S]*?)<\/BaseURL>/) || [])[1] || '').trim());
      let host = '';
      try { host = new URL(base).hostname; } catch {}
      reps.push({
        id: a.id || null, kind, mime, codecs: a.codecs || sa.codecs || null,
        width: num(a.width), height: num(a.height), fps: num(a.frameRate || sa.frameRate),
        bandwidth: num(a.bandwidth), label: a.FBQualityLabel || null, quality: a.FBQualityClass || null,
        rate: num(a.audioSamplingRate), bytes: num(a.FBContentLength),
        url: base, cdnOk: !!host && CDN.test(host) && base.startsWith('https://')
      });
    }
  }
  return { seconds: dur ? +dur : null, reps };
}

const score = (r) => [(r.width || 0) * (r.height || 0), r.fps || 0, r.bandwidth || 0];
export function best(list) {
  return list.slice().sort((x, y) => { const a = score(x), b = score(y); for (let i = 0; i < a.length; i++) if (b[i] !== a[i]) return b[i] - a[i]; return 0; })[0] || null;
}
const pub = (r) => r && { kind: r.kind, codecs: r.codecs, width: r.width, height: r.height, fps: r.fps, kbps: r.bandwidth ? Math.round(r.bandwidth / 1000) : null, label: r.label, bytes: r.bytes, rate: r.rate };

// --- reading one DASH file (fragmented MP4, one track) ---
function boxBytes(box) { const s = new DataStream(undefined, 0, DataStream.BIG_ENDIAN); box.write(s); return new Uint8Array(s.buffer, 8); }
function findBox(box, type, d = 0) {
  if (!box || d > 6) return null;
  if (box.type === type) return box;
  for (const k of ['boxes', 'entries']) for (const c of box[k] || []) { const r = findBox(c, type, d + 1); if (r) return r; }
  if (box.esds) { const r = findBox(box.esds, type, d + 1); if (r) return r; }
  return null;
}
function readTrack(buf, want) {
  const f = MP4Box.createFile();
  let info = null, err = null;
  const samples = [];
  f.onError = (e) => { err = String(e); };
  f.onReady = (i) => {
    info = i;
    const t = want === 'video' ? i.videoTracks[0] : i.audioTracks[0];
    if (!t) { err = 'no ' + want + ' track'; return; }
    f.setExtractionOptions(t.id, null, { nbSamples: 1e7 });
    f.start();
  };
  f.onSamples = (id, u, list) => { for (const s of list) samples.push({ data: new Uint8Array(s.data), cts: s.cts, dts: s.dts, dur: s.duration, ts: s.timescale, key: s.is_sync }); };
  buf.fileStart = 0;
  f.appendBuffer(buf);
  f.flush();
  if (err) throw new Error(err);
  if (!info) throw new Error('not an mp4');
  const t = want === 'video' ? info.videoTracks[0] : info.audioTracks[0];
  const entry = f.getTrackById(t.id).mdia.minf.stbl.stsd.entries[0];
  const total = samples.reduce((s, x) => s + x.dur, 0);
  const ts = samples[0] ? samples[0].ts : t.timescale;
  const seconds = ts ? total / ts : 0;
  const o = { codec: t.codec, samples, seconds, count: samples.length };
  if (want === 'video') {
    const cfg = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
    o.kind = entry.avcC ? 'avc' : entry.hvcC ? 'hevc' : entry.vpcC ? 'vp9' : entry.av1C ? 'av1' : '';
    o.w = t.video ? t.video.width : t.track_width;
    o.h = t.video ? t.video.height : t.track_height;
    o.description = cfg && (entry.avcC || entry.hvcC) ? boxBytes(cfg) : undefined;
    o.fps = seconds ? samples.length / seconds : 0;
  } else {
    const esds = findBox(entry, 'esds');
    let asc = null;
    try { asc = esds && esds.esd ? esds.esd.findDescriptor(4).findDescriptor(5).data : null; } catch {}
    o.rate = t.audio ? t.audio.sample_rate : 0;
    o.channels = t.audio ? t.audio.channel_count : 0;
    o.asc = asc ? new Uint8Array(asc) : undefined;
  }
  return o;
}

export function muxAV(vbuf, abuf) {
  const v = readTrack(vbuf, 'video');
  const a = abuf ? readTrack(abuf, 'audio') : null;
  if (!v.kind) throw new Error('video codec not supported: ' + v.codec);
  if (a && !/^mp4a/.test(a.codec)) throw new Error('audio codec not supported: ' + a.codec);
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: v.kind, width: v.w, height: v.h, frameRate: v.fps ? Math.round(v.fps) : undefined },
    audio: a ? { codec: 'aac', numberOfChannels: a.channels, sampleRate: a.rate } : undefined,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'cross-track-offset'
  });
  const us = (t, ts) => (t * 1e6) / ts;
  const v0 = v.samples[0] ? us(v.samples[0].dts, v.samples[0].ts) : 0;
  v.samples.forEach((s, i) => {
    const pts = us(s.cts, s.ts) - v0, dts = us(s.dts, s.ts) - v0;
    const meta = i === 0 ? { decoderConfig: { codec: v.codec, codedWidth: v.w, codedHeight: v.h, description: v.description } } : undefined;
    muxer.addVideoChunkRaw(s.data, s.key ? 'key' : 'delta', Math.max(0, pts), us(s.dur, s.ts), meta, pts - dts);
  });
  if (a) {
    const a0 = a.samples[0] ? us(a.samples[0].cts, a.samples[0].ts) : 0;
    a.samples.forEach((s, i) => {
      const meta = i === 0 ? { decoderConfig: { codec: 'mp4a.40.2', numberOfChannels: a.channels, sampleRate: a.rate, description: a.asc } } : undefined;
      muxer.addAudioChunkRaw(s.data, 'key', us(s.cts, s.ts) - a0, us(s.dur, s.ts), meta);
    });
  }
  muxer.finalize();
  const res = {
    buffer: target.buffer,
    video: { codec: v.codec, width: v.w, height: v.h, fps: +v.fps.toFixed(3), frames: v.count, seconds: +v.seconds.toFixed(3), bytesIn: vbuf.byteLength },
    audio: a ? { codec: a.codec, rate: a.rate, channels: a.channels, frames: a.count, seconds: +a.seconds.toFixed(3), bytesIn: abuf.byteLength } : null
  };
  v.samples = null; if (a) a.samples = null;
  // Re-read the finished file to report what it really holds.
  const outV = readTrack(target.buffer.slice(0), 'video');
  const outA = a ? readTrack(target.buffer.slice(0), 'audio') : null;
  res.output = { bytes: target.buffer.byteLength, width: outV.w, height: outV.h, fps: +outV.fps.toFixed(3), frames: outV.count, videoSeconds: +outV.seconds.toFixed(3), audio: outA ? { rate: outA.rate, channels: outA.channels, frames: outA.count, seconds: +outA.seconds.toFixed(3) } : null };
  return res;
}

export async function grab(u) {
  const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', referer: 'https://www.instagram.com/' } });
  if (!r.ok) throw new Error('cdn ' + r.status);
  const len = +(r.headers.get('content-length') || 0);
  if (len > MAX_FILE) throw new Error('too big');
  const b = await r.arrayBuffer();
  if (b.byteLength > MAX_FILE) throw new Error('too big');
  return b;
}

