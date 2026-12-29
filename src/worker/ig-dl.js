// Instagram download (lukahere.com/ig): public content only, as Instagram shows it to a logged-out visitor.
// No login, no account, nothing stored: files are passed through /api/dl/file like the other tools.

const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
import { sign, unsign, imageHeader, partHeader, safeName } from './tiktok-dl.js';

// The id instagram.com's own web page sends with its public requests (visible in any browser).

const out = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

import { parseMpd, best, muxAV, grab } from './ig-dash.js';

// The post's own public page, as Instagram shows it to any visitor without an account: it lists every version of each video
// (picture and sound apart) and each picture at its full size. Which versions are listed depends on the browser asking: Chrome gets
// the fullest (VP9, up to 1080p at 60 frames), Safari what an iPhone plays as it is (H.264).
// If Instagram doesn't show the page, nothing is retried and the usual file stays.
const SAFARI_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const IG_FILE = /^https:\/\/([a-z0-9.-]+\.)?(cdninstagram\.com|fbcdn\.net)\//i;
export function mediaOf(html, code) {
  const mark = '"code":"' + code + '"', open = '<script type="application/json"'; let found = null;
  const walk = (v, d) => {
    if (found || !v || typeof v !== 'object' || d > 45) return;
    if (v.code === code && (v.video_dash_manifest || v.video_versions || v.carousel_media || (v.image_versions2 && v.user))) { found = v; return; }
    for (const k in v) walk(v[k], d + 1);
  };
  for (let at = html.indexOf(open); at >= 0 && !found; at = html.indexOf(open, at + 1)) {
    const from = html.indexOf('>', at) + 1, to = html.indexOf('</script>', from); if (to < 0) break;
    const text = html.slice(from, to); if (!text.includes(mark)) continue;
    try { walk(JSON.parse(text), 0); } catch { /* not this one */ }
  }
  return found;
}
async function postPage(code, ua) {
  try {
    const r = await fetch('https://www.instagram.com/p/' + code + '/', { redirect: 'manual', headers: { 'user-agent': ua, accept: 'text/html', 'accept-language': 'en-US,en;q=0.9', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', 'sec-fetch-site': 'none' } });
    if (r.status !== 200) { r.body?.cancel().catch(() => {}); return { why: 'page ' + r.status }; }
    const media = mediaOf(await r.text(), code);
    return media ? { media, list: media.carousel_media && media.carousel_media.length ? media.carousel_media : [media] } : { why: 'no post in page' };
  } catch { return { why: 'page fetch' }; }
}
const pictureOf = (m) => ((m.image_versions2 && m.image_versions2.candidates || []).map((x) => x.url).find((u) => IG_FILE.test(u || ''))) || '';
/** The page's post in the shape its embed has, for one whose embed gives nothing (or not its video). */
function asEmbed(media) {
  const one = (m) => ({ is_video: !!(m.video_versions || m.video_dash_manifest), video_url: (m.video_versions || []).map((x) => x.url).find((u) => IG_FILE.test(u || '')) || '', display_url: pictureOf(m) || m.display_uri || '' });
  const list = media.carousel_media || [];
  return { ...one(media), owner: { username: (media.user && media.user.username) || '', profile_pic_url: (media.user && media.user.profile_pic_url) || '' }, product_type: media.product_type, video_duration: 0, edge_media_to_caption: { edges: media.caption && media.caption.text ? [{ node: { text: media.caption.text } }] : [] }, ...(list.length ? { edge_sidecar_to_children: { edges: list.map((m) => ({ node: one(m) })) } } : {}) };
}
/** The fullest version one manifest lists, with its sound. (AV1 is left: many phones can't play it.) */
export function topOf(manifest, only) {
  if (!manifest) return null;
  const d = parseMpd(manifest), reps = d.reps.filter((r) => r.cdnOk), v = best(reps.filter((r) => r.kind === 'video' && (only || /^(vp09|avc|hvc1|hev1)/).test(r.codecs || ''))), a = best(reps.filter((r) => r.kind === 'audio' && /^mp4a/.test(r.codecs || '')));
  return v ? { v, a, seconds: d.seconds, hdr: /^vp09\.0?2\./.test(v.codecs || '') || /^h(vc|ev)1\.2\./.test(v.codecs || '') } : null;
}

const PHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
async function embedPage(code) {
  const r = await fetch('https://www.instagram.com/p/' + code + '/embed/captioned/', { headers: { 'user-agent': PHONE_UA, accept: 'text/html', 'accept-language': 'en-US,en;q=0.9' }, redirect: 'manual' });
  return { status: r.status, html: await r.text() };
}
function contextOf(html) {
  const m = html.match(/"contextJSON":"((?:[^"\\]|\\.)*)"/);
  if (!m) return null;
  try { return JSON.parse(JSON.parse('"' + m[1] + '"')); } catch { return null; }
}
// What the box holds: a post / reel code, or something Instagram only shows to logged-in visitors.
function parseInput(raw) {
  const t = String(raw || '').trim();
  const m = t.match(/https?:\/\/[^\s"'<>]+/i);
  let u = null;
  try { u = new URL(m ? m[0] : (/instagram\.com|instagr\.am/i.test(t) ? 'https://' + t.replace(/^\/+/, '') : '')); } catch { u = null; }
  if (u && /(^|\.)(instagram\.com|instagr\.am)$/i.test(u.hostname)) {
    const p = u.pathname.replace(/\/+$/, '');
    let mm;
    if ((mm = p.match(/^\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,})/))) return { kind: 'post', code: mm[2], type: mm[1] };
    if ((mm = p.match(/^\/stories\/([A-Za-z0-9._]{1,30})(?:\/|$)/)) && mm[1] !== 'highlights') return { kind: 'story', user: mm[1] };
    if (/^\/stories\//.test(p)) return { kind: 'story' };
    if (/^\/share\//.test(p)) return { kind: 'share', url: u.toString() };
    if ((mm = p.match(/^\/([A-Za-z0-9._]{1,30})$/)) && !['explore', 'accounts', 'direct', 'reels'].includes(mm[1])) return { kind: 'profile', user: mm[1] };
    return { kind: 'bad' };
  }
  if (/^@?[A-Za-z0-9._]{1,30}$/.test(t)) return { kind: 'profile', user: t.replace(/^@/, '') };
  return { kind: 'bad' };
}
const fail = (code, why) => out({ ok: false, code, why: why || '' });

// The files of one post (single picture, video, or every item of a carousel), with real details.
// `room` = how many files may still be opened to read their details (one request can open 50 in all); the page asks for the rest.
async function mediaItems(env, media, owner, code, startOrder = 1, room = { n: 30 }, page = null) {
  const nodes = (media.edge_sidecar_to_children && media.edge_sidecar_to_children.edges || []).map((e) => e.node);
  const list = nodes.length ? nodes : [media];
  const items = []; let missingVideo = 0;
  await Promise.all(list.map(async (n, i) => {
    const video = !!n.is_video;
    const res = (n.display_resources || []).slice().sort((a, b) => (b.config_width * b.config_height) - (a.config_width * a.config_height));
    const picture = (res[0] && res[0].src) || n.display_url || '';
    const seen = page && page.list.length === list.length ? page.list[i] : null;
    const src = video ? n.video_url || (seen && asEmbed(seen).video_url) : picture;
    if (!src) { if (video) missingVideo++; return; }
    const base = safeName('ig ' + owner + ' ' + code + (list.length > 1 ? ' ' + (i + 1) : '')) || 'instagram';
    const tok = (u, name, t) => sign(env, { u, c: '', r: 'https://www.instagram.com/', n: name, t });
    let head = null; const cost = video ? 2 : 1;
    if (room.n >= cost) { room.n -= cost; try { head = video ? await partHeader(src, 'https://www.instagram.com/') : await imageHeader(src, 'https://www.instagram.com/'); } catch (e) { head = { ok: false }; } }
    items[i] = { type: video ? 'video' : 'image', order: startOrder + i, post: code, token: await tok(src, base + (video ? '.mp4' : '.jpg'), video ? 'video/mp4' : 'image/jpeg'), preview: picture ? await tok(picture, base + '.jpg', 'image/jpeg') : '', head };
  }));
  return { items: items.filter(Boolean), missingVideo, carousel: nodes.length > 0, places: items.map((x, i) => (x ? i : -1)).filter((i) => i >= 0) };
}

async function picOf(env, pic, owner) {
  if (!pic) return null;
  let h = null; try { h = await imageHeader(pic, 'https://www.instagram.com/'); } catch {}
  if (!h || !h.ok) return null;
  return { token: await sign(env, { u: pic, c: '', r: 'https://www.instagram.com/', n: safeName('ig ' + owner + ' profile') + '.jpg', t: h.type || 'image/jpeg' }), w: h.w, h: h.h, bytes: h.bytes, format: h.format };
}

// A public account through Instagram's public profile embed: name, picture, counts and its recent posts.
async function igProfile(env, user) {
  let r;
  try { r = await fetch('https://www.instagram.com/' + encodeURIComponent(user) + '/embed/', { headers: { 'user-agent': PHONE_UA, accept: 'text/html', 'accept-language': 'en-US,en;q=0.9' }, redirect: 'manual' }); }
  catch (e) { return fail('tech', 'fetch failed'); }
  if (r.status >= 500) return fail('tech', 'instagram ' + r.status);
  if (r.status === 404) return fail('nouser');
  if (r.status !== 200) return fail('notpublic', 'profile embed ' + r.status);
  const ctx = contextOf(await r.text());
  const c = ctx && ctx.context;
  if (!c || !c.username) return fail('nouser', 'no profile in embed');
  const list = (c.graphql_media || []).map((x) => x && (x.shortcode_media || x)).filter((m) => m && m.shortcode);
  // The profile embed lists the posts but leaves out videos and carousel items; each post's own
  // embed has them, so read every post from there (falling back to what the list gives).
  const items = [], room = { n: 28 }; let missingVideo = 0;
  const avatar = await picOf(env, c.profile_pic_url, c.username);
  const per = await Promise.all(list.slice(0, 12).map(async (m, k) => {
    let full = null;
    try { const pg = await embedPage(m.shortcode); const cx = pg.status === 200 ? contextOf(pg.html) : null; full = cx && cx.gql_data && cx.gql_data.shortcode_media; } catch {}
    return mediaItems(env, full || m, c.username, m.shortcode, 1 + k * 20, room);
  }));
  for (const got of per) { items.push(...got.items); missingVideo += got.missingVideo; }
  const profile = { name: c.full_name || c.username, avatar, posts: c.posts_count ?? null, followers: c.followers_count ?? null, verified: !!(c.is_verified || c.verified), hasStory: !!c.has_public_story };
  if (!items.length) return out({ ok: true, source: 'ig', kind: 'profile', id: c.username, author: c.username, authorName: profile.name, desc: '', cover: profile.avatar ? profile.avatar.token : '', seconds: 0, video: null, audio: null, images: [], items: [], groups: [], groupTokens: [], profile, posts: 0, empty: true });
  return out({ ok: true, source: 'ig', kind: 'profile', id: c.username, author: c.username, authorName: profile.name, desc: '', cover: profile.avatar ? profile.avatar.token : '', seconds: 0, video: null, audio: null, images: [], items, groups: [], groupTokens: [], profile, posts: list.length, missingVideo });
}

async function igPost(env, code, type, old = false) {
  let page;
  const wide = postPage(code, DESKTOP_UA);
  try { page = await embedPage(code); } catch (e) { return fail('tech', 'fetch failed'); }
  const full = await wide;
  if (!full.media) {
    if (page.status >= 500) return fail('tech', 'instagram ' + page.status);
    if (page.status === 404) return fail('notfound');
    if (page.status !== 200) return fail('notpublic', 'embed ' + page.status);
  }
  const ctx = page.status === 200 ? contextOf(page.html) : null;
  const media = (ctx && ctx.gql_data && ctx.gql_data.shortcode_media) || (full.media && asEmbed(full.media));
  if (!media) {
    // Older embed form: the picture is in the page's <img class="EmbeddedMediaImage" srcset="…">; take its biggest size.
    const tag = (page.html.match(/<img[^>]+class="EmbeddedMediaImage"[^>]*>/) || [])[0];
    if (tag) {
      const unesc = (x) => x.replace(/&amp;/g, '&');
      const set = ((tag.match(/srcset="([^"]+)"/) || [])[1] || '').split(',').map((x) => x.trim().split(/\s+/)).filter((x) => x[0]).map(([u, w]) => ({ u: unesc(u), w: parseInt(w) || 0 }));
      const src = (set.sort((a, b) => b.w - a.w)[0] || {}).u || unesc((tag.match(/src="([^"]+)"/) || [])[1] || '');
      const owner = ((page.html.match(/class="UsernameText"[^>]*>([^<]+)</) || [])[1] || (page.html.match(/instagram\.com\/([A-Za-z0-9._]+)\/\?utm_source=ig_embed/) || [])[1] || '').trim();
      if (src) {
        let head = null; try { head = await imageHeader(src, 'https://www.instagram.com/'); } catch { head = { ok: false }; }
        const name = safeName('ig ' + owner + ' ' + code) || 'instagram';
        const token = await sign(env, { u: src, c: '', r: 'https://www.instagram.com/', n: name + '.jpg', t: 'image/jpeg' });
        const isVideo = /class="[^"]*(?:Embed|Video)[^"]*Video/i.test(page.html) || /"is_video":true/.test(page.html);
        return out({ ok: true, source: 'ig', kind: isVideo ? 'video' : 'photo', id: code, author: owner, authorName: owner, desc: '', cover: token, seconds: 0, video: null, audio: null, images: [],
          items: [{ type: 'image', order: 1, token, preview: token, head }], groups: [], groupTokens: [], profile: { name: owner }, stories: 0, missingVideo: isVideo ? 1 : 0, note: isVideo ? 'poster-only' : '' });
      }
    }
    // The post exists but Instagram doesn't share it through its embed (private, removed, or embedding turned off).
    return fail(ctx && ctx.context && ctx.context.copyright_blocked ? 'blocked' : 'notpublic', 'no media in embed');
  }
  const owner = (media.owner && media.owner.username) || '';
  const { items, missingVideo, carousel, places } = await mediaItems(env, media, owner, code, 1, { n: 26 }, full.media ? full : null);
  const nodes = carousel ? [1] : [];
  if (!items.length) return fail(missingVideo ? 'novideo' : 'notpublic', 'no files');
  const count = carousel ? media.edge_sidecar_to_children.edges.length : 1;
  if (full.media && full.list.length === count && items.some((x) => x.type === 'video')) {
    const phone = old ? await postPage(code, SAFARI_UA) : {}, same = phone.media && phone.list.length === count;
    const pair = async (t, name) => ({ v: await sign(env, { u: t.v.url, c: '', r: 'https://www.instagram.com/', n: name, t: 'video/mp4' }), a: t.a ? await sign(env, { u: t.a.url, c: '', r: 'https://www.instagram.com/', n: name, t: 'audio/mp4' }) : '',
      head: { ok: true, w: t.v.width, h: t.v.height, fps: t.v.fps, seconds: t.seconds || 0, bytes: (t.v.bytes || 0) + ((t.a && t.a.bytes) || 0) || null, codec: (t.v.codecs || '').split('.')[0], hdr: t.hdr, dash: true } });
    await Promise.all(items.map(async (it, i) => {
      if (it.type !== 'video') return;
      const at = places[i], h = it.head && it.head.ok ? it.head : null, now = (h && h.w * h.h) || 0, name = safeName('ig ' + owner + ' ' + code + (count > 1 ? ' ' + (at + 1) : '')) + '.mp4';
      // Really more than the ordinary file: more pixels, more frames, or as many with more detail. (Never less, and never without the sound the post has.)
      const more = (t) => t && (t.a || full.list[at].has_audio === false) && t.v.width * t.v.height >= now && (t.v.width * t.v.height > now || t.v.fps > 31 || ((t.v.bytes || 0) + ((t.a && t.a.bytes) || 0)) > ((h && h.bytes) || 0));
      const high = topOf(full.list[at].video_dash_manifest), plain = same ? topOf(phone.list[at].video_dash_manifest, /^(avc|hvc1|hev1)/) : null;
      // 'full' is the fullest there is; 'easy' the fullest an iPhone keeps as it is.
      if (more(high)) it.full = await pair(high, name);
      if (more(plain)) it.easy = await pair(plain, name);
    }));
  }
  const avatar = await picOf(env, media.owner && media.owner.profile_pic_url, owner);
  const profile = { name: owner, avatar };
  const cap = media.edge_media_to_caption && media.edge_media_to_caption.edges && media.edge_media_to_caption.edges[0] && media.edge_media_to_caption.edges[0].node.text || '';
  const kind = nodes.length ? 'carousel' : (media.product_type === 'clips' || type === 'reel' || type === 'reels') ? 'reel' : media.is_video ? 'video' : 'photo';
  return out({ ok: true, source: 'ig', kind, id: code, author: owner, authorName: owner, desc: cap.slice(0, 300), cover: items[0].preview || '', seconds: media.video_duration || 0, video: null, audio: null, images: [], items, groups: [], groupTokens: [], profile, stories: 0, missingVideo, dashWhy: full.why || '' });
}

// ── Story Provider ───────────────────────────────────────────────────────────
// Fetching a public account's story is its own pluggable unit, separate from the rest
// of the Instagram tool. A provider is { name, enabled, fetch(env, user) -> story result | null }.
// No provider ships enabled: stories stay unsupported until one is added, with the owner's
// approval. Adding or swapping a source touches only this list — not the site UI, not the
// other tools, not the DASH merge engine. A story result uses the same shape as a post
// (items[] with tokens + head), so the page renders it with no changes.
const STORY_PROVIDERS = [
  // Example of the shape a future source takes (left disabled and unimplemented on purpose):
  // { name: 'example', enabled: false, async fetch(env, user) { return null; } },
];

async function fetchStory(env, user) {
  for (const provider of STORY_PROVIDERS) {
    if (!provider || !provider.enabled || typeof provider.fetch !== 'function') continue;
    try { const r = await provider.fetch(env, user); if (r && r.ok) return r; } catch (e) { /* try the next source */ }
  }
  return null;
}

export async function handleIg(request, env, url) {
  if (url.pathname === '/api/dl/ig/merge') {
    const d = await unsign(env, url.searchParams.get('t'));
    const no = (code, status, why) => out({ ok: false, code, why: why || '' }, status);
    if (!d || !d.v) return no('expired', 410);
    for (const u of [d.v, d.a].filter(Boolean)) { const h = new URL(u); if (h.protocol !== 'https:' || !/(^|\.)(cdninstagram\.com|fbcdn\.net)$/i.test(h.hostname)) return no('host', 403); }
    let res;
    try { const [vb, ab] = await Promise.all([grab(d.v), d.a ? grab(d.a) : null]); res = muxAV(vb, ab); }
    catch (e) {
      // The best picture and its sound couldn't be put together here (too big, or refused): give the post's ordinary file instead.
      if (d.f) return Response.redirect(url.origin + '/api/dl/file?t=' + encodeURIComponent(d.f) + (url.searchParams.get('inline') === '1' ? '&inline=1' : ''), 302);
      return no('source', 502, String(e && e.message || e));
    }
    const inline = url.searchParams.get('inline') === '1';
    return new Response(res.buffer, { headers: { 'content-type': 'video/mp4', 'content-length': String(res.buffer.byteLength), 'content-disposition': (inline ? 'inline' : 'attachment') + '; filename="' + (d.n || 'instagram.mp4') + '"', 'cache-control': 'no-store', 'x-video': res.output.width + 'x' + res.output.height + '@' + res.output.fps, 'x-seconds': String(res.output.videoSeconds), 'x-audio': res.output.audio ? res.output.audio.rate + 'Hz' : 'none' } });
  }
  // 'old': an iPhone that can't re-make the fullest version itself, so it needs the fullest one it keeps as it is.
  const old = url.searchParams.get('old') === '1', what = parseInput(url.searchParams.get('url'));
  if (what.kind === 'share') {
    // instagram.com/share/… links lead to the post: follow them.
    try { const r = await fetch(what.url, { headers: { 'user-agent': PHONE_UA }, redirect: 'manual' }); const loc = r.headers.get('location'); const w2 = loc ? parseInput(new URL(loc, what.url).toString()) : null; if (w2 && w2.kind === 'post') return igPost(env, w2.code, w2.type, old); } catch {}
    return fail('bad');
  }
  if (what.kind === 'post') return igPost(env, what.code, what.type, old);
  // A story link goes through the Story Provider unit. None is enabled yet, so stories are
  // unsupported for now: say so clearly, and still offer the account's public posts underneath.
  if (what.kind === 'story') {
    if (!what.user) return fail('story-unsupported');
    const story = await fetchStory(env, what.user);
    if (story) return out(story);
    const res = await igProfile(env, what.user);
    try { const j = await res.clone().json(); if (j.ok) { j.storyUnsupported = true; j.fromStory = true; return out(j); } } catch {}
    return fail('story-unsupported');
  }
  if (what.kind === 'profile') return igProfile(env, what.user);
  return fail('bad');
}
