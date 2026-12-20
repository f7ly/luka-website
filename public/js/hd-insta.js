/* LuKa HD for Instagram: Instagram re-compresses everything, so we hand it the file it handles best.
   Video: decoded and encoded again on the device (WebCodecs) at up to 1080×1920, H.264, high bitrate;
   the sound is copied as it is. Photo: up to 1080 wide, high-quality JPEG, hidden data dropped.
   Nothing leaves the device. Needs /js/vendor/mp4box.min.js and /js/vendor/mp4-muxer.js. */
(function (root) {
  'use strict';

  class Problem extends Error {}
  const MAX_W = 1080, MAX_H = 1920;

  function supported() {
    return typeof root.VideoEncoder === 'function' && typeof root.VideoDecoder === 'function' && typeof root.EncodedVideoChunk === 'function' && typeof root.OffscreenCanvas === 'function';
  }

  // Fit inside 1080×1920 (or 1920×1080 when wide) without cropping, never larger than the source.
  function fit(w, h) {
    const portrait = h >= w;
    const boxW = portrait ? MAX_W : MAX_H, boxH = portrait ? MAX_H : MAX_W;
    const s = Math.min(1, boxW / w, boxH / h);
    const even = (n) => Math.max(2, Math.round(n / 2) * 2);
    return { w: even(w * s), h: even(h * s) };
  }

  // ---- photo ---------------------------------------------------------------------------------
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Problem('image-read')); };
      img.src = url;
    });
  }
  async function photo(file) {
    const { img, url } = await loadImage(file);
    try {
      const sw = img.naturalWidth, sh = img.naturalHeight;
      if (!sw || !sh) throw new Problem('image-read');
      const portrait = sh >= sw;
      // Stories are shown 1080 wide; keep the picture whole.
      const s = Math.min(1, MAX_W / sw, (portrait ? MAX_H : MAX_W) / sh);
      const w = Math.round(sw * s), h = Math.round(sh * s);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d', { alpha: false });
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
      if (!blob) throw new Problem('image-read');
      return { blob, before: { w: sw, h: sh }, after: { w, h } };
    } finally { URL.revokeObjectURL(url); }
  }

  // ---- video ---------------------------------------------------------------------------------
  function readAll(file, onProgress) {
    // Read the whole file with mp4box and keep every sample of the first video and audio tracks.
    return new Promise((resolve, reject) => {
      const mp4 = root.MP4Box.createFile();
      const out = { info: null, video: null, audio: null, vs: [], as: [] };
      mp4.onError = () => reject(new Problem('broken'));
      mp4.onReady = (info) => {
        out.info = info;
        out.video = info.videoTracks && info.videoTracks[0];
        out.audio = info.audioTracks && info.audioTracks[0];
        if (!out.video) return reject(new Problem('no-video'));
        mp4.setExtractionOptions(out.video.id, 'v', { nbSamples: 400 });
        if (out.audio) mp4.setExtractionOptions(out.audio.id, 'a', { nbSamples: 400 });
        mp4.start();
      };
      mp4.onSamples = (id, user, samples) => {
        const list = user === 'v' ? out.vs : out.as;
        for (const s of samples) list.push({ data: new Uint8Array(s.data), cts: s.cts, dts: s.dts, dur: s.duration, ts: s.timescale, key: s.is_sync });
        mp4.releaseUsedSamples(id, samples[samples.length - 1].number + 1);
      };
      (async () => {
        try {
          const CH = 4 * 1024 * 1024;
          // mp4box says where it wants to read next. When the index sits at the end of the file
          // (most phone videos), it asks to go back to the start of the picture data once it has read it.
          let pos = 0, seen = 0, rounds = 0;
          const limit = Math.ceil(file.size / CH) * 3 + 20;
          while (pos < file.size && rounds++ < limit) {
            const buf = await file.slice(pos, Math.min(file.size, pos + CH)).arrayBuffer();
            buf.fileStart = pos;
            const next = mp4.appendBuffer(buf);
            pos = typeof next === 'number' && next !== pos ? next : pos + buf.byteLength;
            seen = Math.max(seen, Math.min(pos, file.size));
            if (onProgress) onProgress(0.15 * (seen / file.size));
          }
          mp4.flush();
          if (!out.info) return reject(new Problem('not-video'));
          out.mp4 = mp4;
          resolve(out);
        } catch (e) { reject(e instanceof Problem ? e : new Problem('broken')); }
      })();
    });
  }

  function boxBytes(box) {
    const ds = new root.DataStream(undefined, 0, root.DataStream.BIG_ENDIAN);
    box.write(ds);
    return new Uint8Array(ds.buffer, 8); // without the box's own 8-byte header
  }
  function codecSetup(mp4, track) {
    const trak = mp4.getTrackById(track.id);
    const entry = trak.mdia.minf.stbl.stsd.entries[0];
    const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
    return { codec: track.codec.startsWith('vp08') ? 'vp8' : track.codec, description: box ? boxBytes(box) : undefined, entry };
  }
  function audioSetup(mp4, track) {
    const entry = mp4.getTrackById(track.id).mdia.minf.stbl.stsd.entries[0];
    if (!entry || entry.type !== 'mp4a') return null;
    const channels = entry.channel_count || track.audio.channel_count;
    const rate = entry.samplerate || track.audio.sample_rate;
    // The AAC setup bytes: in MP4 files they sit in esds; QuickTime files tuck esds inside a 'wave' box.
    const findEsds = (b) => { if (!b) return null; if (b.esds) return b.esds; for (const k of (b.boxes || [])) { const f = k.type === 'esds' ? k : findEsds(k); if (f) return f; } return null; };
    let asc = null;
    try { asc = findEsds(entry).esd.descs[0].descs[0].data; } catch { asc = null; }
    if (!asc || !asc.length) {
      // Build it: AAC-LC, the sample rate's index, the channel count.
      const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
      const fi = Math.max(0, rates.indexOf(rate));
      asc = new Uint8Array([(2 << 3) | (fi >> 1), ((fi & 1) << 7) | ((channels & 15) << 3)]);
    }
    return { channels, rate, asc: new Uint8Array(asc) };
  }
  // Turn from the track's matrix (iPhone portrait videos are stored sideways with a turn).
  function turnOf(track) {
    const m = track.matrix;
    if (!m || m.length < 4) return 0;
    const a = m[0] / 65536, b = m[1] / 65536;
    const deg = Math.round(Math.atan2(b, a) * 180 / Math.PI);
    return ((deg % 360) + 360) % 360;
  }

  async function video(file, onProgress) {
    if (!supported()) throw new Problem('old-browser');
    if (!root.MP4Box || !root.Mp4Muxer) throw new Problem('broken');
    const all = await readAll(file, onProgress);
    const vt = all.video;
    if (!all.vs.length) throw new Problem('broken');
    const setup = codecSetup(all.mp4, vt);
    const turn = turnOf(vt);
    const cw = vt.video ? vt.video.width : vt.track_width, ch = vt.video ? vt.video.height : vt.track_height;
    const sideways = turn === 90 || turn === 270;
    const srcW = sideways ? ch : cw, srcH = sideways ? cw : ch;
    const size = fit(srcW, srcH);
    const seconds = vt.duration / vt.timescale || (all.vs.length ? (all.vs[all.vs.length - 1].cts / vt.timescale) : 0);
    const fps = Math.min(60, Math.max(1, Math.round(all.vs.length / (seconds || 1))));

    const dcfg = { codec: setup.codec, codedWidth: cw, codedHeight: ch };
    if (setup.description) dcfg.description = setup.description;
    const dsup = await root.VideoDecoder.isConfigSupported(dcfg).catch(() => ({ supported: false }));
    if (!dsup.supported) throw new Problem('cant-decode');

    const bitrate = Math.round(Math.min(20e6, Math.max(9e6, size.w * size.h * fps * 0.11)));
    const level = fps > 30 ? '2A' : '28'; // High profile, level 4.2 / 4.0
    const ecfg = { codec: 'avc1.6400' + level, width: size.w, height: size.h, bitrate, framerate: fps, latencyMode: 'quality', avc: { format: 'avc' } };
    let esup = await root.VideoEncoder.isConfigSupported(ecfg).catch(() => ({ supported: false }));
    if (!esup.supported) { ecfg.codec = 'avc1.4D0028'; esup = await root.VideoEncoder.isConfigSupported(ecfg).catch(() => ({ supported: false })); }
    if (!esup.supported) throw new Problem('cant-encode');

    const aset = all.audio ? audioSetup(all.mp4, all.audio) : null;
    if (all.audio && !aset) throw new Problem('audio-codec');

    const target = new root.Mp4Muxer.ArrayBufferTarget();
    const muxer = new root.Mp4Muxer.Muxer({
      target,
      video: { codec: 'avc', width: size.w, height: size.h, frameRate: fps },
      audio: aset ? { codec: 'aac', numberOfChannels: aset.channels, sampleRate: aset.rate } : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset'
    });

    let failed = null;
    const encoder = new root.VideoEncoder({
      output: (chunk, meta) => { try { muxer.addVideoChunk(chunk, meta); } catch (e) { failed = e; } },
      error: (e) => { failed = e; }
    });
    encoder.configure(ecfg);

    const canvas = new root.OffscreenCanvas(size.w, size.h);
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    const t0 = all.vs.reduce((m, s) => Math.min(m, s.cts), Infinity);
    const keyEvery = Math.round(fps * 2);
    let done = 0, encoded = 0;
    const total = all.vs.length;

    const decoder = new root.VideoDecoder({
      output: (frame) => {
        try {
          ctx.save();
          ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size.w, size.h);
          ctx.translate(size.w / 2, size.h / 2);
          ctx.rotate(turn * Math.PI / 180);
          const dw = sideways ? size.h : size.w, dh = sideways ? size.w : size.h;
          ctx.drawImage(frame, -dw / 2, -dh / 2, dw, dh);
          ctx.restore();
          const out = new root.VideoFrame(canvas, { timestamp: frame.timestamp, duration: frame.duration || undefined });
          encoder.encode(out, { keyFrame: encoded % keyEvery === 0 });
          out.close();
          encoded++;
        } catch (e) { failed = e; }
        frame.close();
        done++;
        if (onProgress) onProgress(0.15 + 0.8 * (done / total));
      },
      error: (e) => { failed = e; }
    });
    decoder.configure(dcfg);

    const wait = () => new Promise((r) => setTimeout(r, 0));
    // Feed in decode order; keep the queues short so memory stays low on phones.
    const order = all.vs.slice().sort((a, b) => a.dts - b.dts);
    try {
      for (const s of order) {
        if (failed) break;
        while (decoder.decodeQueueSize > 6 || encoder.encodeQueueSize > 6) { await wait(); if (failed) break; }
        decoder.decode(new root.EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: Math.round((s.cts - t0) * 1e6 / s.ts), duration: Math.round(s.dur * 1e6 / s.ts), data: s.data }));
        s.data = null; // handed to the decoder; let the memory go
      }
      if (!failed) await decoder.flush().catch((e) => { failed = e; });
      if (!failed) await encoder.flush().catch((e) => { failed = e; });
    } catch (e) { failed = failed || e; }
    finally {
      // Always give the phone's decoder and encoder back, even after a failure,
      // so the next clip starts with nothing left over from this one.
      try { if (decoder.state !== 'closed') decoder.close(); } catch (e) {}
      try { if (encoder.state !== 'closed') encoder.close(); } catch (e) {}
      order.length = 0; all.vs.length = 0; all.mp4 = null;
      canvas.width = canvas.height = 1;
    }
    if (failed) { all.as.length = 0; throw new Problem('cant-encode'); }

    // The sound goes in exactly as it was.
    if (aset) {
      const a0 = all.as.reduce((m, s) => Math.min(m, s.cts), Infinity);
      all.as.forEach((s, i) => {
        const meta = i === 0 ? { decoderConfig: { codec: 'mp4a.40.2', numberOfChannels: aset.channels, sampleRate: aset.rate, description: aset.asc } } : undefined;
        muxer.addAudioChunkRaw(s.data, 'key', Math.round((s.cts - a0) * 1e6 / s.ts), Math.round(s.dur * 1e6 / s.ts), meta);
      });
    }
    all.as.length = 0;
    muxer.finalize();
    if (onProgress) onProgress(1);
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    target.buffer = null;
    return { blob, before: { w: srcW, h: srcH, fps: Math.round(total / (seconds || 1)), seconds, codec: setup.codec }, after: { w: size.w, h: size.h, fps, bitrate } };
  }

  root.LukaInsta = { supported, video, photo, Problem };
})(typeof window !== 'undefined' ? window : globalThis);
