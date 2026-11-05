const COOKIE = 'luka_admin';
const SESSION_SECONDS = 60 * 60 * 24 * 7;
const DEFAULT_ADMIN_USERNAME = 'LuKa';
const DEFAULT_ADMIN_PASSWORD = 'Luka1275@';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
});

function b64url(bytes) {
  let binary = '';
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function unb64url(s) {
  return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  return crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
}

function verifyAdminCredentials(username, password, env) {
  const user = String(username || '').trim();
  const pass = String(password || '');
  const matchesDefault = user === DEFAULT_ADMIN_USERNAME && pass === DEFAULT_ADMIN_PASSWORD;
  const matchesEnv = !!env.ADMIN_PASSWORD && user === DEFAULT_ADMIN_USERNAME && pass === env.ADMIN_PASSWORD;
  return matchesDefault || matchesEnv;
}

async function makeToken(env) {
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS })));
  const sig = b64url(await hmac(env.SESSION_SECRET || env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD, payload));
  return `${payload}.${sig}`;
}

async function validSession(request, env) {
  const cookie = request.headers.get('Cookie') || '';
  const token = cookie.split(';').map(x => x.trim()).find(x => x.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  if (!token || !env.ADMIN_PASSWORD) return false;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return false;
  try {
    const expected = b64url(await hmac(env.SESSION_SECRET || env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD, payload));
    if (expected !== signature) return false;
    const data = JSON.parse(new TextDecoder().decode(unb64url(payload)));
    return data.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

async function requireAdmin(request, env) {
  return await validSession(request, env);
}

function cookie(token) {
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_SECONDS}`;
}

function clearCookie() {
  return `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

function cleanText(v, max = 500) {
  return String(v ?? '').trim().slice(0, max);
}

function safeExt(name) {
  const ext = (name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return ext.slice(0, 8);
}

async function getSettings(env) {
  const rows = await env.DB.prepare('SELECT key, value FROM settings').all();
  return Object.fromEntries((rows.results || []).map(r => [r.key, r.value]));
}

async function publicContent(env) {
  const rows = await env.DB.prepare('SELECT id, kind, title, description, file_url, external_url, artwork_url, created_at, sort_order FROM content WHERE published = 1 ORDER BY sort_order ASC, created_at DESC').all();
  return rows.results || [];
}

async function youtube(env) {
  if (!env.YOUTUBE_API_KEY) return { enabled: false, latest: [], popular: [] };
  const base = 'https://www.googleapis.com/youtube/v3/';
  const qs = new URLSearchParams({ part: 'snippet,contentDetails', forHandle: 'notlwka', key: env.YOUTUBE_API_KEY });
  const channelRes = await fetch(base + 'channels?' + qs);
  if (!channelRes.ok) throw new Error('YouTube channel lookup failed');
  const channelData = await channelRes.json();
  const channel = channelData.items?.[0];
  if (!channel) return { enabled: true, latest: [], popular: [] };
  const playlistId = channel.contentDetails?.relatedPlaylists?.uploads;
  const playlistRes = await fetch(base + 'playlistItems?' + new URLSearchParams({ part: 'snippet,contentDetails', playlistId, maxResults: '50', key: env.YOUTUBE_API_KEY }));
  if (!playlistRes.ok) throw new Error('YouTube uploads lookup failed');
  const playlist = await playlistRes.json();
  const ids = (playlist.items || []).map(v => v.contentDetails?.videoId).filter(Boolean);
  if (!ids.length) return { enabled: true, latest: [], popular: [] };
  const videosRes = await fetch(base + 'videos?' + new URLSearchParams({ part: 'snippet,statistics,contentDetails', id: ids.join(','), key: env.YOUTUBE_API_KEY }));
  if (!videosRes.ok) throw new Error('YouTube videos lookup failed');
  const videos = (await videosRes.json()).items || [];
  const mapped = videos.map(v => ({
    id: v.id,
    title: v.snippet?.title || '',
    thumbnail: v.snippet?.thumbnails?.high?.url || v.snippet?.thumbnails?.medium?.url || '',
    views: Number(v.statistics?.viewCount || 0),
    publishedAt: v.snippet?.publishedAt || ''
  }));
  const latest = [...mapped].sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)).slice(0, 3);
  const popular = [...mapped].sort((a, b) => b.views - a.views).slice(0, 3);
  return { enabled: true, latest, popular };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === '/api/login' && request.method === 'POST') {
        const body = await request.json();
        const username = String(body.username || '').trim();
        const password = String(body.password || '');

        if (!verifyAdminCredentials(username, password, env)) {
          return json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' }, 401);
        }

        return json({ ok: true }, 200, { 'set-cookie': cookie(await makeToken(env)) });
      }

      if (path === '/api/logout' && request.method === 'POST') return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
      if (path === '/api/session' && request.method === 'GET') return json({ authenticated: await validSession(request, env) });

      if (path.startsWith('/media/') && request.method === 'GET') {
        const key = decodeURIComponent(path.slice('/media/'.length));
        const obj = await env.MEDIA.get(key);
        if (!obj) return new Response('Not found', { status: 404 });
        const headers = new Headers();
        obj.writeHttpMetadata(headers);
        headers.set('etag', obj.httpEtag);
        headers.set('cache-control', 'public, max-age=31536000, immutable');
        return new Response(obj.body, { headers });
      }

      if (path === '/api/public' && request.method === 'GET') {
        const [settings, content] = await Promise.all([getSettings(env), publicContent(env)]);
        return json({ settings, content });
      }

      if (path === '/api/youtube' && request.method === 'GET') return json(await youtube(env));

      if (path.startsWith('/api/admin/')) {
        if (!(await requireAdmin(request, env))) return json({ error: 'غير مصرح' }, 401);

        if (path === '/api/admin/content' && request.method === 'GET') {
          const rows = await env.DB.prepare('SELECT * FROM content ORDER BY created_at DESC').all();
          return json({ content: rows.results || [] });
        }

        if (path === '/api/admin/content' && request.method === 'POST') {
          const b = await request.json();
          const kind = ['release', 'visual'].includes(b.kind) ? b.kind : 'visual';
          const result = await env.DB.prepare('INSERT INTO content (kind,title,description,file_url,external_url,artwork_url,sort_order,published) VALUES (?,?,?,?,?,?,?,?)')
            .bind(
              kind,
              cleanText(b.title, 120),
              cleanText(b.description, 1000),
              cleanText(b.file_url, 500),
              cleanText(b.external_url, 1000),
              cleanText(b.artwork_url, 1000),
              Number(b.sort_order) || 0,
              Number(b.published) ? 1 : 0
            )
            .run();
          return json({ ok: true, id: result.meta.last_row_id });
        }

        const itemMatch = path.match(/^\/api\/admin\/content\/(\d+)$/);
        if (itemMatch && request.method === 'PUT') {
          const b = await request.json();
          await env.DB.prepare('UPDATE content SET kind=?,title=?,description=?,file_url=?,external_url=?,artwork_url=?,sort_order=?,published=? WHERE id=?')
            .bind(
              ['release', 'visual'].includes(b.kind) ? b.kind : 'visual',
              cleanText(b.title, 120),
              cleanText(b.description, 1000),
              cleanText(b.file_url, 500),
              cleanText(b.external_url, 1000),
              cleanText(b.artwork_url, 1000),
              Number(b.sort_order) || 0,
              Number(b.published) ? 1 : 0,
              Number(itemMatch[1])
            )
            .run();
          return json({ ok: true });
        }

        if (itemMatch && request.method === 'DELETE') {
          await env.DB.prepare('DELETE FROM content WHERE id=?').bind(Number(itemMatch[1])).run();
          return json({ ok: true });
        }

        if (path === '/api/admin/settings' && request.method === 'GET') return json({ settings: await getSettings(env) });
        if (path === '/api/admin/settings' && request.method === 'PUT') {
          const b = await request.json();
          for (const [key, value] of Object.entries(b)) {
            if (!['youtube', 'instagram', 'x', 'apple_music', 'artist_name', 'artist_bio'].includes(key)) continue;
            await env.DB.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
              .bind(key, cleanText(value, 1500))
              .run();
          }
          return json({ ok: true });
        }

        if (path === '/api/admin/upload' && request.method === 'POST') {
          const form = await request.formData();
          const file = form.get('file');
          if (!(file instanceof File)) return json({ error: 'اختر ملفًا أولاً' }, 400);
          if (file.size > 100 * 1024 * 1024) return json({ error: 'الحد الأقصى لحجم الملف 100MB' }, 413);
          const ext = safeExt(file.name);
          const key = `uploads/${crypto.randomUUID()}.${ext || 'bin'}`;
          await env.MEDIA.put(key, file.stream(), {
            httpMetadata: { contentType: file.type || 'application/octet-stream' },
            customMetadata: { originalName: cleanText(file.name, 180) }
          });
          return json({ ok: true, key, url: `/media/${key}`, name: file.name, size: file.size });
        }
      }

      if (path.startsWith('/api/')) return json({ error: 'غير موجود' }, 404);
      return env.ASSETS.fetch(request);
    } catch (err) {
      return json({ error: 'حدث خطأ في الخادم', detail: env.ENVIRONMENT === 'development' ? String(err) : undefined }, 500);
    }
  }
};






















































































































































































































































































































































