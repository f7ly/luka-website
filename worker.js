const COOKIE = 'luka_admin';
const SESSION_SECONDS = 60 * 60 * 24 * 7;
const ADMIN_USERNAME = 'LuKa';
const APPLE_STOREFRONT = 'us';

// ==========================================
// القيم الافتراضية المؤقتة (للتأكد من عمل الدخول)
// ==========================================
const DEFAULT_ADMIN_PASSWORD = 'Luka1275@';
const DEFAULT_SESSION_SECRET = 'a7d3f9e2c1b8a5f4e6d9c3b2a1f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c3b2a1f0';

// ==========================================
// Utilities
// ==========================================
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }
});

function b64url(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function unb64url(value) {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4)), char => char.charCodeAt(0));
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
}

function configuredAdminUsername(env) {
  return String(env.ADMIN_USERNAME || ADMIN_USERNAME).trim();
}

async function makeToken(env) {
  const secret = env.SESSION_SECRET || DEFAULT_SESSION_SECRET;
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS })));
  const sig = b64url(await hmac(secret, payload));
  return `${payload}.${sig}`;
}

async function validSession(request, env) {
  const cookieHeader = request.headers.get('Cookie') || '';
  const token = cookieHeader.split(';').map(part => part.trim()).find(part => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!token) return false;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return false;
  try {
    const secret = env.SESSION_SECRET || DEFAULT_SESSION_SECRET;
    const expected = b64url(await hmac(secret, payload));
    if (expected !== signature) return false;
    const data = JSON.parse(new TextDecoder().decode(unb64url(payload)));
    return Number(data.exp) > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function sessionCookie(token) {
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_SECONDS}`;
}

function clearCookie() {
  return `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

function cleanText(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

function safeExt(name) {
  return (name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
}

// ==========================================
// Database Helpers
// ==========================================
async function getSettings(env) {
  const result = await env.DB.prepare('SELECT key, value FROM settings').all();
  return Object.fromEntries((result.results || []).map(row => [row.key, row.value]));
}

async function publicContent(env) {
  const result = await env.DB.prepare('SELECT id, kind, title, description, file_url, external_url, artwork_url, created_at, sort_order FROM content WHERE published = 1 ORDER BY sort_order ASC, created_at DESC').all();
  return result.results || [];
}

// ==========================================
// YouTube Integration (يعتمد على settings.youtube)
// ==========================================

/**
 * تحويل أي شكل من أشكال روابط يوتيوب إلى معرّف مقبول من الـ API.
 * يدعم:
 *   - https://youtube.com/@notlwka
 *   - https://www.youtube.com/@notlwka/videos
 *   - https://youtube.com/channel/UCxxxxxxxxxxxxx
 *   - @notlwka
 *   - UCxxxxxxxxxxxxx
 *   - notlwka
 */
function parseYouTubeTarget(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;

  // إذا كان ID مباشر (يبدأ بـ UC)
  if (/^UC[A-Za-z0-9_-]{22}$/.test(raw)) {
    return { id: raw };
  }

  // إذا كان Handle مباشر (@xxx)
  if (raw.startsWith('@')) {
    return { forHandle: raw.slice(1) };
  }

  // إذا كان Handle بدون @ (xxx)
  if (!raw.includes('/') && !raw.includes('.')) {
    return { forHandle: raw };
  }

  // محاولة تفسيره كرابط
  try {
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
    const parts = url.pathname.split('/').filter(Boolean);

    // /channel/UCxxxx
    if (parts[0] === 'channel' && parts[1]) {
      return { id: parts[1] };
    }

    // /@handle
    if (parts[0]?.startsWith('@')) {
      return { forHandle: parts[0].slice(1) };
    }

    // /c/name أو /user/name (قديم)
    if ((parts[0] === 'c' || parts[0] === 'user') && parts[1]) {
      return { forHandle: parts[1] };
    }

    return null;
  } catch {
    return null;
  }
}

async function youtube(env, settings) {
  // 1. التحقق من مفتاح API
  if (!env.YOUTUBE_API_KEY) {
    return { enabled: false, error: 'YOUTUBE_API_KEY not configured', latest: [], popular: [] };
  }

  // 2. قراءة رابط القناة من الإعدادات
  const rawTarget = String(settings.youtube || '').trim();
  if (!rawTarget) {
    return { enabled: false, error: 'youtube URL not set in settings', latest: [], popular: [] };
  }

  const target = parseYouTubeTarget(rawTarget);
  if (!target) {
    return { enabled: false, error: 'invalid youtube URL', latest: [], popular: [] };
  }

  try {
    // 3. جلب القناة
    const channelParams = new URLSearchParams({
      part: 'snippet,contentDetails',
      key: env.YOUTUBE_API_KEY,
      ...target
    });
    const channelResponse = await fetch(`https://www.googleapis.com/youtube/v3/channels?${channelParams}`);

    if (!channelResponse.ok) {
      const errBody = await channelResponse.text();
      return { enabled: false, error: `YouTube API ${channelResponse.status}: ${errBody.slice(0, 200)}`, latest: [], popular: [] };
    }

    const channelData = await channelResponse.json();
    const channel = channelData.items?.[0];

    if (!channel) {
      return { enabled: false, error: 'channel not found', latest: [], popular: [] };
    }

    const playlistId = channel.contentDetails?.relatedPlaylists?.uploads;
    if (!playlistId) {
      return { enabled: true, error: 'uploads playlist not found', latest: [], popular: [] };
    }

    // 4. جلب آخر الفيديوهات
    const playlistParams = new URLSearchParams({
      part: 'snippet,contentDetails',
      playlistId,
      maxResults: '15',
      key: env.YOUTUBE_API_KEY
    });
    const playlistResponse = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?${playlistParams}`);
    if (!playlistResponse.ok) {
      return { enabled: false, error: `playlist API ${playlistResponse.status}`, latest: [], popular: [] };
    }
    const playlist = await playlistResponse.json();
    const ids = (playlist.items || []).map(item => item.contentDetails?.videoId).filter(Boolean);

    if (!ids.length) {
      return { enabled: true, channelTitle: channel.snippet?.title || '', latest: [], popular: [] };
    }

    // 5. جلب إحصائيات الفيديوهات
    const videoParams = new URLSearchParams({
      part: 'snippet,statistics',
      id: ids.join(','),
      key: env.YOUTUBE_API_KEY
    });
    const videoResponse = await fetch(`https://www.googleapis.com/youtube/v3/videos?${videoParams}`);
    if (!videoResponse.ok) {
      return { enabled: false, error: `videos API ${videoResponse.status}`, latest: [], popular: [] };
    }
    const videos = (await videoResponse.json()).items || [];

    const mapped = videos.map(video => ({
      id: video.id,
      url: `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`,
      title: video.snippet?.title || '',
      thumbnail: video.snippet?.thumbnails?.high?.url || video.snippet?.thumbnails?.medium?.url || '',
      views: Number(video.statistics?.viewCount || 0),
      publishedAt: video.snippet?.publishedAt || ''
    }));

    return {
      enabled: true,
      channelTitle: channel.snippet?.title || '',
      channelUrl: rawTarget,
      latest: [...mapped].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 6),
      popular: [...mapped].sort((a, b) => b.views - a.views).slice(0, 6)
    };

  } catch (err) {
    return { enabled: false, error: err.message || 'unknown error', latest: [], popular: [] };
  }
}

// ==========================================
// Spotify Integration
// ==========================================
function spotifyArtistId(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/(?:open\.spotify\.com\/(?:embed\/)?artist\/|spotify:artist:)([A-Za-z0-9]+)/i);
  return match?.[1] || '';
}

async function spotify(env, settings) {
  const artistId = spotifyArtistId(settings.spotify);
  if (!artistId) return { enabled: false, latest: [], popular: [] };
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
    return { enabled: true, configured: false, artistUrl: settings.spotify, latest: [], popular: [] };
  }

  const credentials = btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`);
  const tokenResponse = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { authorization: `Basic ${credentials}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials'
  });
  if (!tokenResponse.ok) throw new Error('Spotify authentication failed');
  const token = (await tokenResponse.json()).access_token;
  const headers = { authorization: `Bearer ${token}` };
  const [albumsResponse, tracksResponse] = await Promise.all([
    fetch(`https://api.spotify.com/v1/artists/${artistId}/albums?include_groups=album,single&market=US&limit=20`, { headers }),
    fetch(`https://api.spotify.com/v1/artists/${artistId}/top-tracks?market=US`, { headers })
  ]);
  if (!albumsResponse.ok || !tracksResponse.ok) throw new Error('Spotify artist data lookup failed');
  const [albumsData, tracksData] = await Promise.all([albumsResponse.json(), tracksResponse.json()]);
  const latest = (albumsData.items || []).sort((a, b) => String(b.release_date).localeCompare(String(a.release_date))).slice(0, 3).map(album => ({
    id: album.id, title: album.name, url: album.external_urls?.spotify || '', thumbnail: album.images?.[0]?.url || '', publishedAt: album.release_date || '', type: album.album_type || 'album'
  }));
  const popular = (tracksData.tracks || []).slice(0, 3).map(track => ({
    id: track.id, title: track.name, url: track.external_urls?.spotify || '', thumbnail: track.album?.images?.[0]?.url || '', views: track.popularity || 0, type: 'track'
  }));
  return { enabled: true, configured: true, artistUrl: settings.spotify, latest, popular };
}

// ==========================================
// Apple Music Integration
// ==========================================
function appleArtistId(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/(?:music|embed)\.apple\.com\/[^/]+\/artist\/[^/]*\/(\d+)/i);
  return match?.[1] || '';
}

async function appleMusic(env, settings) {
  const artistUrl = String(settings.apple_music || '').trim();
  const artistId = appleArtistId(artistUrl);
  if (!artistUrl) return { enabled: false, latest: [] };
  if (!env.APPLE_MUSIC_TOKEN || !artistId) return { enabled: true, configured: false, artistUrl, latest: [] };

  const storefront = cleanText(env.APPLE_MUSIC_STOREFRONT || APPLE_STOREFRONT, 10);
  const response = await fetch(`https://api.music.apple.com/v1/catalog/${encodeURIComponent(storefront)}/artists/${encodeURIComponent(artistId)}/albums?limit=10`, {
    headers: { authorization: `Bearer ${env.APPLE_MUSIC_TOKEN}` }
  });
  if (!response.ok) throw new Error('Apple Music artist lookup failed');
  const payload = await response.json();
  const latest = (payload.data || []).slice(0, 6).map(album => ({
    id: album.id, title: album.attributes?.name || '', url: album.attributes?.url || artistUrl,
    thumbnail: album.attributes?.artwork?.url?.replace('{w}', '600').replace('{h}', '600') || '',
    publishedAt: album.attributes?.releaseDate || '', type: album.attributes?.recordType || 'album'
  }));
  return { enabled: true, configured: true, artistUrl, latest };
}

// ==========================================
// Main Worker
// ==========================================
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    try {
      // --- Authentication ---
      if (path === '/api/login' && request.method === 'POST') {
        const adminPassword = env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD;
        const body = await request.json();
        const username = String(body.username || '').trim();
        const password = String(body.password || '');
        
        if (username !== configuredAdminUsername(env) || password !== adminPassword) {
          return json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' }, 401);
        }
        return json({ ok: true }, 200, { 'set-cookie': sessionCookie(await makeToken(env)) });
      }

      if (path === '/api/logout' && request.method === 'POST') return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
      if (path === '/api/session' && request.method === 'GET') return json({ authenticated: await validSession(request, env) });

      // --- Media Serving ---
      if (path.startsWith('/media/') && request.method === 'GET') {
        const key = decodeURIComponent(path.slice('/media/'.length));
        const object = await env.MEDIA.get(key);
        if (!object) return new Response('Not found', { status: 404 });
        const headers = new Headers();
        object.writeHttpMetadata(headers);
        headers.set('etag', object.httpEtag);
        headers.set('cache-control', 'public, max-age=31536000, immutable');
        headers.set('x-content-type-options', 'nosniff');
        return new Response(object.body, { headers });
      }

      // --- Public APIs ---
      if (path === '/api/public' && request.method === 'GET') {
        const [settings, content] = await Promise.all([getSettings(env), publicContent(env)]);
        return json({ settings, content });
      }

      if (path === '/api/youtube' && request.method === 'GET') {
        const settings = await getSettings(env);
        return json(await youtube(env, settings), 200, { 'cache-control': 'public, max-age=900' });
      }
      if (path === '/api/spotify' && request.method === 'GET') {
        const settings = await getSettings(env);
        return json(await spotify(env, settings), 200, { 'cache-control': 'public, max-age=1800' });
      }
      if (path === '/api/apple-music' && request.method === 'GET') {
        const settings = await getSettings(env);
        return json(await appleMusic(env, settings), 200, { 'cache-control': 'public, max-age=1800' });
      }

      // --- Public Tickets ---
      if (path === '/api/public/tickets' && request.method === 'POST') {
        const body = await request.json();
        const name = cleanText(body.name, 120);
        const email = cleanText(body.email, 200);
        const subject = cleanText(body.subject, 80);
        const message = cleanText(body.message, 5000);

        if (!name || !email || !message) return json({ error: 'الحقول مطلوبة' }, 400);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'بريد إلكتروني غير صالح' }, 400);
        if (!['collab', 'inquiry', 'issue'].includes(subject)) return json({ error: 'موضوع غير صالح' }, 400);

        const result = await env.DB.prepare(
          "INSERT INTO tickets (name, email, subject, message, status, created_at) VALUES (?, ?, ?, ?, 'open', datetime('now'))"
        ).bind(name, email, subject, message).run();

        return json({ ok: true, ticketId: result.meta.last_row_id });
      }

      // --- Admin Protected Routes ---
      if (path.startsWith('/api/admin/')) {
        if (!(await validSession(request, env))) return json({ error: 'غير مصرح' }, 401);

        if (path === '/api/admin/content' && request.method === 'GET') {
          const result = await env.DB.prepare('SELECT * FROM content ORDER BY created_at DESC').all();
          return json({ content: result.results || [] });
        }
        if (path === '/api/admin/content' && request.method === 'POST') {
          const body = await request.json();
          const kind = ['release', 'visual'].includes(body.kind) ? body.kind : 'visual';
          if (!cleanText(body.title, 120)) return json({ error: 'العنوان مطلوب.' }, 400);
          const result = await env.DB.prepare('INSERT INTO content (kind,title,description,file_url,external_url,artwork_url,sort_order,published) VALUES (?,?,?,?,?,?,?,?)')
            .bind(kind, cleanText(body.title, 120), cleanText(body.description, 1000), cleanText(body.file_url, 500), cleanText(body.external_url, 1000), cleanText(body.artwork_url, 1000), Number(body.sort_order) || 0, Number(body.published) ? 1 : 0)
            .run();
          return json({ ok: true, id: result.meta.last_row_id });
        }

        const itemMatch = path.match(/^\/api\/admin\/content\/(\d+)$/);
        if (itemMatch && request.method === 'PUT') {
          const body = await request.json();
          if (!cleanText(body.title, 120)) return json({ error: 'العنوان مطلوب.' }, 400);
          await env.DB.prepare('UPDATE content SET kind=?,title=?,description=?,file_url=?,external_url=?,artwork_url=?,sort_order=?,published=? WHERE id=?')
            .bind(['release', 'visual'].includes(body.kind) ? body.kind : 'visual', cleanText(body.title, 120), cleanText(body.description, 1000), cleanText(body.file_url, 500), cleanText(body.external_url, 1000), cleanText(body.artwork_url, 1000), Number(body.sort_order) || 0, Number(body.published) ? 1 : 0, Number(itemMatch[1]))
            .run();
          return json({ ok: true });
        }
        if (itemMatch && request.method === 'DELETE') {
          await env.DB.prepare('DELETE FROM content WHERE id=?').bind(Number(itemMatch[1])).run();
          return json({ ok: true });
        }

        if (path === '/api/admin/settings' && request.method === 'GET') return json({ settings: await getSettings(env) });
        if (path === '/api/admin/settings' && request.method === 'PUT') {
          const body = await request.json();
          const allowed = ['youtube', 'instagram', 'x', 'apple_music', 'spotify', 'artist_name', 'artist_bio'];
          for (const [key, value] of Object.entries(body)) {
            if (!allowed.includes(key)) continue;
            await env.DB.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
              .bind(key, cleanText(value, 1500)).run();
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
          await env.MEDIA.put(key, file.stream(), { httpMetadata: { contentType: file.type || 'application/octet-stream' }, customMetadata: { originalName: cleanText(file.name, 180) } });
          return json({ ok: true, key, url: `/media/${key}`, name: cleanText(file.name, 180), size: file.size });
        }

        if (path === '/api/admin/tickets' && request.method === 'GET') {
          const result = await env.DB.prepare('SELECT * FROM tickets ORDER BY created_at DESC').all();
          return json({ tickets: result.results || [] });
        }

        const ticketMatch = path.match(/^\/api\/admin\/tickets\/(\d+)$/);
        if (ticketMatch && request.method === 'PUT') {
          const body = await request.json();
          const id = Number(ticketMatch[1]);
          const allowedStatuses = ['open', 'in_progress', 'closed'];

          if (body.status !== undefined) {
            if (!allowedStatuses.includes(body.status)) return json({ error: 'حالة غير صالحة' }, 400);
            await env.DB.prepare('UPDATE tickets SET status=? WHERE id=?').bind(body.status, id).run();
          }
          if (body.admin_reply !== undefined) {
            await env.DB.prepare('UPDATE tickets SET admin_reply=? WHERE id=?')
              .bind(cleanText(body.admin_reply, 5000), id).run();
          }
          return json({ ok: true });
        }

        if (ticketMatch && request.method === 'DELETE') {
          await env.DB.prepare('DELETE FROM tickets WHERE id=?').bind(Number(ticketMatch[1])).run();
          return json({ ok: true });
        }
      }

      if (path.startsWith('/api/')) return json({ error: 'غير موجود' }, 404);
      return env.ASSETS.fetch(request);
    } catch (error) {
      return json({ error: 'حدث خطأ في الخادم', detail: env.ENVIRONMENT === 'development' ? String(error) : undefined }, 500);
    }
  }
};
