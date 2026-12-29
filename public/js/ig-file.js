// Puts the fullest version of an Instagram video together on the visitor's own device: its picture and sound come as two files
// and are written side by side as they are. An iPhone's album doesn't take VP9, so there the picture is then re-made, by the phone's
// own encoder, as HEVC with the same size and frames. Uses mp4box.js (BSD-3) and mp4-muxer (MIT).
(function (root) {
  'use strict';
  const us = (t, ts) => (t * 1e6) / ts;
  function boxBytes(box) { const s = new root.DataStream(undefined, 0, root.DataStream.BIG_ENDIAN); box.write(s); return new Uint8Array(s.buffer, 8); }
  function find(box, type, d) {
    if (!box || d > 6) return null; if (box.type === type) return box;
    for (const k of ['boxes', 'entries']) for (const c of box[k] || []) { const r = find(c, type, d + 1); if (r) return r; }
    return box.esds ? find(box.esds, type, d + 1) : null;
  }
  function read(buf, want) {
    const f = root.MP4Box.createFile(), samples = []; let info = null, err = null;
    f.onError = (e) => { err = String(e); };
    f.onReady = (i) => { info = i; const t = i[want + 'Tracks'][0]; if (!t) { err = 'no ' + want; return; } f.setExtractionOptions(t.id, null, { nbSamples: 1e7 }); f.start(); };
    f.onSamples = (id, u, list) => { for (const s of list) samples.push({ data: new Uint8Array(s.data), cts: us(s.cts, s.timescale), dts: us(s.dts, s.timescale), dur: us(s.duration, s.timescale), key: s.is_sync }); };
    buf.fileStart = 0; f.appendBuffer(buf); f.flush();
    if (err || !info || !samples.length) throw new Error(err || 'broken');
    const t = info[want + 'Tracks'][0], entry = f.getTrackById(t.id).mdia.minf.stbl.stsd.entries[0], o = { codec: t.codec, samples };
    if (want === 'audio') {
      if (!/^mp4a/.test(t.codec)) throw new Error('sound'); let asc = null; const es = find(entry, 'esds', 0);
      try { asc = es.esd.findDescriptor(4).findDescriptor(5).data; } catch (e) { asc = null; }
      return { ...o, rate: t.audio.sample_rate, channels: t.audio.channel_count, asc: asc ? new Uint8Array(asc) : undefined };
    }
    const cfg = entry.avcC || entry.hvcC || entry.vpcC; if (!cfg) throw new Error('codec');
    o.kind = entry.avcC ? 'avc' : entry.hvcC ? 'hevc' : 'vp9'; o.w = t.video.width; o.h = t.video.height; o.cfg = boxBytes(cfg);
    if (o.kind === 'vp9') { const two = (n) => String(n).padStart(2, '0'), c = o.cfg; o.codec = 'vp09.' + two(c[4]) + '.' + two(c[5]) + '.' + two(c[6] >> 4); o.color = [c[7], c[8], c[9], c[6] & 1]; }
    return o;
  }
  /** Writes one file. Samples are given in decode order with their own times. */
  function write(v, a) {
    const target = new root.Mp4Muxer.ArrayBufferTarget(), m = new root.Mp4Muxer.Muxer({ target, video: { codec: v.kind, width: v.w, height: v.h }, audio: a ? { codec: 'aac', numberOfChannels: a.channels, sampleRate: a.rate } : undefined, fastStart: 'in-memory', firstTimestampBehavior: 'cross-track-offset' });
    const vp9 = v.kind === 'vp9', v0 = v.samples[0].dts, a0 = a ? a.samples[0].cts : 0;
    v.samples.forEach((s, i) => m.addVideoChunkRaw(s.data, s.key ? 'key' : 'delta', Math.max(0, s.cts - v0), s.dur, i ? undefined : { decoderConfig: { codec: v.codec, codedWidth: v.w, codedHeight: v.h, ...(vp9 ? { colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } } : { description: v.cfg }) } }, s.cts - s.dts));
    if (a) a.samples.forEach((s, i) => m.addAudioChunkRaw(s.data, 'key', s.cts - a0, s.dur, i ? undefined : { decoderConfig: { codec: 'mp4a.40.2', numberOfChannels: a.channels, sampleRate: a.rate, description: a.asc } }));
    m.finalize(); const out = new Uint8Array(target.buffer);
    // The colours exactly as the original file states them (HDR included): the writer only knows the usual ones.
    if (vp9) for (let i = 0, end = Math.min(out.length, 4096), left = 2; i < end && left; i++) {
      const at = (w) => out[i] === w.charCodeAt(0) && out[i + 1] === w.charCodeAt(1) && out[i + 2] === w.charCodeAt(2) && out[i + 3] === w.charCodeAt(3);
      if (at('vpcC')) { out.set(v.cfg.subarray(0, 12), i + 4); left--; } else if (at('nclx')) { out.set([0, v.color[0], 0, v.color[1], 0, v.color[2], v.color[3] << 7], i + 4); left--; }
    }
    return new Blob([out], { type: 'video/mp4' });
  }
  const seconds = (v) => v.samples.reduce((t, s) => t + s.dur, 0) / 1e6;
  /** What this phone can write at this size and speed: HEVC first, then H.264. */
  async function encoderFor(v, fps, wanted) {
    if (typeof root.VideoEncoder !== 'function' || typeof root.VideoDecoder !== 'function') return null;
    const read = { codec: v.codec, codedWidth: v.w, codedHeight: v.h };
    if (!(await root.VideoDecoder.isConfigSupported(read).catch(() => ({}))).supported) return null;
    const px = v.w * v.h, size = v.samples ? v.samples.reduce((t, x) => t + x.data.length, 0) * 8 / seconds(v) : 0, room = (kind) => Math.round(Math.min(30e6, Math.max(px * fps * (fps > 31 ? 0.04 : 0.06), size * (kind === 'hevc' ? 3 : 4)))), hdr = v.color && (v.color[1] === 16 || v.color[1] === 18), fast = fps > 31;
    const list = wanted || (hdr ? [['hevc', 'hvc1.2.4.L153.B0']] : [['hevc', 'hvc1.1.6.L' + (fast ? 153 : 150) + '.B0'], ['avc', fast ? 'avc1.64002a' : 'avc1.640028']]);
    for (const [kind, codec] of list) {
      const cfg = { codec, width: v.w, height: v.h, bitrate: room(kind), framerate: Math.round(fps), latencyMode: 'quality', ...(kind === 'hevc' ? { hevc: { format: 'hevc' } } : kind === 'avc' ? { avc: { format: 'avc' } } : {}) };
      if ((await root.VideoEncoder.isConfigSupported(cfg).catch(() => ({}))).supported) return { kind, cfg, read };
    }
    return null;
  }
  async function remake(v, how, fps, onStep) {
    const out = []; let failed = null, meta = null, moved = Date.now();
    const enc = new root.VideoEncoder({ error: (e) => { failed = e; }, output: (c, m) => { const d = new Uint8Array(c.byteLength); c.copyTo(d); if (m && m.decoderConfig && !meta) meta = m.decoderConfig; out.push({ data: d, cts: c.timestamp, key: c.type === 'key' }); moved = Date.now(); if (onStep && out.length % 15 === 0) onStep(Math.min(99, Math.round(out.length / v.samples.length * 100))); } });
    let n = 0; const gap = Math.round(fps * 2);
    const dec = new root.VideoDecoder({ error: (e) => { failed = e; }, output: (f) => { try { if (!failed) enc.encode(f, { keyFrame: n++ % gap === 0 }); } catch (e) { failed = e; } finally { f.close(); } } });
    const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const alive = (p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setInterval(() => { if (failed) no(failed); else if (Date.now() - moved > 20000) no(new Error('stuck')); }, 500); })]).finally(() => clearInterval(t)); };
    try {
      enc.configure(how.cfg); dec.configure(how.read);
      for (const s of v.samples) {
        while (!failed && (enc.encodeQueueSize > 6 || dec.decodeQueueSize > 6)) { if (Date.now() - moved > 20000) throw new Error('stuck'); await pause(4); }
        if (failed) throw failed; dec.decode(new root.EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: Math.round(s.cts), duration: Math.round(s.dur), data: s.data }));
      }
      await alive(dec.flush()); await alive(enc.flush()); if (failed) throw failed;
    } finally { for (const x of [dec, enc]) try { if (x.state !== 'closed') x.close(); } catch (e) {} }
    // Not one frame fewer than the original.
    if (out.length !== v.samples.length || !(how.kind === 'vp9' || (meta && meta.description))) throw new Error('frames');
    const order = out.map((x) => x.cts).sort((a, b) => a - b), late = Math.max(...out.map((x, i) => order[i] - x.cts), 0);
    out.forEach((x, i) => { x.dts = order[i] - late; x.dur = i + 1 < order.length ? order[i + 1] - order[i] : 1e6 / fps; });
    const d = meta && meta.description; return { kind: how.kind, codec: how.cfg.codec, w: v.w, h: v.h, samples: out, late, cfg: how.kind === 'vp9' ? v.cfg : new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d), color: v.color };
  }
  /** One file from its two halves. `album`: it has to be one an iPhone's album keeps; null when this phone can't make it. */
  async function make(video, audio, album, onStep, wanted) {
    let v = read(video, 'video'); const a = audio ? read(audio, 'audio') : null, fps = v.samples.length / seconds(v);
    if (album && v.kind === 'vp9') { const how = await encoderFor(v, fps, wanted); if (!how) return null; v = await remake(v, how, fps, onStep); }
    return { blob: write(v, a), w: v.w, h: v.h, fps, kind: v.kind };
  }
  /** Asked before anything is fetched: could this device keep a clip like this? */
  const able = (h) => encoderFor({ codec: h.hdr ? 'vp09.02.41.10' : 'vp09.00.41.08', w: h.w, h: h.h, color: h.hdr ? [9, 18, 9, 0] : [1, 1, 1, 0] }, h.fps || 30).then(Boolean, () => false);
  root.LukaIg = { make, able };
})(typeof self !== 'undefined' ? self : this);
