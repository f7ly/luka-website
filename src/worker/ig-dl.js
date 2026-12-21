// Instagram download (lukahere.com/ig): public content only, as Instagram shows it to a logged-out visitor.
// No login, no account, nothing stored: files are passed through /api/dl/file like the other tools.

const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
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
    stories: 'https://www.instagram.com/stories/' + encodeURIComponent(user) + '/'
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
        marks: ['video_url', 'display_url', 'display_resources', 'profile_pic_url_hd', 'biography', 'edge_owner_to_timeline_media', 'srcset', 'EmbeddedMediaImage', 'contextJSON', 'gql_data', '.mp4', 'login', 'require_login', 'xdt_api', 'is_video', 'video_versions', 'image_versions2'].filter(has),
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
export async function handleIg(request, env, url) {
  if (url.searchParams.get('probe') === '1') return igProbe(url);
  if (url.searchParams.get('probe') === '2') {
    const { status, html } = await embedPage(url.searchParams.get('code') || 'CGcQt34ge_S');
    const ctx = contextOf(html);
    const shape = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 4) return typeof o; const r = {}; for (const k of Object.keys(o).slice(0, 40)) r[k] = shape(o[k], d + 1); return r; };
    const imgs = [...html.matchAll(/class="EmbeddedMediaImage"[^>]*>/g)].map((m) => m[0].slice(0, 400));
    return out({ ok: true, status, ctx: ctx ? shape(ctx) : null, imgs: imgs.slice(0, 2) });
  }
  return out({ ok: false, code: 'soon' });
}
