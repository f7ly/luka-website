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
  function fitBig(w, h) {
    const portrait = h >= w;
    const maxW = portrait ? 2160 : 3840, maxH = portrait ? 3840 : 2160;
    const k = Math.min(1, maxW / w, maxH / h);
    return { w: Math.round(w * k / 2) * 2, h: Math.round(h * k / 2) * 2 };
  }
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
  // What an edit list says of a track: when it begins, and which part of it is shown (seconds). Trimmed clips keep
  // the cut part in the file, and picture and sound can hold back different amounts.
  function shownOf(mp4, id, movieScale, scale) {
    const e = ((((mp4.getTrackById(id) || {}).edts || {}).elst || {}).entries || []).slice(); let wait = 0;
    while (e.length && e[0].media_time < 0) wait += e.shift().segment_duration / movieScale;
    return e.length === 1 ? { shift: wait - e[0].media_time / scale, from: wait, to: e[0].segment_duration > 0 ? wait + e[0].segment_duration / movieScale : Infinity } : { shift: wait, from: -Infinity, to: Infinity };
  }
  // Turn from the track's matrix (iPhone portrait videos are stored sideways with a turn).
  function turnOf(track) {
    const m = track.matrix;
    if (!m || m.length < 4) return 0;
    const a = m[0] / 65536, b = m[1] / 65536;
    const deg = Math.round(Math.atan2(b, a) * 180 / Math.PI);
    return ((deg % 360) + 360) % 360;
  }

  // The ways a phone may name its HEVC / H.264 type; browsers are picky about the spelling.
  function decodeConfigs(setup, cw, ch) {
    const list = [], seen = new Set();
    const add = (codec, withDesc = true) => {
      const key = codec + withDesc;
      if (seen.has(key)) return; seen.add(key);
      const d = { codec, codedWidth: cw, codedHeight: ch };
      if (withDesc && setup.description) d.description = setup.description;
      list.push(d);
    };
    const c = setup.codec;
    add(c);
    if (/^(hvc1|hev1|dvh1|dvhe)/.test(c)) {
      const parts = c.split('.'); parts[0] = 'hvc1';
      const level = parts[3] || 'L153';
      add(parts.map((x, i) => (i >= 4 ? x.toUpperCase() : x)).join('.'));
      add(parts.slice(0, 4).join('.') + '.B0');
      add('hvc1.1.6.' + level + '.B0');
      add('hvc1.2.4.' + level + '.B0');
      add('hev1.' + parts.slice(1, 4).join('.') + '.B0');
    }
    if (/^avc3/.test(c)) add(c.replace(/^avc3/, 'avc1'));
    return list;
  }

  // Can this browser's own player show the file? (Safari plays iPhone HEVC this way.)
  function canPlay(file, codec) {
    if (typeof document === 'undefined') return false;
    const v = document.createElement('video');
    if (!('requestVideoFrameCallback' in v)) return false;
    return !!(v.canPlayType(file.type || 'video/mp4') || v.canPlayType('video/mp4; codecs="' + codec + '"') || v.canPlayType('video/mp4; codecs="hvc1"'));
  }

  // Play the clip silently in a hidden player and take every picture it shows, in order.
  function playThrough(file, seconds, fps, onPicture, onProgress, backlog, gone) {
    return new Promise((resolve, reject) => {
      const v = document.createElement('video');
      const url = URL.createObjectURL(file);
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
      v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
      document.body.appendChild(v);
      let last = -1, finished = false, stall = 0, slow = false;
      const end = (err) => {
        if (finished) return; finished = true;
        clearInterval(watch);
        try { v.pause(); } catch (e) {}
        v.removeAttribute('src'); try { v.load(); } catch (e) {}
        v.remove(); URL.revokeObjectURL(url);
        err ? reject(err) : resolve();
      };
      const onFrame = (now, meta) => {
        if (finished) return;
        if (gone()) return end(new Problem('cancelled'));
        if (meta.mediaTime > last) {
          // A gap bigger than one picture means the phone skipped some: go back a bit and play slower.
          if (!slow && last >= 0 && meta.mediaTime - last > 1.6 / fps) {
            slow = true; v.playbackRate = 0.5;
            v.currentTime = last; v.requestVideoFrameCallback(onFrame); return;
          }
          last = meta.mediaTime;
          onPicture(v, Math.round(meta.mediaTime * 1e6));
          onProgress(Math.min(1, meta.mediaTime / (seconds || v.duration || 1)));
          // If the encoder falls behind, slow the player a little so no picture is skipped.
          v.playbackRate = slow || backlog() > 8 ? 0.5 : 1;
        }
        v.requestVideoFrameCallback(onFrame);
      };
      // Safety net: a player that stops moving for a long time means something went wrong.
      let lastSeen = -1;
      const watch = setInterval(() => {
        if (v.ended) return end();
        if (last === lastSeen && !v.paused) { if (++stall > 20) end(new Problem('cant-decode')); }
        else { stall = 0; lastSeen = last; }
        if (v.paused && !v.ended && !finished) v.play().catch(() => {});
      }, 1000);
      v.onended = () => end();
      v.onerror = () => end(new Problem('cant-decode'));
      v.src = url;
      v.requestVideoFrameCallback(onFrame);
      v.play().catch(() => end(new Problem('cant-decode')));
    });
  }

  async function video(file, onProgress, opts) {
    opts = opts || {};
    if (!supported()) throw new Problem('old-browser');
    // The person picked another clip (or left): stop working on this one at once.
    const gone = () => !!(opts.alive && !opts.alive());
    if (!root.MP4Box || !root.Mp4Muxer) throw new Problem('broken');

    // Read the file in pieces and decode as it comes, so a long 4K clip never sits whole in memory.
    const mp4 = root.MP4Box.createFile();
    const vq = [], aq = [];
    let info = null, parseErr = null, keepVideo = true, gotSound = 0;
    mp4.onError = () => { parseErr = new Problem('broken'); };
    mp4.onReady = (i) => { info = i; };
    mp4.onSamples = (id, user, samples) => {
      const list = user === 'v' ? vq : aq;
      if (user === 'v' && !keepVideo) { mp4.releaseUsedSamples(id, samples[samples.length - 1].number + 1); return; }
      if (user === 'a') gotSound += samples.length;
      for (const x of samples) list.push({ data: x.data, cts: x.cts, dts: x.dts, dur: x.duration, ts: x.timescale, key: x.is_sync });
      mp4.releaseUsedSamples(id, samples[samples.length - 1].number + 1);
    };
    const CH = 4 * 1024 * 1024;
    let pos = 0, rounds = 0, reading = false;
    const limit = Math.ceil(file.size / CH) * 3 + 20;
    const more = () => pos < file.size && rounds < limit;
    const pump = async () => {
      if (gone()) throw new Problem('cancelled');
      rounds++;
      let buf;
      try { buf = await file.slice(pos, Math.min(file.size, pos + CH)).arrayBuffer(); }
      catch (e) { throw new Problem('unreadable'); }
      buf.fileStart = pos;
      const next = mp4.appendBuffer(buf);
      // Looking for the list: it says where to jump. Reading the clip: straight through to the end.
      pos = !reading && typeof next === 'number' && next !== pos ? next : pos + buf.byteLength;
      if (parseErr) throw parseErr;
    };

    while (!info && more()) await pump();
    if (!info) { mp4.flush(); if (!info) throw new Problem('not-video'); }
    const vt = info.videoTracks && info.videoTracks[0];
    // Newer iPhones keep a second, spatial sound beside the usual one: the usual (AAC) is the one taken.
    const sounds = info.audioTracks || [], at = sounds.find((t) => /^mp4a/.test(t.codec)) || sounds[0];
    if (!vt) throw new Problem('no-video');

    const setup = codecSetup(mp4, vt);
    const turn = turnOf(vt);
    const cw = vt.video ? vt.video.width : vt.track_width, ch = vt.video ? vt.video.height : vt.track_height;
    const sideways = turn === 90 || turn === 270;
    const srcW = sideways ? ch : cw, srcH = sideways ? cw : ch;
    // TikTok: keep the full size (up to 4K); Instagram: fit 1080.
    const size = opts.tiktok ? fitBig(srcW, srcH) : fit(srcW, srcH);
    const total = vt.nb_samples || 1;
    const seconds = (vt.samples_duration || vt.duration) / vt.timescale || 1;
    const srcFps = Math.round(total / seconds);
    const fps = Math.min(60, Math.max(1, srcFps));

    const vs = shownOf(mp4, vt.id, info.timescale, vt.timescale), as = at ? shownOf(mp4, at.id, info.timescale, at.timescale) : null;
    // HDR / 10-bit (iPhone's default camera setting) and Dolby Vision clips.
    const entryType = setup.entry && setup.entry.type;
    const hdr = /^(dvh1|dvhe)/.test(setup.codec) || /^(dvh1|dvhe)/.test(entryType || '') || /^(hvc1|hev1)\.2\./.test(setup.codec)
      || !!(setup.entry && (setup.entry.dvvC || setup.entry.dvcC));
    let dcfg = null;
    for (const c of (opts.player ? [] : decodeConfigs(setup, cw, ch))) {
      const r = await root.VideoDecoder.isConfigSupported(c).catch(() => ({ supported: false }));
      if (r.supported) { dcfg = c; break; }
    }
    // No decoder for this type here (often iPhone HEVC): let the browser's own player decode it.
    const viaPlayer = !dcfg;
    if (viaPlayer && !canPlay(file, setup.codec)) throw new Problem('cant-decode');
    keepVideo = !viaPlayer;

    const big = size.w * size.h > 1920 * 1088;
    const bitrate = opts.tiktok
      ? Math.round(Math.min(big ? 80e6 : 30e6, Math.max(12e6, size.w * size.h * fps * 0.2)))
      : Math.round(Math.min(20e6, Math.max(9e6, size.w * size.h * fps * 0.11)));
    const level = big ? (fps > 30 ? '34' : '33') : (fps > 30 ? '2A' : '28'); // High profile, 5.2 / 5.1 / 4.2 / 4.0
    const ecfg = { codec: 'avc1.6400' + level, width: size.w, height: size.h, bitrate, framerate: fps, latencyMode: 'quality', avc: { format: 'avc' } };
    let esup = await root.VideoEncoder.isConfigSupported(ecfg).catch(() => ({ supported: false }));
    if (!esup.supported && big) {
      // Phone can't encode 4K H.264: come down to 1080 rather than fail.
      const s2 = fit(srcW, srcH); size.w = s2.w; size.h = s2.h;
      Object.assign(ecfg, { width: size.w, height: size.h, codec: 'avc1.6400' + (fps > 30 ? '2A' : '28'), bitrate: Math.min(ecfg.bitrate, 30e6) });
      esup = await root.VideoEncoder.isConfigSupported(ecfg).catch(() => ({ supported: false }));
    }
    if (!esup.supported) { ecfg.codec = 'avc1.4D0028'; esup = await root.VideoEncoder.isConfigSupported(ecfg).catch(() => ({ supported: false })); }
    if (!esup.supported) throw new Problem('cant-encode');

    const aset = at ? audioSetup(mp4, at) : null;
    if (at && !aset) throw new Problem('audio-codec');

    mp4.setExtractionOptions(vt.id, 'v', { nbSamples: 30 });
    if (aset) mp4.setExtractionOptions(at.id, 'a', { nbSamples: 100 });
    // The list can be at the end of the file (cameras put it there): the clip itself is read from its beginning.
    // Only what's really in the file counts as expected, so one cut short still goes through.
    const inFile = (id) => mp4.getTrackById(id).samples.filter((x) => x.offset + x.size <= file.size);
    const wanted = inFile(vt.id), heard = aset ? inFile(at.id).length : 0;
    // Cut short: its last, unfinished handful (they come 30 pictures or 100 sounds at a time) doesn't come out.
    const cut = wanted.length < total || (aset && heard < at.nb_samples);
    const least = wanted.length - (cut ? 30 : 2), leastSound = heard - (cut ? 100 : 2);
    pos = [...wanted.slice(0, 1), ...(aset ? inFile(at.id).slice(0, 1) : [])].reduce((m, x) => Math.min(m, x.offset), file.size);
    rounds = 0; reading = true;
    mp4.start();

    let target = new root.Mp4Muxer.ArrayBufferTarget();
    const muxer = new root.Mp4Muxer.Muxer({
      target,
      video: { codec: 'avc', width: size.w, height: size.h },
      audio: aset ? { codec: 'aac', numberOfChannels: aset.channels, sampleRate: aset.rate } : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'cross-track-offset'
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
    const keyEvery = Math.round(fps * 2);
    let done = 0, encoded = 0, t0 = null, next = -Infinity;
    // Slow-motion clips (120, 240) come down to an even 60: more than one picture per place only spoils the file.
    const skip = (us) => { if (srcFps <= 61) return false; if (us < next - 2000) return true; next = Math.max(next, us - 16667) + 1e6 / 60; if (next < us) next = us + 1e6 / 60; return false; };

    // Draw one picture upright and fitted, then hand it to the encoder.
    const put = (src, timestamp, duration, rot) => {
      ctx.save();
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size.w, size.h);
      ctx.translate(size.w / 2, size.h / 2);
      const side = rot === 90 || rot === 270;
      if (rot) ctx.rotate(rot * Math.PI / 180);
      const dw = side ? size.h : size.w, dh = side ? size.w : size.h;
      ctx.drawImage(src, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
      const out = new root.VideoFrame(canvas, { timestamp, duration: duration || undefined });
      encoder.encode(out, { keyFrame: encoded % keyEvery === 0 });
      out.close();
      encoded++;
    };

    const decoder = viaPlayer ? null : new root.VideoDecoder({
      output: (frame) => {
        const us = frame.timestamp;
        try { if (us > -8000 && us >= vs.from * 1e6 - 8000 && us < vs.to * 1e6 - 1000 && !skip(us)) put(frame, Math.max(0, us), srcFps > 61 ? 16667 : frame.duration, turn); } catch (e) { failed = e; }
        frame.close();
        done++;
        if (onProgress) onProgress(Math.min(0.97, 0.02 + 0.95 * (done / total)));
      },
      error: (e) => { failed = e; }
    });
    if (decoder) decoder.configure(dcfg);

    const wait = () => new Promise((r) => setTimeout(r, 0));
    const feed = async () => {
      while (vq.length && !failed) {
        while (decoder.decodeQueueSize > 6 || encoder.encodeQueueSize > 6) { await wait(); if (gone()) failed = new Problem('cancelled'); if (failed) return; }
        const x = vq.shift();
        if (t0 === null) t0 = x.cts;
        decoder.decode(new root.EncodedVideoChunk({ type: x.key ? 'key' : 'delta', timestamp: Math.round((x.cts / x.ts + vs.shift) * 1e6), duration: Math.round(x.dur * 1e6 / x.ts), data: x.data }));
      }
    };

    try {
      if (viaPlayer) {
        // Pull the sound out first (the picture bytes are dropped as they pass), then play the clip.
        while (more()) await pump();
        mp4.flush();
        await playThrough(file, seconds, srcFps || fps, (src, ts) => { if (failed || skip(ts)) return; try { put(src, ts, Math.round(1e6 / fps), 0); } catch (e) { failed = e; } }, (k) => { if (onProgress) onProgress(Math.min(0.97, 0.02 + 0.95 * k)); }, () => encoder.encodeQueueSize, gone);
        if (!failed && !encoded) failed = new Problem('cant-decode');
      } else {
        await feed();
        while (more() && !failed) { await pump(); await feed(); }
        mp4.flush();
        await feed();
        if (!failed && t0 === null) failed = new Problem('broken');
        if (!failed) await decoder.flush().catch((e) => { failed = e; });
        // Never hand over part of a clip as if it were all of it.
        if (!failed && done < least) failed = new Problem('cant-encode');
      }
      if (!failed && gotSound < leastSound) failed = new Problem('cant-encode');
      if (!failed) await encoder.flush().catch((e) => { failed = e; });
    } catch (e) { failed = failed || e; }
    finally {
      // Always give the phone's decoder and encoder back, even after a failure,
      // so the next clip starts with nothing left over from this one.
      try { if (decoder && decoder.state !== 'closed') decoder.close(); } catch (e) {}
      try { if (encoder.state !== 'closed') encoder.close(); } catch (e) {}
      vq.length = 0;
      try { mp4.stop(); } catch (e) {}
      canvas.width = canvas.height = 1;
    }
    if (failed) { aq.length = 0; if (root.__lukaDebug) console.log("LUKA", failed && (failed.message || failed), failed && failed.stack); throw failed instanceof Problem ? failed : new Problem("cant-encode"); }

    // The sound goes in exactly as it was.
    if (aset && aq.length) {
      let first = true;
      for (const x of aq) {
        const long = x.dur / x.ts, when = x.cts / x.ts + as.shift;
        if (when < Math.max(0, as.from) - long / 2 || when >= as.to) continue; // held back or cut off: not part of what plays
        const meta = first ? { decoderConfig: { codec: 'mp4a.40.2', numberOfChannels: aset.channels, sampleRate: aset.rate, description: aset.asc } } : undefined; first = false;
        muxer.addAudioChunkRaw(x.data, 'key', Math.max(0, Math.round(when * 1e6)), Math.round(long * 1e6), meta);
      }
    }
    aq.length = 0;
    muxer.finalize();
    if (onProgress) onProgress(1);
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    target = null;
    return { blob, before: { w: srcW, h: srcH, fps: srcFps, seconds, codec: setup.codec, hdr }, after: { w: size.w, h: size.h, fps, bitrate } };
  }

  // A clip saved in pieces (some recorders and downloads do that): written again as one ordinary file, picture and sound
  // untouched. Null when it isn't one of the usual kinds; then it has to be made again.
  async function rewrap(file) {
    if (!root.MP4Box || !root.Mp4Muxer) throw new Problem('broken');
    if (file.size > 700e6) return null;
    const mp4 = root.MP4Box.createFile(), got = { v: [], a: [] }; let info = null, bad = false;
    mp4.onError = () => { bad = true; };
    mp4.onReady = (i) => { info = i; const v = i.videoTracks[0], a = i.audioTracks.find((t) => /^mp4a/.test(t.codec)); if (!v) return; mp4.setExtractionOptions(v.id, 'v', { nbSamples: 1e7 }); if (a) mp4.setExtractionOptions(a.id, 'a', { nbSamples: 1e7 }); mp4.start(); };
    mp4.onSamples = (id, k, list) => { for (const x of list) got[k].push(x); };
    let buf; try { buf = await file.arrayBuffer(); } catch (e) { throw new Problem('unreadable'); }
    buf.fileStart = 0; mp4.appendBuffer(buf); mp4.flush();
    const v = info && info.videoTracks[0]; if (bad || !v || !got.v.length) return null;
    const entry = mp4.getTrackById(v.id).mdia.minf.stbl.stsd.entries[0], box = entry.avcC || entry.hvcC, kind = entry.avcC ? 'avc' : entry.hvcC ? 'hevc' : '', a = info.audioTracks.find((t) => /^mp4a/.test(t.codec)), aset = a && got.a.length ? audioSetup(mp4, a) : null;
    if (!kind || entry.dvcC || entry.dvvC || (info.audioTracks.length && !aset)) return null;
    const w = v.video ? v.video.width : v.track_width, h = v.video ? v.video.height : v.track_height, target = new root.Mp4Muxer.ArrayBufferTarget();
    const m = new root.Mp4Muxer.Muxer({ target, video: { codec: kind, width: w, height: h, rotation: turnOf(v) }, audio: aset ? { codec: 'aac', numberOfChannels: aset.channels, sampleRate: aset.rate } : undefined, fastStart: 'in-memory', firstTimestampBehavior: 'cross-track-offset' });
    const vs = shownOf(mp4, v.id, info.timescale, v.timescale), as = aset ? shownOf(mp4, a.id, info.timescale, a.timescale) : null, us = (x, y) => (x * 1e6) / y;
    // Times that would fall before the beginning move both tracks alike, so they stay together.
    const late = Math.max(0, ...got.v.slice(0, 1).map((x) => -(us(x.dts, x.timescale) + vs.shift * 1e6)), ...(aset ? got.a.slice(0, 1).map((x) => -(us(x.dts, x.timescale) + as.shift * 1e6)) : []));
    got.v.forEach((x, i) => m.addVideoChunkRaw(new Uint8Array(x.data), x.is_sync ? 'key' : 'delta', us(x.cts, x.timescale) + vs.shift * 1e6 + late, us(x.duration, x.timescale), i ? undefined : { decoderConfig: { codec: v.codec, codedWidth: w, codedHeight: h, description: boxBytes(box) } }, us(x.cts - x.dts, x.timescale)));
    if (aset) got.a.forEach((x, i) => m.addAudioChunkRaw(new Uint8Array(x.data), 'key', us(x.cts, x.timescale) + as.shift * 1e6 + late, us(x.duration, x.timescale), i ? undefined : { decoderConfig: { codec: 'mp4a.40.2', numberOfChannels: aset.channels, sampleRate: aset.rate, description: aset.asc } }));
    m.finalize(); return new Blob([target.buffer], { type: 'video/mp4' });
  }

  root.LukaInsta = { supported, video, photo, rewrap, Problem };
})(typeof window !== 'undefined' ? window : globalThis);
