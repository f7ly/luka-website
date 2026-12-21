// TEST ONLY (Instagram DASH experiment). Not used by /ig.
// The visitor's own phone (Apple Shortcut) asks Instagram for a public post the way a logged-out
// visitor's browser does, then POSTs Instagram's answer here. This Worker never calls Instagram's
// graphql itself: it only reads the DASH list from what the phone sent, checks every file address is
// on Instagram's CDN, and later fetches the chosen video and audio files and puts them into one MP4
// without re-encoding (mp4box reads, mp4-muxer writes). Nothing is stored.
import { sign, unsign, safeName } from './tiktok-dl.js';
import { MP4Box } from './media-merge.js';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

const DataStream = MP4Box.DataStream;
const CDN = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i;
const MAX_BODY = 4 * 1024 * 1024;
const MAX_FILE = 60 * 1024 * 1024;

const json = (data, status = 200) => new Response(JSON.stringify(data, null, 1), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' } });
const text = (s, status = 200) => new Response(s, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
const unxml = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function attrs(s) {
  const o = {};
  for (const m of String(s).matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*"([^"]*)"/g)) o[m[1]] = unxml(m[2]);
  return o;
}
const num = (v) => (v == null || v === '' ? null : (/^\d+\/\d+$/.test(v) ? (() => { const [a, b] = v.split('/').map(Number); return b ? a / b : null; })() : (Number.isFinite(+v) ? +v : null)));

// Every MPD string anywhere in Instagram's answer (it may be nested or JSON-escaped).
function findMpds(raw) {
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
function best(list) {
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

async function grab(u) {
  const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', referer: 'https://www.instagram.com/' } });
  if (!r.ok) throw new Error('cdn ' + r.status);
  const len = +(r.headers.get('content-length') || 0);
  if (len > MAX_FILE) throw new Error('too big');
  const b = await r.arrayBuffer();
  if (b.byteLength > MAX_FILE) throw new Error('too big');
  return b;
}

// What came back from Instagram, without the file addresses.
function answerSummary(j, raw) {
  if (!j) return { json: false, start: String(raw).slice(0, 160) };
  const e = j.errors && j.errors[0];
  const d = j.data || {};
  const m = d.xdt_shortcode_media || (d.xig_polaris_media && d.xig_polaris_media.if_not_gated_logged_out) || null;
  return {
    json: true, error: e ? (e.code + ' ' + e.message) : (j.error ? j.error + ' ' + (j.errorSummary || '') : null),
    requireLogin: !!j.require_login, dataKeys: Object.keys(d),
    media: m ? { shortcode: m.shortcode || m.code || null, owner: (m.owner && m.owner.username) || (m.user && m.user.username) || null, isVideo: m.is_video ?? null, dims: m.dimensions || (m.original_width ? { width: m.original_width, height: m.original_height } : null), duration: m.video_duration ?? null, hasDashInfo: !!m.dash_info, dashEligible: m.dash_info ? m.dash_info.is_dash_eligible : null, qualities: m.dash_info ? m.dash_info.number_of_qualities : null, readyToPlay: !!(m.video_url || (m.video_versions && m.video_versions.length)) } : null
  };
}

function page(rep, tokens) {
  const row = (r) => `<tr><td>${esc(r.kind)}</td><td>${r.width ? r.width + '×' + r.height : '—'}</td><td>${r.fps ? +(+r.fps).toFixed(2) : '—'}</td><td>${r.kbps ?? '—'}</td><td>${r.bytes ? (r.bytes / 1048576).toFixed(2) + ' MB' : '—'}</td><td>${esc(r.codecs || '')}</td></tr>`;
  const all = (rep.reps || []).map(row).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>اختبار DASH</title>
<style>body{font:15px/1.6 -apple-system,system-ui,sans-serif;background:#111;color:#eee;margin:0;padding:18px}h1{font-size:19px;margin:0 0 6px}table{width:100%;border-collapse:collapse;font-size:13px;direction:ltr}td,th{border-bottom:1px solid #333;padding:6px 4px;text-align:left}.box{background:#1c1c1e;border-radius:14px;padding:14px;margin:12px 0}a.b{display:block;text-align:center;background:#fff;color:#000;border-radius:12px;padding:12px;margin-top:10px;font-weight:700;text-decoration:none}pre{white-space:pre-wrap;direction:ltr;font-size:12px;color:#bbb}.bad{color:#ff8a80}.ok{color:#9be79b}</style></head><body>
<h1>اختبار DASH للانستا (تجريبي)</h1>
<div class="box"><b class="${rep.found ? 'ok' : 'bad'}">${rep.found ? 'وصلت قائمة DASH: ' + rep.reps.length + ' نسخة' : 'ما وصلت قائمة DASH'}</b>
<pre>${esc(JSON.stringify(rep.answer, null, 1))}</pre></div>
${rep.found ? `<div class="box"><b>كل النسخ</b><table><tr><th>type</th><th>size</th><th>fps</th><th>kbps</th><th>file</th><th>codec</th></tr>${all}</table></div>
<div class="box"><b>الأعلى</b><pre>${esc(JSON.stringify({ video: rep.bestVideo, audio: rep.bestAudio }, null, 1))}</pre>
<div id="chk">جاري الدمج والفحص…</div>
<a class="b" href="/api/dl/igdash/merge?t=${encodeURIComponent(tokens.merge)}">تحميل المقطع المدموج</a></div>
<script>fetch('/api/dl/igdash/merge?check=1&t=${encodeURIComponent(tokens.merge)}').then(r=>r.json()).then(j=>{document.getElementById('chk').innerHTML='<pre>'+JSON.stringify(j,null,1).replace(/[<&]/g,'')+'</pre>'}).catch(e=>{document.getElementById('chk').textContent='فشل الفحص: '+e})</script>` : ''}
</body></html>`;
}

export async function handleIgDashTest(request, env, url) {
  const path = url.pathname;
  if (path === '/api/dl/igdash' && request.method === 'POST') {
    const raw = await request.text();
    if (!raw || raw.length > MAX_BODY) return text('bad size', 413);
    const { json: j, mpds } = findMpds(raw);
    const answer = answerSummary(j, raw);
    const parsed = mpds.length ? parseMpd(mpds[0]) : { seconds: null, reps: [] };
    const reps = parsed.reps.filter((r) => r.cdnOk);
    const bv = best(reps.filter((r) => r.kind === 'video'));
    const ba = best(reps.filter((r) => r.kind === 'audio'));
    const rep = { found: !!(bv), answer, mpdSeconds: parsed.seconds, rejectedHosts: parsed.reps.length - reps.length, reps: reps.map(pub), bestVideo: pub(bv), bestAudio: pub(ba) };
    const name = safeName('ig ' + ((answer.media && answer.media.owner) || '') + ' ' + ((answer.media && answer.media.shortcode) || 'dash')) || 'instagram';
    const merge = bv ? await sign(env, { v: bv.url, a: ba ? ba.url : '', n: name + '.mp4' }) : '';
    const view = await sign(env, { rep, merge });
    // The Shortcut opens this address in Safari.
    return text(url.origin + '/api/dl/igdash/report?t=' + encodeURIComponent(view));
  }
  // The request body for Instagram, built from whatever link the Shortcut was shared (reel / post / tv).
  if (path === '/api/dl/igdash/body' && request.method === 'GET') {
    const m = String(url.searchParams.get('url') || '').match(/instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,})/);
    if (!m) return text('send a reel or post link', 400);
    return text(new URLSearchParams({ av: '0', __d: 'www', __user: '0', __a: '1', __comet_req: '7', lsd: 'AVrqPT0gJDo', jazoest: '2946', fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: 'PolarisPostActionLoadPostQueryQuery', variables: JSON.stringify({ shortcode: m[1], fetch_tagged_user_count: null, hoisted_comment_id: null, hoisted_reply_id: null }), server_timestamps: 'true', doc_id: '8845758582119845' }).toString());
  }
  if (path === '/api/dl/igdash/report' && request.method === 'GET') {
    const d = await unsign(env, url.searchParams.get('t'));
    if (!d) return text('expired or bad link', 400);
    return new Response(page(d.rep, { merge: d.merge }), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  }
  if (path === '/api/dl/igdash/merge' && request.method === 'GET') {
    const d = await unsign(env, url.searchParams.get('t'));
    if (!d || !d.v) return json({ ok: false, why: 'expired or bad link' }, 400);
    for (const u of [d.v, d.a].filter(Boolean)) { const h = new URL(u); if (h.protocol !== 'https:' || !CDN.test(h.hostname)) return json({ ok: false, why: 'host' }, 403); }
    let vb, ab, res;
    const t0 = Date.now();
    try { [vb, ab] = await Promise.all([grab(d.v), d.a ? grab(d.a) : null]); }
    catch (e) { return json({ ok: false, why: 'fetch: ' + e.message }, 502); }
    const t1 = Date.now();
    try { res = muxAV(vb, ab); }
    catch (e) { return json({ ok: false, why: 'merge: ' + e.message }, 500); }
    const t2 = Date.now();
    if (url.searchParams.get('check') === '1') {
      const { buffer, ...info } = res;
      return json({ ok: true, ...info, outputMB: +(buffer.byteLength / 1048576).toFixed(2), fetchMs: t1 - t0, mergeMs: t2 - t1 });
    }
    return new Response(res.buffer, { headers: { 'content-type': 'video/mp4', 'content-disposition': `attachment; filename="${d.n || 'instagram.mp4'}"`, 'cache-control': 'no-store', 'content-length': String(res.buffer.byteLength) } });
  }
  return text('not found', 404);
}
