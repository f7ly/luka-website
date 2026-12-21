// Instagram download (lukahere.com/ig): public content only, as Instagram shows it to a logged-out visitor.
// No login, no account, nothing stored: files are passed through /api/dl/file like the other tools.

const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
import { sign, imageHeader, partHeader, safeName } from './tiktok-dl.js';

// The id instagram.com's own web page sends with its public requests (visible in any browser).
const WEB_APP_ID = '936619743392459';

const out = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

// ?probe=1: what Instagram answers this server, for each public way in.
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
    if (/^\/stories\//.test(p)) return { kind: 'story' };
    if (/^\/share\//.test(p)) return { kind: 'share', url: u.toString() };
    if ((mm = p.match(/^\/([A-Za-z0-9._]{1,30})$/)) && !['explore', 'accounts', 'direct', 'reels'].includes(mm[1])) return { kind: 'profile', user: mm[1] };
    return { kind: 'bad' };
  }
  if (/^@?[A-Za-z0-9._]{1,30}$/.test(t)) return { kind: 'profile', user: t.replace(/^@/, '') };
  return { kind: 'bad' };
}
const fail = (code, why) => out({ ok: false, code, why: why || '' });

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
  const nodes = (media.edge_sidecar_to_children && media.edge_sidecar_to_children.edges || []).map((e) => e.node);
  const list = nodes.length ? nodes : [media];
  const owner = (media.owner && media.owner.username) || '';
  const items = [];
  let missingVideo = 0;
  for (const [i, n] of list.entries()) {
    const video = !!n.is_video;
    const res = (n.display_resources || []).slice().sort((a, b) => (b.config_width * b.config_height) - (a.config_width * a.config_height));
    const picture = (res[0] && res[0].src) || n.display_url || '';
    const src = video ? n.video_url : picture;
    if (!src) { if (video) missingVideo++; continue; }
    const base = safeName('ig ' + owner + ' ' + code + (list.length > 1 ? ' ' + (i + 1) : '')) || 'instagram';
    const tok = (u, name, t) => sign(env, { u, c: '', r: 'https://www.instagram.com/', n: name, t });
    let head = null;
    try { head = video ? await partHeader(src, 'https://www.instagram.com/') : await imageHeader(src, 'https://www.instagram.com/'); } catch (e) { head = { ok: false }; }
    items.push({ type: video ? 'video' : 'image', order: i + 1, token: await tok(src, base + (video ? '.mp4' : '.jpg'), video ? 'video/mp4' : 'image/jpeg'), preview: picture ? await tok(picture, base + '.jpg', 'image/jpeg') : '', head });
  }
  if (!items.length) return fail(missingVideo ? 'novideo' : 'notpublic', 'no files');
  let profile = { name: owner };
  const pic = media.owner && media.owner.profile_pic_url;
  if (pic) {
    let h = null; try { h = await imageHeader(pic, 'https://www.instagram.com/'); } catch {}
    if (h && h.ok) profile.avatar = { token: await sign(env, { u: pic, c: '', r: 'https://www.instagram.com/', n: safeName('ig ' + owner + ' profile') + '.jpg', t: h.type || 'image/jpeg' }), w: h.w, h: h.h, bytes: h.bytes, format: h.format };
  }
  const cap = media.edge_media_to_caption && media.edge_media_to_caption.edges && media.edge_media_to_caption.edges[0] && media.edge_media_to_caption.edges[0].node.text || '';
  const kind = nodes.length ? 'carousel' : (media.product_type === 'clips' || type === 'reel' || type === 'reels') ? 'reel' : media.is_video ? 'video' : 'photo';
  return out({ ok: true, source: 'ig', kind, id: code, author: owner, authorName: owner, desc: cap.slice(0, 300), cover: items[0].preview || '', seconds: media.video_duration || 0, video: null, audio: null, images: [], items, groups: [], groupTokens: [], profile, stories: 0, missingVideo });
}

export async function handleIg(request, env, url) {
  if (url.searchParams.get('probe') === '1') return igProbe(url);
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
    return out({ ok: true, status, dashKeys: ctx ? keysWith(ctx, /dash|manifest|video_versions|bitrate/i) : [], htmlHas: { dash: html.includes('dash'), manifest: html.includes('manifest'), mpd: html.includes('MPD') }, dashNear: (() => { const out2 = []; for (const k of ['video_dash_manifest', 'dash_manifest', 'dash_info', 'BaseURL', 'dash']) { const i = html.indexOf(k); out2.push(k + ': ' + (i < 0 ? '-' : html.slice(Math.max(0, i - 60), i + 120).replace(/https?:[^"\\ ]{30,}/g, 'URL'))); } return out2; })(), video_url: media && media.video_url ? media.video_url.slice(0, 120) : null, dims: media && media.dimensions });
  }
  const what = parseInput(url.searchParams.get('url'));
  if (what.kind === 'share') {
    // instagram.com/share/… links lead to the post: follow them.
    try { const r = await fetch(what.url, { headers: { 'user-agent': PHONE_UA }, redirect: 'manual' }); const loc = r.headers.get('location'); const w2 = loc ? parseInput(new URL(loc, what.url).toString()) : null; if (w2 && w2.kind === 'post') return igPost(env, w2.code, w2.type); } catch {}
    return fail('bad');
  }
  if (what.kind === 'post') return igPost(env, what.code, what.type);
  if (what.kind === 'story') return fail('login-story');
  if (what.kind === 'profile') return fail('login-profile');
  return fail('bad');
}
