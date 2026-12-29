// Joins story parts into one MP4 without re-encoding: the original video and sound samples are
// copied as they are, one part after the other. Parts must share the same video and sound format;
// if they don't, it stops and says so instead of producing a damaged or re-compressed file.
// Uses mp4box.js (BSD-3) to read and mp4-muxer (MIT) to write.
(function (root) {
  'use strict';

  class Problem extends Error { constructor(code, detail) { super(code); this.code = code; this.detail = detail || ''; } }

  function boxBytes(box) {
    const DS = root.DataStream;
    const s = new DS(undefined, 0, DS.BIG_ENDIAN);
    box.write(s);
    return new Uint8Array(s.buffer, 8); // without the box header
  }
  const same = (a, b) => {
    if (!a && !b) return true;
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  };
  function findBox(box, type, depth = 0) {
    if (!box || depth > 6) return null;
    if (box.type === type) return box;
    for (const k of ['boxes', 'entries']) for (const c of box[k] || []) { const r = findBox(c, type, depth + 1); if (r) return r; }
    for (const k of ['esds', 'wave']) if (box[k]) { const r = findBox(box[k], type, depth + 1); if (r) return r; }
    return null;
  }

  // Read one part fully (parts of a story are small) and pull out its samples.
  function readPart(buf) {
    return new Promise((resolve, reject) => {
      const mp4 = root.MP4Box.createFile();
      const out = { v: [], a: [] };
      let info = null;
      mp4.onError = () => reject(new Problem('broken'));
      mp4.onReady = (i) => {
        info = i;
        const vt = i.videoTracks[0], at = i.audioTracks[0];
        if (!vt) return reject(new Problem('no-video'));
        mp4.setExtractionOptions(vt.id, 'v', { nbSamples: 100000 });
        if (at) mp4.setExtractionOptions(at.id, 'a', { nbSamples: 100000 });
        mp4.start();
      };
      mp4.onSamples = (id, user, samples) => { for (const s of samples) out[user].push({ data: new Uint8Array(s.data), cts: s.cts, dts: s.dts, dur: s.duration, ts: s.timescale, key: s.is_sync }); };
      buf.fileStart = 0;
      mp4.appendBuffer(buf);
      mp4.flush();
      if (!info) return reject(new Problem('broken'));
      const vt = info.videoTracks[0], at = info.audioTracks[0];
      const vtrak = mp4.getTrackById(vt.id);
      const ventry = vtrak.mdia.minf.stbl.stsd.entries[0];
      const cfg = ventry.avcC || ventry.hvcC;
      const part = {
        video: {
          codec: vt.codec, kind: ventry.avcC ? 'avc' : ventry.hvcC ? 'hevc' : '',
          w: vt.video ? vt.video.width : vt.track_width, h: vt.video ? vt.video.height : vt.track_height,
          description: cfg ? boxBytes(cfg) : null, matrix: Array.from(vt.matrix || []).join(','),
          fps: vt.nb_samples && vt.duration ? vt.nb_samples / (vt.duration / vt.timescale) : 0,
          samples: out.v, ...shown(mp4, vt.id, info.timescale, vt.timescale)
        },
        audio: null
      };
      if (at) {
        const atrak = mp4.getTrackById(at.id);
        const aentry = atrak.mdia.minf.stbl.stsd.entries[0];
        const esds = findBox(aentry, 'esds');
        let asc = null;
        try { asc = esds && esds.esd ? esds.esd.findDescriptor(4).findDescriptor(5).data : null; } catch (e) { asc = null; }
        part.audio = { codec: at.codec, rate: at.audio ? at.audio.sample_rate : 0, channels: at.audio ? at.audio.channel_count : 0, asc: asc ? new Uint8Array(asc) : null, samples: out.a, ...shown(mp4, at.id, info.timescale, at.timescale) };
      }
      resolve(part);
    });
  }

  // Parts must match exactly to be joined without re-encoding.
  function check(parts) {
    const a = parts[0];
    for (let i = 1; i < parts.length; i++) {
      const b = parts[i];
      if (b.video.kind !== a.video.kind || b.video.codec !== a.video.codec) throw new Problem('mismatch', 'video type, part ' + (i + 1));
      if (b.video.w !== a.video.w || b.video.h !== a.video.h) throw new Problem('mismatch', 'size, part ' + (i + 1));
      if (!same(b.video.description, a.video.description)) throw new Problem('mismatch', 'video settings, part ' + (i + 1));
      if (!!b.audio !== !!a.audio) throw new Problem('mismatch', 'sound present in some parts only');
      if (a.audio && (b.audio.rate !== a.audio.rate || b.audio.channels !== a.audio.channels || !same(b.audio.asc, a.audio.asc))) throw new Problem('mismatch', 'sound settings, part ' + (i + 1));
    }
    if (!a.video.kind) throw new Problem('codec');
    if (a.audio && !/^mp4a/.test(a.audio.codec)) throw new Problem('audio-codec');
  }

  /** What an edit list hides at the start of a track, and how long it shows (seconds). */
  function shown(mp4, id, movieScale, scale) {
    const e = mp4.getTrackById(id)?.edts?.elst?.entries; if (!e || e.length !== 1 || !(e[0].media_time >= 0)) return { hidden: 0, seconds: 0 };
    return { hidden: e[0].media_time / scale, seconds: e[0].segment_duration / movieScale };
  }
  /** Full copies of one long video overlap: each part starts with the last frames of the one before, hidden by its edit list.
   *  Those are the very same bytes, so they're left out and the parts run on. Where only some do, a joined video would be wrong: refused. */
  function runOn(parts) {
    const again = parts.map((p, i) => {
      const vs = p.video.samples, scale = vs[0] ? vs[0].ts : 1, n = p.video.hidden > 0.1 ? vs.filter((s) => s.cts < p.video.hidden * scale - 0.5).length : 0, before = i ? parts[i - 1].video.samples : [];
      p.video.skip = n;
      return n > 0 && n < vs.length && n <= before.length && vs.slice(0, n).every((s, k) => same(s.data, before[before.length - n + k].data));
    });
    if (!again.some(Boolean)) return false;
    parts.forEach((p, i) => { if (!p.video.seconds || (p.video.skip && !again[i]) || p.video.samples.some((s) => s.cts !== s.dts)) throw new Problem('mismatch', 'overlap, part ' + (i + 1)); });
    return true;
  }
  /** The parts of one long video on one timeline, each picture and sound where it was. */
  function placeAll(parts, addVideo, addAudio) {
    const us = (t, ts) => (t * 1e6) / ts; let base = 0, soundEnd = 0; const lengths = [];
    parts.forEach((p, pi) => {
      p.video.samples.forEach((s, i) => { if (i >= p.video.skip) addVideo(p, s, pi === 0 && i === 0, Math.max(0, base + us(s.cts, s.ts) - p.video.hidden * 1e6)); });
      // Sound comes in its own little pieces: one that starts well before the last one ended is the same moment again.
      if (p.audio) p.audio.samples.forEach((s, i) => { const at = base + us(s.cts, s.ts) - p.audio.hidden * 1e6, long = us(s.dur, s.ts); if (pi && at < soundEnd - long / 2) return; const put = Math.max(0, !pi ? us(s.cts, s.ts) : at - soundEnd > long ? at : soundEnd); addAudio(p, s, pi === 0 && i === 0, put, long); soundEnd = put + long; });
      lengths.push(p.video.seconds); base += p.video.seconds * 1e6;
    });
    return { seconds: base / 1e6, lengths };
  }

  async function merge(buffers, onProgress) {
    if (!root.MP4Box || !root.Mp4Muxer) throw new Problem('broken');
    const parts = [];
    for (let i = 0; i < buffers.length; i++) { parts.push(await readPart(buffers[i])); if (onProgress) onProgress(0.4 + 0.3 * (i + 1) / buffers.length); }
    check(parts); const over = runOn(parts);
    const v0 = parts[0].video, a0 = parts[0].audio;
    let target = new root.Mp4Muxer.ArrayBufferTarget();
    const rot = (() => { const m = v0.matrix.split(',').map(Number); if (m.length < 5) return 0; const deg = Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI); return [0, 90, 180, 270].includes((deg + 360) % 360) ? (deg + 360) % 360 : 0; })();
    const muxer = new root.Mp4Muxer.Muxer({
      target,
      video: { codec: v0.kind, width: v0.w, height: v0.h, rotation: rot, frameRate: v0.fps ? Math.round(v0.fps) : undefined },
      audio: a0 ? { codec: 'aac', numberOfChannels: a0.channels, sampleRate: a0.rate } : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'cross-track-offset'
    });
    const us = (t, ts) => (t * 1e6) / ts;
    let base = 0, total = 0;
    const lengths = [];
    const vMeta = (p) => ({ decoderConfig: { codec: p.video.codec, codedWidth: p.video.w, codedHeight: p.video.h, description: p.video.description } }), aMeta = (p) => ({ decoderConfig: { codec: 'mp4a.40.2', numberOfChannels: p.audio.channels, sampleRate: p.audio.rate, description: p.audio.asc || undefined } });
    if (over) { const got = placeAll(parts, (q, x, first, at) => muxer.addVideoChunkRaw(x.data, x.key ? 'key' : 'delta', at, (x.dur * 1e6) / x.ts, first ? vMeta(q) : undefined, 0), (q, x, first, at, long) => muxer.addAudioChunkRaw(x.data, 'key', at, long, first ? aMeta(q) : undefined)); total = got.seconds * 1e6; lengths.push(...got.lengths); }
    else parts.forEach((p, pi) => {
      const vs = p.video.samples, as = p.audio ? p.audio.samples : [];
      // Both tracks of a part share its own timeline; it starts at the earliest decode time.
      const v0dts = vs.length ? us(vs[0].dts, vs[0].ts) : 0;
      const a0cts = as.length ? us(as[0].cts, as[0].ts) : v0dts;
      const start = Math.min(v0dts, a0cts);
      let vEnd = 0, aEnd = 0;
      vs.forEach((s, i) => {
        const pts = us(s.cts, s.ts) - start + base, dts = us(s.dts, s.ts) - start + base;
        const meta = pi === 0 && i === 0 ? { decoderConfig: { codec: p.video.codec, codedWidth: p.video.w, codedHeight: p.video.h, description: p.video.description } } : undefined;
        muxer.addVideoChunkRaw(s.data, s.key ? 'key' : 'delta', Math.max(0, pts), us(s.dur, s.ts), meta, pts - dts);
        vEnd = Math.max(vEnd, us(s.dts + s.dur, s.ts) - start);
      });
      as.forEach((s, i) => {
        const meta = pi === 0 && i === 0 ? { decoderConfig: { codec: 'mp4a.40.2', numberOfChannels: p.audio.channels, sampleRate: p.audio.rate, description: p.audio.asc || undefined } } : undefined;
        muxer.addAudioChunkRaw(s.data, 'key', us(s.cts, s.ts) - start + base, us(s.dur, s.ts), meta);
        aEnd = Math.max(aEnd, us(s.cts + s.dur, s.ts) - start);
      });
      const len = Math.max(vEnd, aEnd);
      lengths.push(len / 1e6);
      base += len; total += len;
      p.video.samples = null; if (p.audio) p.audio.samples = null;
    });
    muxer.finalize();
    if (onProgress) onProgress(1);
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    target = null;
    return { blob, parts: parts.length, seconds: total / 1e6, lengths, w: v0.w, h: v0.h, codec: v0.kind === 'hevc' ? 'HEVC' : 'H.264', fps: v0.fps };
  }

  root.LukaMerge = { merge, Problem };
})(typeof self !== 'undefined' ? self : this);
