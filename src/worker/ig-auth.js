// Logged-in Instagram access, used ONLY when the site owner has set an Instagram session.
// Credentials never live in code or git: they come from Cloudflare secrets (IG_SESSIONID, or
// IG_USER + IG_PASS set by the owner in the dashboard). With a session, Instagram returns the
// same high-quality, already-muxed MP4s its own web app gets, and the public stories the account
// can see. Without a session, nothing here runs and /ig stays on its logged-out path.
import { sign, imageHeader, partHeader, safeName } from './tiktok-dl.js';

const APP_ID = '936619743392459';
const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
let CACHE = null; // { sid, at } kept for this isolate only

function cookieFrom(res, name) {
  const all = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
  for (const line of all) { const m = String(line).match(new RegExp('(?:^|[;,\\s])' + name + '=([^;]+)')); if (m) return m[1]; }
  return null;
}

// base64-ish shortcode -> numeric media id
export function mediaIdOf(code) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let id = 0n;
  for (const ch of code) { const i = A.indexOf(ch); if (i < 0) return null; id = id * 64n + BigInt(i); }
  return id.toString();
}

// A valid session string, or null. Prefers IG_SESSIONID; otherwise logs in once with IG_USER/IG_PASS.
async function getSession(env) {
  if (CACHE && Date.now() - CACHE.at < 6 * 3600e3) return CACHE.sid;
  if (env.IG_SESSIONID) { CACHE = { sid: env.IG_SESSIONID, at: Date.now() }; return CACHE.sid; }
  if (!env.IG_USER || !env.IG_PASS) return null;
  try {
    let csrf = null;
    for (const u of ['https://www.instagram.com/api/v1/web/data/shared_data/', 'https://www.instagram.com/accounts/login/']) {
      const h = await fetch(u, { headers: { 'user-agent': DESKTOP_UA, accept: '*/*', 'x-ig-app-id': APP_ID } });
      const t = await h.text();
      csrf = cookieFrom(h, 'csrftoken') || (t.match(/"csrf_token":"([A-Za-z0-9]+)"/) || [])[1] || null;
      if (csrf) break;
    }
    csrf = csrf || 'missing';
    const body = new URLSearchParams({ username: env.IG_USER, enc_password: `#PWD_INSTAGRAM_BROWSER:0:${Math.floor(Date.now() / 1000)}:${env.IG_PASS}`, queryParams: '{}', optIntoOneTap: 'false' });
    const r = await fetch('https://www.instagram.com/api/v1/web/accounts/login/ajax/', { method: 'POST', body, headers: { 'user-agent': DESKTOP_UA, 'content-type': 'application/x-www-form-urlencoded', 'x-csrftoken': csrf, 'x-ig-app-id': APP_ID, referer: 'https://www.instagram.com/accounts/login/', origin: 'https://www.instagram.com', cookie: `csrftoken=${csrf}` } });
    const j = await r.json().catch(() => ({}));
    const sid = cookieFrom(r, 'sessionid');
    if (j.authenticated && sid) { CACHE = { sid, at: Date.now() }; return sid; }
    CACHE = { sid: null, at: Date.now(), why: j.two_factor_required ? '2fa' : (j.checkpoint_url || j.checkpoint_required) ? 'checkpoint' : (j.message || (j.spam ? 'rate/spam' : (j.user === false ? 'no such user' : (j.authenticated === false ? 'wrong password' : 'login failed')))), diag: { status: r.status, hadCsrf: csrf !== 'missing', authenticated: j.authenticated ?? null, user: j.user ?? null, two_factor: !!j.two_factor_required, checkpoint: !!(j.checkpoint_url || j.checkpoint_required), spam: !!j.spam, gotSid: !!sid, msg: (j.message || '').slice(0, 80) } };
    return null;
  } catch (e) { return null; }
}

export async function rawProbe(env, user) {
  try {
    const sid = await getSession(env);
    if (!sid) return { noSession: true };
    const shape = { len: sid.length, head: sid.slice(0, 6), hasColon: sid.includes(':'), hasPct: sid.includes('%'), hasCsrf: sid.includes('csrftoken') };
    const r = await authed(env, 'https://www.instagram.com/api/v1/users/web_profile_info/?username=' + encodeURIComponent(user || 'natgeo'));
    const t = await r.text();
    return { shape, status: r.status, ct: r.headers.get('content-type'), isJson: t.trim().startsWith('{'), start: t.slice(0, 140) };
  } catch (e) { return { err: String(e && e.message || e) }; }
}

export async function sessionState(env, fresh) {
  if (!env.IG_SESSIONID && !env.IG_USER) return { set: false, hasUser: !!env.IG_USER, hasPass: !!env.IG_PASS };
  if (fresh) CACHE = null;
  const sid = await getSession(env);
  return { set: true, ok: !!sid, why: sid ? '' : (CACHE && CACHE.why) || 'no session', diag: sid ? null : (CACHE && CACHE.diag) || null, hasPass: !!env.IG_PASS };
}

async function authed(env, url) {
  const sid = await getSession(env);
  if (!sid) throw new Error('no-session');
  const csrf = (sid.match(/csrftoken%3D([^%]+)/) || [])[1] || 'x';
  const r = await fetch(url, { headers: { 'user-agent': DESKTOP_UA, accept: '*/*', 'x-ig-app-id': APP_ID, 'x-csrftoken': csrf, referer: 'https://www.instagram.com/', cookie: `sessionid=${sid}` } });
  if (r.status === 401 || r.status === 403) { CACHE = null; throw new Error('login-required'); }
  return r;
}

const pickImg = (c) => (c || []).slice().sort((a, b) => (b.width * b.height) - (a.width * a.height))[0];
const pickVid = (v) => (v || []).slice().sort((a, b) => (b.width * b.height) - (a.width * a.height) || (b.bandwidth || 0) - (a.bandwidth || 0))[0];

// One story/post/carousel node -> our item shape, with a real file token and measured head.
async function nodeItem(env, node, owner, base, order) {
  const isVideo = node.media_type === 2 || node.video_versions;
  const img = pickImg(node.image_versions2 && node.image_versions2.candidates);
  const vid = isVideo ? pickVid(node.video_versions) : null;
  const src = isVideo ? (vid && vid.url) : (img && img.url);
  if (!src) return null;
  const name = safeName(base + (order > 1 ? ' ' + order : '')) || 'instagram';
  const tok = (u, n, t) => sign(env, { u, c: '', r: 'https://www.instagram.com/', n, t });
  let head = null;
  try { head = isVideo ? await partHeader(src, 'https://www.instagram.com/') : await imageHeader(src, 'https://www.instagram.com/'); } catch { head = { ok: false }; }
  if (isVideo && head && head.ok) { head.seconds = node.video_duration || head.seconds; head.w = vid.width; head.h = vid.height; }
  return { type: isVideo ? 'video' : 'image', order, token: await tok(src, name + (isVideo ? '.mp4' : '.jpg'), isVideo ? 'video/mp4' : 'image/jpeg'), preview: img ? await tok(img.url, name + '.jpg', 'image/jpeg') : '', head };
}

// The public stories the signed-in account can see for a username (highest quality, audio included).
export async function storyFeed(env, user) {
  const prof = await authed(env, 'https://www.instagram.com/api/v1/users/web_profile_info/?username=' + encodeURIComponent(user)).then((r) => r.json());
  const u = prof && prof.data && prof.data.user;
  if (!u) return { code: 'nouser' };
  const feed = await authed(env, 'https://www.instagram.com/api/v1/feed/reels_media/?reel_ids=' + u.id).then((r) => r.json());
  const reel = feed && feed.reels_media && feed.reels_media[0];
  const avatar = await picOfUrl(env, u.profile_pic_url_hd || u.profile_pic_url, user);
  const profile = { name: u.full_name || user, avatar, verified: !!u.is_verified };
  if (!reel || !reel.items || !reel.items.length) return { code: 'nostory', profile, author: user, authorName: u.full_name || user };
  const base = 'ig ' + user + ' story';
  const items = (await Promise.all(reel.items.map((it, i) => nodeItem(env, it, user, base, i + 1)))).filter(Boolean);
  return { ok: true, source: 'ig', kind: 'story', id: user, author: user, authorName: u.full_name || user, desc: '', cover: items[0] ? items[0].preview : '', seconds: 0, video: null, audio: null, images: [], items, groups: [], groupTokens: [], profile, stories: items.length, missingVideo: 0, qualities: [], dashWhy: '' };
}

async function picOfUrl(env, pic, owner) {
  if (!pic) return null;
  let h = null; try { h = await imageHeader(pic, 'https://www.instagram.com/'); } catch {}
  if (!h || !h.ok) return null;
  return { token: await sign(env, { u: pic, c: '', r: 'https://www.instagram.com/', n: safeName('ig ' + owner + ' profile') + '.jpg', t: h.type || 'image/jpeg' }), w: h.w, h: h.h, bytes: h.bytes, format: h.format };
}

// A reel/post/carousel at full quality through the signed-in media-info endpoint (complete MP4s).
export async function mediaInfo(env, code, type) {
  const id = mediaIdOf(code);
  if (!id) return { code: 'bad' };
  let j;
  try { j = await authed(env, 'https://www.instagram.com/api/v1/media/' + id + '/info/').then((r) => r.json()); }
  catch (e) { return { code: String(e.message) === 'login-required' ? 'session' : 'tech' }; }
  const m = j && j.items && j.items[0];
  if (!m) return { code: 'notpublic' };
  const owner = (m.user && m.user.username) || '';
  const nodes = m.carousel_media || [m];
  const base = 'ig ' + owner + ' ' + code;
  const items = (await Promise.all(nodes.map((n, i) => nodeItem(env, n, owner, base, i + 1)))).filter(Boolean);
  if (!items.length) return { code: 'notpublic' };
  const avatar = await picOfUrl(env, m.user && (m.user.profile_pic_url_hd || m.user.profile_pic_url), owner);
  const kind = m.carousel_media ? 'carousel' : (m.product_type === 'clips' || type === 'reel' || type === 'reels') ? 'reel' : (m.media_type === 2) ? 'video' : 'photo';
  const cap = (m.caption && m.caption.text) || '';
  return { ok: true, source: 'ig', kind, id: code, author: owner, authorName: (m.user && m.user.full_name) || owner, desc: cap.slice(0, 300), cover: items[0].preview || '', seconds: m.video_duration || 0, video: null, audio: null, images: [], items, groups: [], groupTokens: [], profile: { name: owner, avatar }, stories: 0, missingVideo: 0, qualities: [], dashWhy: '' };
}
