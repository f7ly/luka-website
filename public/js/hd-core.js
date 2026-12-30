/* LuKa HD: prepares a video file so TikTok keeps it as it is.
   Everything runs on the device. Only the file's index (moov) is read and rewritten;
   the picture and sound data are passed through untouched, by reference (Blob slices). */
(function (root) {
  'use strict';

  const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'udta', 'dinf', 'mvex', 'tref']);
  // Four tiny AAC frames go at the end of the sound, after the part that plays.
  const TAIL_FRAME = hex('a0a000400128006400000350000038');
  const TAIL_FRAMES = 4;
  const enc = new TextEncoder();

  function hex(s) { const a = new Uint8Array(s.length / 2); for (let i = 0; i < a.length; i++) a[i] = parseInt(s.substr(i * 2, 2), 16); return a; }
  const u32 = (u8, o) => ((u8[o] << 24) >>> 0) + (u8[o + 1] << 16) + (u8[o + 2] << 8) + u8[o + 3];
  const u16 = (u8, o) => (u8[o] << 8) | u8[o + 1];
  const u64 = (u8, o) => u32(u8, o) * 4294967296 + u32(u8, o + 4);
  const type4 = (u8, o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
  function put32(u8, o, v) { u8[o] = (v >>> 24) & 255; u8[o + 1] = (v >>> 16) & 255; u8[o + 2] = (v >>> 8) & 255; u8[o + 3] = v & 255; }
  function put64(u8, o, v) { put32(u8, o, Math.floor(v / 4294967296)); put32(u8, o + 4, v >>> 0); }

  class Problem extends Error {}

  // ---- reading the top of the file -------------------------------------------------------
  async function readBytes(blob, start, end) { return new Uint8Array(await blob.slice(start, end).arrayBuffer()); }

  async function topBoxes(blob) {
    const list = [];
    let pos = 0;
    while (pos + 8 <= blob.size) {
      const h = await readBytes(blob, pos, Math.min(pos + 16, blob.size));
      let size = u32(h, 0), hdr = 8;
      const type = type4(h, 4);
      if (size === 1) { size = u64(h, 8); hdr = 16; }
      else if (size === 0) size = blob.size - pos;
      if (size < hdr || pos + size > blob.size) {
        // A download that stopped early: the picture data runs past the end of the file.
        if (type === 'mdat' && pos + hdr <= blob.size) { list.push({ type, start: pos, size: blob.size - pos, hdr, cut: true }); break; }
        throw new Problem('broken');
      }
      list.push({ type, start: pos, size, hdr });
      pos += size;
    }
    return list;
  }

  // ---- box tree ----------------------------------------------------------------------------
  function parse(u8, start, end) {
    const out = [];
    let p = start;
    while (p + 8 <= end) {
      let size = u32(u8, p), hdr = 8;
      const type = type4(u8, p + 4);
      if (size === 1) { size = u64(u8, p + 8); hdr = 16; } else if (size === 0) size = end - p;
      if (size < hdr || p + size > end) break;
      const box = { type };
      if (CONTAINERS.has(type)) box.kids = parse(u8, p + hdr, p + size);
      else if (type === 'meta') {
        // MP4 'meta' carries 4 bytes of version/flags; QuickTime's sometimes doesn't.
        const full = type4(u8, p + hdr + 8) === 'hdlr';
        box.pre = full ? u8.slice(p + hdr, p + hdr + 4) : new Uint8Array(0);
        box.kids = parse(u8, p + hdr + box.pre.length, p + size);
      } else box.data = u8.slice(p + hdr, p + size);
      out.push(box);
      p += size;
    }
    return out;
  }
  function sizeOf(box) {
    if (box.data) return 8 + box.data.length;
    return 8 + (box.pre ? box.pre.length : 0) + box.kids.reduce((n, k) => n + sizeOf(k), 0);
  }
  function write(box, u8, o) {
    const size = sizeOf(box);
    if (size > 4294967295) throw new Problem('too-big');
    put32(u8, o, size); u8.set(enc.encode(box.type), o + 4);
    let p = o + 8;
    if (box.data) { u8.set(box.data, p); return o + size; }
    if (box.pre) { u8.set(box.pre, p); p += box.pre.length; }
    for (const k of box.kids) p = write(k, u8, p);
    return o + size;
  }
  function serialize(box) { const u8 = new Uint8Array(sizeOf(box)); write(box, u8, 0); return u8; }
  const kid = (box, type) => box && box.kids ? box.kids.find((k) => k.type === type) : undefined;
  const path = (box, ...types) => types.reduce((b, t) => kid(b, t), box);
  const leaf = (type, data) => ({ type, data });

  // ---- tables ------------------------------------------------------------------------------
  function readTable(box, entryWords) {
    const d = box.data, n = u32(d, 4), rows = [];
    for (let i = 0; i < n; i++) { const r = []; for (let w = 0; w < entryWords; w++) r.push(u32(d, 8 + (i * entryWords + w) * 4)); rows.push(r); }
    return rows;
  }
  function tableBox(type, head, rows) {
    const words = rows.length ? rows[0].length : 0;
    const d = new Uint8Array(8 + rows.length * words * 4);
    d.set(head.slice(0, 4), 0); put32(d, 4, rows.length);
    rows.forEach((r, i) => r.forEach((v, w) => put32(d, 8 + (i * words + w) * 4, v)));
    return leaf(type, d);
  }
  function chunkOffsets(stbl) {
    const co = kid(stbl, 'stco') || kid(stbl, 'co64');
    if (!co) throw new Problem('broken');
    const d = co.data, n = u32(d, 4), wide = co.type === 'co64', list = [];
    for (let i = 0; i < n; i++) list.push(wide ? u64(d, 8 + i * 8) : u32(d, 8 + i * 4));
    return { box: co, list };
  }
  function setChunkOffsets(stbl, list, wide) {
    const old = kid(stbl, 'stco') || kid(stbl, 'co64');
    const d = new Uint8Array(8 + list.length * (wide ? 8 : 4));
    put32(d, 4, list.length);
    list.forEach((v, i) => (wide ? put64(d, 8 + i * 8, v) : put32(d, 8 + i * 4, v)));
    const idx = stbl.kids.indexOf(old);
    stbl.kids[idx] = leaf(wide ? 'co64' : 'stco', d);
  }
  function sampleSizes(stbl) {
    const box = kid(stbl, 'stsz');
    if (!box) throw new Problem('broken');
    const d = box.data, fixed = u32(d, 4), n = u32(d, 8);
    const list = [];
    for (let i = 0; i < n; i++) list.push(fixed || u32(d, 12 + i * 4));
    return list;
  }
  function setSampleSizes(stbl, list) {
    const d = new Uint8Array(12 + list.length * 4);
    put32(d, 8, list.length);
    list.forEach((v, i) => put32(d, 12 + i * 4, v));
    stbl.kids[stbl.kids.indexOf(kid(stbl, 'stsz'))] = leaf('stsz', d);
  }

  // ---- reading what the file holds ---------------------------------------------------------
  function mdhdInfo(mdhd) {
    const d = mdhd.data, v = d[0];
    return v === 1 ? { timescale: u32(d, 20), duration: u64(d, 24), v } : { timescale: u32(d, 12), duration: u32(d, 16), v };
  }
  function setMdhdDuration(mdhd, value) {
    const d = mdhd.data;
    if (d[0] === 1) put64(d, 24, value); else put32(d, 16, Math.min(value, 4294967295));
  }
  function tkhdDuration(tkhd) { const d = tkhd.data; return d[0] === 1 ? u64(d, 28) : u32(d, 20); }
  function handler(trak) { const h = path(trak, 'mdia', 'hdlr'); return h ? type4(h.data, 8) : ''; }
  function entry(trak) {
    const stsd = path(trak, 'mdia', 'minf', 'stbl', 'stsd');
    if (!stsd || stsd.data.length < 16) return null;
    const d = stsd.data; // version/flags(4) count(4) then the first entry
    return { type: type4(d, 12), d, o: 8 };
  }

  // HDR: Dolby Vision boxes, a PQ/HLG colour tag, or 10-bit HEVC (how iPhone records HDR).
  function isHdr(ve) {
    if (!ve) return false;
    if (['dvh1', 'dvhe', 'dvav', 'dva1'].includes(ve.type)) return true;
    const d = ve.d, end = ve.o + u32(d, ve.o);
    let p = ve.o + 86;
    while (p + 8 <= end && p + 8 <= d.length) {
      const size = u32(d, p), t = type4(d, p + 4);
      if (size < 8) break;
      if (t === 'dvvC' || t === 'dvcC' || t === 'dvwC') return true;
      if (t === 'colr' && ['nclx', 'nclc'].includes(type4(d, p + 8))) { const tr = u16(d, p + 14); if (tr === 16 || tr === 18) return true; }
      if (t === 'hvcC' && (d[p + 9] & 0x1f) === 2) return true;
      p += size;
    }
    return false;
  }

  function describe(moov, fileSize) {
    const mvhd = kid(moov, 'mvhd');
    const movieScale = mvhd ? (mvhd.data[0] === 1 ? u32(mvhd.data, 20) : u32(mvhd.data, 12)) : 1000;
    const traks = moov.kids.filter((k) => k.type === 'trak');
    const video = traks.find((t) => handler(t) === 'vide');
    const audio = traks.filter((t) => handler(t) === 'soun');
    const info = { fileSize, video: null, audio: null, problems: [], notes: [] };
    if (!video) { info.problems.push('no-video'); return info; }
    const ve = entry(video);
    const vmd = mdhdInfo(path(video, 'mdia', 'mdhd'));
    const vstbl = path(video, 'mdia', 'minf', 'stbl');
    const stts = readTable(kid(vstbl, 'stts'), 2);
    const frames = stts.reduce((n, r) => n + r[0], 0);
    const seconds = vmd.duration / vmd.timescale || 0;
    const bytes = sampleSizes(vstbl).reduce((n, s) => n + s, 0);
    const tk = kid(video, 'tkhd').data;
    const tw = Math.round(u32(tk, tk.length - 8) / 65536), th = Math.round(u32(tk, tk.length - 4) / 65536);
    const deltas = new Set(stts.filter((r) => r[0] > 1).map((r) => r[1]));
    info.video = {
      codec: ve ? ve.type : '?',
      width: tw || (ve ? u16(ve.d, ve.o + 32) : 0),
      height: th || (ve ? u16(ve.d, ve.o + 34) : 0),
      fps: seconds ? frames / seconds : 0,
      steadyFps: deltas.size <= 1,
      seconds,
      bitrate: seconds ? (bytes * 8) / seconds : 0,
      hdr: isHdr(ve)
    };
    if (info.video.hdr) info.notes.push('hdr');
    if (info.video.hdr && ['dvh1', 'dvhe'].includes(info.video.codec)) { /* passed through; Profile 5 is converted by the page */ }
    else if (!['avc1', 'avc3', 'hvc1', 'hev1'].includes(info.video.codec)) info.problems.push('codec');
    else if (info.video.codec !== 'avc1' && info.video.codec !== 'avc3') info.notes.push('hevc');
    if (info.video.fps && Math.round(info.video.fps) < 50) info.notes.push('low-fps');
    if (!info.video.steadyFps) info.notes.push('vfr');
    const a = audio.find((t) => (entry(t) || {}).type === 'mp4a');
    if (!audio.length) info.problems.push('no-audio');
    else if (!a) info.problems.push('audio-codec');
    else {
      const ae = entry(a);
      info.audio = { codec: 'AAC', channels: u16(ae.d, ae.o + 24), rate: u16(ae.d, ae.o + 32) };
      if (info.audio.channels !== 2) info.notes.push('mono');
    }
    // Already went through this (or Michael's): the last four sound frames are the tiny ones. It is still taken, just not cut twice.
    if (a) {
      const z = sampleSizes(path(a, 'mdia', 'minf', 'stbl')).slice(-TAIL_FRAMES);
      if (z.length === TAIL_FRAMES && z.every((n) => n === TAIL_FRAME.length)) { info.prepared = true; info.notes.push('already'); }
    }
    info.movieScale = movieScale;
    return info;
  }

  // ---- the rewrite ---------------------------------------------------------------------------
  // Same number of sound frames, same length: only the last four now point at the tiny ones.
  function swapTail(audio) {
    const stbl = path(audio, 'mdia', 'minf', 'stbl'), sizes = sampleSizes(stbl);
    if (sizes.length <= TAIL_FRAMES) throw new Problem('no-audio');
    for (let i = 1; i <= TAIL_FRAMES; i++) sizes[sizes.length - i] = TAIL_FRAME.length;
    setSampleSizes(stbl, sizes);
    const { list } = chunkOffsets(stbl), stscBox = kid(stbl, 'stsc'), runs = readTable(stscBox, 3), per = [];
    for (let i = 0, k = 0; i < list.length; i++) { if (k + 1 < runs.length && runs[k + 1][0] === i + 1) k++; per.push([runs[k][1], runs[k][2]]); }
    let left = TAIL_FRAMES, desc = per[per.length - 1][1];
    while (left > 0) { const last = per[per.length - 1]; if (last[0] > left) { last[0] -= left; left = 0; } else { left -= last[0]; per.pop(); } }
    list.length = per.length;
    per.push([TAIL_FRAMES, desc]);
    const out = [];
    per.forEach(([n, d], i) => { const l = out[out.length - 1]; if (!l || l[1] !== n || l[2] !== d) out.push([i + 1, n, d]); });
    stbl.kids[stbl.kids.indexOf(stscBox)] = tableBox('stsc', stscBox.data, out);
    return list; // where the untouched blocks are; the caller adds the new one
  }

  async function inspect(blob) {
    // Not a video at all (a photo, a document…): say so plainly.
    const first = await readBytes(blob, 0, Math.min(12, blob.size));
    if (first.length < 8 || !['ftyp', 'wide', 'mdat', 'moov', 'free', 'skip', 'pnot', 'uuid'].includes(type4(first, 4))) throw new Problem('not-video');
    const tops = await topBoxes(blob);
    const moovs = tops.filter((b) => b.type === 'moov');
    if (moovs.length !== 1 || !tops.some((b) => b.type === 'mdat')) throw new Problem('not-video');
    const m = moovs[0];
    if (m.size > 200 * 1024 * 1024) throw new Problem('too-big');
    const raw = await readBytes(blob, m.start, m.start + m.size);
    const moov = { type: 'moov', kids: parse(raw, m.hdr, raw.length) };
    if (moov.kids.some((k) => k.type === 'mvex')) throw new Problem('fragmented');
    const info = describe(moov, blob.size);
    if (tops.some((b) => b.cut)) info.notes.push('cut');
    return { tops, moovBox: m, moov, info };
  }

  function build(blob, scan) {
    const { tops, moovBox, info } = scan;
    if (info.problems.length) throw new Problem(info.problems[0]);
    // Work on a fresh copy of the tree.
    const moov = { type: 'moov', kids: parse(serialize(scan.moov), 8, sizeOf(scan.moov)) };
    // 1) Tags stay exactly as they came. (Until 22 Dec 2026 this wrote TikTok-editor tags: they had been copied from a
    //    sample that already had them, Michael's tool never adds any.)
    // 2) Sound: the last four frames are swapped for tiny ones kept in their own block at the end of the file.
    const traks = moov.kids.filter((k) => k.type === 'trak');
    const audio = traks.find((t) => handler(t) === 'soun' && (entry(t) || {}).type === 'mp4a');
    const withTail = !info.prepared;
    const kept = withTail ? swapTail(audio) : null;
    // 3) Layout: the file's own ftyp, the index, then the rest as it was (old index left as free space), then the four frames.
    const first = tops[0].type === 'ftyp' ? tops[0] : null, keepFrom = first ? first.size : 0;
    const head0 = first ? blob.slice(0, first.size) : new Uint8Array([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20, 0, 0, 0, 0, 0x71, 0x74, 0x20, 0x20]);
    const headSize = first ? first.size : 20;
    const wideOffsets = blob.size > 3.9e9;
    // Placeholder offsets first, so the index has its final size.
    const offsets = new Map();
    for (const t of traks) { const stbl = path(t, 'mdia', 'minf', 'stbl'); offsets.set(t, chunkOffsets(stbl).list); }
    if (withTail) offsets.set(audio, kept.concat([0]));
    for (const t of traks) setChunkOffsets(path(t, 'mdia', 'minf', 'stbl'), offsets.get(t), wideOffsets);
    const moovSize = sizeOf(moov);
    const shift = headSize + moovSize - keepFrom;
    const bodyEnd = headSize + moovSize + (blob.size - keepFrom);
    for (const t of traks) {
      const list = offsets.get(t).map((v) => v + shift);
      if (t === audio && withTail) list[list.length - 1] = bodyEnd + 8;
      if (!wideOffsets && list.some((v) => v > 4294967295)) throw new Problem('too-big');
      setChunkOffsets(path(t, 'mdia', 'minf', 'stbl'), list, wideOffsets);
    }
    const moovBytes = serialize(moov);
    if (moovBytes.length !== moovSize) throw new Problem('broken');
    // The old index stays where it was, renamed to free space, so nothing in the file moves.
    // Copy the original file after its ftyp untouched, except two headers: the old index becomes
    // free space (so nothing moves), and a cut-short mdat gets its real length.
    const patches = [];
    const head = (type, size, len) => {
      const h = new Uint8Array(len);
      if (len === 16) { put32(h, 0, 1); put64(h, 8, size); } else put32(h, 0, size);
      h.set(enc.encode(type), 4);
      return h;
    };
    if (moovBox.start >= keepFrom) patches.push({ pos: moovBox.start, bytes: head('free', moovBox.size, moovBox.hdr) });
    for (const b of tops) if (b.cut && b.start >= keepFrom) patches.push({ pos: b.start, bytes: head('mdat', b.size, b.hdr) });
    patches.sort((a, b) => a.pos - b.pos);
    const parts = [head0, moovBytes];
    let cursor = keepFrom;
    for (const pt of patches) { parts.push(blob.slice(cursor, pt.pos), pt.bytes); cursor = pt.pos + pt.bytes.length; }
    parts.push(blob.slice(cursor));
    const tail = new Uint8Array(8 + TAIL_FRAME.length * TAIL_FRAMES);
    put32(tail, 0, tail.length); tail.set(enc.encode('mdat'), 4);
    for (let i = 0; i < TAIL_FRAMES; i++) tail.set(TAIL_FRAME, 8 + i * TAIL_FRAME.length);
    if (withTail) parts.push(tail);
    return new Blob(parts, { type: 'video/mp4' });
  }

  // A clip without sound gets a silent one, as long as it is, so it can go through like any other. Nothing in it moves:
  // the silence and the new index go after what's there, and the old index becomes free space.
  const HUSH = hex('210049900219002380'), RATE = 44100;
  async function hush(blob) {
    const { moovBox, moov, info } = await inspect(blob); if (!info.video || info.audio || info.notes.includes('cut')) throw new Problem('no-audio');
    const n = Math.max(TAIL_FRAMES * 2, Math.round(info.video.seconds * RATE / 1024)), be = (...v) => { const d = new Uint8Array(v.length * 4); v.forEach((x, i) => put32(d, i * 4, x)); return d; }, cat = (...l) => { const d = new Uint8Array(l.reduce((t, x) => t + x.length, 0)); let o = 0; for (const x of l) { d.set(x, o); o += x.length; } return d; };
    const mvhd = kid(moov, 'mvhd').data, id = u32(mvhd, mvhd.length - 4), long = Math.round(n * 1024 / RATE * info.movieScale); put32(mvhd, mvhd.length - 4, id + 1);
    const esds = cat(be(0), hex('031900020004114015000000000000000000000005021210060102')), asc = cat(be(8 + esds.length), enc.encode('esds'), esds);
    const mp4a = cat(be(36 + asc.length), enc.encode('mp4a'), hex('0000000000000001'), be(0, 0), hex('0002001000000000'), be(RATE * 65536), asc);
    const matrix = be(65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824), bodyAt = blob.size + 8;
    const co = bodyAt > 4294967295 ? leaf('co64', cat(be(0, 1), be(Math.floor(bodyAt / 4294967296), bodyAt >>> 0))) : leaf('stco', be(0, 1, bodyAt));
    moov.kids.push({ type: 'trak', kids: [leaf('tkhd', cat(be(3, 0, 0, id, 0, long, 0, 0, 0, 16777216), matrix, be(0, 0))), { type: 'mdia', kids: [leaf('mdhd', be(0, 0, 0, RATE, n * 1024, 0x55c40000)), leaf('hdlr', cat(be(0, 0), enc.encode('soun'), be(0, 0, 0), new Uint8Array(1))),
      { type: 'minf', kids: [leaf('smhd', be(0, 0)), { type: 'dinf', kids: [leaf('dref', cat(be(0, 1, 12), enc.encode('url '), be(1)))] }, { type: 'stbl', kids: [leaf('stsd', cat(be(0, 1), mp4a)), leaf('stts', be(0, 1, n, 1024)), leaf('stsc', be(0, 1, 1, n, 1)), leaf('stsz', be(0, 0, n, ...Array(n).fill(HUSH.length))), co] }] }] }] });
    const body = new Uint8Array(8 + n * HUSH.length); put32(body, 0, body.length); body.set(enc.encode('mdat'), 4); for (let i = 0; i < n; i++) body.set(HUSH, 8 + i * HUSH.length);
    const old = new Uint8Array(moovBox.hdr); if (moovBox.hdr === 16) { put32(old, 0, 1); put64(old, 8, moovBox.size); } else put32(old, 0, moovBox.size); old.set(enc.encode('free'), 4);
    return new Blob([blob.slice(0, moovBox.start), old, blob.slice(moovBox.start + moovBox.hdr), body, serialize(moov)], { type: 'video/mp4' });
  }

  // ---- the facts, read from the file itself (for the before/after table) ---------------------
  const PRIM = { 1: 'BT.709', 5: 'BT.601', 6: 'BT.601', 9: 'BT.2020', 11: 'DCI-P3', 12: 'Display P3' };
  const TRC = { 1: 'BT.709', 6: 'BT.601', 13: 'sRGB', 14: 'BT.2020 10-bit', 15: 'BT.2020 12-bit', 16: 'PQ (ST 2084)', 18: 'HLG' };
  const MTX = { 0: 'RGB', 1: 'BT.709', 5: 'BT.601', 6: 'BT.601', 9: 'BT.2020 NCL', 10: 'BT.2020 CL' };
  // QuickTime key/value tags (iPhone writes its make and model here).
  function appleTags(moov) {
    const out = {};
    for (const holder of [moov, kid(moov, 'udta')]) {
      const meta = kid(holder, 'meta'), keys = kid(meta, 'keys'), ilst = kid(meta, 'ilst');
      if (!keys || !ilst || !keys.data || !ilst.data) continue;
      const names = [], k = keys.data, v = ilst.data;
      for (let p = 8; p + 8 <= k.length;) { const n = u32(k, p); if (n < 8) break; names.push(String.fromCharCode(...k.slice(p + 8, p + n))); p += n; }
      for (let p = 0; p + 24 <= v.length;) { const n = u32(v, p); if (n < 24) break; const name = names[u32(v, p + 4) - 1]; if (name) out[name] = new TextDecoder().decode(v.slice(p + 24, p + n)); p += n; }
    }
    return out;
  }
  async function facts(blob) {
    const { moov, info } = await inspect(blob);
    const v = info.video; if (!v) throw new Problem('no-video');
    const traks = moov.kids.filter((k) => k.type === 'trak');
    const video = traks.find((t) => handler(t) === 'vide');
    const ve = entry(video), d = ve.d, end = Math.min(d.length, ve.o + u32(d, ve.o));
    const f = { codec: ve.type, bytes: blob.size, fps: v.fps, bitrate: v.bitrate, seconds: v.seconds, bits: /^(avc|hvc|hev|dv)/.test(ve.type) ? 8 : null, prim: null, trc: null, mtx: null, dv: null };
    for (let p = ve.o + 86; p + 8 <= end;) {
      const n = u32(d, p), t = type4(d, p + 4), q = p + 8;
      if (n < 8) break;
      if (t === 'hvcC') f.bits = 8 + (d[q + 17] & 7);
      if (t === 'avcC' && (d[q + 1] === 110 || d[q + 1] === 122)) f.bits = 10;
      if (t === 'colr' && ['nclx', 'nclc'].includes(type4(d, q))) { f.prim = u16(d, q + 4); f.trc = u16(d, q + 6); f.mtx = u16(d, q + 8); }
      if (t === 'dvcC' || t === 'dvvC' || t === 'dvwC') f.dv = 'Profile ' + (d[q + 2] >> 1) + '.' + (d[q + 4] >> 4);
      p += n;
    }
    if (!f.dv && /^dv/.test(ve.type)) f.dv = 'Dolby Vision';
    f.hdr = f.dv ? 'HDR (Dolby Vision)' : f.trc === 18 ? 'HDR (HLG)' : f.trc === 16 ? 'HDR (PQ)' : f.trc === null && f.bits > 8 ? '?' : 'SDR';
    f.primName = f.prim === null ? null : PRIM[f.prim] || String(f.prim);
    f.trcName = f.trc === null ? null : TRC[f.trc] || String(f.trc);
    f.mtxName = f.mtx === null ? null : MTX[f.mtx] || String(f.mtx);
    // Smart conversion is only for what can't be handed over as it is. Null = pass the original through.
    f.needs = !['avc1', 'avc3', 'hvc1', 'hev1', 'dvh1', 'dvhe'].includes(ve.type) ? 'codec'
      : f.dv && /^Profile 5\b/.test(f.dv) ? 'dv5' : null; // Profile 5 has no normal picture under it; iPhone's 8.4 does.
    // Shown size: a quarter turn in the track's matrix swaps the sides.
    const tk = kid(video, 'tkhd').data, m = tk.length - 44;
    const turned = u32(tk, m) === 0 && u32(tk, m + 4) !== 0;
    f.w = turned ? v.height : v.width; f.h = turned ? v.width : v.height;
    // Clues on where it came from: the camera's own timed-data tracks and its make/model tags.
    const tags = appleTags(moov);
    f.model = tags['com.apple.quicktime.model'] || null;
    f.sensorTracks = traks.filter((t) => (entry(t) || {}).type === 'mebx').length;
    // Fingerprint of the picture data only: same picture data = same fingerprint, whatever the wrapper.
    const stbl = path(video, 'mdia', 'minf', 'stbl'), co = chunkOffsets(stbl).list, sizes = sampleSizes(stbl);
    // First picture of each chunk, never a byte past it (what follows a picture depends on the wrapper).
    const runs = readTable(kid(stbl, 'stsc'), 3), firstOf = [];
    for (let i = 0, r = 0, n = 0; i < co.length; i++) { if (r + 1 < runs.length && runs[r + 1][0] === i + 1) r++; firstOf.push(n); n += runs[r][1]; }
    const pieces = [];
    for (const at of [0, Math.floor(co.length / 2), co.length - 1]) pieces.push(await readBytes(blob, co[at], Math.min(blob.size, co[at] + Math.min(sizes[firstOf[at]] || 0, 65536))));
    const all = new Uint8Array(pieces.reduce((n, x) => n + x.length, 0) + 4);
    let o = 0; for (const x of pieces) { all.set(x, o); o += x.length; } put32(all, o, sizes.reduce((n, x) => (n + x) % 4294967296, 0));
    const c = root.crypto && root.crypto.subtle;
    f.print = c ? Array.from(new Uint8Array(await c.digest('SHA-256', all)).slice(0, 4), (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase() : null;
    return f;
  }

  // Did the phone make this file while its album was open? Picked as «Most Compatible», iPhone makes the clip again before
  // handing it over (HEVC comes out as H.264, twice the size). Its tracks are then newer than the moment the album opened,
  // while the clip's own date stays old. One filmed just now from the same menu is new in both, and is the original.
  async function remade(blob, since) {
    if (!since) return false;
    const { moov } = await inspect(blob);
    const t = moov.kids.filter((k) => k.type === 'trak').find((x) => handler(x) === 'vide'), h = t && path(t, 'mdia', 'mdhd');
    if (!h || !h.data) return false;
    const made = ((h.data[0] === 1 ? u64(h.data, 4) : u32(h.data, 4)) - 2082844800) * 1000, from = since - 2000;
    if (!(made >= from)) return false;
    const tags = appleTags(moov), shot = Date.parse(String(tags['com.apple.quicktime.creationdate'] || tags.creation_time || '').replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
    return !(shot >= from);
  }

  // Where the picture (or sound) bytes sit in the file, in playing order: lets the page hash the picture alone.
  async function ranges(blob, kind, most) {
    const { moov } = await inspect(blob);
    const t = moov.kids.filter((k) => k.type === 'trak').find((x) => handler(x) === kind);
    if (!t) return null;
    const stbl = path(t, 'mdia', 'minf', 'stbl'), co = chunkOffsets(stbl).list, sizes = sampleSizes(stbl), runs = readTable(kid(stbl, 'stsc'), 3);
    const list = [], count = Math.min(sizes.length, most || Infinity);
    for (let i = 0, r = 0, n = 0; i < co.length && n < count; i++) {
      if (r + 1 < runs.length && runs[r + 1][0] === i + 1) r++;
      let end = co[i];
      for (let k = 0; k < runs[r][1] && n < count; k++) end += sizes[n++];
      end = Math.min(end, blob.size);
      const last = list[list.length - 1];
      if (last && last[1] === co[i]) last[1] = end; else if (end > co[i]) list.push([co[i], end]);
    }
    return { list, count: sizes.length };
  }

  root.LukaHD = { inspect, build, hush, facts, ranges, remade, Problem };
})(typeof window !== 'undefined' ? window : globalThis);
