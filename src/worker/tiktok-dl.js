// TikTok download for lukahere.com/dl.
// GET /api/dl/tiktok?url=<link>  → what the clip is and the best copy TikTok keeps of it.
// GET /api/dl/file?t=<token>      → that copy, passed straight through (nothing is stored here).
// The token is signed, so the pass-through only ever opens TikTok's own files.

import { mergeParts, MP4Box } from './media-merge.js';

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TOKEN_LIFE = 60 * 60 * 3; // links TikTok hands out expire after a few hours anyway
const FILE_HOSTS = /(^|\.)(tiktok\.com|tiktokcdn\.com|tiktokcdn-us\.com|tiktokcdn-eu\.com|tiktokv\.com|tiktokv\.us|tiktokv\.eu|ibytedtos\.com|byteoversea\.com|ibyteimg\.com|muscdn\.com|tikwm\.com|tokcdn\.com|(?:v|p|sf)\d+[a-z0-9-]*\.akamaized\.net|sc-cdn\.net|snapchat\.com|cdninstagram\.com|fbcdn\.net)$/i;

// Cloudflare can't open a secure connection to this one (error 525), phones can. For it alone the plain address is tried after.
const PLAIN_HOSTS = /(^|\.)tokcdn\.com$/i;

const enc = new TextEncoder();
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

async function hmacKey(env) {
  const secret = env.DL_SECRET || env.SUPABASE_SERVICE_ROLE_KEY || 'luka-dl';
  return crypto.subtle.importKey('raw', enc.encode('luka-dl:' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function sign(env, data) {
  const body = enc.encode(JSON.stringify({ ...data, x: Math.floor(Date.now() / 1000) + TOKEN_LIFE }));
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), body));
  return b64u(body) + '.' + b64u(mac.slice(0, 16));
}
async function unsign(env, token) {
  const [a, b] = String(token || '').split('.');
  if (!a || !b) return null;
  const body = unb64u(a);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), body)).slice(0, 16);
  if (b64u(mac) !== b) return null;
  const data = JSON.parse(new TextDecoder().decode(body));
  if (!data.x || data.x < Date.now() / 1000) return null;
  return data;
}

const out = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
});
const fail = (code, status = 200, why) => out({ ok: false, code, why }, status);

// ---- finding the clip --------------------------------------------------------------------------

function cleanLink(raw) {
  const m = String(raw || '').match(/https?:\/\/[^\s"'<>]+/i);
  let s = (m ? m[0] : String(raw || '')).trim();
  if (!/^https?:\/\//i.test(s) && /tiktok\.com/i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (!/(^|\.)tiktok\.com$/i.test(u.hostname)) return null;
    return u;
  } catch { return null; }
}

function idFrom(u) {
  const m = u.pathname.match(/\/(?:video|photo|v)\/(\d{8,25})/) || u.search.match(/[?&](?:item_id|share_item_id)=(\d{8,25})/);
  return m ? m[1] : null;
}

// Short links (vm./vt./tiktok.com/t/…) lead to the full one.
async function resolve(u) {
  let id = idFrom(u);
  if (id) return id;
  let cur = u.toString();
  for (let i = 0; i < 5; i++) {
    const r = await fetch(cur, { redirect: 'manual', headers: { 'user-agent': UA } });
    const loc = r.headers.get('location');
    if (!loc) {
      const html = r.status === 200 ? await r.text() : '';
      const m = html.match(/\/(?:video|photo)\/(\d{8,25})/);
      return m ? m[1] : null;
    }
    const next = new URL(loc, cur);
    id = idFrom(next);
    if (id) return id;
    cur = next.toString();
  }
  return null;
}

function cookiesOf(res) {
  const all = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : (res.headers.get('set-cookie') || '').split(/,(?=\s*[A-Za-z0-9_-]+=)/);
  return all.map((c) => c.split(';')[0].trim()).filter(Boolean).join('; ');
}

// The web page carries the clip's data, with every copy TikTok keeps.
async function fromWeb(id, why) {
  const page = 'https://www.tiktok.com/@i/video/' + id;
  const res = await fetch(page, { headers: { 'user-agent': DESKTOP_UA, 'accept-language': 'en-US,en;q=0.9', accept: 'text/html,application/xhtml+xml', 'sec-fetch-mode': 'navigate' } });
  why.push('web ' + res.status);
  if (!res.ok) return null;
  const html = await res.text();
  const m = html.match(/<script[^>]+id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) { why.push('no data block, ' + html.length + ' bytes'); return null; }
  let data;
  try { data = JSON.parse(m[1]); } catch { why.push('bad json'); return null; }
  const detail = data?.__DEFAULT_SCOPE__?.['webapp.video-detail'];
  const item = detail?.itemInfo?.itemStruct;
  if (!item || !item.id) { why.push('no item, status ' + (detail?.statusCode ?? '?')); return null; }
  const cookie = cookiesOf(res);
  const v = item.video || {};
  const copies = [];
  for (const b of v.bitrateInfo || []) {
    const pa = b.PlayAddr || {};
    const urls = pa.UrlList || [];
    if (!urls.length) continue;
    copies.push({
      url: urls[urls.length - 1] || urls[0], alt: urls,
      w: pa.Width || v.width || 0, h: pa.Height || v.height || 0,
      bitrate: b.Bitrate || 0, size: Number(pa.DataSize) || 0,
      codec: /bytevc1|h265|hevc/i.test(b.CodecType || '') ? 'HEVC' : 'H.264', name: b.GearName || ''
    });
  }
  // The main play file isn't always in that list, and it can be the fullest one. Its real numbers are read from the file.
  const main = v.PlayAddrStruct?.UrlList?.length ? v.PlayAddrStruct.UrlList : v.playAddr ? [v.playAddr] : [];
  if (main.length && !copies.some((c) => c.alt.includes(main[0]))) copies.push({ url: main[main.length - 1], alt: main, w: 0, h: 0, bitrate: 0, size: Number(v.PlayAddrStruct?.DataSize || v.size) || 0, codec: '', name: 'play' });
  const images = (item.imagePost?.images || []).map((im) => {
    const list = [...(im.imageURL?.urlList || []), ...(im.displayImage?.urlList || []), ...(im.originImage?.urlList || [])];
    const pick = list.find((u) => /origin|photomode-image\.jpe?g|\.jpe?g(\?|$)/i.test(u)) || list.find((u) => !/\.webp/i.test(u)) || list[0];
    return { url: pick, alt: list, w: im.imageWidth || 0, h: im.imageHeight || 0 };
  }).filter((x) => x.url);
  return {
    id: String(item.id),
    desc: item.desc || '',
    author: item.author?.uniqueId || '', authorName: item.author?.nickname || '',
    cover: v.originCover || v.dynamicCover || v.cover || item.imagePost?.cover?.imageURL?.urlList?.[0] || '',
    seconds: v.duration || 0,
    copies, images,
    music: item.music?.playUrl ? { url: item.music.playUrl, title: item.music.title || '' } : null,
    cookie, referer: 'https://www.tiktok.com/'
  };
}

// Second source when TikTok's page doesn't answer this server.
// The same answer, when the visitor's own browser asked for it: the free limit there is per address, and Cloudflare's
// addresses are shared, so asking from here is usually refused. Links to anything but the known file servers are dropped.
function fromVisitor(id, raw, why) {
  let m = null;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m !== 'object') return null;
  const link = (u) => {
    if (typeof u !== 'string' || !u) return '';
    try {
      const x = new URL(u, 'https://www.tikwm.com');
      if (x.protocol === 'http:') x.protocol = 'https:';
      if (x.protocol === 'https:' && FILE_HOSTS.test(x.hostname)) return x.toString();
      why.push('refused host ' + x.hostname.slice(0, 80)); return '';
    } catch { return ''; }
  };
  const text = (t, n) => (typeof t === 'string' ? t.slice(0, n) : '');
  const copies = [];
  for (const [name, u, size] of [['full', m.full, m.fullSize], ['hd', m.hd, m.hdSize], ['play', m.play, m.playSize]]) {
    const x = link(u);
    if (x) copies.push({ url: x, alt: PLAIN_HOSTS.test(new URL(x).hostname) ? [x, x.replace(/^https:/, 'http:')] : [x], w: 0, h: 0, bitrate: 0, size: Number(size) || 0, codec: '', name });
  }
  why.push('visitor: ' + (copies.map((c) => c.name).join('+') || 'no copies') + (m.note ? ' (' + text(m.note, 120) + ')' : ''));
  return {
    id, desc: text(m.desc, 300), author: text(m.author, 60), authorName: text(m.authorName, 80), cover: link(m.cover), seconds: Number(m.seconds) || 0,
    copies, images: (Array.isArray(m.images) ? m.images : []).slice(0, 35).map(link).filter(Boolean).map((u) => ({ url: u, w: 0, h: 0 })),
    music: link(m.music) ? { url: link(m.music), title: text(m.musicTitle, 120) } : null, cookie: '', referer: ''
  };
}

async function fromBackup(id, why) {
  const res = await fetch('https://www.tikwm.com/api/?hd=1&url=' + encodeURIComponent('https://www.tiktok.com/@i/video/' + id), { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  why.push('backup ' + res.status);
  if (!res.ok) return null;
  const j = await res.json().catch(() => null);
  const d = j && j.code === 0 && j.data;
  if (!d) { why.push('backup said ' + (j && (j.msg || j.code))); return null; }
  const abs = (s) => (!s ? '' : /^https?:/.test(s) ? s : 'https://www.tikwm.com' + s);
  const copies = [];
  if (d.hdplay) copies.push({ url: abs(d.hdplay), alt: [abs(d.hdplay)], w: 0, h: 0, bitrate: 0, size: Number(d.hd_size) || 0, codec: '', name: 'hd' });
  if (d.play) copies.push({ url: abs(d.play), alt: [abs(d.play)], w: 0, h: 0, bitrate: 0, size: Number(d.size) || 0, codec: '', name: 'play' });
  return {
    id: String(d.id || id), desc: d.title || '',
    author: d.author?.unique_id || '', authorName: d.author?.nickname || '',
    cover: abs(d.origin_cover || d.cover), seconds: d.duration || 0,
    copies, images: (d.images || []).map((u) => ({ url: u, w: 0, h: 0 })),
    music: d.music ? { url: abs(d.music), title: d.music_info?.title || '' } : null,
    cookie: '', referer: ''
  };
}

// The second source's full-quality route. Its quick answer only has TikTok's thin copy since May 2025; this one takes a few
// seconds: ask, then look once a second until it is ready. Public clips only, no account is ever sent.
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function fromFull(id, why, step = 1100) {
  const api = 'https://www.tikwm.com/api/video/task/', headers = { 'user-agent': UA, accept: 'application/json' };
  let task = '';
  for (let i = 0; i < 2 && !task; i++) {
    await pause(step); // it answers one request a second
    const res = await fetch(api + 'submit', { method: 'POST', headers, body: new URLSearchParams({ web: '1', url: 'https://www.tiktok.com/@i/video/' + id }), signal: AbortSignal.timeout(8000) });
    const j = await res.json().catch(() => null);
    task = (j && j.code === 0 && j.data && j.data.task_id) || '';
    if (!task) why.push('full submit ' + res.status + ' ' + ((j && j.msg) || ''));
  }
  for (let i = 0; i < 14 && task; i++) {
    await pause(step);
    const j = await fetch(api + 'result?task_id=' + encodeURIComponent(task), { headers, signal: AbortSignal.timeout(6000) }).then((x) => x.json()).catch(() => null);
    const d = j && j.code === 0 && j.data;
    if (!d) continue;
    if (d.status === 3) { why.push('full: none'); return null; }
    if (d.status !== 2) continue;
    const u = d.detail && d.detail.play_url;
    if (!u) { why.push('full: empty'); return null; }
    const abs = u.startsWith('//') ? 'https:' + u : /^https?:/.test(u) ? u : 'https://www.tikwm.com' + u;
    why.push('full ok ' + new URL(abs).hostname);
    return { url: abs, alt: [abs], w: 0, h: 0, bitrate: 0, size: Number(d.detail.size) || 0, codec: '', name: 'full', cookie: '', referer: '' };
  }
  if (task) why.push('full: too slow');
  return null;
}

// Real size, codec and picture size of a copy, from the start of the file itself. false = the link doesn't open.
const HEAD = 786432;
async function measure(c, seconds, why = []) {
  for (const u of c.alt.length ? c.alt : [c.url]) {
    try {
      if (!FILE_HOSTS.test(new URL(u).hostname)) continue;
      const headers = { 'user-agent': DESKTOP_UA, accept: '*/*', range: 'bytes=0-' + (HEAD - 1) };
      if (c.cookie) headers.cookie = c.cookie;
      if (c.referer) headers.referer = c.referer;
      const res = await fetch(u, { headers, signal: AbortSignal.timeout(8000) });
      if (!res.ok || !res.body || /text|json/i.test(res.headers.get('content-type') || '')) { why.push(c.name + ' ' + res.status + ' ' + new URL(u).origin); res.body?.cancel().catch(() => {}); continue; }
      const total = Number((res.headers.get('content-range') || '').split('/')[1]) || (res.status === 200 ? Number(res.headers.get('content-length')) : 0) || c.size;
      const b = new Uint8Array(HEAD), rd = res.body.getReader(); let n = 0;
      while (n < HEAD) { const { done, value } = await rd.read(); if (done) break; b.set(value.subarray(0, HEAD - n), n); n += value.length; }
      rd.cancel().catch(() => {});
      for (let i = 4; i < Math.min(n, HEAD) - 40; i++) {
        const t = b[i] === 97 || b[i] === 104 || b[i] === 100 ? String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]) : '';
        if (!/^(avc[13]|hvc1|hev1|dvh1|dvhe)$/.test(t)) continue;
        const size = (b[i - 4] << 24 | b[i - 3] << 16 | b[i - 2] << 8 | b[i - 1]) >>> 0;
        if (size < 86 || size > 4096) continue;
        c.w = b[i + 28] << 8 | b[i + 29]; c.h = b[i + 30] << 8 | b[i + 31]; c.codec = t.startsWith('avc') ? 'H.264' : 'HEVC';
        break;
      }
      c.size = total; if (total && seconds) c.bitrate = Math.round(total * 8 / seconds);
      c.alt = [u, ...c.alt.filter((x) => x !== u)]; c.read = true;
      return true;
    } catch (e) { why.push(c.name + ' ' + (e && e.name)); }
  }
  return false;
}

// Best first: the most picture data (HEVC needs about a third less for the same look), among copies whose picture isn't clearly smaller.
// Picture size alone used to decide, so a thin 720p copy won over a full one with slightly fewer pixels.
function ranked(copies) {
  const area = (c) => c.w * c.h, max = Math.max(0, ...copies.map(area));
  const rate = (c) => (c.bitrate || c.size) * (c.codec === 'HEVC' ? 1.5 : 1), big = (c) => !area(c) || area(c) >= max * 0.6;
  return copies.slice().sort((a, b) => (big(b) - big(a)) || (rate(b) - rate(a)) || (area(b) - area(a)));
}
async function best(copies, seconds, why) {
  // Copies that came without numbers are read first, so they compete fairly; then the winner is opened to make sure it works.
  const known = await Promise.all(copies.map(async (c) => (c.w && c.bitrate) || await measure(c, seconds, why)));
  const list = ranked(copies.filter((c, i) => known[i]));
  for (const c of list.slice(0, 5)) if (c.read || await measure(c, seconds, why)) return c;
  return list[0] || null;
}

const safeName = (s) => String(s || '').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

export async function handleTikTok(request, env, url) {
  if (url.pathname === '/api/dl/file') return passThrough(request, env, url);
  if (url.pathname === '/api/dl/snap/info') return snapInfo(request, env);
  if (url.pathname === '/api/dl/snap/group') return snapGroup(request, env);
  if (url.pathname === '/api/dl/snap/merge') return snapMerge(request, env, url);
  if (url.pathname === '/api/dl/snap') return handleSnap(request, env, url);
  const link = cleanLink(url.searchParams.get('url'));
  if (!link) return fail('link');
  let id;
  try { id = await resolve(link); } catch (e) { id = null; }
  if (!id) return fail('link', 200, 'no id from ' + link.hostname);
  const why = [];
  const given = url.searchParams.get('more');
  const more = given && given.length < 12000 ? fromVisitor(id, given, why) : null;
  // Both sources at once: TikTok's page lists the copies it plays, the second one often has a fuller file.
  const [web, [extra, full]] = await Promise.all([
    fromWeb(id, why).catch((e) => { why.push('web error ' + (e && e.message)); return null; }),
    more && (more.copies.length || more.images.length) ? [more, null] : fromBackup(id, why).catch((e) => { why.push('backup error ' + (e && e.message)); return null; }).then(async (x) => [x,
      (x && x.images.length) || /limit/i.test(why.join(' ')) ? null : await fromFull(id, why, env.DL_STEP).catch((e) => { why.push('full error ' + (e && e.message)); return null; })])
  ]);
  for (const c of [web, extra]) if (c) for (const x of c.copies) { x.cookie = c.cookie; x.referer = c.referer; }
  const has = (c) => c && (c.copies.length || c.images.length);
  const clip = has(web) ? web : has(extra) ? extra : web || extra || (full && { id, desc: '', author: '', authorName: '', cover: '', seconds: 0, copies: [], images: [], music: null, cookie: '', referer: '' });
  if (clip === web && web && extra && !web.images.length) web.copies.push(...extra.copies);
  if (full && clip && !clip.images.length) clip.copies.push(full);
  if (!clip || (!clip.copies.length && !clip.images.length)) return fail('notfound', 200, why.join(' | '));

  const top = await best(clip.copies, clip.seconds, why);
  // A fuller copy the visitor's browser was given but this server can't open: the page then opens it straight from its source.
  const straight = more ? more.copies.filter((c) => !c.read && c.size > (top ? top.size * 1.2 : 0)).sort((a, b) => b.size - a.size)[0] : null;
  if (!top && !straight && !clip.images.length) return fail('notfound', 200, why.concat('no copy opens').join(' | '));
  if (url.searchParams.get('debug') === '1') {
    return out({ ok: true, debug: true, why, picked: top && top.name, copies: clip.copies.map((c) => ({ w: c.w, h: c.h, bitrate: c.bitrate, size: c.size, codec: c.codec, name: c.name, hosts: c.alt.map((u) => { try { return new URL(u).hostname; } catch { return '?'; } }) })), images: clip.images.map((im) => ({ w: im.w, h: im.h, n: (im.alt || []).length })) });
  }
  const base = safeName((clip.author ? clip.author + ' ' : '') + clip.id) || 'tiktok';
  const tok = (u, name, type, from = clip) => sign(env, { u, c: from.cookie, r: from.referer, n: name, t: type });
  const result = {
    ok: true, why, picked: top ? top.name : '', straight: straight ? { urls: straight.alt.filter((u) => u.startsWith('https:')), size: straight.size } : null, id: clip.id, desc: clip.desc.slice(0, 300), author: clip.author, authorName: clip.authorName,
    cover: clip.cover ? await tok(clip.cover, base + '.jpg', 'image/jpeg') : '',
    seconds: clip.seconds,
    video: top ? { w: top.w, h: top.h, bitrate: top.bitrate, size: top.size, codec: top.codec, token: await tok(top.alt.length ? top.alt : [top.url], base + '.mp4', 'video/mp4', top) } : null,
    audio: clip.music ? { title: clip.music.title, token: await tok(clip.music.url, base + '.mp3', 'audio/mpeg') } : null,
    images: await Promise.all(clip.images.slice(0, 35).map(async (im, i) => ({ token: await tok(im.alt && im.alt.length ? [im.url, ...im.alt.filter((u) => u !== im.url)] : [im.url], base + '_' + (i + 1) + '.jpg', 'image/jpeg'), w: im.w, h: im.h })))
  };
  return out(result);
}

async function passThrough(request, env, url) {
  let t = null;
  try { t = await unsign(env, url.searchParams.get('t')); } catch { t = null; }
  if (!t || !t.u) return fail('expired', 410);
  const list = (Array.isArray(t.u) ? t.u : [t.u]).map((x) => { try { return new URL(x); } catch { return null; } })
    .filter((x) => x && (x.protocol === 'https:' || (x.protocol === 'http:' && PLAIN_HOSTS.test(x.hostname))) && FILE_HOSTS.test(x.hostname));
  if (!list.length) return fail('host', 403);
  const headers = { 'user-agent': DESKTOP_UA, accept: '*/*' };
  if (t.c) headers.cookie = t.c;
  if (t.r) headers.referer = t.r;
  const range = request.headers.get('range');
  if (range) headers.range = range;
  // TikTok lists the same file on a few servers: take the first that answers.
  let res = null;
  for (const target of list) {
    try { res = await fetch(target.toString(), { headers, redirect: 'follow' }); } catch { res = null; }
    if (res && (res.ok || res.status === 206)) break;
  }
  if (!res || (!res.ok && res.status !== 206)) return fail('source', 502);
  const h = new Headers();
  for (const k of ['content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) { const v = res.headers.get(k); if (v) h.set(k, v); }
  h.set('content-type', t.t || res.headers.get('content-type') || 'application/octet-stream');
  const name = t.n || 'tiktok.mp4';
  const ascii = name.replace(/[^\x20-\x7e]/g, '_');
  h.set('content-disposition', (url.searchParams.get('inline') ? 'inline' : 'attachment') + '; filename="' + ascii + '"; filename*=UTF-8\'\'' + encodeURIComponent(name));
  h.set('cache-control', 'private, no-store');
  h.set('x-content-type-options', 'nosniff');
  return new Response(res.body, { status: res.status, headers: h });
}

// ---- Snapchat Spotlight (public clips only; stories are not handled) ----------------------------

function snapLink(raw) {
  const m = String(raw || '').match(/https?:\/\/[^\s"'<>]+/i);
  let s = (m ? m[0] : String(raw || '')).trim();
  if (!/^https?:\/\//i.test(s) && /snapchat\.com/i.test(s)) s = 'https://' + s;
  try { const u = new URL(s); return /(^|\.)snapchat\.com$/i.test(u.hostname) ? u : null; } catch { return null; }
}
const spotId = (u) => { const m = u.pathname.match(/\/spotlight\/([A-Za-z0-9_-]{6,})/); return m ? m[1] : null; };
// Public profile story: /add/<user>[/<snapId>] or /@<user>[/…]
const storyOf = (u) => {
  const m = u.pathname.match(/^\/(?:add|@)\/?([A-Za-z0-9._-]{2,30})(?:\/([A-Za-z0-9_-]{6,}))?/);
  return m ? { user: m[1], sid: m[2] || null } : null;
};

async function snapResolve(u) {
  let id = spotId(u);
  if (id) return { id };
  const st0 = storyOf(u);
  if (st0) return { story: st0 };
  // Share links: t.snapchat.com/… or snapchat.com/t/… lead to the real page.
  if (!/^t\.snapchat\.com$/i.test(u.hostname) && !/^\/t\//.test(u.pathname)) return { id: null, story: true, to: u.pathname };
  // Share links answer phones; try as a phone first, then as a computer, and on both share hosts.
  let res = null;
  const code = u.pathname.replace(/^\/t\//, '/').replace(/^\//, '');
  for (const [link, ua] of [[u.toString(), UA], ['https://t.snapchat.com/' + code, UA], [u.toString(), DESKTOP_UA]]) {
    try { res = await fetch(link, { redirect: 'follow', headers: { 'user-agent': ua, accept: 'text/html', 'accept-language': 'en-US,en;q=0.9' } }); } catch { res = null; }
    if (res && res.ok) break;
  }
  if (!res) return { id: null, to: 'no answer' };
  const final = new URL(res.url || u.toString());
  id = spotId(final);
  if (id) return { id };
  const st1 = storyOf(final);
  if (st1) return { story: { ...st1, page: final.toString() } };
  const html = await res.text().catch(() => '');
  const og = (html.match(/property="og:url" content="([^"]+)"/) || html.match(/rel="canonical" href="([^"]+)"/) || [])[1] || '';
  if (og) { try { const o = new URL(og.replace(/&amp;/g, '&')); const oid = spotId(o); if (oid) return { id: oid }; const so = storyOf(o); if (so) return { story: so }; } catch {} }
  const m = html.match(/snapchat\.com\/spotlight\/([A-Za-z0-9_-]{6,})/) || html.match(/"\/spotlight\/([A-Za-z0-9_-]{6,})/);
  if (m) return { id: m[1] };
  const p = final.pathname;
  if (/^\/(add|p|s|discover|lens|unlock|story)\b/i.test(p) || /(^|\.)story\.snapchat\.com$/i.test(final.hostname)) return { id: null, story: true, to: final.hostname + p.split('/').slice(0, 3).join('/') };
  const title = (html.match(/<title>([^<]{0,80})/) || [])[1] || '';
  return { id: null, to: res.status + ' ' + final.hostname + p.slice(0, 40) + ' | og ' + og.slice(0, 80) + ' | title ' + title + ' | ' + html.length + 'b' };
}

// Walk the page data for the clip's own record (the one with a contentUrl).
function findVideo(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 12) return null;
  if (typeof o.contentUrl === 'string' && /sc-cdn\.net|snapchat/.test(o.contentUrl)) return o;
  for (const k of Object.keys(o)) { const r = findVideo(o[k], depth + 1); if (r) return r; }
  return null;
}

async function handleSnap(request, env, url) {
  if (url.searchParams.get('probe') === '1') env = Object.assign(Object.create(env), { __probe: true });
  if (url.searchParams.get('debug') === '1') env = Object.assign(Object.create(env), { __debug: true });
  if (url.searchParams.get('debug') === '2') env = Object.assign(Object.create(env), { __debug2: true });
  if (url.searchParams.get('debug') === '3') env = Object.assign(Object.create(env), { __debug3: true });
  if (url.searchParams.get('debug') === '4') env = Object.assign(Object.create(env), { __debug4: true });
  if (url.searchParams.get('debug') === '5') env = Object.assign(Object.create(env), { __debug5: true });
  if (url.searchParams.get('debug') === '6') env = Object.assign(Object.create(env), { __debug6: true });
  if (url.searchParams.get('probe') === '7') env = Object.assign(Object.create(env), { __versions: true });
  if (url.searchParams.get('probe') === '3') env = Object.assign(Object.create(env), { __probe3: true });
  if (url.searchParams.get('test') === 'merge') env = Object.assign(Object.create(env), { __test: { group: Number(url.searchParams.get('group') || 0), file: url.searchParams.get('file') === '1' } });
  const raw = String(url.searchParams.get('url') || '').trim();
  // A username on its own (with or without @): the public profile and its public stories.
  const uname = raw.replace(/^@/, '');
  if (!/[\/.:]/.test(raw.replace(/^@/, '').replace(/[._-]/g, '')) && /^[A-Za-z][A-Za-z0-9._-]{1,29}$/.test(uname)) return snapStory(env, { user: uname, sid: null });
  const link = snapLink(raw);
  if (!link) return fail('link');
  let r;
  try { r = await snapResolve(link); } catch { r = { id: null }; }
  if (r.story && typeof r.story === 'object') return snapStory(env, r.story);
  if (!r.id && /^404 /.test(r.to || '')) return fail('apponly', 200, r.to);
  if (!r.id) return fail(r.story ? 'spotonly' : 'link', 200, r.to || '');
  const why = [];
  const res = await fetch('https://www.snapchat.com/spotlight/' + r.id, { headers: { 'user-agent': DESKTOP_UA, 'accept-language': 'en-US,en;q=0.9', accept: 'text/html' } });
  why.push('page ' + res.status);
  if (!res.ok) return fail('notfound', 200, why.join(' | '));
  const html = await res.text();
  let meta = null;
  // The clip's record can sit in any JSON block on the page (page data or schema.org VideoObject).
  for (const m of html.matchAll(/<script[^>]*type="application\/(?:ld\+)?json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try { meta = findVideo(JSON.parse(m[1])); } catch {}
    if (meta) break;
  }
  if (!meta) why.push('no record');
  let video = meta && meta.contentUrl;
  if (!video) { const m = html.match(/rel="preload" href="([^"]+)" as="video"/); if (m) video = m[1].replace(/&amp;/g, '&'); }
  if (!video) { const m = html.match(/"contentUrl"\s*:\s*"([^"]+)"/); if (m) video = m[1].replace(/\\u002F/g, '/').replace(/\\\//g, '/'); }
  if (!video) { const m = html.match(/<meta[^>]+property="og:video(?::secure_url)?"[^>]+content="([^"]+)"/); if (m) video = m[1].replace(/&amp;/g, '&'); }
  if (!video) {
    const marks = ['__NEXT_DATA__', 'ld+json', 'contentUrl', 'sc-cdn.net', 'og:video', '.mp4'].filter((k) => html.includes(k));
    why.push('found: ' + (marks.join(',') || 'none') + ', ' + html.length + 'b');
  }
  if (!video) return fail('notfound', 200, why.join(' | '));
  const creator = meta && (meta.creator?.personCreator?.username || meta.creator?.username || meta.creator?.name) || '';
  const dur = meta && /PT([\d.]+)S/.exec(meta.duration || '');
  const base = safeName('snap ' + (creator ? creator + ' ' : '') + r.id.slice(0, 12)) || 'snap';
  const tok = (u, name, type) => sign(env, { u, c: '', r: 'https://www.snapchat.com/', n: name, t: type });
  return out({
    ok: true, source: 'snap', id: r.id,
    desc: String(meta && (meta.description || meta.name) || '').slice(0, 300),
    author: creator, authorName: '',
    cover: meta && meta.thumbnailUrl ? await tok(meta.thumbnailUrl, base + '.jpg', 'image/jpeg') : '',
    seconds: dur ? Number(dur[1]) : 0,
    video: { w: Number(meta && meta.width) || 0, h: Number(meta && meta.height) || 0, bitrate: 0, size: 0, codec: '', token: await tok(video, base + '.mp4', 'video/mp4') },
    audio: null, images: []
  });
}


// Snapchat's current pages stream their data in self.__next_f.push([1,"…"]) chunks (escaped JS strings).
function nextFlight(html) {
  let txt = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)) {
    try { txt += JSON.parse('"' + m[1] + '"'); } catch {}
  }
  return txt;
}
// Pull every JSON object that starts at `"key":{` out of a text, by matching braces.
function objectsAfter(txt, key) {
  const outList = [];
  let at = 0;
  while ((at = txt.indexOf('"' + key + '":{', at)) >= 0) {
    let i = txt.indexOf('{', at), depth = 0, inStr = false, esc = false, j = i;
    for (; j < txt.length; j++) {
      const c = txt[j];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) break; }
    }
    try { outList.push(JSON.parse(txt.slice(i, j + 1))); } catch {}
    at = j;
  }
  return outList;
}


// Read a story video's header (first bytes only): real length, codec, size and decoder settings.
async function partHeader(u, referer) {
  const r = await fetch(u, { headers: { 'user-agent': DESKTOP_UA, referer, range: 'bytes=0-262143' } });
  if (!r.ok && r.status !== 206) return { ok: false, status: r.status };
  let b = new Uint8Array(await r.arrayBuffer());
  const total = Number((r.headers.get('content-range') || '').split('/')[1]) || b.length;
  const find = (tag) => { for (let i = 4; i < b.length - 4; i++) if (b[i] === tag.charCodeAt(0) && b[i + 1] === tag.charCodeAt(1) && b[i + 2] === tag.charCodeAt(2) && b[i + 3] === tag.charCodeAt(3)) return i - 4; return -1; };
  if (find('mvhd') < 0 && total > b.length && total < 60e6) {
    // moov at the end: take the whole (small) file
    const full = await fetch(u, { headers: { 'user-agent': DESKTOP_UA, referer } });
    b = new Uint8Array(await full.arrayBuffer());
  }
  const u32 = (o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const u16 = (o) => (b[o] << 8) | b[o + 1];
  const mv = find('mvhd'); if (mv < 0) return { ok: false, status: r.status, bytes: total };
  const ver = b[mv + 8];
  const scale = u32(mv + (ver ? 28 : 20)), dur = ver ? u32(mv + 36) : u32(mv + 24);
  // first video sample entry (avc1/hvc1/hev1)
  let sd = -1, at = 0;
  while ((at = find.call(null, 'stsd')) >= 0 && sd < 0) { sd = at; break; }
  let codec = '', w = 0, h = 0, hash = '';
  for (let i = 0; i < b.length - 8; i++) {
    if (b[i] !== 97 && b[i] !== 104) continue;
    const t = String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
    if (t === 'avc1' || t === 'hvc1' || t === 'hev1' || t === 'avc3') {
      const start = i - 4, size = u32(start);
      if (size < 86 || size > 4096) continue;
      codec = t; w = u16(start + 32); h = u16(start + 34);
      // Only the decoder settings (avcC / hvcC). The boxes beside it carry each part's own bitrate and would never match.
      let cfg = b.slice(start + 86, start + size);
      for (let o = 0; o + 8 <= cfg.length;) { const n = ((cfg[o] << 24) | (cfg[o + 1] << 16) | (cfg[o + 2] << 8) | cfg[o + 3]) >>> 0; if (n < 8 || o + n > cfg.length) break; if (/^(avcC|hvcC)$/.test(String.fromCharCode(...cfg.slice(o + 4, o + 8)))) { cfg = cfg.slice(o, o + n); break; } o += n; }
      hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', cfg))).slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('');
      break;
    }
  }
  return { ok: true, seconds: scale ? +(dur / scale).toFixed(3) : 0, codec, w, h, cfg: hash, bytes: total };
}
// Read a picture's real size from its first bytes (JPEG / PNG / WebP / HEIC box), plus its file size.
async function imageHeader(u, referer) {
  const r = await fetch(u, { headers: { 'user-agent': DESKTOP_UA, referer, range: 'bytes=0-131071' } });
  if (!r.ok && r.status !== 206) return { ok: false, status: r.status };
  const b = new Uint8Array(await r.arrayBuffer());
  const total = Number((r.headers.get('content-range') || '').split('/')[1]) || Number(r.headers.get('content-length')) || b.length;
  const type = r.headers.get('content-type') || '';
  const u16 = (o) => (b[o] << 8) | b[o + 1], u32 = (o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  let w = 0, h = 0, format = '';
  if (b[0] === 0xff && b[1] === 0xd8) {
    format = 'JPEG';
    for (let i = 2; i < b.length - 9;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { h = u16(i + 5); w = u16(i + 7); break; }
      i += 2 + u16(i + 2);
    }
  } else if (b[0] === 0x89 && b[1] === 0x50) { format = 'PNG'; w = u32(16); h = u32(20); }
  else if (String.fromCharCode(...b.slice(8, 12)) === 'WEBP') {
    format = 'WebP';
    const kind = String.fromCharCode(...b.slice(12, 16));
    if (kind === 'VP8 ') { w = (b[26] | (b[27] << 8)) & 0x3fff; h = (b[28] | (b[29] << 8)) & 0x3fff; }
    else if (kind === 'VP8L') { const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24); w = (v & 0x3fff) + 1; h = ((v >> 14) & 0x3fff) + 1; }
    else if (kind === 'VP8X') { w = 1 + (b[24] | (b[25] << 8) | (b[26] << 16)); h = 1 + (b[27] | (b[28] << 8) | (b[29] << 16)); }
  } else {
    // HEIC/AVIF: the 'ispe' box holds the size
    for (let i = 4; i < b.length - 16; i++) if (b[i] === 0x69 && b[i + 1] === 0x73 && b[i + 2] === 0x70 && b[i + 3] === 0x65) { w = u32(i + 8); h = u32(i + 12); format = 'HEIF'; break; }
  }
  return { ok: !!w, w, h, format, type, bytes: total };
}

// Snapchat cuts a long video into parts of a fixed length (about 10 s, or 60 s); the parts follow
// each other and share the same encoder settings. A part shorter than the cut length ends the video.
function storyGroups(items) {
  const full = (sec) => (sec >= 9.5 && sec <= 10.6) || (sec >= 59 && sec <= 60.8);
  const groups = []; let cur = [];
  const close = () => { if (cur.length > 1) groups.push(cur.map((x) => x.order)); cur = []; };
  for (const it of items) {
    if (it.type !== 'video' || !it.head || !it.head.ok) { close(); continue; }
    const last = cur[cur.length - 1];
    if (last && full(last.head.seconds) && last.head.cfg === it.head.cfg && last.head.codec === it.head.codec && last.head.w === it.head.w && last.head.h === it.head.h) cur.push(it);
    else { close(); cur = [it]; }
  }
  close();
  return groups;
}


// Profile picture: Snapchat shows it through a resizing proxy (/aps/bolt/<base64 of the original>);
// take the original it points to, and keep whichever of the two is really bigger.
async function snapProfile(env, flight, user, title, html) {
  const pick = (k) => { const m = flight.match(new RegExp('"' + k + '":"(https:[^"]+)"')); return m ? m[1] : ''; };
  // The page gives the profile picture through Snapchat's image proxy with a resize to 90 px
  // (…/aps/bolt/<base64 of the original>._RS0,90_FMjpeg). Ask for the same picture without the
  // shrink, and the original it points to; then keep whichever is really biggest.
  // (The og:image "preview/facebook.jpg" is a share card, not the profile picture: not used.)
  const raw = pick('profilePictureUrl');
  const candidates = [];
  if (raw) {
    const m = raw.match(/^(.*\/aps\/bolt(?:_web)?\/[A-Za-z0-9_-]+)(\._[^?]*)?(\?.*)?$/);
    if (m) {
      try {
        const b64 = m[1].split('/').pop();
        const inner = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4));
        if (/^https:\/\/[a-z0-9.-]*sc-cdn\.net\//.test(inner)) candidates.push(inner);
      } catch {}
      candidates.push(m[1] + '._FMjpeg' + (m[3] || ''), m[1] + '._RS0,2048_FMjpeg' + (m[3] || ''), m[1] + (m[3] || ''));
    }
    candidates.push(raw);
  }
  let best = null; const tried = [];
  for (const u of [...new Set(candidates)]) {
    let h; try { h = await imageHeader(u, 'https://www.snapchat.com/'); } catch { h = null; }
    tried.push({ u: u.slice(0, 140), w: h && h.w, h: h && h.h, bytes: h && h.bytes, format: h && h.format, status: h && h.status });
    // A real picture, biggest in pixels, then in bytes (more detail at the same size).
    if (h && h.ok && (!best || h.w * h.h > best.head.w * best.head.h || (h.w * h.h === best.head.w * best.head.h && h.bytes > best.head.bytes))) best = { u, head: h };
  }
  if (env.__debug5) {
    const raw = pick('profilePictureUrl');
    const m = raw.match(/\/aps\/bolt(?:_web)?\/([A-Za-z0-9_-]+)(.*)$/);
    let inner = ''; try { inner = m ? atob(m[1].replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((m[1].length + 3) % 4)) : ''; } catch {}
    return { tried, full: raw, afterBase64: m ? m[2] : '', inner };
  }
  if (false) return { tried, raw: { profilePictureUrl: pick('profilePictureUrl').slice(0, 200), squareHero: pick('squareHeroImageUrl').slice(0, 200), og: og.slice(0, 200) } };
  const name = title || user;
  if (!best) return { name };
  const ext = best.head.format === 'PNG' ? 'png' : best.head.format === 'WebP' ? 'webp' : 'jpg';
  return { name, avatar: { token: await sign(env, { u: best.u, c: '', r: 'https://www.snapchat.com/', n: safeName('snap ' + user + ' profile') + '.' + ext, t: best.head.type || 'image/jpeg' }), w: best.head.w, h: best.head.h, bytes: best.head.bytes, format: best.head.format } };
}

// Public story of a public profile: what Snapchat itself shows on snapchat.com to anyone, no login.
async function snapStory(env, { user, sid, page: given }) {
  const why = [];
  if (env.__debug) {
    const pageU = given || ('https://www.snapchat.com/add/' + encodeURIComponent(user));
    const res = {};
    for (const [name, ua] of [['desktop', DESKTOP_UA], ['phone', UA]]) {
      const r = await fetch(pageU, { headers: { 'user-agent': ua, 'accept-language': 'en-US,en;q=0.9', accept: 'text/html' } });
      const h = await r.text();
      const count = (re) => (h.match(re) || []).length;
      const around = (k) => { const i = h.indexOf(k); return i < 0 ? '' : h.slice(Math.max(0, i - 160), i + 160).replace(/https?:\/\/[^"\\ ]{20,}/g, (m) => m.slice(0, 40) + '…'); };
      res[name] = { status: r.status, final: r.url, len: h.length, scCdn: count(/sc-cdn\.net/g), mp4: count(/\.mp4/g), snapList: count(/snapList/g), mediaUrl: count(/mediaUrl/g), storyKey: count(/"story"/gi), videoObj: count(/VideoObject/g), nextF: count(/__next_f/g),
        near_mediaUrl: around('mediaUrl'), near_story: around('"story'), near_cdn: around('sc-cdn.net') };
    }
    return out({ ok: false, debug: true, page: pageU, user, sid, res });
  }
  // A story link is opened exactly where Snapchat points it; a profile link opens the profile.
  const page = given || ('https://www.snapchat.com/add/' + encodeURIComponent(user) + (sid ? '/' + encodeURIComponent(sid) : ''));
  let res;
  try { res = await fetch(page, { headers: { 'user-agent': DESKTOP_UA, 'accept-language': 'en-US,en;q=0.9', accept: 'text/html' } }); }
  catch (e) { return fail('tech', 200, 'fetch failed: ' + (e && e.message)); }
  why.push('profile ' + res.status);
  if (res.status >= 500) return fail('tech', 200, why.join(' | '));
  if (!res.ok) return fail('notpublic', 200, why.join(' | '));
  const html = await res.text();
  // Current pages: the story is a "playback" of kind "story" with its items in order.
  const flight = nextFlight(html);
  const plays = objectsAfter(flight, 'playback').filter((p) => p && p.kind === 'story' && p.sequence && Array.isArray(p.sequence.items) && p.sequence.items.length);
  if (env.__debug6) {
    // Every "playback" on the page whatever its kind, and every key that sounds like a story list.
    const all = objectsAfter(flight, 'playback');
    const keys = {};
    for (const k of ['storyList', 'curatedHighlights', 'spotlightHighlights', 'savedStories', 'highlights', 'publicStories', 'snapList', 'stories', 'expir', 'ttl', 'endTime', 'expiresAt']) keys[k] = (flight.match(new RegExp('"' + k, 'g')) || []).length;
    return out({ ok: false, debug: true, page, playbacks: all.map((p) => ({ kind: p.kind, title: p.title, dateMs: p.dateMs, n: p.sequence && p.sequence.items ? p.sequence.items.length : 0, itemKeys: p.sequence && p.sequence.items && p.sequence.items[0] ? Object.keys(p.sequence.items[0]) : [], base: p.snapPathBase })), keys, flightLen: flight.length });
  }
  if (env.__debug4) {
    const keys = ['profilePictureUrl', 'profilePicture', 'squareHeroImageUrl', 'heroImage', 'bitmoji', 'avatar', 'snapcodeImageUrl', 'displayName', 'subscriberCount', 'publicProfileInfo', 'title', 'dateMs'];
    const near = {};
    for (const k of keys) { const i = flight.indexOf('"' + k); near[k] = i < 0 ? null : flight.slice(i, i + 200).replace(/https?:\/\/[^"\\ ]{30,}/g, (m) => m.slice(0, 70) + '…'); }
    return out({ ok: false, debug: true, page, flightLen: flight.length, plays: plays.map((p) => ({ title: p.title, dateMs: p.dateMs, n: p.sequence.items.length, kinds: p.sequence.items.map((x) => x.kind[0]).join(''), base: p.snapPathBase })), near });
  }
  if (env.__debug3) {
    // Every field of every story item, and every Snapchat media address anywhere in the page, to see all versions offered.
    const urls = [...new Set((flight + html).match(/https:\/\/[a-z0-9.-]*sc-cdn\.net\/[^"'\\\s<>]+/g) || [])];
    return out({ ok: false, debug: true, items: plays.flatMap((p) => p.sequence.items.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 90) : v])))),
      playbackKeys: plays.map((p) => Object.keys(p)), urls: urls.map((u) => u.slice(0, 110)), urlCount: urls.length });
  }
  if (env.__debug2) return out({ ok: false, debug: true, flightLen: flight.length, playbacks: plays.length, first: plays[0] ? { keys: Object.keys(plays[0]), n: plays[0].sequence.items.length, item: Object.fromEntries(Object.entries(plays[0].sequence.items[0]).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 60) : v])) } : null, ids: plays.map((p) => p.sequence.items.map((x) => (x.id || '').slice(-12))) });
  if (plays.length) {
    const own = (sid && plays.find((p) => p.sequence.items.some((x) => x.id === sid))) || null;
    // The link's own snap isn't shown to the public (ended, or friends only), but the account has others: show those, and say so.
    const linkMissing = !!(sid && !own && /^[A-Za-z0-9_-]{30,}$/.test(sid));
    // The page carries today's story and every highlight as the same kind of record. Only today's story has a snapPathBase
    // (checked on a live profile, 22 Dec 2026: 1 with it, 23 highlights without).
    const isLive = (p) => !!p.snapPathBase;
    const section = async (p, n) => {
      const items = [];
      for (const [i, x] of p.sequence.items.entries()) {
        const src = x.src || x.url || x.media?.src || x.mediaUrl;
        if (!src) continue;
        const video = /video/i.test(x.kind || x.type || '');
        const poster = x.posterSrc || x.poster || x.thumbnail || x.preview || '';
        const base = safeName('snap ' + user + (isLive(p) ? ' story' : ' highlight ' + n) + ' ' + String(i + 1).padStart(2, '0')) || 'snap';
        const tok = (u, ext, type) => sign(env, { u, c: '', r: 'https://www.snapchat.com/', n: base + ext, t: type });
        items.push({
          type: video ? 'video' : 'image', id: x.id || '', own: !!(sid && x.id === sid), src, poster,
          token: await tok(src, video ? '.mp4' : '.jpg', video ? 'video/mp4' : 'image/jpeg'),
          preview: poster ? await tok(poster, '.jpg', 'image/jpeg') : ''
        });
      }
      return { title: String(p.title || '').replace(/\s+/g, ' ').trim().slice(0, 120), date: Number(p.dateMs) || 0, own: p === own, items };
    };
    const live = [], highlights = [];
    for (const p of plays) { const x = await section(p, highlights.length + 1); if (x.items.length) (isLive(p) ? live : highlights).push(x); }
    if (!live.length && !highlights.length) return fail('tech', 200, 'story items had no media');
    if (env.__versions) { // TEMP: which public versions of the same story file exist
      const vids = highlights.flatMap((h) => h.items).filter((x) => x.type === 'video'), pics = highlights.flatMap((h) => h.items).filter((x) => x.type === 'image'), rows = [];
      const cut = (it) => { const u = new URL(it.src), seg = u.pathname.split('/').pop().split('.'); return { v: seg[1], id: seg[0], tail: seg[2] ? '.' + seg[2] : '', dir: u.origin + u.pathname.slice(0, u.pathname.lastIndexOf('/') + 1), uc: u.searchParams.get('uc') }; };
      const tryOne = async (it, v, img) => { const c = cut(it), full = v === 'page' ? it.src : c.dir + c.id + (v ? '.' + v : '') + c.tail + (c.uc ? '?uc=' + c.uc : ''); let h; try { h = await (img ? imageHeader : partHeader)(full, 'https://www.snapchat.com/'); } catch (e) { h = { ok: false, status: 'err' }; } rows.push([img ? 'pic' : 'vid', c.v, v, h.ok ? h.w + 'x' + h.h + ' ' + (h.codec || h.format) + ' ' + h.bytes : 'no ' + h.status]); };
      const lv = (live[0] || { items: [] }).items.filter((x) => x.type === 'video');
      if (lv[0]) for (const v of ['page', '1', '2', '3', '25', '28', '29', '1030', '1036', '1100', '1321', '1323']) await tryOne(lv[0], v);
      if (lv[3]) await tryOne(lv[3], '27');
      for (const it of [vids[4], vids[Math.floor(vids.length / 2)], vids[vids.length - 1]].filter(Boolean)) for (const v of ['page', '27']) await tryOne(it, v);
      for (const it of [pics[0], pics[Math.floor(pics.length / 2)], pics[pics.length - 1]].filter(Boolean)) for (const v of ['page', '1023', '27', '410', '1306']) await tryOne(it, v, true);
      return out({ ok: true, rows });
    }
    if (env.__probe || env.__test || env.__probe3) {
      // Checks only: the first story's files, few enough for one request.
      const items = (live[0] || highlights[0]).items.slice(0, 20).map((x, i) => ({ ...x, order: i + 1 }));
      await Promise.all(items.map(async (it) => { try { it.head = it.type === 'video' ? await partHeader(it.src, 'https://www.snapchat.com/') : await imageHeader(it.src, 'https://www.snapchat.com/'); } catch (e) { it.head = { ok: false, error: String(e && e.message) }; } }));
      const groups = storyGroups(items);
      if (env.__test) return mergeTest(env, items, groups);
      return out({ ok: true, probe: true, live: live.map((x) => x.items.length), highlights: highlights.map((x) => x.items.length), groups, rows: items.map((x) => ({ order: x.order, type: x.type, head: x.head })) });
    }
    const profile = await snapProfile(env, flight, user, (live[0] || {}).title, html);
    if (env.__debug5) return out({ ok: false, debug: true, profile });
    // The files' details (length, size, how to join) are asked for by the page, one story at a time: /snap/info and /snap/group.
    // One request can open 50 files at most, and a big account has hundreds.
    return out({ ok: true, source: 'snap', kind: 'story', id: sid || user, author: user, authorName: profile.name || user, desc: '', cover: profile.avatar ? profile.avatar.token : '', seconds: 0, video: null, audio: null, images: [],
      live: live.length ? { ...live[0], items: live.flatMap((x) => x.items), own: live.some((x) => x.own) } : null, highlights, exact: !!own, linkMissing, profile });
  }
  // The story sits in one of the page's JSON blocks; find the object that holds a snapList.
  const findList = (o, d = 0) => {
    if (!o || typeof o !== 'object' || d > 14) return null;
    if (Array.isArray(o.snapList) && o.snapList.length && o.snapList[0] && o.snapList[0].snapUrls) return o;
    for (const k of Object.keys(o)) { const r = findList(o[k], d + 1); if (r) return r; }
    return null;
  };
  const findProfile = (o, d = 0) => {
    if (!o || typeof o !== 'object' || d > 14) return null;
    if (o.publicProfileInfo || (o.userInfo && o.userInfo.displayName)) return o;
    for (const k of Object.keys(o)) { const r = findProfile(o[k], d + 1); if (r) return r; }
    return null;
  };
  let storyObj = null, prof = null, blocks = 0;
  for (const m of html.matchAll(/<script[^>]*type="application\/(?:ld\+)?json"[^>]*>([\s\S]*?)<\/script>/g)) {
    blocks++;
    let j; try { j = JSON.parse(m[1]); } catch { continue; }
    // Prefer the open story over saved highlights: look under a "story" key first.
    storyObj = storyObj || (j && findList(j?.props?.pageProps?.story || null)) || null;
    if (!storyObj) { const any = findList(j); if (any && !/highlight/i.test(JSON.stringify(Object.keys(any)).slice(0, 200))) storyObj = any; }
    prof = prof || findProfile(j);
  }
  // Pages built with streamed data: the JSON sits inside script text, escaped.
  if (!storyObj) {
    for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g)) {
      const txt = m[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      const at = txt.indexOf('"snapList"');
      if (at < 0) continue;
      const start = txt.lastIndexOf('{', at);
      for (let end = txt.indexOf('}', at); end > 0 && end < txt.length; end = txt.indexOf('}', end + 1)) {
        try { const o = JSON.parse(txt.slice(start, end + 1)); if (o.snapList) { storyObj = o; break; } } catch {}
      }
      if (storyObj) break;
    }
  }
  // Newer pages: the story's snaps are listed as schema.org Video/Image objects.
  if (!storyObj) {
    const media = [], types = new Set();
    const walk = (o, d = 0) => {
      if (!o || typeof o !== 'object' || d > 12) return;
      if (Array.isArray(o)) { o.forEach((x) => walk(x, d + 1)); return; }
      const t = String(o['@type'] || ''); if (t) types.add(t);
      const url = typeof o.contentUrl === 'string' ? o.contentUrl : '';
      if (url && /sc-cdn\.net|snapchat/.test(url)) {
        const dm = /PT(?:(\d+)M)?([\d.]+)S/.exec(o.duration || '');
        media.push({ type: /image/i.test(t) || /image/i.test(o.encodingFormat || '') ? 'image' : 'video', url, thumb: (Array.isArray(o.thumbnailUrl) ? o.thumbnailUrl[0] : o.thumbnailUrl) || '',
          ts: o.uploadDate ? Math.round(Date.parse(o.uploadDate) / 1000) || 0 : 0, dur: dm ? (Number(dm[1] || 0) * 60 + Number(dm[2])) : 0, w: Number(o.width) || 0, h: Number(o.height) || 0 });
      }
      for (const k of Object.keys(o)) walk(o[k], d + 1);
    };
    for (const m of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) { try { walk(JSON.parse(m[1])); } catch {} }
    const seen = new Set(); const uniq = media.filter((x) => !seen.has(x.url) && seen.add(x.url));
    if (uniq.length) {
      storyObj = { snapList: uniq.map((x) => ({ snapMediaType: x.type === 'image' ? 0 : 1, snapUrls: { mediaUrl: x.url, mediaPreviewUrl: { value: x.thumb } }, timestampInSec: { value: x.ts }, dur: x.dur, w: x.w, h: x.h })) };
    } else why.push('ld types: ' + ([...types].join(',') || 'none'));
  }
  if (!storyObj) {
    const marks = ['__NEXT_DATA__', '__next_f', 'snapList', 'snapUrls', 'mediaUrl', 'ld+json', 'publicProfileInfo', 'spotlightHighlights', 'curatedHighlights'].filter((k) => html.includes(k));
    const isProfile = /ProfilePage|Person/.test(why.join(' ')) || html.includes('publicProfileInfo') || html.includes('userInfo');
    return fail(isProfile ? 'nostory' : 'notpublic', 200, why.join(' | ') + ' | blocks ' + blocks + ', found: ' + (marks.join(',') || 'none'));
  }
  const pp = { story: storyObj, userProfile: prof || {} };
  let list = pp.story?.snapList || [];
  if (!list.length) return fail('nostory', 200, why.join(' | '));
  if (sid) { const one = list.filter((x) => x?.snapId?.value === sid); if (one.length) list = one; }
  const name = pp.userProfile?.publicProfileInfo?.title || pp.userProfile?.userInfo?.displayName || user;
  const items = [];
  for (const [i, x] of list.slice(0, 60).entries()) {
    const media = x?.snapUrls?.mediaUrl;
    if (!media) continue;
    const photo = x.snapMediaType === 0;
    const ts = x?.timestampInSec?.value || '';
    const base = safeName('snap ' + user + ' ' + (ts || i + 1)) || 'snap';
    const preview = photo ? media : (x?.snapUrls?.mediaPreviewUrl?.value || '');
    items.push({
      type: photo ? 'image' : 'video',
      ts: Number(x?.timestampInSec?.value) || 0, dur: Number(x.dur) || 0, w: x.w || 0, h: x.h || 0,
      token: await sign(env, { u: media, c: '', r: 'https://www.snapchat.com/', n: base + (photo ? '.jpg' : '.mp4'), t: photo ? 'image/jpeg' : 'video/mp4' }),
      preview: preview ? await sign(env, { u: preview, c: '', r: 'https://www.snapchat.com/', n: base + '.jpg', t: 'image/jpeg' }) : ''
    });
  }
  if (!items.length) return fail('nostory', 200, 'empty');
  // ?probe=1: check that the first file really comes through (used for testing).
  if (env.__probe) {
    const t0 = await unsign(env, items[0].token);
    const r = await fetch(t0.u, { headers: { 'user-agent': DESKTOP_UA, referer: t0.r, range: 'bytes=0-1023' } });
    return out({ ok: true, probe: true, count: items.length, times: items.map((x) => [x.type[0], x.ts, x.dur, x.w + 'x' + x.h]), status: r.status, type: r.headers.get('content-type'), range: r.headers.get('content-range'), host: new URL(t0.u).hostname, allowed: FILE_HOSTS.test(new URL(t0.u).hostname) });
  }
  return out({ ok: true, source: 'snap', kind: 'story', id: sid || user, author: user, authorName: name, desc: '', cover: items[0].preview || (items[0].type === 'image' ? items[0].token : ''), seconds: 0, video: null, audio: null, images: [], items });
}

// ---- Production self-test: join a real public story's parts here, then measure the result ----
function inspectMp4(buf) {
  const mp4 = MP4Box.createFile();
  let info = null; const samples = { v: [], a: [] };
  mp4.onReady = (i) => {
    info = i;
    if (i.videoTracks[0]) mp4.setExtractionOptions(i.videoTracks[0].id, 'v', { nbSamples: 1e6 });
    if (i.audioTracks[0]) mp4.setExtractionOptions(i.audioTracks[0].id, 'a', { nbSamples: 1e6 });
    mp4.start();
  };
  mp4.onSamples = (id, user, list) => { for (const x of list) samples[user].push({ cts: x.cts, dts: x.dts, dur: x.duration, ts: x.timescale, key: x.is_sync, size: x.size }); };
  buf.fileStart = 0; mp4.appendBuffer(buf); mp4.flush();
  if (!info) return { ok: false };
  const gaps = (list) => {
    let max = 0, overlaps = 0;
    const sorted = list.slice().sort((a, b) => a.cts - b.cts);
    for (let i = 1; i < sorted.length; i++) { const d = (sorted[i].cts - (sorted[i - 1].cts + sorted[i - 1].dur)) / sorted[i].ts; if (d > max) max = d; if (d < -1e-6) overlaps++; }
    return { maxGapSec: +max.toFixed(4), overlaps };
  };
  const v = info.videoTracks[0], a = info.audioTracks[0];
  return {
    ok: true, seconds: +(info.duration / info.timescale).toFixed(3),
    video: v ? { codec: v.codec, w: v.video.width, h: v.video.height, frames: v.nb_samples, seconds: +(v.duration / v.timescale).toFixed(3), fps: +(v.nb_samples / (v.duration / v.timescale)).toFixed(2), keyframes: samples.v.filter((x) => x.key).length, ...gaps(samples.v) } : null,
    audio: a ? { codec: a.codec, rate: a.audio.sample_rate, channels: a.audio.channel_count, frames: a.nb_samples, seconds: +(a.duration / a.timescale).toFixed(3), ...gaps(samples.a) } : null
  };
}
async function mergeTest(env, items, groups) {
  const t0 = Date.now();
  const g = groups[env.__test.group];
  if (!g) return out({ ok: false, test: 'merge', error: 'no split video found in this story', groups });
  const parts = [];
  for (const order of g) {
    const it = items.find((x) => x.order === order);
    const t = await unsign(env, it.token);
    const r = await fetch(t.u, { headers: { 'user-agent': DESKTOP_UA, referer: t.r } });
    if (!r.ok) return out({ ok: false, test: 'merge', error: 'part ' + order + ' not fetched (' + r.status + ')' });
    const buf = await r.arrayBuffer();
    parts.push({ order, buf, report: { order, bytes: buf.byteLength, ...inspectMp4(buf.slice(0)) } });
  }
  let merged;
  try { merged = mergeParts(parts.map((p) => p.buf)); }
  catch (e) { return out({ ok: false, test: 'merge', error: (e && (e.code || e.message)) + ' ' + (e && e.detail || ''), parts: parts.map((p) => p.report) }); }
  const ab = merged.buffer;
  if (env.__test.file) {
    return new Response(ab, { headers: { 'content-type': 'video/mp4', 'content-disposition': 'attachment; filename="snap_story_joined_test.mp4"', 'cache-control': 'no-store' } });
  }
  const result = inspectMp4(ab.slice(0));
  const sumParts = parts.reduce((t, p) => t + (p.report.seconds || 0), 0);
  return out({
    ok: true, test: 'merge', ms: Date.now() - t0, order: g,
    parts: parts.map((p) => p.report),
    output: { bytes: ab.byteLength, ...result },
    check: {
      partsSeconds: +sumParts.toFixed(3), outputSeconds: result.seconds, differenceSec: +(result.seconds - sumParts).toFixed(3),
      frames: { parts: parts.reduce((t, p) => t + (p.report.video ? p.report.video.frames : 0), 0), output: result.video ? result.video.frames : 0 },
      audioFrames: { parts: parts.reduce((t, p) => t + (p.report.audio ? p.report.audio.frames : 0), 0), output: result.audio ? result.audio.frames : 0 }
    }
  });
}

// ---- POST /api/dl/snap/info { tokens }: what each file really is, read from its first bytes. A few at a time. ----
const readBody = async (request) => { try { const t = await request.text(); return t.length < 400000 ? JSON.parse(t) : null; } catch { return null; } };
async function snapInfo(request, env) {
  const b = await readBody(request);
  if (!b || !Array.isArray(b.tokens) || !b.tokens.length || b.tokens.length > 15) return fail('link', 400);
  const heads = await Promise.all(b.tokens.map(async (token) => {
    try {
      const t = await unsign(env, token);
      if (!t || typeof t.u !== 'string' || !FILE_HOSTS.test(new URL(t.u).hostname)) return { ok: false };
      return t.t === 'video/mp4' ? await partHeader(t.u, t.r) : await imageHeader(t.u, t.r);
    } catch { return { ok: false }; }
  }));
  return out({ ok: true, heads });
}
// ---- POST /api/dl/snap/group { items: [{ t, head }] }: which videos of one story are parts of one long video. ----
async function snapGroup(request, env) {
  const b = await readBody(request);
  if (!b || !Array.isArray(b.items) || !b.items.length || b.items.length > 300) return fail('link', 400);
  const items = [];
  for (const [i, x] of b.items.entries()) {
    const t = await unsign(env, x && x.t).catch(() => null);
    if (!t || typeof t.u !== 'string') return fail('expired', 410);
    items.push({ order: i + 1, src: t.u, name: t.n || '', type: t.t === 'video/mp4' ? 'video' : 'image', head: x.head && typeof x.head === 'object' ? x.head : null });
  }
  const groups = storyGroups(items), name = (o) => String(items[o - 1].name).replace(/\.mp4$/, '');
  const seal = (list, n) => sign(env, { parts: list.map((v) => v.src), r: 'https://www.snapchat.com/', n: n + '.mp4', bytes: list.reduce((t, v) => t + (Number(v.head && v.head.bytes) || 0), 0) });
  const groupTokens = await Promise.all(groups.map((g) => seal(g.map((o) => items[o - 1]), name(g[0]) + '-' + String(g[g.length - 1]).padStart(2, '0'))));
  // The whole story as one video: only when every video in it has the same format (nothing is re-encoded).
  const all = items.filter((x) => x.type === 'video'), vids = all.filter((x) => x.head && x.head.ok), a = vids[0] && vids[0].head;
  const joinable = vids.length > 1 && vids.length === all.length && vids.every(({ head: h }) => h.cfg === a.cfg && h.codec === a.codec && h.w === a.w && h.h === a.h);
  return out({ ok: true, groups, groupTokens, storyToken: joinable && vids.length <= 45 ? await seal(vids, name(1) + ' full') : '', storyInfo: { videos: all.length, joinable, seconds: +vids.reduce((t, v) => t + (Number(v.head.seconds) || 0), 0).toFixed(3) } });
}

// ---- /api/dl/snap/merge?t=<token>: the parts of one split story video, joined here into one MP4 ----
// Worker limits: 128 MB memory per request. Parts + joined file both sit in memory, so the join is
// done here up to MERGE_MAX bytes of parts; above that the page joins them in the browser instead.
const MERGE_MAX = 40 * 1024 * 1024;
async function snapMerge(request, env, url) {
  let t = null;
  try { t = await unsign(env, url.searchParams.get('t')); } catch { t = null; }
  if (!t || !Array.isArray(t.parts) || t.parts.length < 2) return fail('expired', 410);
  const list = t.parts.map((x) => { try { return new URL(x); } catch { return null; } });
  if (list.some((x) => !x || x.protocol !== 'https:' || !FILE_HOSTS.test(x.hostname))) return fail('host', 403);
  if ((t.bytes || 0) > MERGE_MAX) return fail('too-big', 413, 'parts ' + t.bytes + ' bytes');
  const bufs = [];
  let total = 0;
  for (let i = 0; i < list.length; i++) {
    let r;
    try { r = await fetch(list[i].toString(), { headers: { 'user-agent': DESKTOP_UA, referer: t.r || 'https://www.snapchat.com/' } }); } catch (e) { r = null; }
    if (!r || !r.ok) return fail('part', 502, 'part ' + (i + 1) + ' not available (' + (r ? r.status : 'no answer') + ')');
    const b = await r.arrayBuffer();
    total += b.byteLength;
    if (total > MERGE_MAX) return fail('too-big', 413, 'parts over ' + MERGE_MAX + ' bytes');
    bufs.push(b);
  }
  let m;
  try { m = mergeParts(bufs); }
  catch (e) { return fail(e && e.code === 'mismatch' ? 'mismatch' : 'merge', 422, (e && (e.code || e.message)) + ' ' + ((e && e.detail) || '')); }
  const name = t.n || 'snap_story.mp4';
  return new Response(m.buffer, {
    headers: {
      'content-type': 'video/mp4', 'content-length': String(m.buffer.byteLength),
      'content-disposition': (url.searchParams.get('inline') ? 'inline' : 'attachment') + '; filename="' + name.replace(/[^\x20-\x7e]/g, '_') + '"; filename*=UTF-8\'\'' + encodeURIComponent(name),
      'x-merge-parts': String(m.parts), 'x-merge-seconds': m.seconds.toFixed(3), 'x-merge-size': m.w + 'x' + m.h, 'x-merge-codec': m.codec,
      'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff'
    }
  });
}

export { sign, unsign, imageHeader, partHeader, safeName };
