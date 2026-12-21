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
    // A file that already went through this is still taken; it just doesn't get the sound frames twice.
    const udta = kid(moov, 'udta');
    if (udta) {
      const raw = serialize(udta);
      let text = '';
      for (let i = 0; i < raw.length; i++) text += String.fromCharCode(raw[i]);
      if (text.includes('"transType":"1","te_is_reencode":"0"')) { info.prepared = true; info.notes.push('already'); }
    }
    info.movieScale = movieScale;
    return info;
  }

  // ---- metadata -----------------------------------------------------------------------------
  function metaBox(tags) {
    const hdlr = new Uint8Array(25); hdlr.set(enc.encode('mdta'), 8);
    const keyParts = tags.map(([k]) => { const b = enc.encode(k); const d = new Uint8Array(8 + b.length); put32(d, 0, 8 + b.length); d.set(enc.encode('mdta'), 4); d.set(b, 8); return d; });
    const keysData = new Uint8Array(8 + keyParts.reduce((n, p) => n + p.length, 0));
    put32(keysData, 4, tags.length);
    let p = 8; for (const part of keyParts) { keysData.set(part, p); p += part.length; }
    // ilst items are named by their 1-based key index, each holding one UTF-8 'data' box.
    const parts = tags.map(([, v], i) => {
      const val = enc.encode(String(v));
      const u = new Uint8Array(24 + val.length);
      put32(u, 0, u.length); put32(u, 4, i + 1);
      put32(u, 8, 16 + val.length); u.set(enc.encode('data'), 12); put32(u, 16, 1); put32(u, 20, 0); u.set(val, 24);
      return u;
    });
    const ilst = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
    let o = 0; for (const x of parts) { ilst.set(x, o); o += x.length; }
    return { type: 'udta', kids: [{ type: 'meta', pre: new Uint8Array(4), kids: [leaf('hdlr', hdlr), leaf('keys', keysData), leaf('ilst', ilst)] }] };
  }
  function randomHex(n) { const b = new Uint8Array(n); (root.crypto || globalThis.crypto).getRandomValues(b); return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(''); }
  function tiktokTags(info) {
    const big = Math.min(info.video.width, info.video.height) >= 1000;
    const when = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    return [
      ['Hw', '1'],
      ['bitrate', big ? '6912000' : '4608000'],
      ['com.apple.quicktime.copyright', randomHex(16)],
      ['com.apple.quicktime.software', '{"publicMode":"1","TEEditor":"2","isFastImport":"1","alpha_split_type":"0","transType":"1","te_is_reencode":"0","source":"5"}'],
      ['maxrate', '0'],
      ['source', '5'],
      ['te_is_reencode', '0'],
      ['writerType', '-1'],
      ['creation_time', when],
      ['encoder', 'Lavf57.71.100']
    ];
  }

  // ---- the rewrite ---------------------------------------------------------------------------
  function addTail(audio) {
    const stbl = path(audio, 'mdia', 'minf', 'stbl');
    const mdhd = path(audio, 'mdia', 'mdhd');
    const md = mdhdInfo(mdhd);
    const ae = entry(audio);
    const rate = ae ? u16(ae.d, ae.o + 32) : md.timescale;
    const delta = Math.max(1, Math.round((1024 * md.timescale) / (rate || md.timescale)));
    // Keep what plays exactly as it was: an edit list fixed to the old length.
    let edts = kid(audio, 'edts');
    if (!edts) {
      const d = new Uint8Array(20);
      put32(d, 4, 1); put32(d, 8, Math.min(tkhdDuration(kid(audio, 'tkhd')), 4294967295)); put32(d, 12, 0); put32(d, 16, 0x00010000);
      edts = { type: 'edts', kids: [leaf('elst', d)] };
      audio.kids.splice(audio.kids.indexOf(kid(audio, 'tkhd')) + 1, 0, edts);
    }
    const sizes = sampleSizes(stbl);
    const first = sizes.length + 1;
    for (let i = 0; i < TAIL_FRAMES; i++) sizes.push(TAIL_FRAME.length);
    setSampleSizes(stbl, sizes);
    const sttsBox = kid(stbl, 'stts'); const stts = readTable(sttsBox, 2);
    const last = stts[stts.length - 1];
    if (last && last[1] === delta) last[0] += TAIL_FRAMES; else stts.push([TAIL_FRAMES, delta]);
    stbl.kids[stbl.kids.indexOf(sttsBox)] = tableBox('stts', sttsBox.data, stts);
    const { list } = chunkOffsets(stbl);
    const stscBox = kid(stbl, 'stsc'); const stsc = readTable(stscBox, 3);
    const lastRun = stsc[stsc.length - 1];
    if (!lastRun || lastRun[1] !== TAIL_FRAMES) stsc.push([list.length + 1, TAIL_FRAMES, lastRun ? lastRun[2] : 1]);
    stbl.kids[stbl.kids.indexOf(stscBox)] = tableBox('stsc', stscBox.data, stsc);
    const stss = kid(stbl, 'stss');
    if (stss) { const rows = readTable(stss, 1); for (let i = 0; i < TAIL_FRAMES; i++) rows.push([first + i]); stbl.kids[stbl.kids.indexOf(stss)] = tableBox('stss', stss.data, rows); }
    setMdhdDuration(mdhd, md.duration + delta * TAIL_FRAMES);
    // The caller adds the new chunk's offset.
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
    // 1) Tags: the file says it came straight out of TikTok's own editor, already finished.
    moov.kids = moov.kids.filter((k) => k.type !== 'udta' && k.type !== 'meta');
    moov.kids.push(metaBox(tiktokTags(info)));
    // 2) Sound: four tiny frames after the end.
    const traks = moov.kids.filter((k) => k.type === 'trak');
    const audio = traks.find((t) => handler(t) === 'soun' && (entry(t) || {}).type === 'mp4a');
    const withTail = !info.prepared;
    if (withTail) addTail(audio);
    // 3) Layout: ftyp, moov, wide, then the original file (its old moov left as free space), then the tail.
    const ftyp = new Uint8Array([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20, 0, 0, 2, 0, 0x71, 0x74, 0x20, 0x20]);
    const wide = new Uint8Array([0, 0, 0, 8, 0x77, 0x69, 0x64, 0x65]);
    // Like Michael's: the old ftyp and any filler before the data are dropped, so there is one wide only.
    let keepFrom = 0;
    for (const b of tops) {
      if (b.start !== keepFrom || !['ftyp', 'wide', 'free', 'skip'].includes(b.type)) break;
      keepFrom = b.start + b.size;
    }
    const wideOffsets = blob.size > 3.9e9;
    // Placeholder offsets first, so the index has its final size.
    const offsets = new Map();
    for (const t of traks) { const stbl = path(t, 'mdia', 'minf', 'stbl'); offsets.set(t, chunkOffsets(stbl).list); }
    if (withTail) offsets.set(audio, offsets.get(audio).concat([0]));
    for (const t of traks) setChunkOffsets(path(t, 'mdia', 'minf', 'stbl'), offsets.get(t), wideOffsets);
    const moovSize = sizeOf(moov);
    const shift = ftyp.length + moovSize + wide.length - keepFrom;
    const bodyEnd = ftyp.length + moovSize + wide.length + (blob.size - keepFrom);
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
    const parts = [ftyp, moovBytes, wide];
    let cursor = keepFrom;
    for (const pt of patches) { parts.push(blob.slice(cursor, pt.pos), pt.bytes); cursor = pt.pos + pt.bytes.length; }
    parts.push(blob.slice(cursor));
    const tail = new Uint8Array(8 + TAIL_FRAME.length * TAIL_FRAMES);
    put32(tail, 0, tail.length); tail.set(enc.encode('mdat'), 4);
    for (let i = 0; i < TAIL_FRAMES; i++) tail.set(TAIL_FRAME, 8 + i * TAIL_FRAME.length);
    if (withTail) parts.push(tail);
    return new Blob(parts, { type: 'video/mp4' });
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

  root.LukaHD = { inspect, build, facts, ranges, Problem };
})(typeof window !== 'undefined' ? window : globalThis);
