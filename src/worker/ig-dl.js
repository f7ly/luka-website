// Instagram download (lukahere.com/ig): public content only, as Instagram shows it to a logged-out visitor.
// No login, no account, nothing stored: files are passed through /api/dl/file like the other tools.

const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
import { sign, unsign, imageHeader, partHeader, safeName } from './tiktok-dl.js';

// The id instagram.com's own web page sends with its public requests (visible in any browser).
const WEB_APP_ID = '936619743392459';

const out = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

// ?probe=1: what Instagram answers this server, for each public way in.
import { findMpds, parseMpd, best, muxAV, grab } from './ig-dash.js';

// One request, the same one Instagram's own page makes for a logged-out visitor opening a post
// (no account, no cookies). If Instagram answers with the post's DASH list, /ig offers its highest
// version; if it refuses (it often rate-limits server addresses), nothing is retried and the usual file stays.
async function igDash(code) {
  const body = new URLSearchParams({ av: '0', __d: 'www', __user: '0', __a: '1', __comet_req: '7', lsd: 'AVrqPT0gJDo', jazoest: '2946', fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: 'PolarisPostActionLoadPostQueryQuery', variables: JSON.stringify({ shortcode: code, fetch_tagged_user_count: null, hoisted_comment_id: null, hoisted_reply_id: null }), server_timestamps: 'true', doc_id: '8845758582119845' });
  try {
    const r = await fetch('https://www.instagram.com/graphql/query', { method: 'POST', body, redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', accept: '*/*', 'content-type': 'application/x-www-form-urlencoded', 'x-ig-app-id': '1217981644879628', 'x-fb-lsd': 'AVrqPT0gJDo', 'x-fb-friendly-name': 'PolarisPostActionLoadPostQueryQuery', 'sec-fetch-site': 'same-origin', referer: 'https://www.instagram.com/p/' + code + '/' } });
    if (r.status !== 200) return { why: 'status ' + r.status };
    const raw = await r.text();
    if (raw.length > 4e6) return { why: 'too big' };
    const { json, mpds } = findMpds(raw);
    const err = json && json.errors && json.errors[0];
    if (!mpds.length) return { why: err ? err.code + ' ' + err.message : 'no dash' };
    return { lists: mpds.map((x) => parseMpd(x)) };
  } catch (e) { return { why: 'fetch' }; }
}

export async function igProbe(url) {
  const code = url.searchParams.get('code') || 'CGcQt34ge_S';
  const user = url.searchParams.get('user') || 'natgeo';
  const tries = {
    embed: 'https://www.instagram.com/p/' + code + '/embed/captioned/',
    embedPlain: 'https://www.instagram.com/p/' + code + '/embed/',
    page: 'https://www.instagram.com/p/' + code + '/',
    profileApi: 'https://www.instagram.com/api/v1/users/web_profile_info/?username=' + encodeURIComponent(user),
    profilePage: 'https://www.instagram.com/' + encodeURIComponent(user) + '/',
    stories: 'https://www.instagram.com/stories/' + encodeURIComponent(user) + '/',
    profileEmbed: 'https://www.instagram.com/' + encodeURIComponent(user) + '/embed/'
  };
  const res = {};
  for (const [k, u] of Object.entries(tries)) {
    try {
      const ua = url.searchParams.get('ua') === 'phone' ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1' : DESKTOP_UA;
      const headers = { 'user-agent': ua, accept: k === 'profileApi' ? 'application/json' : 'text/html', 'accept-language': 'en-US,en;q=0.9' };
      if (k === 'profileApi') { headers['x-ig-app-id'] = WEB_APP_ID; headers.referer = 'https://www.instagram.com/' + user + '/'; }
      const r = await fetch(u, { headers, redirect: 'manual' });
      const t = await r.text();
      const has = (s) => t.includes(s);
      res[k] = { status: r.status, location: r.headers.get('location') || '', len: t.length,
        marks: ['video_url', 'display_url', 'display_resources', 'profile_pic_url_hd', 'biography', 'edge_owner_to_timeline_media', 'srcset', 'EmbeddedMediaImage', 'contextJSON', 'gql_data', '.mp4', 'login', 'require_login', 'xdt_api', 'is_video', 'video_versions', 'image_versions2', 'EmbedProfile', 'Avatar', 'ProfileImage', 'shortcode', 'edge_followed_by', 'full_name'].filter(has),
        head: t.slice(0, 160) };
    } catch (e) { res[k] = { error: String(e && e.message) }; }
  }
  return out({ ok: true, probe: true, code, user, res });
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
async function mediaItems(env, media, owner, code, startOrder = 1) {
  const nodes = (media.edge_sidecar_to_children && media.edge_sidecar_to_children.edges || []).map((e) => e.node);
  const list = nodes.length ? nodes : [media];
  const items = []; let missingVideo = 0;
  await Promise.all(list.map(async (n, i) => {
    const video = !!n.is_video;
    const res = (n.display_resources || []).slice().sort((a, b) => (b.config_width * b.config_height) - (a.config_width * a.config_height));
    const picture = (res[0] && res[0].src) || n.display_url || '';
    const src = video ? n.video_url : picture;
    if (!src) { if (video) missingVideo++; return; }
    const base = safeName('ig ' + owner + ' ' + code + (list.length > 1 ? ' ' + (i + 1) : '')) || 'instagram';
    const tok = (u, name, t) => sign(env, { u, c: '', r: 'https://www.instagram.com/', n: name, t });
    let head = null;
    try { head = video ? await partHeader(src, 'https://www.instagram.com/') : await imageHeader(src, 'https://www.instagram.com/'); } catch (e) { head = { ok: false }; }
    items[i] = { type: video ? 'video' : 'image', order: startOrder + i, post: code, token: await tok(src, base + (video ? '.mp4' : '.jpg'), video ? 'video/mp4' : 'image/jpeg'), preview: picture ? await tok(picture, base + '.jpg', 'image/jpeg') : '', head };
  }));
  return { items: items.filter(Boolean), missingVideo, carousel: nodes.length > 0 };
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
  const items = []; let missingVideo = 0;
  const per = await Promise.all(list.slice(0, 12).map(async (m, k) => {
    let full = null;
    try { const pg = await embedPage(m.shortcode); const cx = pg.status === 200 ? contextOf(pg.html) : null; full = cx && cx.gql_data && cx.gql_data.shortcode_media; } catch {}
    return mediaItems(env, full || m, c.username, m.shortcode, 1 + k * 20);
  }));
  for (const got of per) { items.push(...got.items); missingVideo += got.missingVideo; }
  const profile = { name: c.full_name || c.username, avatar: await picOf(env, c.profile_pic_url, c.username), posts: c.posts_count ?? null, followers: c.followers_count ?? null, verified: !!(c.is_verified || c.verified), hasStory: !!c.has_public_story };
  if (!items.length) return out({ ok: true, source: 'ig', kind: 'profile', id: c.username, author: c.username, authorName: profile.name, desc: '', cover: profile.avatar ? profile.avatar.token : '', seconds: 0, video: null, audio: null, images: [], items: [], groups: [], groupTokens: [], profile, posts: 0, empty: true });
  return out({ ok: true, source: 'ig', kind: 'profile', id: c.username, author: c.username, authorName: profile.name, desc: '', cover: profile.avatar ? profile.avatar.token : '', seconds: 0, video: null, audio: null, images: [], items, groups: [], groupTokens: [], profile, posts: list.length, missingVideo });
}

async function igPost(env, code, type) {
  let page;
  try { page = await embedPage(code); } catch (e) { return fail('tech', 'fetch failed'); }
  if (page.status >= 500) return fail('tech', 'instagram ' + page.status);
  if (page.status === 404) return fail('notfound');
  if (page.status !== 200) return fail('notpublic', 'embed ' + page.status);
  const ctx = contextOf(page.html);
  const media = ctx && ctx.gql_data && ctx.gql_data.shortcode_media;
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
  const { items, missingVideo, carousel } = await mediaItems(env, media, owner, code);
  const nodes = carousel ? [1] : [];
  if (!items.length) return fail(missingVideo ? 'novideo' : 'notpublic', 'no files');
  let qualities = [], dashWhy = '';
  if (items.some((x) => x.type === 'video')) {
    const d = await igDash(code);
    if (d.lists) {
      const vids = items.filter((x) => x.type === 'video');
      // One DASH list per video, in post order.
      for (let i = 0; i < vids.length && i < d.lists.length; i++) {
        const list = d.lists[i].reps.filter((r) => r.cdnOk);
        const bv = best(list.filter((r) => r.kind === 'video')), ba = best(list.filter((r) => r.kind === 'audio'));
        const it = vids[i];
        const cur = (it.head && it.head.w * it.head.h) || 0;
        if (!bv || bv.width * bv.height < cur || (bv.width * bv.height === cur && !(bv.fps > 31))) continue;
        it.token = 'm:' + await sign(env, { v: bv.url, a: ba ? ba.url : '', n: safeName('ig ' + owner + ' ' + code + (vids.length > 1 ? ' ' + (i + 1) : '')) + '.mp4' });
        it.head = { ok: true, kind: 'video', w: bv.width, h: bv.height, fps: bv.fps, seconds: d.lists[i].seconds || (it.head && it.head.seconds) || 0, bytes: (bv.bytes || 0) + (ba && ba.bytes || 0) || null, codec: (bv.codecs || '').split('.')[0], dash: true };
        if (i === 0) qualities = list.filter((r) => r.kind === 'video').sort((x, y) => y.width * y.height - x.width * x.height || (y.bandwidth || 0) - (x.bandwidth || 0)).map((r) => ({ w: r.width, h: r.height, fps: r.fps, kbps: r.bandwidth ? Math.round(r.bandwidth / 1000) : null, bytes: r.bytes }));
      }
    } else dashWhy = d.why;
  }
  const avatar = await picOf(env, media.owner && media.owner.profile_pic_url, owner);
  const profile = { name: owner, avatar };
  const cap = media.edge_media_to_caption && media.edge_media_to_caption.edges && media.edge_media_to_caption.edges[0] && media.edge_media_to_caption.edges[0].node.text || '';
  const kind = nodes.length ? 'carousel' : (media.product_type === 'clips' || type === 'reel' || type === 'reels') ? 'reel' : media.is_video ? 'video' : 'photo';
  return out({ ok: true, source: 'ig', kind, id: code, author: owner, authorName: owner, desc: cap.slice(0, 300), cover: items[0].preview || '', seconds: media.video_duration || 0, video: null, audio: null, images: [], items, groups: [], groupTokens: [], profile, stories: 0, missingVideo, qualities, dashWhy });
}

export async function handleIg(request, env, url) {
  if (url.pathname === '/api/dl/ig/merge') {
    const d = await unsign(env, url.searchParams.get('t'));
    if (!d || !d.v) return fail('expired');
    for (const u of [d.v, d.a].filter(Boolean)) { const h = new URL(u); if (h.protocol !== 'https:' || !/(^|\.)(cdninstagram\.com|fbcdn\.net)$/i.test(h.hostname)) return fail('host'); }
    let res;
    try { const [vb, ab] = await Promise.all([grab(d.v), d.a ? grab(d.a) : null]); res = muxAV(vb, ab); }
    catch (e) { return fail('tech', String(e && e.message || e)); }
    const inline = url.searchParams.get('inline') === '1';
    return new Response(res.buffer, { headers: { 'content-type': 'video/mp4', 'content-length': String(res.buffer.byteLength), 'content-disposition': (inline ? 'inline' : 'attachment') + '; filename="' + (d.n || 'instagram.mp4') + '"', 'cache-control': 'no-store', 'x-video': res.output.width + 'x' + res.output.height + '@' + res.output.fps, 'x-seconds': String(res.output.videoSeconds), 'x-audio': res.output.audio ? res.output.audio.rate + 'Hz' : 'none' } });
  }
  if (url.searchParams.get('probe') === '1') return igProbe(url);
  if (url.searchParams.get('probe') === '7') {
    const code = url.searchParams.get('code') || 'DfXO8fYIZVk';
    const r = await fetch('https://www.instagram.com/p/' + code + '/?__a=1&__d=dis', { redirect: 'manual', headers: { 'user-agent': PHONE_UA, accept: '*/*', 'x-ig-app-id': '936619743392459' } });
    const t = await r.text();
    return out({ status: r.status, loc: r.headers.get('location'), len: t.length, json: t.trim().startsWith('{'), has: { video_versions: t.includes('video_versions'), dash: t.includes('video_dash_manifest'), require_login: t.includes('require_login') }, start: t.slice(0, 120) });
  }
  if (url.searchParams.get('probe') === '3') {
    const r = await fetch('https://www.instagram.com/' + encodeURIComponent(url.searchParams.get('user') || 'natgeo') + '/embed/', { headers: { 'user-agent': PHONE_UA, accept: 'text/html', 'accept-language': 'en-US,en;q=0.9' }, redirect: 'manual' });
    const html = await r.text();
    const ctx = contextOf(html);
    const shape = (o, d = 0) => { if (Array.isArray(o)) return [o.length, o.length ? shape(o[0], d + 1) : null]; if (!o || typeof o !== 'object' || d > 6) return typeof o === 'string' ? 'str:' + o.slice(0, 40) : typeof o; const r = {}; for (const k of Object.keys(o).slice(0, 40)) r[k] = shape(o[k], d + 1); return r; };
    return out({ ok: true, status: r.status, ctx: ctx ? shape(ctx) : null });
  }
  if (url.searchParams.get('probe') === '2') {
    const { status, html } = await embedPage(url.searchParams.get('code') || 'CGcQt34ge_S');
    const ctx = contextOf(html);
    const shape = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 4) return typeof o; const r = {}; for (const k of Object.keys(o).slice(0, 40)) r[k] = shape(o[k], d + 1); return r; };
    const imgs = [...html.matchAll(/class="EmbeddedMediaImage"[^>]*>/g)].map((m) => m[0].slice(0, 400));
    const media = ctx && ctx.gql_data && ctx.gql_data.shortcode_media;
    const keysWith = (o, re, path = '', acc = [], d = 0) => { if (!o || typeof o !== 'object' || d > 8) return acc; for (const k of Object.keys(o)) { if (re.test(k)) acc.push(path + k); keysWith(o[k], re, path + k + '.', acc, d + 1); } return acc; };
    return out({ ok: true, status, dashKeys: ctx ? keysWith(ctx, /dash|manifest|video_versions|bitrate/i) : [], htmlHas: { dash: html.includes('dash'), manifest: html.includes('manifest'), mpd: html.includes('MPD') }, videos: (() => { const flat = html.replace(/\\+\//g, '/').replace(/\\+u0026/g, '&').replace(/&amp;/g, '&'); const tags = {}; for (const m of flat.matchAll(/efg=([A-Za-z0-9_%=-]+)/g)) { try { const e = decodeURIComponent(m[1]); const j = JSON.parse(atob(e.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((e.length + 3) % 4))); tags[j.vencode_tag || '?'] = (tags[j.vencode_tag || '?'] || 0) + 1; } catch {} } return { mp4: (flat.match(/\.mp4/g) || []).length, tags }; })(), dashNear: (() => { const out2 = []; for (const k of ['video_dash_manifest', 'dash_manifest', 'dash_info', 'BaseURL', 'dash']) { const i = html.indexOf(k); out2.push(k + ': ' + (i < 0 ? '-' : html.slice(Math.max(0, i - 60), i + 120).replace(/https?:[^"\\ ]{30,}/g, 'URL'))); } return out2; })(), video_url: media && media.video_url ? media.video_url.slice(0, 120) : null, dims: media && media.dimensions });
  }
  if (url.searchParams.get('probe') === 'diag') {
    const sid = env.IG_SESSIONID;
    if (!sid) return out({ noSecret: true });
    const dsid = (sid.match(/^(\d+)/) || [])[1] || '';
    const ck = `sessionid=${sid}; ds_user_id=${dsid}`;
    const baseH = { 'user-agent': DESKTOP_UA, cookie: ck };
    // tokens from a logged-in page
    const r0 = await fetch('https://www.instagram.com/accounts/edit/', { headers: { ...baseH, accept: 'text/html,application/xhtml+xml' } });
    const pg = await r0.text();
    const lsd = (pg.match(/"LSD",\[\],\{"token":"([^"]+)"/) || pg.match(/\\"lsd\\":\\"([^"\\]+)/) || [])[1] || '';
    const csrf = (pg.match(/"csrf_token":"([^"]+)"/) || [])[1] || '';
    const claim = (pg.match(/"claim":"([^"]*)"/) || [])[1] || '0';
    const dtsg = (pg.match(/"dtsg":\{"token":"([^"]+)"/) || pg.match(/"DTSGInitialData",\[\],\{"token":"([^"]+)"/) || [])[1] || '';
    const tokens = { lsd: lsd.length, csrf: csrf.length, claimLen: claim === '0' ? 0 : claim.length, dtsg: dtsg.length, loggedIn: /class="[^"]*\blogged-in\b/.test(pg), status0: r0.status };
    const tries = [];
    const H = { ...baseH, 'x-ig-app-id': '936619743392459', 'x-asbd-id': '129477', 'x-csrftoken': csrf, 'x-fb-lsd': lsd, 'x-ig-www-claim': claim, 'x-requested-with': 'XMLHttpRequest', origin: 'https://www.instagram.com', referer: 'https://www.instagram.com/', 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' };
    const code = url.searchParams.get('code') || 'DfXO8fYIZVk';
    for (const [name, extra] of [['graphql POST', {}]]) {
      try {
        const body = new URLSearchParams({ av: dsid, __a: '1', __comet_req: '7', lsd, fb_dtsg: dtsg, doc_id: '8845758582119845', variables: JSON.stringify({ shortcode: code, fetch_tagged_user_count: null, hoisted_comment_id: null, hoisted_reply_id: null }), server_timestamps: 'true', ...extra });
        const r = await fetch('https://www.instagram.com/graphql/query', { method: 'POST', body, headers: H, redirect: 'manual' });
        const t = await r.text();
        let j = null; try { j = JSON.parse(t); } catch {}
        const m = j && j.data && (j.data.xdt_shortcode_media || j.data.shortcode_media);
        tries.push({ name, status: r.status, loc: (r.headers.get('location') || '').slice(0, 50), json: !!j, hasMedia: !!m, dash: !!(m && m.dash_info && m.dash_info.video_dash_manifest), err: j && j.errors && j.errors[0] && (j.errors[0].code + ''), start: t.slice(0, 55) });
      } catch (e) { tries.push({ name, err: String(e && e.message || e) }); }
    }
    return out({ tokens, tries });
  }
  if (url.searchParams.get('probe') === 'dash') {
    const code = url.searchParams.get('code') || '';
    const d = await igDash(code);
    if (!d.lists) return out({ code, why: d.why });
    const l = d.lists[0];
    return out({ code, lists: d.lists.length, seconds: l.seconds, reps: l.reps.filter((r) => r.cdnOk).map((r) => ({ kind: r.kind, w: r.width, h: r.height, fps: r.fps, kbps: r.bandwidth ? Math.round(r.bandwidth / 1000) : null })) });
  }
  const what = parseInput(url.searchParams.get('url'));
  if (what.kind === 'share') {
    // instagram.com/share/… links lead to the post: follow them.
    try { const r = await fetch(what.url, { headers: { 'user-agent': PHONE_UA }, redirect: 'manual' }); const loc = r.headers.get('location'); const w2 = loc ? parseInput(new URL(loc, what.url).toString()) : null; if (w2 && w2.kind === 'post') return igPost(env, w2.code, w2.type); } catch {}
    return fail('bad');
  }
  if (what.kind === 'post') return igPost(env, what.code, what.type);
  // A story link: Instagram shows stories only to signed-in people, so show the account's public posts instead, with a note.
  if (what.kind === 'story') {
    if (!what.user) return fail('login-story');
    const res = await igProfile(env, what.user);
    try { const j = await res.clone().json(); if (j.ok) { j.fromStory = true; return out(j); } } catch {}
    return fail('login-story');
  }
  if (what.kind === 'profile') return igProfile(env, what.user);
  return fail('bad');
}
