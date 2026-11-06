import { createSupabase } from './supabase-db.js';
const COOKIE = 'luka_admin';
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const ADMIN_USERNAME = 'LuKa';
const APPLE_STOREFRONT = 'us';

// ==========================================
// Utilities
// ==========================================
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }
});

function cleanText(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

function safeExt(name) {
  return (name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
}

const encoder = new TextEncoder();
function base64UrlToBytes(value) { const normalized=value.replace(/-/g,'+').replace(/_/g,'/'); const padded=normalized+'='.repeat((4-normalized.length%4)%4); const binary=atob(padded); return Uint8Array.from(binary,c=>c.charCodeAt(0)); }
function bytesToBase64Url(bytes) { let binary=''; for(const byte of new Uint8Array(bytes)) binary+=String.fromCharCode(byte); return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,''); }
async function sessionKey(env) { const secret=String(env.SESSION_SECRET||''); if(secret.length<32) throw new Error('SESSION_SECRET must be at least 32 characters'); return crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']); }
async function hashSessionToken(token) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(token));
  return bytesToBase64Url(new Uint8Array(digest));
}
async function createSessionToken(env) {
  const token = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const tokenHash = await hashSessionToken(token);
  const supabase = createSupabase(env);
  await supabase.remove('admin_sessions','expires_at=lte.'+Math.floor(Date.now()/1000),{returning:false});
  await supabase.insert('admin_sessions',{token_hash:tokenHash,expires_at:expires},{returning:false});
  return token;
}
async function hasValidSession(request, env) {
  try {
    await ensureSupabaseMigrated(env);
    const cookie = request.headers.get('Cookie') || '';
    const match = cookie.split(';').map(part => part.trim()).find(part => part.startsWith(COOKIE + '='));
    const tokenValue = match ? match.slice(COOKIE.length + 1) : '';
    if (!tokenValue || !/^[A-Za-z0-9_-]{40,60}$/.test(tokenValue)) return false;
    const tokenHash = await hashSessionToken(tokenValue);
    const supabase = createSupabase(env);
    const rows = await supabase.select('admin_sessions','select=expires_at&token_hash=eq.'+tokenHash+'&limit=1');
    const row = rows?.[0];
    if (!row) return false;
    if (Number(row.expires_at) <= Math.floor(Date.now()/1000)) {
      await supabase.remove('admin_sessions','token_hash=eq.'+tokenHash,{returning:false});
      return false;
    }
    return true;
  } catch (error) {
    console.error('Supabase admin session validation failed:', error && error.stack ? error.stack : error);
    throw error;
  }
}
async function deleteAdminSession(request, env) {
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.split(';').map(part => part.trim()).find(part => part.startsWith(COOKIE + '='));
  const tokenValue = match ? match.slice(COOKIE.length + 1) : '';
  if (!tokenValue) return;
  const tokenHash = await hashSessionToken(tokenValue);
  const supabase = createSupabase(env);
  await supabase.remove('admin_sessions','token_hash=eq.'+tokenHash,{returning:false});
}

 // Core D1 schema — additive only. Existing rows and tables are never dropped.
let coreTablesReady;
async function ensureCoreTables(env) {
  if (!coreTablesReady) {
    coreTablesReady = (async () => {
      await env.DB.prepare(`CREATE TABLE IF NOT EXISTS content (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL DEFAULT 'release',
        title TEXT NOT NULL DEFAULT '',
        description TEXT DEFAULT '',
        file_url TEXT DEFAULT '',
        external_url TEXT DEFAULT '',
        artwork_url TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        sort_order INTEGER NOT NULL DEFAULT 0,
        published INTEGER NOT NULL DEFAULT 1
      )`).run();
      await env.DB.prepare(`CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL DEFAULT ''
      )`).run();

      const contentInfo = await env.DB.prepare('PRAGMA table_info(content)').all();
      const contentColumns = new Set((contentInfo.results || []).map(column => column.name));
      if (!contentColumns.has('id')) throw new Error('D1 content table is missing its id column; existing data was not changed.');
      const contentAdditions = [
        ['kind', "TEXT NOT NULL DEFAULT 'release'"],
        ['title', "TEXT NOT NULL DEFAULT ''"],
        ['description', "TEXT DEFAULT ''"],
        ['file_url', "TEXT DEFAULT ''"],
        ['external_url', "TEXT DEFAULT ''"],
        ['artwork_url', "TEXT DEFAULT ''"],
        ['created_at', "TEXT NOT NULL DEFAULT ''"],
        ['sort_order', 'INTEGER NOT NULL DEFAULT 0'],
        ['published', 'INTEGER NOT NULL DEFAULT 1']
      ];
      for (const [column, definition] of contentAdditions) {
        if (!contentColumns.has(column)) {
          await env.DB.prepare('ALTER TABLE content ADD COLUMN ' + column + ' ' + definition).run();
        }
      }
      await env.DB.prepare("UPDATE content SET created_at = datetime('now') WHERE created_at IS NULL OR created_at = ''").run();

      const settingsInfo = await env.DB.prepare('PRAGMA table_info(settings)').all();
      const settingsColumns = new Set((settingsInfo.results || []).map(column => column.name));
      if (!settingsColumns.has('key')) {
        await env.DB.prepare("ALTER TABLE settings ADD COLUMN key TEXT NOT NULL DEFAULT ''").run();
      }
      if (!settingsColumns.has('value')) {
        await env.DB.prepare("ALTER TABLE settings ADD COLUMN value TEXT NOT NULL DEFAULT ''").run();
      }

      await env.DB.prepare(`INSERT OR IGNORE INTO settings (key,value) VALUES
        ('youtube','https://youtube.com/@notlwka'),
        ('instagram','https://instagram.com/lw.x'),
        ('x','https://x.com/NotLwka'),
        ('apple_music','https://music.apple.com/'),
        ('spotify',''),
        ('artist_name','LuKa'),
        ('artist_bio','Independent artist building a world through sound, visuals and personal expression.'),
        ('background_audio_url',''),
        ('background_audio_enabled','0'),
        ('background_audio_volume','8'),
        ('background_audio_echo','12')
      `).run();

      await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_content_public_order ON content(published,sort_order ASC,created_at DESC)').run();
      await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_content_kind_order ON content(kind,sort_order ASC,created_at DESC)').run();

    })().catch(error => {
      coreTablesReady = null;
      throw error;
    });
  }
  await coreTablesReady;
}
function sameOrigin(request,url) { const origin=request.headers.get('Origin'); return !origin||origin===url.origin; }


// Support inbox schema — additive migration only; never drops or replaces ticket data.
let ticketsTableReady;
async function ensureTicketsTable(env) {
  if (!ticketsTableReady) {
    ticketsTableReady = (async () => {
      await env.DB.prepare(`CREATE TABLE IF NOT EXISTS tickets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL DEFAULT 'inquiry',
        message TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open',
        admin_reply TEXT NOT NULL DEFAULT '',
        admin_reply_at TEXT DEFAULT NULL,
        user_replies TEXT NOT NULL DEFAULT '[]',
        image_url TEXT NOT NULL DEFAULT '',
        admin_image_url TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`).run();

      const info = await env.DB.prepare('PRAGMA table_info(tickets)').all();
      const columns = new Set((info.results || []).map(column => column.name));
      if (!columns.has('id')) throw new Error('D1 tickets table is missing its id column; existing data was not changed.');
      const additions = [
        ['name', "TEXT NOT NULL DEFAULT ''"],
        ['email', "TEXT NOT NULL DEFAULT ''"],
        ['subject', "TEXT NOT NULL DEFAULT 'inquiry'"],
        ['message', "TEXT NOT NULL DEFAULT ''"],
        ['status', "TEXT NOT NULL DEFAULT 'open'"],
        ['admin_reply', "TEXT NOT NULL DEFAULT ''"],
        ['admin_reply_at', 'TEXT DEFAULT NULL'],
        ['user_replies', "TEXT NOT NULL DEFAULT '[]'"],
        ['image_url', "TEXT NOT NULL DEFAULT ''"],
        ['admin_image_url', "TEXT NOT NULL DEFAULT ''"],
        ['created_at', "TEXT NOT NULL DEFAULT ''"],
        ['updated_at', "TEXT NOT NULL DEFAULT ''"]
      ];
      for (const [column, definition] of additions) {
        if (!columns.has(column)) {
          await env.DB.prepare('ALTER TABLE tickets ADD COLUMN ' + column + ' ' + definition).run();
        }
      }
      await env.DB.prepare("UPDATE tickets SET created_at=datetime('now') WHERE created_at IS NULL OR created_at=''").run();
      await env.DB.prepare("UPDATE tickets SET updated_at=created_at WHERE updated_at IS NULL OR updated_at=''").run();
      await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status)').run();
      await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_tickets_created ON tickets(created_at DESC)').run();
    })().catch(error => {
      ticketsTableReady = null;
      throw error;
    });
  }
  await ticketsTableReady;
}

// Section-to-table mapping: Audio, Videos and Frequencies all use studio_library,
// separated by the category discriminator. No section writes into another category.
let studioLibraryTableReady;
async function ensureStudioLibraryTable(env) {
  if (!studioLibraryTableReady) {
    studioLibraryTableReady = (async () => {
      await env.DB.prepare(`CREATE TABLE IF NOT EXISTS studio_library (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL CHECK(category IN ('audio','video','frequency')),
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        media_url TEXT DEFAULT '',
        external_url TEXT DEFAULT '',
        artwork_url TEXT DEFAULT '',
        published INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        sort_order INTEGER NOT NULL DEFAULT 0
      )`).run();
      const info = await env.DB.prepare('PRAGMA table_info(studio_library)').all();
      const columns = new Set((info.results || []).map(column => column.name));
      const additions = [
        ['category', "TEXT NOT NULL DEFAULT 'audio'"],
        ['title', "TEXT NOT NULL DEFAULT ''"],
        ['description', "TEXT DEFAULT ''"],
        ['media_url', "TEXT DEFAULT ''"],
        ['external_url', "TEXT DEFAULT ''"],
        ['artwork_url', "TEXT DEFAULT ''"],
        ['published', 'INTEGER NOT NULL DEFAULT 1'],
        ['created_at', "TEXT NOT NULL DEFAULT ''"],
        ['sort_order', 'INTEGER NOT NULL DEFAULT 0']
      ];
      for (const [column, definition] of additions) {
        if (!columns.has(column)) {
          await env.DB.prepare('ALTER TABLE studio_library ADD COLUMN ' + column + ' ' + definition).run();
        }
      }
      await env.DB.prepare("UPDATE studio_library SET created_at=datetime('now') WHERE created_at IS NULL OR created_at=''").run();
    })().catch(error => { studioLibraryTableReady = null; throw error; });
  }
  await studioLibraryTableReady;
}
async function ensureYouTubeOAuthTables() {
  // OAuth credentials and temporary states are stored in Supabase.
}
async function youtubeTokenKey(env) {
  const secret = String(env.SESSION_SECRET || '');
  if (secret.length < 32) throw new Error('SESSION_SECRET is not configured');
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(secret + ':youtube-oauth-token:v1'));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt','decrypt']);
}
async function encryptYouTubeToken(env, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, await youtubeTokenKey(env), encoder.encode(value));
  return bytesToBase64Url(iv) + '.' + bytesToBase64Url(new Uint8Array(encrypted));
}
async function decryptYouTubeToken(env, value) {
  const [ivPart, dataPart] = String(value || '').split('.');
  if (!ivPart || !dataPart) throw new Error('Stored YouTube token is invalid');
  const decrypted = await crypto.subtle.decrypt({ name:'AES-GCM', iv:base64UrlToBytes(ivPart) }, await youtubeTokenKey(env), base64UrlToBytes(dataPart));
  return new TextDecoder().decode(decrypted);
}
async function getYouTubeAccessToken(env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new Error('أضف GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في Cloudflare Worker Secrets أولاً.');
  const supabase = createSupabase(env);
  const rows = await supabase.select('youtube_oauth','select=refresh_token&id=eq.1&limit=1');
  const row = rows?.[0];
  if (!row?.refresh_token) throw new Error('اربط قناة YouTube أولاً من لوحة التحكم.');
  const refreshToken = await decryptYouTubeToken(env, row.refresh_token);
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method:'POST', headers:{'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,refresh_token:refreshToken,grant_type:'refresh_token'})
  });
  const payload = await response.json();
  if (!response.ok || !payload.access_token) throw new Error(payload.error_description || payload.error || 'Google token refresh failed');
  return payload.access_token;
}

function adminCookie(token) { return COOKIE+'='+token+'; Path=/; Max-Age='+SESSION_SECONDS+'; HttpOnly; Secure; SameSite=Lax'; }
function clearAdminCookie() { return COOKIE+'=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax'; }

// ==========================================
// Database Helpers
// ==========================================

let analyticsTableReady;
async function ensureAnalyticsTable(env) {
  if (!analyticsTableReady) {
    analyticsTableReady = (async () => {
      await env.DB.prepare(
        'CREATE TABLE IF NOT EXISTS site_visits (visit_date TEXT PRIMARY KEY, visits INTEGER NOT NULL DEFAULT 0)'
      ).run();
      const info = await env.DB.prepare('PRAGMA table_info(site_visits)').all();
      const columns = new Set((info.results || []).map(column => column.name));
      if (!columns.has('visit_date')) throw new Error('D1 site_visits table is missing visit_date; existing data was not changed.');
      if (!columns.has('visits')) await env.DB.prepare('ALTER TABLE site_visits ADD COLUMN visits INTEGER NOT NULL DEFAULT 0').run();
      await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_site_visits_date ON site_visits(visit_date)').run();
    })().catch(error => { analyticsTableReady = null; throw error; });
  }
  await analyticsTableReady;
}
function riyadhDate() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + '-' + values.month + '-' + values.day;
}

let studioTablesReady;
async function ensureStudioTables(env) {
  if (!studioTablesReady) {
    studioTablesReady = (async () => {
      await ensureCoreTables(env);
      await env.DB.prepare(`CREATE TABLE IF NOT EXISTS release_metadata (
        content_id INTEGER PRIMARY KEY,
        release_type TEXT NOT NULL DEFAULT 'single',
        release_date TEXT DEFAULT '',
        label_name TEXT DEFAULT '',
        upc TEXT DEFAULT '',
        isrc TEXT DEFAULT '',
        genre TEXT DEFAULT '',
        language TEXT DEFAULT '',
        explicit TEXT DEFAULT 'no',
        copyright_line TEXT DEFAULT '',
        producer TEXT DEFAULT '',
        songwriter TEXT DEFAULT '',
        duration TEXT DEFAULT '',
        spotify_url TEXT DEFAULT '',
        apple_music_url TEXT DEFAULT '',
        youtube_music_url TEXT DEFAULT '',
        soundcloud_url TEXT DEFAULT '',
        tidal_url TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`).run();
      await env.DB.prepare(`CREATE TABLE IF NOT EXISTS studio_activity (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT NOT NULL,
        entity TEXT NOT NULL DEFAULT '',
        entity_id TEXT DEFAULT '',
        detail TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`).run();
      await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_studio_activity_created ON studio_activity(created_at DESC)').run();
      const metadataInfo = await env.DB.prepare('PRAGMA table_info(release_metadata)').all();
      const metadataColumns = new Set((metadataInfo.results || []).map(column => column.name));
      const metadataAdditions = [
        ['release_type', "TEXT NOT NULL DEFAULT 'single'"], ['release_date', "TEXT DEFAULT ''"],
        ['label_name', "TEXT DEFAULT ''"], ['upc', "TEXT DEFAULT ''"], ['isrc', "TEXT DEFAULT ''"],
        ['genre', "TEXT DEFAULT ''"], ['language', "TEXT DEFAULT ''"], ['explicit', "TEXT DEFAULT 'no'"],
        ['copyright_line', "TEXT DEFAULT ''"], ['producer', "TEXT DEFAULT ''"], ['songwriter', "TEXT DEFAULT ''"],
        ['duration', "TEXT DEFAULT ''"], ['spotify_url', "TEXT DEFAULT ''"], ['apple_music_url', "TEXT DEFAULT ''"],
        ['youtube_music_url', "TEXT DEFAULT ''"], ['soundcloud_url', "TEXT DEFAULT ''"], ['tidal_url', "TEXT DEFAULT ''"],
        ['notes', "TEXT DEFAULT ''"], ['updated_at', "TEXT NOT NULL DEFAULT ''"]
      ];
      for (const [column, definition] of metadataAdditions) {
        if (!metadataColumns.has(column)) {
          await env.DB.prepare('ALTER TABLE release_metadata ADD COLUMN ' + column + ' ' + definition).run();
        }
      }
    })().catch(error => { studioTablesReady = null; throw error; });
  }
  await studioTablesReady;
}

async function recordStudioActivity(env, action, entity, entityId, detail) {
  try {
    const supabase = createSupabase(env);
    await supabase.insert('studio_activity', {
      action: cleanText(action, 60),
      entity: cleanText(entity, 60),
      entity_id: cleanText(entityId, 80),
      detail: cleanText(detail, 240)
    }, { returning: false });
  } catch (error) {
    console.error('Supabase studio activity log failed:', error.message);
  }
}

let supabaseMigrationPromise;
async function ensureSupabaseMigrated(env) {
  const supabase = createSupabase(env);
  const markerRows = await supabase.select('settings','select=value&key=eq._system_d1_migrated_at&limit=1');
  if (markerRows?.length) {
    let previous = {};
    try { previous = JSON.parse(markerRows[0].value || '{}'); } catch {}
    return { alreadyMigrated:true, imported:previous.imported || {} };
  }
  if (supabaseMigrationPromise) return supabaseMigrationPromise;
  supabaseMigrationPromise = (async () => {
    if (!env.DB || typeof env.DB.prepare !== 'function') throw new Error('D1 source is unavailable for the one-time data migration.');
    await Promise.all([
      ensureStudioTables(env),
      ensureStudioLibraryTable(env),
      ensureTicketsTable(env),
      ensureAnalyticsTable(env)
    ]);
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS youtube_oauth (id INTEGER PRIMARY KEY CHECK(id=1), refresh_token TEXT NOT NULL, channel_id TEXT DEFAULT '', channel_title TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    const tableQueries = {
      settings:'SELECT key,value FROM settings ORDER BY key',
      content:'SELECT id,kind,title,description,file_url,external_url,artwork_url,created_at,sort_order,published FROM content ORDER BY id',
      tickets:'SELECT id,name,email,subject,message,status,admin_reply,admin_reply_at,user_replies,image_url,admin_image_url,created_at,updated_at FROM tickets ORDER BY id',
      site_visits:'SELECT visit_date,visits FROM site_visits ORDER BY visit_date',
      studio_library:'SELECT id,category,title,description,media_url,external_url,artwork_url,published,created_at,sort_order FROM studio_library ORDER BY id',
      release_metadata:'SELECT * FROM release_metadata ORDER BY content_id',
      studio_activity:'SELECT id,action,entity,entity_id,detail,created_at FROM studio_activity ORDER BY id',
      youtube_oauth:'SELECT id,refresh_token,channel_id,channel_title,updated_at FROM youtube_oauth ORDER BY id'
    };
    const plan=[['settings','key'],['content','id'],['tickets','id'],['site_visits','visit_date'],['studio_library','id'],['release_metadata','content_id'],['studio_activity','id'],['youtube_oauth','id']];
    const data={};
    for (const [table,query] of Object.entries(tableQueries)) {
      const result=await env.DB.prepare(query).all();
      data[table]=result.results||[];
    }
    const totalRows=plan.reduce((sum,[table])=>sum+data[table].length,0);
    if(totalRows>50000) throw new Error('D1 contains more than 50,000 rows. Use the manual export/import process.');
    const imported={};
    for(const [table,conflict] of plan) {
      const rows=data[table];
      for(let offset=0;offset<rows.length;offset+=100) {
        const batch=rows.slice(offset,offset+100).map(row=>
          table==='studio_activity' && row.entity_id!=null ? {...row,entity_id:String(row.entity_id)} : row
        );
        if(batch.length) await supabase.upsert(table,batch,{onConflict:conflict,returning:false});
      }
      imported[table]=rows.length;
    }
    await supabase.rpc('reset_luka_identity_sequences');
    const completed={at:new Date().toISOString(),imported};
    await supabase.upsert('settings',{key:'_system_d1_migrated_at',value:JSON.stringify(completed)},{onConflict:'key',returning:false});
    return {alreadyMigrated:false,imported};
  })().catch(error=>{supabaseMigrationPromise=null;throw error;});
  return supabaseMigrationPromise;
}

async function getSettings(env) {
  await ensureSupabaseMigrated(env);
  const supabase = createSupabase(env);
  const rows = await supabase.select('settings', 'select=key,value&order=key.asc');
  const settings = Object.fromEntries((rows || []).map(row => [row.key, row.value]));
  delete settings._system_d1_migrated_at;
  return settings;
}

async function publicContent(env) {
  const supabase = createSupabase(env);
  return await supabase.select('content', 'select=id,kind,title,description,file_url,external_url,artwork_url,created_at,sort_order,published&published=eq.1&order=sort_order.asc,created_at.desc');
}

async function publicStudioLibrary(env) {
  const supabase = createSupabase(env);
  return await supabase.select('studio_library', 'select=id,category,title,description,media_url,external_url,artwork_url,created_at,sort_order,published&published=eq.1&order=sort_order.asc,created_at.desc');
}

async function cleanupTickets(env) {
  try {
    const supabase = createSupabase(env);
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await supabase.remove('tickets', 'status=eq.closed&updated_at=lte.' + encodeURIComponent(cutoff), { returning: false });
  } catch (err) {
    console.error('Supabase ticket cleanup error:', err.message);
  }
}

// ==========================================
// YouTube Integration
// ==========================================
function parseYouTubeTarget(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;

  if (/^UC[A-Za-z0-9_-]{22}$/.test(raw)) {
    return { id: raw };
  }

  if (raw.startsWith('@')) {
    return { forHandle: raw.slice(1) };
  }

  if (!raw.includes('/') && !raw.includes('.')) {
    return { forHandle: raw };
  }

  try {
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
    const parts = url.pathname.split('/').filter(Boolean);

    if (parts[0] === 'channel' && parts[1]) {
      return { id: parts[1] };
    }

    if (parts[0]?.startsWith('@')) {
      return { forHandle: parts[0].slice(1) };
    }

    if ((parts[0] === 'c' || parts[0] === 'user') && parts[1]) {
      return { forHandle: parts[1] };
    }

    return null;
  } catch {
    return null;
  }
}

async function youtube(env, settings) {
  if (!env.YOUTUBE_API_KEY) {
    return { enabled: false, error: 'YOUTUBE_API_KEY not configured', latest: [], popular: [] };
  }

  const rawTarget = String(settings.youtube || '').trim();
  if (!rawTarget) {
    return { enabled: false, error: 'youtube URL not set in settings', latest: [], popular: [] };
  }

  const target = parseYouTubeTarget(rawTarget);
  if (!target) {
    return { enabled: false, error: 'invalid youtube URL', latest: [], popular: [] };
  }

  try {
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

// Resolve safe platform metadata for Discography's link publisher.
async function previewPlatformLink(rawValue) {
  let target;
  try { target = new URL(String(rawValue || '').trim()); } catch { throw new Error('رابط غير صالح'); }
  if (target.protocol !== 'https:') throw new Error('استخدم رابط HTTPS آمن');
  const allowedHosts = ['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be','open.spotify.com','spotify.link','soundcloud.com','www.soundcloud.com','m.soundcloud.com','music.apple.com','www.music.apple.com','deezer.com','www.deezer.com','bandcamp.com','tidal.com','listen.tidal.com','vimeo.com','www.vimeo.com','player.vimeo.com','mixcloud.com','www.mixcloud.com'];
  const isAllowed = hostname => allowedHosts.includes(hostname.toLowerCase()) || hostname.toLowerCase().endsWith('.bandcamp.com');
  if (!isAllowed(target.hostname)) throw new Error('المنصة غير مدعومة حاليًا. جرّب YouTube أو Spotify أو SoundCloud أو Apple Music أو Deezer أو Tidal.');
  let provider = 'Platform', endpoint = '';
  if (['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be'].includes(target.hostname)) {
    provider = 'YouTube'; endpoint = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(target.href);
  } else if (['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(target.hostname)) {
    provider = 'Vimeo'; endpoint = 'https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(target.href);
  } else if (['mixcloud.com','www.mixcloud.com'].includes(target.hostname)) {
    provider = 'Mixcloud'; endpoint = 'https://www.mixcloud.com/oembed/?format=json&url=' + encodeURIComponent(target.href);
  } else if (target.hostname === 'open.spotify.com' || target.hostname === 'spotify.link') {
    provider = 'Spotify';
    if (target.hostname === 'spotify.link') {
      try {
        const resolved = await fetch(target.href, { method: 'HEAD', redirect: 'follow' });
        const finalUrl = new URL(resolved.url || target.href);
        if (finalUrl.hostname === 'open.spotify.com') target = finalUrl;
      } catch {}
    }
    endpoint = 'https://open.spotify.com/oembed?url=' + encodeURIComponent(target.href);
  } else if (target.hostname.includes('soundcloud.com')) {
    provider = 'SoundCloud'; endpoint = 'https://soundcloud.com/oembed?format=json&url=' + encodeURIComponent(target.href);
  } else if (target.hostname.includes('apple.com')) provider = 'Apple Music';
  else if (target.hostname.includes('deezer.com')) provider = 'Deezer';
  else if (target.hostname.endsWith('bandcamp.com')) provider = 'Bandcamp';
  else if (target.hostname.includes('tidal.com')) provider = 'Tidal';

  let title = '', thumbnail = '';
  if (endpoint) {
    try {
      const response = await fetch(endpoint, { headers: { accept: 'application/json' } });
      if (response.ok) {
        const data = await response.json();
        title = cleanText(data.title, 180);
        thumbnail = cleanText(data.thumbnail_url, 1000);
      }
    } catch {}
  }
  if (!title || !thumbnail) {
    try {
      const response = await fetch(target.href, { headers: { accept: 'text/html' }, redirect: 'follow' });
      const finalUrl = new URL(response.url || target.href);
      if (isAllowed(finalUrl.hostname) && response.ok && (response.headers.get('content-type') || '').includes('text/html')) {
        const page = (await response.text()).slice(0, 700000);
        for (const tagMatch of page.matchAll(/<meta\b[^>]*>/gi)) {
          const tag = tagMatch[0];
          const key = (tag.match(/\b(?:property|name)=["']([^"']+)["']/i) || [])[1]?.toLowerCase();
          const value = (tag.match(/\bcontent=["']([^"']*)["']/i) || [])[1] || '';
          if (!key || !value) continue;
          const decoded = value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
          if (!title && (key === 'og:title' || key === 'twitter:title')) title = cleanText(decoded, 180);
          if (!thumbnail && (key === 'og:image' || key === 'twitter:image')) thumbnail = cleanText(decoded, 1000);
        }
      }
    } catch {}
  }
  return { ok: true, provider, title, thumbnail, canonical_url: target.href };
}

// ==========================================
// Main Worker
// ==========================================
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    try {

      // YouTube OAuth callback — state is single-use and stored server-side.
      if (path === '/api/youtube/oauth/callback' && request.method === 'GET') {
        const code = url.searchParams.get('code') || '';
        const state = url.searchParams.get('state') || '';
        if (!code || !state) return new Response('Google authorization was cancelled or incomplete.', { status:400 });
        const supabase = createSupabase(env);
        const stateRows = await supabase.select('youtube_oauth_states','select=state&state=eq.'+encodeURIComponent(state)+'&expires_at=gt.'+Math.floor(Date.now()/1000)+'&limit=1');
        await supabase.remove('youtube_oauth_states','state=eq.'+encodeURIComponent(state),{returning:false});
        if (!stateRows?.length) return new Response('Authorization state expired. Return to LuKa Studio and connect again.', { status:400 });
        if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return new Response('Google OAuth secrets are missing in Cloudflare.', { status:503 });
        const redirectUri = url.origin + '/api/youtube/oauth/callback';
        const tokenResponse = await fetch('https://oauth2.googleapis.com/token', { method:'POST', headers:{'content-type':'application/x-www-form-urlencoded'}, body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:redirectUri,grant_type:'authorization_code'}) });
        const tokenData = await tokenResponse.json();
        if (!tokenResponse.ok || !tokenData.access_token) return new Response('Google token exchange failed: ' + cleanText(tokenData.error_description || tokenData.error, 300), { status:400 });
        const channelResponse = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet%2Cid&mine=true', { headers:{authorization:'Bearer '+tokenData.access_token} });
        const channelData = await channelResponse.json();
        const channel = channelData.items?.[0];
        if (!channel) return new Response('No YouTube channel was found on this Google account.', { status:400 });
        let refreshToken = tokenData.refresh_token;
        if (!refreshToken) {
          const oldRows = await supabase.select('youtube_oauth','select=refresh_token&id=eq.1&limit=1');
          if (oldRows?.[0]?.refresh_token) refreshToken = await decryptYouTubeToken(env, oldRows[0].refresh_token);
        }
        if (!refreshToken) return new Response('Google did not issue a refresh token. Revoke the existing LuKa Studio app access in your Google Account and connect again.', { status:400 });
        const encrypted = await encryptYouTubeToken(env, refreshToken);
        await supabase.upsert('youtube_oauth',{id:1,refresh_token:encrypted,channel_id:channel.id,channel_title:cleanText(channel.snippet?.title,160),updated_at:new Date().toISOString()},{onConflict:'id',returning:false});
        return Response.redirect(url.origin + '/admin?youtube=connected', 302);
      }

      // --- Secure Admin Authentication ---
      // Lightweight public diagnostic: confirms this domain reaches the expected Worker and bindings.
      if (path === '/api/health' && request.method === 'GET') {
        const bindings = {
          SUPABASE: Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY),
          LEGACY_D1: Boolean(env.DB && typeof env.DB.prepare === 'function'),
          MEDIA: Boolean(env.MEDIA && typeof env.MEDIA.put === 'function'),
          ASSETS: Boolean(env.ASSETS && typeof env.ASSETS.fetch === 'function')
        };
        let databaseReady = false;
        let schemaReady = false;
        if (bindings.SUPABASE) {
          try {
            const supabase = createSupabase(env);
            await Promise.all([
              supabase.select('settings','select=key&limit=1'),
              supabase.select('admin_sessions','select=token_hash&limit=1')
            ]);
            databaseReady = true;
            schemaReady = true;
          } catch (error) {
            console.error('Health check Supabase probe failed:', error.message);
          }
        }
        const authConfigured = String(env.ADMIN_PASSWORD || '').length >= 12 && String(env.SESSION_SECRET || '').length >= 32;
        const ok = schemaReady && databaseReady && bindings.MEDIA && bindings.ASSETS && authConfigured;
        return json({ ok, service: 'luka-official-site', bindings, databaseReady, schemaReady, authConfigured, primaryDatabase:'Supabase' });
      }

      if (path === '/api/login' && request.method === 'POST') {
        if (!sameOrigin(request, url)) return json({ error: 'طلب غير مسموح' }, 403);
        const password = String(env.ADMIN_PASSWORD || '');
        const secret = String(env.SESSION_SECRET || '');
        if (password.length < 12 || secret.length < 32) return json({ error: 'إعدادات الدخول غير مكتملة. تأكد من إضافة ADMIN_PASSWORD (12 حرفًا على الأقل) و SESSION_SECRET (32 حرفًا على الأقل) ضمن Worker Secrets في Cloudflare.' }, 503);
        let body;
        try { body = await request.json(); } catch { return json({ error: 'بيانات الدخول غير صالحة' }, 400); }
        const username = String(body.username || '').trim().toLowerCase();
        const supplied = String(body.password || '');
        const a = encoder.encode(supplied), b = encoder.encode(password);
        let diff = a.length ^ b.length;
        for (let i=0;i<Math.max(a.length,b.length);i++) diff |= (a[i]||0) ^ (b[i]||0);
        if (username !== ADMIN_USERNAME.toLowerCase() || diff !== 0) return json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' }, 401);
        const token = await createSessionToken(env);
        return json({ ok: true }, 200, { 'set-cookie': adminCookie(token) });
      }
      if (path === '/api/logout' && request.method === 'POST') {
        if (!sameOrigin(request, url)) return json({ error: 'طلب غير مسموح' }, 403);
        await deleteAdminSession(request, env);
        return json({ ok: true }, 200, { 'set-cookie': clearAdminCookie() });
      }
      if (path === '/api/session' && request.method === 'GET') {
        const configured = String(env.ADMIN_PASSWORD || '').length >= 12 && String(env.SESSION_SECRET || '').length >= 32;
        return json({ authenticated: configured && await hasValidSession(request, env), configured });
      }

      // Admin shell: serve one canonical document for /admin and its aliases.
      if (['/admin', '/admin/', '/admin.html'].includes(path) && ['GET', 'HEAD'].includes(request.method)) {
        if (!env.ASSETS || typeof env.ASSETS.fetch !== 'function') {
          console.error('Missing ASSETS binding while serving admin shell');
          return new Response('Admin assets binding is not configured. Check the ASSETS binding in wrangler.toml.', {
            status: 503,
            headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
          });
        }
        const assetUrl = new URL('/admin.html', url.origin);
        const assetRequest = new Request(assetUrl.toString(), { method: request.method, headers: request.headers });
        const assetResponse = await env.ASSETS.fetch(assetRequest);
        const headers = new Headers(assetResponse.headers);
        headers.set('cache-control', 'no-store');
        headers.set('x-content-type-options', 'nosniff');
        if (assetResponse.status === 404) {
          console.error('Admin asset /admin.html was not found. Confirm assets.directory points to ./public.');
          return new Response('Admin page file was not found. Confirm public/admin.html exists and assets.directory is ./public.', {
            status: 404,
            headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
          });
        }
        return new Response(assetResponse.body, { status: assetResponse.status, statusText: assetResponse.statusText, headers });
      }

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

      // --- Anonymous aggregate page-view counter (no IP or personal data stored) ---
      if (path === '/api/visit' && request.method === 'POST') {
        if (!sameOrigin(request, url)) return json({ error: 'طلب غير مسموح' }, 403);
        const supabase = createSupabase(env);
        await supabase.rpc('increment_site_visit',{p_visit_date:riyadhDate()});
        return json({ ok: true });
      }

      // --- Public platform metadata preview (provider allowlist only) ---
      if (path === '/api/media/preview' && request.method === 'GET') {
        try {
          const preview = await previewPlatformLink(url.searchParams.get('url'));
          return json(preview, 200, { 'cache-control': 'public, max-age=3600' });
        } catch (error) { return json({ ok: false, error: error.message || 'تعذر قراءة الرابط' }, 400); }
      }

      // --- Public APIs ---
      if (path === '/api/public' && request.method === 'GET') {
        const [settings, content, studioLibrary] = await Promise.all([
          getSettings(env),
          publicContent(env),
          publicStudioLibrary(env)
        ]);
        return json({ settings, content, studioLibrary });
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

      // --- Public Tickets (Create) ---
      if (path === '/api/public/tickets' && request.method === 'POST') {
        try {
          const body = await request.json();
          const name = cleanText(body.name, 120);
          const email = cleanText(body.email, 200);
          const subject = cleanText(body.subject, 80);
          const message = cleanText(body.message, 5000);
          const image_url = cleanText(body.image_url, 500);
          if (!name || !email || !message) return json({ error: 'الحقول مطلوبة' }, 400);
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'بريد إلكتروني غير صالح' }, 400);
          if (!['collab', 'inquiry', 'issue'].includes(subject)) return json({ error: 'موضوع غير صالح' }, 400);
          const supabase = createSupabase(env);
          const inserted = await supabase.insert('tickets', {
            name,email,subject,message,image_url,status:'open',
            created_at:new Date().toISOString(),updated_at:new Date().toISOString()
          });
          return json({ ok: true, ticketId: Number(inserted?.[0]?.id || 0) });
        } catch (err) {
          return json({ error: 'فشل حفظ التذكرة', detail: cleanText(err.message,240) }, 500);
        }
      }

      // --- Public Ticket Upload (Image) ---
      if (path === '/api/public/upload' && request.method === 'POST') {
        try {
          const form = await request.formData();
          const file = form.get('file');
          if (!(file instanceof File)) return json({ error: 'اختر صورة أولاً' }, 400);
          if (file.size > 5 * 1024 * 1024) return json({ error: 'الحد الأقصى لحجم الصورة 5MB' }, 413);
          
          const ext = safeExt(file.name);
          const key = `tickets/${crypto.randomUUID()}.${ext || 'jpg'}`;
          await env.MEDIA.put(key, file.stream(), { 
            httpMetadata: { contentType: file.type || 'image/jpeg' }, 
            customMetadata: { originalName: cleanText(file.name, 180) } 
          });
          
          return json({ ok: true, url: `/media/${key}` });
        } catch (err) {
          return json({ error: 'فشل رفع الصورة', detail: err.message }, 500);
        }
      }

      // --- Public Ticket Lookup (by ID) ---
      const publicTicketMatch = path.match(/^\/api\/public\/tickets\/(\d+)$/);
      if (publicTicketMatch && request.method === 'GET') {
        try {
          const id = Number(publicTicketMatch[1]);
          const supabase = createSupabase(env);
          const rows = await supabase.select('tickets','select=*&id=eq.'+id+'&limit=1');
          const ticket = rows?.[0];
          if (!ticket) return json({ error: 'التذكرة غير موجودة' }, 404);
          return json({ ticket });
        } catch (err) {
          return json({ error: cleanText(err.message,240) }, 500);
        }
      }

      // --- Public Ticket Reply (by ID) ---
      const publicReplyMatch = path.match(/^\/api\/public\/tickets\/(\d+)\/reply$/);
      if (publicReplyMatch && request.method === 'POST') {
        try {
          const id = Number(publicReplyMatch[1]);
          const body = await request.json();
          const message = cleanText(body.message, 5000);
          const image_url = cleanText(body.image_url, 500);
          if (!message || message.length < 2) return json({ error: 'الرسالة قصيرة جداً' }, 400);
          const supabase = createSupabase(env);
          const rows = await supabase.select('tickets','select=*&id=eq.'+id+'&limit=1');
          const ticket = rows?.[0];
          if (!ticket) return json({ error: 'التذكرة غير موجودة' }, 404);
          if (ticket.status === 'closed') return json({ error: 'التذكرة مغلقة، لا يمكن الرد' }, 400);
          let replies = [];
          try { replies = JSON.parse(ticket.user_replies || '[]'); } catch {}
          if (!Array.isArray(replies)) replies = [];
          replies.push({ message, image_url, at: new Date().toISOString() });
          await supabase.update('tickets','id=eq.'+id,{
            user_replies:JSON.stringify(replies),status:'open',updated_at:new Date().toISOString()
          },{returning:false});
          return json({ ok: true });
        } catch (err) {
          return json({ error: cleanText(err.message,240) }, 500);
        }
      }

      // --- Protected Admin Routes ---
      if (path.startsWith('/api/admin/')) {
        if (!await hasValidSession(request, env)) return json({ error: 'يلزم تسجيل الدخول' }, 401);
        if (!['GET','HEAD','OPTIONS'].includes(request.method) && !sameOrigin(request, url)) return json({ error: 'طلب غير مسموح' }, 403);
        // Supabase is active for public content, settings, CMS libraries,
        // release metadata, support tickets, analytics and activity.
        // D1 remains temporarily for admin sessions and YouTube OAuth state/tokens.
        // One-time, authenticated D1 export for the Supabase migration.
        // Sensitive auth/session and OAuth state tables are deliberately excluded.
        if (path === '/api/admin/export-d1' && request.method === 'GET') {
          await Promise.all([
            ensureStudioTables(env),
            ensureStudioLibraryTable(env),
            ensureTicketsTable(env),
            ensureAnalyticsTable(env)
          ]);
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS youtube_oauth (id INTEGER PRIMARY KEY CHECK(id=1), refresh_token TEXT NOT NULL, channel_id TEXT DEFAULT '', channel_title TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
          const tableQueries = {
            settings: 'SELECT key,value FROM settings ORDER BY key',
            content: 'SELECT id,kind,title,description,file_url,external_url,artwork_url,created_at,sort_order,published FROM content ORDER BY id',
            tickets: 'SELECT id,name,email,subject,message,status,admin_reply,admin_reply_at,user_replies,image_url,admin_image_url,created_at,updated_at FROM tickets ORDER BY id',
            site_visits: 'SELECT visit_date,visits FROM site_visits ORDER BY visit_date',
            studio_library: 'SELECT id,category,title,description,media_url,external_url,artwork_url,published,created_at,sort_order FROM studio_library ORDER BY id',
            release_metadata: 'SELECT * FROM release_metadata ORDER BY content_id',
            studio_activity: 'SELECT id,action,entity,entity_id,detail,created_at FROM studio_activity ORDER BY id',
            youtube_oauth: 'SELECT id,refresh_token,channel_id,channel_title,updated_at FROM youtube_oauth ORDER BY id'
          };
          const entries = await Promise.all(Object.entries(tableQueries).map(async ([table, sql]) => {
            const result = await env.DB.prepare(sql).all();
            return [table, result.results || []];
          }));
          const data = Object.fromEntries(entries);
          const counts = Object.fromEntries(Object.entries(data).map(([table, rows]) => [table, rows.length]));
          return json({
            ok: true,
            exportVersion: 1,
            source: 'luka-content',
            generatedAt: new Date().toISOString(),
            includedTables: Object.keys(data),
            excludedTables: ['admin_sessions', 'youtube_oauth_states'],
            counts,
            data
          }, 200, {
            'content-disposition': 'attachment; filename="luka-d1-export.json"',
            'cache-control': 'no-store, private'
          });
        }

        // Idempotent, authenticated import of the D1 export into Supabase.
        // D1 remains untouched; this endpoint only copies allowlisted application data.
        if (path === '/api/admin/import-supabase' && request.method === 'POST') {
          try {
            const rawPayload = await request.text();
            if (new TextEncoder().encode(rawPayload).byteLength > 8 * 1024 * 1024) {
              return json({ error: 'ملف التصدير أكبر من الحد المسموح (8MB).' }, 413);
            }
            const payload = JSON.parse(rawPayload);
            if (payload?.exportVersion !== 1 || !payload?.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) {
              return json({ error: 'صيغة ملف D1 غير معروفة.' }, 400);
            }
            const plan = [
              ['settings', 'key'],
              ['content', 'id'],
              ['tickets', 'id'],
              ['site_visits', 'visit_date'],
              ['studio_library', 'id'],
              ['release_metadata', 'content_id'],
              ['studio_activity', 'id'],
              ['youtube_oauth', 'id']
            ];
            for (const [table] of plan) {
              if (!Array.isArray(payload.data[table] ?? [])) {
                return json({ error: 'بيانات جدول غير صالحة: ' + table }, 400);
              }
            }
            const totalRows = plan.reduce((sum, [table]) => sum + (payload.data[table] || []).length, 0);
            if (totalRows > 50000) return json({ error: 'عدد السجلات يتجاوز الحد المسموح.' }, 413);
            const supabase = createSupabase(env);
            const imported = {};
            for (const [table, conflict] of plan) {
              const rows = payload.data[table] || [];
              let count = 0;
              for (let offset = 0; offset < rows.length; offset += 100) {
                const batch = rows.slice(offset, offset + 100).map(row => {
                  if (table === 'studio_activity' && row.entity_id !== null && row.entity_id !== undefined) {
                    return { ...row, entity_id: String(row.entity_id) };
                  }
                  return row;
                });
                if (batch.length) {
                  await supabase.upsert(table, batch, { onConflict: conflict, returning: false });
                  count += batch.length;
                }
              }
              imported[table] = count;
            }
            await supabase.rpc('reset_luka_identity_sequences');
            return json({
              ok: true,
              provider: 'supabase',
              imported,
              excluded: ['admin_sessions', 'youtube_oauth', 'youtube_oauth_states'],
              note: 'D1 source data was not modified. Re-running this import is safe.'
            });
          } catch (error) {
            console.error('D1 to Supabase import failed:', error?.message || error);
            return json({ error: cleanText(error?.message || 'تعذر استيراد البيانات.', 300) }, 500);
          }
        }

        // Direct, authenticated D1 -> Supabase migration. D1 remains untouched.
        if (path === '/api/admin/migrate-d1-to-supabase' && request.method === 'POST') {
          try {
            await Promise.all([
              ensureStudioTables(env),
              ensureStudioLibraryTable(env),
              ensureTicketsTable(env),
              ensureAnalyticsTable(env)
            ]);
            await env.DB.prepare("CREATE TABLE IF NOT EXISTS youtube_oauth (id INTEGER PRIMARY KEY CHECK(id=1), refresh_token TEXT NOT NULL, channel_id TEXT DEFAULT '', channel_title TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
            const tableQueries = {
              settings: 'SELECT key,value FROM settings ORDER BY key',
              content: 'SELECT id,kind,title,description,file_url,external_url,artwork_url,created_at,sort_order,published FROM content ORDER BY id',
              tickets: 'SELECT id,name,email,subject,message,status,admin_reply,admin_reply_at,user_replies,image_url,admin_image_url,created_at,updated_at FROM tickets ORDER BY id',
              site_visits: 'SELECT visit_date,visits FROM site_visits ORDER BY visit_date',
              studio_library: 'SELECT id,category,title,description,media_url,external_url,artwork_url,published,created_at,sort_order FROM studio_library ORDER BY id',
              release_metadata: 'SELECT * FROM release_metadata ORDER BY content_id',
              studio_activity: 'SELECT id,action,entity,entity_id,detail,created_at FROM studio_activity ORDER BY id',
              youtube_oauth: 'SELECT id,refresh_token,channel_id,channel_title,updated_at FROM youtube_oauth ORDER BY id'
            };
            const plan = [
              ['settings','key'],['content','id'],['tickets','id'],['site_visits','visit_date'],
              ['studio_library','id'],['release_metadata','content_id'],['studio_activity','id'],['youtube_oauth','id']
            ];
            const payload = {};
            for (const [table, sql] of Object.entries(tableQueries)) {
              const result = await env.DB.prepare(sql).all();
              payload[table] = result.results || [];
            }
            const totalRows = plan.reduce((sum,[table])=>sum+payload[table].length,0);
            if (totalRows > 50000) return json({error:'عدد السجلات يتجاوز الحد المسموح (50,000). استخدم التصدير والاستيراد المجزأ.'},413);
            const supabase = createSupabase(env);
            const imported = {};
            for (const [table, conflict] of plan) {
              const rows = payload[table];
              for (let offset=0; offset<rows.length; offset+=100) {
                const batch = rows.slice(offset,offset+100).map(row =>
                  table==='studio_activity' && row.entity_id!=null ? {...row,entity_id:String(row.entity_id)} : row
                );
                if(batch.length) await supabase.upsert(table,batch,{onConflict:conflict,returning:false});
              }
              imported[table]=rows.length;
            }
            await supabase.rpc('reset_luka_identity_sequences');
            return json({ok:true,provider:'supabase',source:'D1',imported,excluded:['admin_sessions','youtube_oauth_states'],sourcePreserved:true});
          } catch(error) {
            console.error('Direct D1 to Supabase migration failed:',error?.message||error);
            return json({error:cleanText(error?.message||'تعذر ترحيل البيانات.',300)},500);
          }
        }

        // Supabase connectivity probe. This does not change the active D1 data path.
        if (path === '/api/admin/supabase-status' && request.method === 'GET') {
          try {
            const supabase = createSupabase(env);
            await supabase.select('settings', 'select=key&limit=1');
            return json({
              ok: true,
              connected: true,
              provider: 'supabase',
              activeDatabase: 'Supabase',
              message: 'Supabase credentials and REST connection are valid.'
            });
          } catch (error) {
            console.error('Supabase connectivity check failed:', error?.message || error);
            return json({
              ok: false,
              connected: false,
              provider: 'supabase',
              activeDatabase: 'Supabase',
              error: cleanText(error?.message || 'Supabase connection failed', 240)
            }, 503);
          }
        }

        // Private, read-only inventory plus a temporary D1 write/read/delete probe.
        // The probe is removed immediately and never touches artist content or tickets.
        if (path === '/api/admin/diagnostics' && request.method === 'GET') {
          await Promise.all([
            ensureStudioTables(env),
            ensureStudioLibraryTable(env),
            ensureTicketsTable(env),
            ensureAnalyticsTable(env)
          ]);
          const tableNames = ['content','settings','studio_library','release_metadata','site_visits','studio_activity','tickets','admin_sessions'];
          const counts = {};
          const checks = {};
          await Promise.all(tableNames.map(async table => {
            try {
              const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM ' + table).first();
              counts[table] = Number(row?.total || 0);
              checks[table] = true;
            } catch (error) {
              counts[table] = null;
              checks[table] = false;
            }
          }));
          const probeId = crypto.randomUUID();
          let writeProbe = false;
          let probeError = '';
          try {
            await env.DB.prepare("INSERT INTO studio_activity (action,entity,entity_id,detail) VALUES ('diagnostic_probe','system',?,'Temporary database write/read test')").bind(probeId).run();
            const probe = await env.DB.prepare("SELECT id FROM studio_activity WHERE entity_id=? AND action='diagnostic_probe'").bind(probeId).first();
            writeProbe = Boolean(probe?.id);
          } catch (error) {
            probeError = cleanText(error?.message || 'D1 write/read probe failed', 240);
          } finally {
            try {
              await env.DB.prepare("DELETE FROM studio_activity WHERE entity_id=? AND action='diagnostic_probe'").bind(probeId).run();
            } catch (error) {
              console.error('Could not remove temporary diagnostics probe:', error?.message || error);
            }
          }
          return json({
            ok: Object.values(checks).every(Boolean) && writeProbe,
            checkedAt: new Date().toISOString(),
            counts,
            checks,
            writeProbe,
            probeError
          });
        }

        if (path === '/api/admin/youtube/connect' && request.method === 'GET') {
          if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return json({ error:'أضف GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في Cloudflare Worker Secrets.' },503);
          const state = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
          const supabase = createSupabase(env);
          await supabase.remove('youtube_oauth_states','expires_at=lte.'+Math.floor(Date.now()/1000),{returning:false});
          await supabase.insert('youtube_oauth_states',{state,expires_at:Math.floor(Date.now()/1000)+600},{returning:false});
          const redirectUri = url.origin + '/api/youtube/oauth/callback';
          const params = new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:redirectUri,response_type:'code',scope:'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',access_type:'offline',prompt:'consent',include_granted_scopes:'true',state});
          return json({url:'https://accounts.google.com/o/oauth2/v2/auth?'+params.toString()});
        }
        if (path === '/api/admin/youtube/status' && request.method === 'GET') {
          const supabase = createSupabase(env);
          const rows = await supabase.select('youtube_oauth','select=channel_id,channel_title,updated_at&id=eq.1&limit=1');
          const row = rows?.[0];
          return json({configured:Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),connected:Boolean(row),channelId:row?.channel_id||'',channelTitle:row?.channel_title||'',updatedAt:row?.updated_at||''});
        }
        if (path === '/api/admin/youtube/disconnect' && request.method === 'POST') {
          const supabase = createSupabase(env);
          await supabase.remove('youtube_oauth','id=eq.1',{returning:false});
          await recordStudioActivity(env,'disconnected','youtube','channel','Disconnected YouTube channel');
          return json({ok:true});
        }
        if (path === '/api/admin/youtube/upload-session' && request.method === 'POST') {
          const body = await request.json();
          const fileSize = Number(body.size || 0);
          const mimeType = cleanText(body.mimeType || 'application/octet-stream',120);
          const metadata = body.metadata || {};
          const title = cleanText(metadata.title,100);
          if (!title) return json({error:'عنوان الفيديو مطلوب.'},400);
          if (!Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > 256 * 1024 * 1024 * 1024) return json({error:'حجم الملف غير صالح أو يتجاوز حد YouTube البالغ 256GB.'},400);
          const privacy = ['private','unlisted','public'].includes(metadata.privacyStatus) ? metadata.privacyStatus : 'private';
          const publishAt = cleanText(metadata.publishAt,40);
          if (publishAt && privacy !== 'private') return json({error:'الجدولة تتطلب جعل الفيديو خاصاً أولاً.'},400);
          const accessToken = await getYouTubeAccessToken(env);
          const videoResource = {
            snippet:{title,description:cleanText(metadata.description,5000),tags:Array.isArray(metadata.tags)?metadata.tags.slice(0,30).map(tag=>cleanText(tag,50)).filter(Boolean):[],categoryId:/^\d{1,3}$/.test(String(metadata.categoryId||''))?String(metadata.categoryId):'10'},
            status:{privacyStatus:privacy,selfDeclaredMadeForKids:Boolean(metadata.madeForKids),...(publishAt?{publishAt}: {})}
          };
          const initResponse = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet%2Cstatus', {
            method:'POST',
            headers:{authorization:'Bearer '+accessToken,'content-type':'application/json; charset=UTF-8','x-upload-content-length':String(fileSize),'x-upload-content-type':mimeType},
            body:JSON.stringify(videoResource)
          });
          if (!initResponse.ok) {
            const detail = await initResponse.text();
            return json({error:'YouTube upload session failed: '+cleanText(detail,500)},initResponse.status);
          }
          const uploadUrl = initResponse.headers.get('Location');
          if (!uploadUrl) return json({error:'YouTube did not return a resumable upload URL.'},502);
          await recordStudioActivity(env,'upload started','youtube',title,'Started YouTube video upload');
          return json({uploadUrl,accessToken,expiresIn:3600});
        }

        if (path === '/api/admin/studio-library' && request.method === 'GET') {
          const category=url.searchParams.get('category')||'audio';
          if(!['audio','video','frequency'].includes(category)) return json({error:'نوع المكتبة غير صالح.'},400);
          const supabase = createSupabase(env);
          const items = await supabase.select('studio_library', 'select=*&category=eq.' + category + '&order=sort_order.asc,created_at.desc');
          return json({items});
        }
        if (path === '/api/admin/studio-library' && request.method === 'POST') {
          const body=await request.json(), category=String(body.category||''), title=cleanText(body.title,120);
          if(!['audio','video','frequency'].includes(category)||!title) return json({error:'بيانات المحتوى غير مكتملة.'},400);
          const supabase = createSupabase(env);
          const inserted=await supabase.insert('studio_library', {
            category,title,description:cleanText(body.description,1000),
            media_url:cleanText(body.media_url,1000),external_url:cleanText(body.external_url,1000),
            artwork_url:cleanText(body.artwork_url,1000),published:Number(body.published)?1:0,
            sort_order:Number(body.sort_order)||0
          });
          const id=Number(inserted?.[0]?.id||0);
          await recordStudioActivity(env,'created',category,id,'Added '+category+': '+title);
          return json({ok:true,id});
        }
        const studioItemMatch=path.match(/^\/api\/admin\/studio-library\/(\d+)$/);
        if(studioItemMatch&&request.method==='PUT'){
          const id=Number(studioItemMatch[1]),body=await request.json(),title=cleanText(body.title,120);
          if(!title)return json({error:'العنوان مطلوب.'},400);
          const supabase = createSupabase(env);
          const updated=await supabase.update('studio_library','id=eq.'+id,{
            title,description:cleanText(body.description,1000),media_url:cleanText(body.media_url,1000),
            external_url:cleanText(body.external_url,1000),artwork_url:cleanText(body.artwork_url,1000),
            published:Number(body.published)?1:0,sort_order:Number(body.sort_order)||0
          });
          if(!updated?.length)return json({error:'العنصر غير موجود.'},404);
          await recordStudioActivity(env,'updated','studio library',id,'Updated: '+title);
          return json({ok:true,id});
        }
        if(studioItemMatch&&request.method==='DELETE'){
          const id=Number(studioItemMatch[1]);
          const supabase = createSupabase(env);
          const deleted=await supabase.remove('studio_library','id=eq.'+id);
          if(!deleted?.length)return json({error:'العنصر غير موجود.'},404);
          await recordStudioActivity(env,'deleted','studio library',id,'Deleted library item');
          return json({ok:true,id});
        }

        // Aggregate analytics — daily counts only; no visitor IPs or identities.
        if (path === '/api/admin/analytics' && request.method === 'GET') {
          const allowedRanges = [7, 30, 90];
          const requestedRange = Number(url.searchParams.get('range') || 30);
          const rangeDays = allowedRanges.includes(requestedRange) ? requestedRange : 30;
          const today = riyadhDate();
          const shift = (date, days) => {
            const value = new Date(date + 'T00:00:00Z');
            value.setUTCDate(value.getUTCDate() + days);
            return value.toISOString().slice(0,10);
          };
          const currentStart = shift(today, -(rangeDays - 1));
          const previousStart = shift(today, -((rangeDays * 2) - 1));
          const supabase = createSupabase(env);
          const rows = await supabase.select('site_visits','select=visit_date,visits&order=visit_date.asc');
          const totalVisits = (rows || []).reduce((sum,row)=>sum+Number(row.visits||0),0);
          const todayVisits = Number((rows || []).find(row=>row.visit_date===today)?.visits||0);
          const daily = (rows || []).filter(row=>row.visit_date>=currentStart && row.visit_date<=today);
          const periodVisits = daily.reduce((sum,row)=>sum+Number(row.visits||0),0);
          const previousPeriodVisits = (rows || [])
            .filter(row=>row.visit_date>=previousStart && row.visit_date<currentStart)
            .reduce((sum,row)=>sum+Number(row.visits||0),0);
          return json({totalVisits,todayVisits,periodVisits,previousPeriodVisits,rangeDays,daily});
        }

        // Release metadata — independent of the public content payload.
        const releaseMetadataMatch = path.match(/^\/api\/admin\/releases\/(\d+)\/metadata$/);
        if (releaseMetadataMatch && request.method === 'GET') {
          const contentId = Number(releaseMetadataMatch[1]);
          const supabase = createSupabase(env);
          const releases = await supabase.select('content', 'select=id,title&kind=eq.release&id=eq.' + contentId + '&limit=1');
          if (!releases?.length) return json({ error: 'الإصدار غير موجود.' }, 404);
          const rows = await supabase.select('release_metadata', 'select=*&content_id=eq.' + contentId + '&limit=1');
          return json({ metadata: rows?.[0] || { content_id: contentId } });
        }
        if (releaseMetadataMatch && request.method === 'PUT') {
          const contentId = Number(releaseMetadataMatch[1]);
          const supabase = createSupabase(env);
          const releases = await supabase.select('content', 'select=id,title&kind=eq.release&id=eq.' + contentId + '&limit=1');
          if (!releases?.length) return json({ error: 'الإصدار غير موجود.' }, 404);
          const body = await request.json();
          const fields = {
            release_type: ['release_type', 30, 'single'],
            release_date: ['release_date', 20, ''],
            label_name: ['label_name', 120, ''],
            upc: ['upc', 40, ''],
            isrc: ['isrc', 40, ''],
            genre: ['genre', 80, ''],
            language: ['language', 40, ''],
            explicit: ['explicit', 10, 'no'],
            copyright_line: ['copyright_line', 180, ''],
            producer: ['producer', 160, ''],
            songwriter: ['songwriter', 160, ''],
            duration: ['duration', 20, ''],
            spotify_url: ['spotify_url', 500, ''],
            apple_music_url: ['apple_music_url', 500, ''],
            youtube_music_url: ['youtube_music_url', 500, ''],
            soundcloud_url: ['soundcloud_url', 500, ''],
            tidal_url: ['tidal_url', 500, ''],
            notes: ['notes', 2000, '']
          };
          const metadata = Object.fromEntries(Object.entries(fields).map(([key, config]) => [key, cleanText(body[key] ?? config[2], config[1])]));
          metadata.content_id = contentId;
          metadata.updated_at = new Date().toISOString();
          await supabase.upsert('release_metadata', metadata, { onConflict: 'content_id', returning: false });
          await recordStudioActivity(env, 'updated', 'release metadata', contentId, 'Updated release details: ' + releases[0].title);
          return json({ ok: true, content_id: contentId });
        }

        // Media library — only objects created under the controlled uploads prefix.
        if (path === '/api/admin/media' && request.method === 'GET') {
          const cursor = url.searchParams.get('cursor') || undefined;
          const result = await env.MEDIA.list({ prefix: 'uploads/', limit: 100, cursor });
          const objects = (result.objects || []).map(object => ({
            key: object.key,
            size: Number(object.size || 0),
            uploaded: object.uploaded || null,
            contentType: object.httpMetadata?.contentType || '',
            name: object.customMetadata?.originalName || object.key.split('/').pop()
          }));
          return json({ objects, cursor: result.cursor || null, truncated: Boolean(result.truncated) });
        }
        const mediaMatch = path.match(/^\/api\/admin\/media\/(.+)$/);
        if (mediaMatch && request.method === 'DELETE') {
          let key = '';
          try { key = decodeURIComponent(mediaMatch[1]); } catch { return json({ error: 'معرّف الملف غير صالح.' }, 400); }
          if (!key.startsWith('uploads/') || key.includes('..') || key.includes('\\\\')) return json({ error: 'مسار الملف غير مسموح.' }, 400);
          await env.MEDIA.delete(key);
          await recordStudioActivity(env, 'deleted', 'media', key, 'Deleted media file');
          return json({ ok: true, key });
        }

        // Recent administrative activity.
        if (path === '/api/admin/activity' && request.method === 'GET') {
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 50)));
          const supabase = createSupabase(env);
          const activity = await supabase.select('studio_activity','select=id,action,entity,entity_id,detail,created_at&order=id.desc&limit='+limit);
          return json({ activity });
        }

        // Content
        if (path === '/api/admin/content' && request.method === 'GET') {
          const supabase = createSupabase(env);
          const content = await supabase.select('content', 'select=*&order=created_at.desc');
          return json({ content });
        }
        if (path === '/api/admin/content' && request.method === 'POST') {
          const body = await request.json();
          const kind = String(body.kind || '');
          const title = cleanText(body.title, 120);
          if (!['release', 'visual'].includes(kind)) return json({ error: 'نوع المحتوى غير صالح.' }, 400);
          if (!title) return json({ error: 'العنوان مطلوب.' }, 400);
          const supabase = createSupabase(env);
          const inserted = await supabase.insert('content', {
            kind, title,
            description: cleanText(body.description, 1000),
            file_url: cleanText(body.file_url, 500),
            external_url: cleanText(body.external_url, 1000),
            artwork_url: cleanText(body.artwork_url, 1000),
            sort_order: Number(body.sort_order) || 0,
            published: Number(body.published) ? 1 : 0
          });
          const id = Number(inserted?.[0]?.id || 0);
          await recordStudioActivity(env, 'created', kind, id, 'Created: ' + title);
          return json({ ok: true, id });
        }

        const itemMatch = path.match(/^\/api\/admin\/content\/(\d+)$/);
        if (itemMatch && request.method === 'PUT') {
          const body = await request.json();
          const id = Number(itemMatch[1]);
          const kind = String(body.kind || '');
          const title = cleanText(body.title, 120);
          if (!['release', 'visual'].includes(kind)) return json({ error: 'نوع المحتوى غير صالح.' }, 400);
          if (!title) return json({ error: 'العنوان مطلوب.' }, 400);
          const supabase = createSupabase(env);
          const updated = await supabase.update('content', 'id=eq.' + id, {
            kind, title,
            description: cleanText(body.description, 1000),
            file_url: cleanText(body.file_url, 500),
            external_url: cleanText(body.external_url, 1000),
            artwork_url: cleanText(body.artwork_url, 1000),
            sort_order: Number(body.sort_order) || 0,
            published: Number(body.published) ? 1 : 0
          });
          if (!updated?.length) return json({ error: 'العنصر غير موجود.' }, 404);
          await recordStudioActivity(env, 'updated', kind, id, 'Updated: ' + title);
          return json({ ok: true, id });
        }
        if (itemMatch && request.method === 'DELETE') {
          const id = Number(itemMatch[1]);
          const supabase = createSupabase(env);
          await supabase.remove('release_metadata', 'content_id=eq.' + id, { returning: false });
          const deleted = await supabase.remove('content', 'id=eq.' + id);
          if (!deleted?.length) return json({ error: 'العنصر غير موجود.' }, 404);
          await supabase.update('settings', 'key=eq.featured_content_id', { value: '' }, { returning: false });
          await recordStudioActivity(env, 'deleted', 'content', id, 'Deleted content item');
          return json({ ok: true, id });
        }

        // Settings
        if (path === '/api/admin/settings' && request.method === 'GET') return json({ settings: await getSettings(env) });
        if (path === '/api/admin/settings' && request.method === 'PUT') {
          const body = await request.json();
          const allowed = [
            'youtube', 'instagram', 'x', 'apple_music', 'spotify', 'artist_name', 'artist_bio',
            'hero_subtitle', 'hero_title_1', 'hero_title_2', 'hero_desc', 'hero_btn',
            'music_title', 'music_desc', 'music_section_title', 'music_enabled', 'featured_content_id', 'track_label', 'music_link_text', 'music_link_url',
            'visuals_title', 'visuals_desc',
            'youtube_title', 'youtube_desc', 'youtube_enabled',
            'streaming_title', 'streaming_desc', 'spotify_enabled', 'apple_music_enabled', 'spotify_desc', 'apple_music_desc',
            'support_title', 'support_desc', 'support_enabled',
            'background_audio_url', 'background_audio_enabled', 'background_audio_volume', 'background_audio_echo',
            'footer_text'
          ];
          const rows = Object.entries(body)
            .filter(([key]) => allowed.includes(key))
            .map(([key, value]) => ({ key, value: cleanText(value, 1500) }));
          if (rows.length) {
            const supabase = createSupabase(env);
            await supabase.upsert('settings', rows, { onConflict: 'key', returning: false });
            for (const row of rows) await recordStudioActivity(env, 'updated', 'setting', row.key, 'Updated setting: ' + row.key);
          }
          return json({ ok: true, updated: rows.length });
        }

        // Upload
        if (path === '/api/admin/upload' && request.method === 'POST') {
          const form = await request.formData();
          const file = form.get('file');
          if (!(file instanceof File)) return json({ error: 'اختر ملفًا أولاً' }, 400);
          if (file.size > 100 * 1024 * 1024) return json({ error: 'الحد الأقصى لحجم الملف 100MB' }, 413);
          const mime = String(file.type || '').toLowerCase();
          const ext = safeExt(file.name);
          const allowedExt = ['mp3','m4a','aac','wav','ogg','oga','flac','jpg','jpeg','png','webp','gif','mp4','webm','mov','m4v'];
          if (!(mime.startsWith('audio/') || mime.startsWith('image/') || mime.startsWith('video/')) && !allowedExt.includes(ext)) {
            return json({ error: 'نوع الملف غير مدعوم. ارفع ملف صوت أو صورة أو فيديو.' }, 415);
          }
          const key = `uploads/${crypto.randomUUID()}.${ext || 'bin'}`;
          await env.MEDIA.put(key, file.stream(), { httpMetadata: { contentType: file.type || 'application/octet-stream' }, customMetadata: { originalName: cleanText(file.name, 180) } });
          await recordStudioActivity(env, 'uploaded', 'media', key, 'Uploaded: ' + cleanText(file.name, 120));
          return json({ ok: true, key, url: `/media/${key}`, name: cleanText(file.name, 180), size: file.size });
        }

        // Tickets (List)
        if (path === '/api/admin/tickets' && request.method === 'GET') {
          try {
            const supabase = createSupabase(env);
            const tickets = await supabase.select('tickets','select=*&order=created_at.desc');
            return json({ tickets });
          } catch (err) {
            return json({ tickets: [], error: cleanText(err.message,240) }, 500);
          }
        }

        // Tickets (Update / Delete)
        const ticketMatch = path.match(/^\/api\/admin\/tickets\/(\d+)$/);
        if (ticketMatch && request.method === 'PUT') {
          const body = await request.json();
          const id = Number(ticketMatch[1]);
          const allowedStatuses = ['open', 'in_progress', 'closed'];
          const values = { updated_at:new Date().toISOString() };
          if (body.status !== undefined) {
            if (!allowedStatuses.includes(body.status)) return json({ error: 'حالة غير صالحة' }, 400);
            values.status = body.status;
          }
          if (body.admin_reply !== undefined) {
            values.admin_reply = cleanText(body.admin_reply, 5000);
            values.admin_reply_at = new Date().toISOString();
          }
          const supabase = createSupabase(env);
          const updated = await supabase.update('tickets','id=eq.'+id,values);
          if (!updated?.length) return json({ error:'التذكرة غير موجودة' },404);
          return json({ ok: true });
        }

        if (ticketMatch && request.method === 'DELETE') {
          const supabase = createSupabase(env);
          const deleted = await supabase.remove('tickets','id=eq.'+Number(ticketMatch[1]));
          if (!deleted?.length) return json({error:'التذكرة غير موجودة'},404);
          return json({ ok: true });
        }
      }

      if (path.startsWith('/api/')) return json({ error: 'غير موجود' }, 404);
      if (!env.ASSETS || typeof env.ASSETS.fetch !== 'function') {
        console.error('Missing ASSETS binding for static asset request:', path);
        return new Response('Static assets binding is not configured. Check wrangler.toml.', {
          status: 503,
          headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
        });
      }
      const assetResponse = await env.ASSETS.fetch(request);
      if (path === '/admin.js' || path === '/admin.css') {
        const headers = new Headers(assetResponse.headers);
        headers.set('cache-control', 'no-store');
        headers.set('x-content-type-options', 'nosniff');
        return new Response(assetResponse.body, { status: assetResponse.status, statusText: assetResponse.statusText, headers });
      }
      return assetResponse;
    } catch (error) {
      console.error('Worker request failed:', error && error.stack ? error.stack : error);
      return json({ error: 'حدث خطأ في الخادم', detail: String(error && error.message || error) }, 500);
    }
  },

  // Run ticket cleanup on the configured Cron Trigger, not on every request.
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(cleanupTickets(env));
  }
};
