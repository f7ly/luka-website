import { songPicture } from './song-picture.js';
import { legalPage } from './legal-pages.js';
import { cardsOf, withListeners } from './faces.js';
import { badge } from './badge.js';
import { watchMilestones } from './milestones.js';
import { chatClock } from './chat-more.js';
import { undoable } from './powers.js';
import { watchErrors } from './watch-errors.js';
import { clearOldNotes } from './system-notes.js';
import { settleWaiting, settleWave } from './wave-gate.js';
import { tellTicket } from './phone.js';
import { handleWhatsApp } from './whatsapp-admin.js';
import { handleVerifyAdmin } from './verify-admin.js';
import { verifyClock } from './verify.js';
import { noteSecurity, tries, watchSignIns, whoIsAsking } from './account-guard.js';
import { WATCH, noteBadFile, watchFiles } from './file-check.js';
import { fileHeaders, guardPage } from './page-guard.js';
import { lookAgain } from './judge.js';
import { remindStreaks } from './app-social.js';
import { keepCopying, timeBoth } from './second-db.js';
import { isMoving } from './db-home.js';
import { keepCopy } from './keep.js';
import { soundsWaiting } from './content-id.js';
import { fillVectors } from './vectors.js';
import { createSupabase, createSupabaseStorage } from './supabase-db.js';
import { closeFiles } from './close-files.js';
import { closeOld, closeSongs, dropLeft, fileLink, isClosed, mayOpen, openFaces, savedLink, useFileKey } from './closed-files.js';
import { smallCopy, smallOf } from './small-pictures.js';
import { readLengths } from './artist-music.js';
import { outsideGulf } from './gulf-only.js';
import { handlePartnerPanel } from './partner-panel.js';
import { shutLive } from './live-notes.js';
import { cleanStories, cleanWaves, publishScheduled, rankWaves } from './app-waves.js';
import { tellLive } from './live-notes.js';
import { handleTikTok } from './tiktok-dl.js';
import { handleIg } from './ig-dl.js';
import { consumeRateLimit, readRateLimit, recordRateLimit } from './rate-limit.js';
import { runAdminDiagnostics } from './services/admin-diagnostics.js';
import { nearDb, usePanel } from './near-db.js';
import { forgetNear } from './memory.js';
import { signInState } from './audio-import.js';
import { songsOut } from './studio-room.js';
import { findWords, hearSong } from './song-words.js';
import { tidySongFiles } from './song-files.js';
import { announceRelease, appHome, appWebPage, appleAppSiteAssociation, appRobots, appSitemap, artistSharePage, invitePage, personSharePage, namePage, wavePage, handleAppAdmin, handleAppApi, listenerFrom, mediaUrl, bumpCatalog, extrasRound, kickWorkflow, sharePage, spotifyRound, syncAllArtists, songTools } from './app-api.js';
const COOKIE = 'luka_admin';
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const ADMIN_USERNAME = 'LuKa';
const APPLE_STOREFRONT = 'us';

// ==========================================
// Utilities
// ==========================================
const SECURITY_HEADERS = Object.freeze({
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  // SAMEORIGIN lets LuKa Studio show a live preview of the site; other sites still cannot frame it.
  'x-frame-options': 'SAMEORIGIN',
  'strict-transport-security': 'max-age=63072000',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()'
});
function applySecurityHeaders(input = {}) {
  const headers = new Headers(input);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  return headers;
}
function secureResponse(response) {
  const headers = applySecurityHeaders(response.headers);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
const textResponse = (body, status = 200, headers = {}) => secureResponse(new Response(body, { status, headers }));
const json = (data, status = 200, headers = {}) => secureResponse(new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
}));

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
async function createSessionToken(env, identity = {}) {
  const token = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const tokenHash = await hashSessionToken(token);
  const supabase = createSupabase(env);
  // Expired sessions are rejected by getAdminSession; best-effort cleanup must never block login.
  try { await supabase.remove('admin_sessions','expires_at=lte.'+Math.floor(Date.now()/1000),{returning:false}); }
  catch (error) { console.warn('Expired session cleanup skipped:', error && error.status || 'unknown'); }
  await supabase.insert('admin_sessions',{
    token_hash:tokenHash,
    expires_at:expires,
    role:identity.role || 'owner',
    member_id:identity.member_id || null,
    user_id:identity.user_id || null
  },{returning:false});
  return token;
}
function adminCookieValues(request) {
  // Browsers can send duplicate cookie names when an older host-only cookie
  // coexists with the current parent-domain cookie. Never trust only the first.
  return (request.headers.get('Cookie') || '')
    .split(';')
    .map(part => part.trim())
    .filter(part => part.startsWith(COOKIE + '='))
    .map(part => part.slice(COOKIE.length + 1))
    .filter(value => /^[A-Za-z0-9_-]{40,60}$/.test(value));
}
/** Requests the app's control panel hands on (see partner-panel.js), each with who it is for. Nothing from outside can be in here. */
const handed = new WeakMap();
async function getAdminSession(request, env) {
  if (handed.has(request)) return handed.get(request);
  try {
    const tokenValues = [...new Set(adminCookieValues(request))];
    if (!tokenValues.length) return null;
    const tokenHashes = await Promise.all(tokenValues.map(hashSessionToken));
    const supabase = createSupabase(env);
    const rows = await supabase.select(
      'admin_sessions',
      'select=token_hash,expires_at,role,member_id,user_id&token_hash=in.(' + tokenHashes.join(',') + ')&limit=' + tokenHashes.length
    );
    const now = Math.floor(Date.now()/1000);
    for (const tokenHash of tokenHashes) {
      const row = rows?.find(item => item.token_hash === tokenHash);
      if (!row) continue;
      if (Number(row.expires_at) <= now) {
        try { await supabase.remove('admin_sessions','token_hash=eq.'+tokenHash,{returning:false}); }
        catch (error) { console.warn('Expired session cleanup skipped:', error?.status || 'unknown'); }
        continue;
      }
      return { role:row.role || 'owner', member_id:row.member_id || null, user_id:row.user_id || null, expires_at:Number(row.expires_at) };
    }
    return null;
  } catch (error) {
    console.error('Supabase admin session validation failed:', error && error.stack ? error.stack : error);
    throw error;
  }
}
async function hasValidSession(request, env) {
  return Boolean(await getAdminSession(request, env));
}
async function deleteAdminSession(request, env) {
  const tokenValues = [...new Set(adminCookieValues(request))];
  if (!tokenValues.length) return;
  const tokenHashes = await Promise.all(tokenValues.map(hashSessionToken));
  const supabase = createSupabase(env);
  await supabase.remove('admin_sessions','token_hash=in.('+tokenHashes.join(',')+')',{returning:false});
}

function sameOrigin(request,url) { const origin=request.headers.get('Origin'); return !origin||origin===url.origin; }

function timingSafeEqual(left, right) {
  const a = encoder.encode(String(left || '')), b = encoder.encode(String(right || ''));
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}

// ==========================================
// Abuse protection (counters: rate-limit.js)
// ==========================================
const tooManyRequests = () => json({ error: 'محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.' }, 429, { 'retry-after': '600' });
// Wrong passwords at Studio are counted in the database as well: the edge's own count is one place's only.
// By address alone, so nobody can keep the owner out.
async function studioGuard(request, env) {
  const db = createSupabase(env); const who = await whoIsAsking(request);
  const count = tries(db, 'studio', who.ip, who.ip);
  return { spent: () => (who.ip ? count.spent() : false), right: () => count.right(), wrong: () => noteSecurity(db, 'wrong-password', { who }) };
}
const LOGIN_FAILURE_LIMIT = 10;
const LOGIN_WINDOW_SECONDS = 15 * 60;

// ==========================================
// Support ticket access
// ==========================================
// Each ticket gets an unguessable access key derived from SESSION_SECRET, so
// visitors can only open tickets they created. No database column is needed.
async function ticketAccessKey(env, id) {
  const signature = await crypto.subtle.sign('HMAC', await sessionKey(env), encoder.encode('luka-ticket:v1:' + Number(id)));
  return bytesToBase64Url(new Uint8Array(signature)).slice(0, 32);
}
async function canAccessTicket(request, env, id, suppliedKey) {
  if (suppliedKey && /^[A-Za-z0-9_-]{32}$/.test(suppliedKey) && timingSafeEqual(suppliedKey, await ticketAccessKey(env, id))) return true;
  try {
    const session = await getAdminSession(request, env);
    return Boolean(session && ['owner', 'admin', 'support'].includes(session.role || 'owner'));
  } catch { return false; }
}
// A closed file stays in the phone that may see it, never in a shared cache on the way.
const CLOSED_KEEP = 'private, max-age=86400';
/** LuKa Studio's own pages show tickets' pictures and songs by their saved address: the session says who it is. */
async function studioMayOpen(request, env, key) {
  const roles = key.startsWith('tickets/') ? ['owner', 'admin', 'support'] : key.startsWith('closed/') ? ['owner', 'admin', 'editor'] : null;
  if (!roles) return false;
  try { const session = await getAdminSession(request, env); return Boolean(session && roles.includes(session.role || 'owner')); } catch { return false; }
}
/** A ticket as its own page shows it: links to its pictures with their marks. */
function ticketShown(ticket, origin = '') {
  const at = (v) => { const p = String(v || '').startsWith('/media/') ? v.slice(7) : ''; return isClosed(p) ? origin + fileLink(p) : v; };
  let list = null; try { list = JSON.parse(ticket.user_replies || '[]'); } catch { /* as it is */ }
  return { ...ticket, image_url: at(ticket.image_url), ...(ticket.admin_image_url ? { admin_image_url: at(ticket.admin_image_url) } : {}), ...(Array.isArray(list) ? { user_replies: JSON.stringify(list.map((r) => ({ ...r, ...(r?.image_url ? { image_url: at(r.image_url) } : {}), ...(r?.video_url ? { video_url: at(r.video_url) } : {}) }))) } : {}) };
}
// Ticket attachments must be images uploaded through this site.
function safeTicketImage(value) {
  const image = savedLink(cleanText(value, 500));
  return /^\/media\/(?:tickets|uploads)\/[A-Za-z0-9-]+\.[a-z0-9]{1,8}$/.test(image) ? image : '';
}
// Identify real image files by their first bytes instead of trusting the browser.
async function detectImage(file) {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const starts = (...bytes) => bytes.every((byte, index) => head[index] === byte);
  if (starts(0xFF, 0xD8, 0xFF)) return { ext: 'jpg', type: 'image/jpeg' };
  if (starts(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)) return { ext: 'png', type: 'image/png' };
  if (starts(0x47, 0x49, 0x46, 0x38)) return { ext: 'gif', type: 'image/gif' };
  if (starts(0x52, 0x49, 0x46, 0x46) && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50) return { ext: 'webp', type: 'image/webp' };
  return null;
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

function adminCookie(token, url) {
  const host = String(url?.hostname || '').toLowerCase();
  const domain = host === 'lukahere.com' || host.endsWith('.lukahere.com') ? '; Domain=lukahere.com' : '';
  return COOKIE+'='+token+'; Path=/; Max-Age='+SESSION_SECONDS+'; HttpOnly; Secure; SameSite=Lax'+domain;
}
function clearAdminCookie(domain = false) {
  return COOKIE+'=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax'+(domain ? '; Domain=lukahere.com' : '');
}
function sessionResponse(data, url, token = '') {
  const headers = applySecurityHeaders({
    'content-type':'application/json; charset=utf-8',
    'cache-control':'no-store'
  });
  if (token) {
    // Remove any old host-only cookie, then set one shared across apex and www.
    headers.append('set-cookie', clearAdminCookie());
    headers.append('set-cookie', adminCookie(token, url));
  } else {
    headers.append('set-cookie', clearAdminCookie());
    headers.append('set-cookie', clearAdminCookie(true));
  }
  return new Response(JSON.stringify(data), { status:200, headers });
}

// ==========================================
// Database Helpers
// ==========================================

function riyadhDate() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + '-' + values.month + '-' + values.day;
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

// Settings used only inside LuKa Studio; never sent to public visitors.
const PRIVATE_SETTING = /^(_|app_|github_|wave_|ticket_|catalog_)/;
// Settings only the owner or an admin may change.
const APP_HOST = 'app.lukahere.com';
const ADMIN_ONLY_SETTING_KEYS = ['maintenance_mode'];
function publicSettings(settings) {
  const copy = { ...settings };
  for (const key of Object.keys(copy)) if (PRIVATE_SETTING.test(key)) delete copy[key];
  return copy;
}
function quickReplies(settings) {
  try {
    const list = JSON.parse(String(settings.ticket_quick_replies || '[]'));
    return Array.isArray(list) ? list.filter(item => item && typeof item.text === 'string').slice(0, 30) : [];
  } catch { return []; }
}
async function getSettings(env) {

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


const attr = value => String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function trackCover(item, origin) {
  const own = cleanText(item.artwork_url, 1000);
  if (own) { try { return new URL(own, origin).href; } catch { /* fall through */ } }
  const link = cleanText(item.external_url, 1000);
  try {
    const host = new URL(link);
    if (/(^|\.)youtube\.com$|^youtu\.be$/.test(host.hostname)) {
      const id = host.hostname === 'youtu.be' ? host.pathname.split('/').filter(Boolean)[0] : host.searchParams.get('v');
      if (id && /^[\w-]{6,}$/.test(id)) return 'https://i.ytimg.com/vi/' + id + '/maxresdefault.jpg';
    }
    const oembed = host.hostname === 'open.spotify.com' ? 'https://open.spotify.com/oembed?url='
      : /(^|\.)soundcloud\.com$/.test(host.hostname) ? 'https://soundcloud.com/oembed?format=json&url=' : '';
    if (oembed) {
      const response = await fetch(oembed + encodeURIComponent(host.href), { signal: AbortSignal.timeout(2500) });
      if (response.ok) { const info = await response.json(); if (typeof info.thumbnail_url === 'string' && /^https:/.test(info.thumbnail_url)) return info.thumbnail_url; }
    }
  } catch { /* a missing cover only means a plainer link preview */ }
  return new URL('/assets/brand/icon-1024.png', origin).href;
}

const LIBRARY_FIELDS = 'id,title,description,media_url,external_url,artwork_url';

/** Every published song, in the same order as the homepage player. */
async function publishedSongs(env) {
  try {
    const rows = await createSupabase(env).select('studio_library', 'select=' + LIBRARY_FIELDS + '&category=in.(audio,frequency)&published=eq.1&order=sort_order.asc,created_at.desc');
    return Array.isArray(rows) ? rows : [];
  } catch (error) {
    console.error('Song list lookup failed:', error && error.stack ? error.stack : error);
    return [];
  }
}

const songData = (song) => ({
  id: song.id, title: song.title || '', description: song.description || '',
  media_url: song.media_url || '', external_url: song.external_url || '', artwork_url: song.artwork_url || ''
});

const embedJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

/** Fills a page template with link-preview tags and the data it needs, then answers with it. */
async function renderSongPage(request, env, url, { template, meta, data, found, cacheable }) {
  if (!env.ASSETS || typeof env.ASSETS.fetch !== 'function') return textResponse('Static assets binding is not configured.', 503);
  const source = await env.ASSETS.fetch(new Request(new URL(template, url.origin).toString(), { method: 'GET' }));
  const page = (await source.text()).replace('<!--TRACK_META-->', () => meta).replace('<!--TRACK_DATA-->', () => embedJson(data));
  const headers = applySecurityHeaders({ 'content-type': 'text/html; charset=utf-8', 'cache-control': cacheable ? 'public, max-age=60' : 'no-store' });
  return new Response(request.method === 'HEAD' ? null : page, { status: found ? 200 : 404, headers });
}

function previewTags({ title, description, pageUrl, cover, type = 'music.song' }) {
  return [
    '<title>' + attr(title) + '</title>',
    '<meta name="description" content="' + attr(description) + '">',
    '<meta property="og:type" content="' + type + '">',
    '<meta property="og:site_name" content="LuKa">',
    '<meta property="og:title" content="' + attr(title) + '">',
    '<meta property="og:description" content="' + attr(description) + '">',
    '<meta property="og:url" content="' + attr(pageUrl) + '">',
    '<meta property="og:image" content="' + attr(cover) + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:title" content="' + attr(title) + '">',
    '<meta name="twitter:image" content="' + attr(cover) + '">'
  ].join('\n');
}

/** Name and pictures for the top of the frequencies page. */
async function artistInfo(env, origin) {
  try {
    const settings = await getSettings(env);
    let card = {};
    try { card = JSON.parse(settings.profile_config || '{}') || {}; } catch { card = {}; }
    const pic = (value) => { try { const link = new URL(String(value || ''), origin); return ['https:', 'http:'].includes(link.protocol) ? link.href : ''; } catch { return ''; } };
    return { name: cleanText(settings.artist_name, 80) || 'LuKa', avatar: pic(card.avatarUrl) || new URL('/assets/IMG_4322.png', origin).href, cover: pic(card.backgroundUrl) };
  } catch {
    return { name: 'LuKa', avatar: new URL('/assets/IMG_4322.png', origin).href, cover: '' };
  }
}

async function trackPage(request, env, url, id) {
  const [songs, artist] = await Promise.all([publishedSongs(env), artistInfo(env, url.origin)]);
  const song = songs.find((row) => String(row.id) === String(Number(id)));
  const fallbackCover = new URL('/assets/brand/icon-1024.png', url.origin).href;
  const name = song ? cleanText(song.title, 160) || 'LuKa' : '';
  const meta = previewTags({
    title: song ? name + ' | LuKa' : 'LuKa',
    description: song ? (cleanText(song.description, 200) || 'اسمع الأغنية على موقع لوكا.') : 'هالمقطع مو موجود.',
    pageUrl: new URL('/track/' + Number(id), url.origin).href,
    cover: song ? await trackCover(song, url.origin) : fallbackCover
  });
  return renderSongPage(request, env, url, {
    template: '/tracks.html', meta, found: Boolean(song), cacheable: Boolean(song),
    data: { id: song ? song.id : null, items: songs.map(songData), artist }
  });
}

async function tracksPage(request, env, url) {
  const [songs, artist] = await Promise.all([publishedSongs(env), artistInfo(env, url.origin)]);
  const meta = previewTags({
    title: 'الترددات | LuKa', description: 'كل أغاني لوكا في مكان واحد.', type: 'website',
    pageUrl: new URL('/tracks', url.origin).href,
    cover: songs[0] ? await trackCover(songs[0], url.origin) : new URL('/assets/brand/icon-1024.png', url.origin).href
  });
  return renderSongPage(request, env, url, { template: '/tracks.html', meta, found: true, cacheable: true, data: { items: songs.map(songData), artist } });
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
  let title = '', thumbnail = '';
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
  } else if (target.hostname.includes('apple.com')) {
    provider = 'Apple Music';
    const pathParts = target.pathname.split('/').filter(Boolean);
    const trackId = target.searchParams.get('i') || (pathParts[pathParts.length - 1] || '').match(/^(?:id)?(\d+)$/i)?.[1] || '';
    if (trackId) {
      try {
        const lookup = await fetch('https://itunes.apple.com/lookup?id=' + encodeURIComponent(trackId) + '&entity=song', { headers:{accept:'application/json'} });
        if (lookup.ok) {
          const payload = await lookup.json();
          const track = (payload.results || []).find(item => item.wrapperType === 'track') || payload.results?.[0];
          if (track) {
            title = cleanText(track.trackName || track.collectionName || '', 180);
            thumbnail = cleanText(track.artworkUrl600 || track.artworkUrl100 || '', 1000).replace(/\d+x\d+bb(?=\.)/i, '1200x1200bb');
          }
        }
      } catch {}
    }
  } else if (target.hostname.includes('deezer.com')) provider = 'Deezer';
  else if (target.hostname.endsWith('bandcamp.com')) provider = 'Bandcamp';
  else if (target.hostname.includes('tidal.com')) provider = 'Tidal';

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

// GitHub's own hourly timer for the audio puller does not fire on this repository, so the server
// starts it after each hourly sync when songs are waiting. Needs GITHUB_DISPATCH_TOKEN (a GitHub
// token allowed to run workflows on this repository); without it nothing happens.
async function startAudioPuller(env) {
  if (!env.GITHUB_DISPATCH_TOKEN) return;
  try {
    const db = createSupabase(env);
    if ((await signInState(db)).expiredAt) return;
    const waiting = await db.select('app_tracks', 'select=id,app_artists!app_tracks_artist_id_fkey!inner(audio_ok)&youtube_id=neq.&audio_tries=lt.3&or=(media_url.is.null,media_url.eq.)&app_artists.audio_ok=eq.1&limit=1').catch(() => []);
    if (!waiting?.length) return;
    const res = await fetch('https://api.github.com/repos/' + (env.GITHUB_REPO || 'f7ly/luka-website') + '/actions/workflows/pull-audio.yml/dispatches', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.GITHUB_DISPATCH_TOKEN, accept: 'application/vnd.github+json', 'user-agent': 'luka-studio', 'content-type': 'application/json' },
      body: JSON.stringify({ ref: 'main' }),
    });
    if (!res.ok) console.error('Audio puller start failed:', res.status, (await res.text()).slice(0, 200));
  } catch (error) {
    console.error('Audio puller start failed:', error?.message || error);
  }
}

const worker = {
  async fetch(request, env, ctx) {
    const closed = await outsideGulf(request); if (closed) return guardPage(closed);
    useFileKey(env);
    const answer = await this.answer(request, env, ctx);
    // Changed from LuKa Studio: what's kept beside the database (memory.js) goes at once.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.url.includes('/api/admin/')) ctx?.waitUntil?.(forgetNear(env));
    return guardPage(answer, { app: new URL(request.url).hostname === APP_HOST });
  },

  // The control panel inside the app: who is asking is checked there, then the dashboard's own routes answer.
  async panel(request, env, url, ctx) {
    useFileKey(env);
    const db = createSupabase(env); const me = await listenerFrom(request, db); const picture = (v) => mediaUrl(env, url, v);
    const hand = (method, to, data = null, from = null) => {
      const headers = new Headers(); const type = from?.headers.get('content-type'); if (type) headers.set('content-type', type); else if (data) headers.set('content-type', 'application/json');
      const body = ['GET', 'HEAD'].includes(method) ? undefined : from ? from.body : data ? JSON.stringify(data) : undefined;
      const next = new Request(url.origin + '/api/admin/' + to, { method, headers, body, ...(body && from ? { duplex: 'half' } : {}) });
      handed.set(next, { role: 'owner', member_id: null, user_id: null, by: me?.username ? '@' + me.username : String(me?.name || '') });
      return this.fetch(next, env, ctx);
    };
    const answer = await handlePartnerPanel({ request, env, url, ctx, db, me, json, hand, note: (...words) => recordStudioActivity(env, ...words), shut: (id) => shutLive(env, id), bump: () => bumpCatalog(env), faces: cardsOf(db, picture), picture, file: (p) => url.origin + fileLink(p), ticket: (t) => ticketShown(t, url.origin), tools: songTools });
    answer.headers.set('cache-control', 'no-store, private'); return answer;
  },

  async answer(request, env, ctx) {
    const copying = keepCopying(env); if (copying) ctx.waitUntil(copying);
    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === '/api/app/panel' || path.startsWith('/api/app/panel/')) return await nearDb(request, env, url, ctx);
      // app.lukahere.com belongs to the iPhone app only: its API, song files, shared links and
      // updates. Nothing of the website (pages, maintenance screen, dashboard) answers here.
      if (url.hostname === APP_HOST && !handed.has(request)) {
        if (path === '/.well-known/apple-app-site-association' || path === '/apple-app-site-association') return appleAppSiteAssociation(env);
        if (path.startsWith('/api/app/')) {
          const done = await nearDb(request, env, url, ctx);
          if (path === '/api/app/s/here' && done?.ok && env.SUPABASE_PARIS_KEY) ctx.waitUntil(timeBoth(env, request.cf?.colo).catch(() => {}));
          // Changes from LuKa Studio, the pullers and the channel readers: the app sees them at once.
          if (request.method !== 'GET' && done?.ok && /^\/api\/app\/(artist\/studio|x\/studio|s\/uploads|s\/edit|shorts|spotify|audio|channels|covers|colors|tracks|artists|releases)/.test(path)) ctx.waitUntil(bumpCatalog(env));
          return done;
        }
        // Signed in in this browser (a mark the app leaves, nothing secret): links open the app itself, on that same page.
        const signedIn = /(?:^|;\s*)luka_in=1/.test(request.headers.get('cookie') || '');
        const appShare = !signedIn && path.match(/^\/[fs]\/(\d{1,12})\/?$/);
        if (appShare && ['GET', 'HEAD'].includes(request.method)) return await sharePage(env, url, appShare[1]);
        const appArtist = !signedIn && path.match(/^\/a\/(\d{1,12})\/?$/);
        if (appArtist && ['GET', 'HEAD'].includes(request.method)) return await artistSharePage(env, url, appArtist[1]);
        // app.lukahere.com/@name goes to whoever has the name now (their Waves name for an artist).
        const appName = !signedIn && path.match(/^\/@([A-Za-z0-9._]{1,30})\/?$/);
        if (appName && ['GET', 'HEAD'].includes(request.method)) return await namePage(env, url, appName[1], request);
        if (!signedIn && path === '/wave' && /^\d{1,12}$/.test(url.searchParams.get('id') || '') && ['GET', 'HEAD'].includes(request.method)) return await wavePage(env, url, url.searchParams.get('id'), request);
        const appPerson = !signedIn && path.match(/^\/u\/(\d{1,12})\/?$/);
        if (appPerson && ['GET', 'HEAD'].includes(request.method)) return await personSharePage(env, url, appPerson[1]);
        const appInvite = !(signedIn && path.startsWith('/g/')) && path.match(/^\/(j|p|g)\/([A-Za-z0-9]{4,20})\/?$/);
        if (appInvite && ['GET', 'HEAD'].includes(request.method)) return await invitePage(env, url, appInvite[1], appInvite[2]);
        // The terms and the privacy policy: for everyone, signed in or not.
        const legal = ['GET', 'HEAD'].includes(request.method) && path.match(/^\/(terms|privacy)\/?$/);
        if (legal) return legalPage(request, url, legal[1]);
        if (path.startsWith('/app-updates/') && env.ASSETS) return env.ASSETS.fetch(request);
        if ((path === '/assets/IMG_4316.png' || /^\/assets\/(brand|voice|stickers)\//.test(path)) && env.ASSETS) return env.ASSETS.fetch(request);
        if (path === '/robots.txt') return appRobots(url);
        if (path === '/sitemap.xml') return await appSitemap(env, url);
        // Everything else is the app itself, running in the browser (public/web). Screens are app
        // routes, not files, so they get the app's page; the old landing page shows until the web build exists.
        if (!path.startsWith('/media/') && env.ASSETS && ['GET', 'HEAD'].includes(request.method)) {
          const asset = (p) => env.ASSETS.fetch(new Request(new URL(p, url.origin).toString(), { method: request.method, headers: request.headers }));
          const isFile = /\.[a-z0-9]{2,6}$/i.test(path);
          let page = path === '/' ? null : await asset('/web' + path);
          if (page?.status === 404 && isFile) page = await asset(path);
          if (!page || (page.status === 404 && !isFile)) page = await asset('/web/');
          if (page.status === 404 && !isFile) return await appHome(url, env);
          if (!isFile && page.ok && request.method === 'GET') return await appWebPage(env, url, page);
          const shown = new Response(page.body, page);
          shown.headers.set('cache-control', isFile && page.ok && /\/_expo\//.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');
          return shown;
        }
        if (!path.startsWith('/media/')) return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
      }

      // YouTube OAuth callback — state is single-use and stored server-side.
      if (path === '/api/youtube/oauth/callback' && request.method === 'GET') {
        const code = url.searchParams.get('code') || '';
        const state = url.searchParams.get('state') || '';
        if (!code || !state) return textResponse('Google authorization was cancelled or incomplete.', 400);
        const supabase = createSupabase(env);
        const stateRows = await supabase.select('youtube_oauth_states','select=state&state=eq.'+encodeURIComponent(state)+'&expires_at=gt.'+Math.floor(Date.now()/1000)+'&limit=1');
        await supabase.remove('youtube_oauth_states','state=eq.'+encodeURIComponent(state),{returning:false});
        if (!stateRows?.length) return textResponse('Authorization state expired. Return to LuKa Studio and connect again.', 400);
        if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return textResponse('Google OAuth secrets are missing in Cloudflare.', 503);
        const redirectUri = url.origin + '/api/youtube/oauth/callback';
        const tokenResponse = await fetch('https://oauth2.googleapis.com/token', { method:'POST', headers:{'content-type':'application/x-www-form-urlencoded'}, body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:redirectUri,grant_type:'authorization_code'}) });
        const tokenData = await tokenResponse.json();
        if (!tokenResponse.ok || !tokenData.access_token) return textResponse('Google token exchange failed: ' + cleanText(tokenData.error_description || tokenData.error, 300), 400);
        const channelResponse = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet%2Cid&mine=true', { headers:{authorization:'Bearer '+tokenData.access_token} });
        const channelData = await channelResponse.json();
        const channel = channelData.items?.[0];
        if (!channel) return textResponse('No YouTube channel was found on this Google account.', 400);
        let refreshToken = tokenData.refresh_token;
        if (!refreshToken) {
          const oldRows = await supabase.select('youtube_oauth','select=refresh_token&id=eq.1&limit=1');
          if (oldRows?.[0]?.refresh_token) refreshToken = await decryptYouTubeToken(env, oldRows[0].refresh_token);
        }
        if (!refreshToken) return textResponse('Google did not issue a refresh token. Revoke the existing LuKa Studio app access in your Google Account and connect again.', 400);
        const encrypted = await encryptYouTubeToken(env, refreshToken);
        await supabase.upsert('youtube_oauth',{id:1,refresh_token:encrypted,channel_id:channel.id,channel_title:cleanText(channel.snippet?.title,160),updated_at:new Date().toISOString()},{onConflict:'id',returning:false});
        return secureResponse(Response.redirect(url.origin + '/admin?youtube=connected', 302));
      }

      // lukahere.com/dl: TikTok clips at the best quality TikTok keeps (passed through, never stored).
      if (path.startsWith('/api/dl/') && path !== '/api/dl/file') {
        // Looking links up asks other sites from our address, so one visitor can't use it all up. (Saving a found file isn't counted.)
        if (request.method === 'POST' && !sameOrigin(request, url)) return json({ ok: false, code: 'link' }, 403);
        const small = path === '/api/dl/snap/info' || path === '/api/dl/snap/group';
        if (await consumeRateLimit(request, small ? 'dl-small' : 'dl', small ? 400 : 60, 5 * 60)) return json({ ok: false, code: 'busy' }, 429, { 'retry-after': '300' });
      }
      if ((path === '/api/dl/ig' || path === '/api/dl/ig/merge') && request.method === 'GET') return await handleIg(request, env, url);
      if ((path === '/api/dl/snap/info' || path === '/api/dl/snap/group') && request.method === 'POST') return await handleTikTok(request, env, url);
      if ((path === '/api/dl/tiktok' || path === '/api/dl/snap' || path === '/api/dl/snap/merge' || path === '/api/dl/file') && ['GET', 'HEAD'].includes(request.method)) return await handleTikTok(request, env, url);

      // --- Secure Admin Authentication ---
      // Lightweight public diagnostic: confirms this domain reaches the expected Worker and bindings.
      if (path === '/api/health' && request.method === 'GET') {
        const bindings = {
          SUPABASE: Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY),
          STORAGE: Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY),
          ASSETS: Boolean(env.ASSETS && typeof env.ASSETS.fetch === 'function')
        };
        let databaseReady = false;
        let schemaReady = false;
        let databaseError = null;
        let storageReady = false;
        let storageError = null;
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
            // Expose only the upstream HTTP status/code, never credentials or response bodies.
            databaseError = {
              status: Number.isInteger(error && error.status) ? error.status : null,
              code: /^[A-Z0-9_]+$/.test(String(error && error.code || '')) ? String(error.code) : null
            };
            console.error('Health check Supabase probe failed:', databaseError);
          }
        }
        if (bindings.STORAGE) {
          try {
            await createSupabaseStorage(env).list('', { limit: 1 });
            storageReady = true;
          } catch (error) {
            storageError = {
              status: Number.isInteger(error && error.status) ? error.status : null
            };
            console.error('Health check Supabase Storage probe failed:', storageError);
          }
        }
        const authConfigured = String(env.ADMIN_PASSWORD || '').length >= 12 && String(env.SESSION_SECRET || '').length >= 32;
        const ok = schemaReady && databaseReady && storageReady && bindings.ASSETS && authConfigured;
        return json({ ok, service: 'luka-official-site', bindings, databaseReady, schemaReady, databaseError, storageReady, storageError, authConfigured, primaryDatabase:'Supabase' });
      }

      if (path === '/api/login' && request.method === 'POST') {
        if (!sameOrigin(request, url)) return json({ error: 'طلب غير مسموح' }, 403);
        const password = String(env.ADMIN_PASSWORD || '');
        const secret = String(env.SESSION_SECRET || '');
        if (password.length < 12 || secret.length < 32) return json({ error: 'إعدادات الدخول غير مكتملة. تأكد من إضافة ADMIN_PASSWORD (12 حرفًا على الأقل) و SESSION_SECRET (32 حرفًا على الأقل) ضمن Worker Secrets في Cloudflare.' }, 503);
        if ((await readRateLimit(request, 'login')).count >= LOGIN_FAILURE_LIMIT) return tooManyRequests();
        const guard = await studioGuard(request, env);
        if (await guard.spent()) return tooManyRequests();
        let body;
        try { body = await request.json(); } catch { return json({ error: 'بيانات الدخول غير صالحة' }, 400); }
        const username = String(body.username || '').trim().toLowerCase();
        const supplied = String(body.password || '');
        const passwordMatches = timingSafeEqual(supplied, password);
        if (username !== ADMIN_USERNAME.toLowerCase() || !passwordMatches) {
          await recordRateLimit(request, 'login', LOGIN_WINDOW_SECONDS); await guard.wrong();
          return json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' }, 401);
        }
        await guard.right();
        try {
          const token = await createSessionToken(env);
          return sessionResponse({ ok:true }, url, token);
        } catch (error) {
          console.error('Owner login session creation failed:', { status:error && error.status, code:error && error.code, message:String(error && error.message || 'unknown').slice(0,180) });
          return json({ error:'تم قبول بيانات الدخول لكن تعذر حفظ جلسة الدخول في Supabase. تحقق من صلاحيات جدول admin_sessions ثم أعد المحاولة.' }, 503);
        }
      }
      if (path === '/api/team/login' && request.method === 'POST') {
        if (!sameOrigin(request, url)) return json({ error:'طلب غير مسموح' },403);
        if ((await readRateLimit(request, 'login')).count >= LOGIN_FAILURE_LIMIT) return tooManyRequests();
        const guard = await studioGuard(request, env);
        if (await guard.spent()) return tooManyRequests();
        let body;
        try { body = await request.json(); } catch { return json({error:'بيانات الدخول غير صالحة'},400); }
        const email=cleanText(body.email,200).toLowerCase(), password=String(body.password||'');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length<1) return json({error:'أدخل البريد الإلكتروني وكلمة المرور.'},400);
        const base=String(env.SUPABASE_URL||'').replace(/\/+$/,'');
        const key=String(env.SUPABASE_SERVICE_ROLE_KEY||'');
        if (!base || !key) return json({error:'Supabase Auth غير مهيأ.'},503);
        const authResponse=await fetch(base+'/auth/v1/token?grant_type=password',{
          method:'POST',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},
          body:JSON.stringify({email,password})
        });
        const authData=await authResponse.json().catch(()=>({}));
        if(!authResponse.ok || !authData.user?.id) {
          await recordRateLimit(request, 'login', LOGIN_WINDOW_SECONDS); await guard.wrong();
          return json({error:'البريد أو كلمة المرور غير صحيحة، أو لم يتم قبول الدعوة بعد.'},401);
        }
        await guard.right();
        const supabase=createSupabase(env);
        const members=await supabase.select('studio_members','select=id,email,full_name,role,status&auth_user_id=eq.'+encodeURIComponent(authData.user.id)+'&limit=1');
        const member=members?.[0];
        if(!member || member.status==='suspended') return json({error:'هذا الحساب غير مفعل للوصول إلى LuKa Studio.'},403);
        if(!['admin','editor','analyst','support'].includes(member.role)) return json({error:'صلاحية الحساب غير صالحة.'},403);
        await supabase.update('studio_members','id=eq.'+member.id,{status:'active',last_seen_at:new Date().toISOString(),updated_at:new Date().toISOString()},{returning:false});
        const token=await createSessionToken(env,{role:member.role,member_id:member.id,user_id:authData.user.id});
        return sessionResponse({ok:true,role:member.role,full_name:member.full_name},url,token);
      }

      if (path === '/api/team/accept' && request.method === 'POST') {
        if (!sameOrigin(request,url)) return json({error:'طلب غير مسموح'},403);
        let body;
        try { body=await request.json(); } catch { return json({error:'بيانات الدعوة غير صالحة'},400); }
        const accessToken=String(body.access_token||''),password=String(body.password||'');
        if(accessToken.length<40 || password.length<12) return json({error:'رمز الدعوة غير صالح أو كلمة المرور أقصر من 12 حرفًا.'},400);
        const base=String(env.SUPABASE_URL||'').replace(/\/+$/,''),key=String(env.SUPABASE_SERVICE_ROLE_KEY||'');
        const updateResponse=await fetch(base+'/auth/v1/user',{
          method:'PUT',headers:{apikey:key,authorization:'Bearer '+accessToken,'content-type':'application/json'},
          body:JSON.stringify({password})
        });
        const userData=await updateResponse.json().catch(()=>({}));
        if(!updateResponse.ok || !userData.id) return json({error:cleanText(userData.message||userData.msg||'تعذر تفعيل الحساب. أعد فتح رابط الدعوة.',240)},400);
        const supabase=createSupabase(env);
        const members=await supabase.select('studio_members','select=id,email,full_name,role,status&auth_user_id=eq.'+encodeURIComponent(userData.id)+'&limit=1');
        const member=members?.[0];
        if(!member || member.status==='suspended') return json({error:'الدعوة غير موجودة أو تم إيقاف الحساب.'},403);
        await supabase.update('studio_members','id=eq.'+member.id,{status:'active',last_seen_at:new Date().toISOString(),updated_at:new Date().toISOString()},{returning:false});
        const token=await createSessionToken(env,{role:member.role,member_id:member.id,user_id:userData.id});
        return sessionResponse({ok:true,role:member.role},url,token);
      }

      if (path === '/api/logout' && request.method === 'POST') {
        if (!sameOrigin(request, url)) return json({ error: 'طلب غير مسموح' }, 403);
        // Always expire the browser cookie, even if Supabase is temporarily unavailable.
        // The database row contains only a token hash and expires naturally after 30 days.
        try {
          await deleteAdminSession(request, env);
        } catch (error) {
          console.error('Supabase admin logout cleanup failed:', error && error.stack ? error.stack : error);
        }
        return sessionResponse({ok:true},url);
      }
      if (path === '/api/session' && request.method === 'GET') {
        const configured = String(env.ADMIN_PASSWORD || '').length >= 12 && String(env.SESSION_SECRET || '').length >= 32;
        const session = configured ? await getAdminSession(request, env) : null;
        return json({ authenticated:Boolean(session), configured, role:session?.role || '', member_id:session?.member_id || null });
      }

      // Admin shell: serve one canonical document for /admin and its aliases.
      if (['/admin', '/admin/', '/admin.html'].includes(path) && ['GET', 'HEAD'].includes(request.method)) {
        if (!env.ASSETS || typeof env.ASSETS.fetch !== 'function') {
          console.error('Missing ASSETS binding while serving admin shell');
          return textResponse('Admin assets binding is not configured. Check the ASSETS binding in wrangler.toml.', 503, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
        }
        const assetUrl = new URL('/admin.html', url.origin);
        const assetRequest = new Request(assetUrl.toString(), { method: request.method, headers: request.headers });
        const assetResponse = await env.ASSETS.fetch(assetRequest);
        const headers = applySecurityHeaders(assetResponse.headers);
        headers.set('cache-control', 'no-store');
        headers.set('x-content-type-options', 'nosniff');
        if (assetResponse.status === 404) {
          console.error('Admin asset /admin.html was not found. Confirm assets.directory points to ./public.');
          return textResponse('Admin page file was not found. Confirm public/admin.html exists and assets.directory is ./public.', 404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
        }
        return new Response(assetResponse.body, { status: assetResponse.status, statusText: assetResponse.statusText, headers });
      }

      // One song on its own page, so a shared link opens the player even while the site is in maintenance.
      // The iPhone app's own endpoints live in app-api.js.
      if (path.startsWith('/api/app/')) {
        const done = await nearDb(request, env, url, ctx);
        // Changes from LuKa Studio, the pullers and the channel readers: the app sees them at once.
        if (request.method !== 'GET' && done?.ok && /^\/api\/app\/(artist\/studio|x\/studio|s\/uploads|shorts|spotify|audio|channels|covers|colors|tracks|artists|releases)/.test(path)) ctx.waitUntil(bumpCatalog(env));
        return done;
      }
      // A frequency shared from the app.
      const shareMatch = path.match(/^\/[fs]\/(\d{1,12})\/?$/);
      if (shareMatch && ['GET', 'HEAD'].includes(request.method)) return await sharePage(env, url, shareMatch[1]);
      if (path === '/tracks' && ['GET', 'HEAD'].includes(request.method)) return await tracksPage(request, env, url);
      const trackMatch = path.match(/^\/track\/(\d{1,12})\/?$/);
      if (trackMatch && ['GET', 'HEAD'].includes(request.method)) return await trackPage(request, env, url, trackMatch[1]);

      // --- Media Serving ---
      if (path.startsWith('/media/') && request.method === 'GET') {
        const cover = await songPicture(path, ctx); if (cover) return cover;
        let key = '';
        try { key = decodeURIComponent(path.slice('/media/'.length)); } catch { return textResponse('Not found', 404); }
        // Never let a crafted path step outside the media bucket.
        if (!key || key.split('/').some(part => !part || part === '.' || part === '..') || key.includes('\\')) return textResponse('Not found', 404);
        // Not for everyone (a message's picture, a private wave…): only with the mark the server gave, or signed in to LuKa Studio.
        const shut = isClosed(key);
        if (shut && !mayOpen(key, url.searchParams.get('k')) && !(await studioMayOpen(request, env, key))) return textResponse('Not found', 404);
        // In a grid or a row: its small copy (the picture itself when there's none).
        if (url.searchParams.get('s') === '1' && smallOf(key)) {
          const at = new Request(url.origin + path + '?small', { method: 'GET' });
          const show = (body) => new Response(body, { status: 200, headers: applySecurityHeaders(fileHeaders({ 'content-type': 'image/jpeg', 'cache-control': CLOSED_KEEP, 'x-content-type-options': 'nosniff' })) });
          const hit = await caches.default.match(at).catch(() => null); if (hit) return show(hit.body);
          const { bytes } = await smallCopy(env, createSupabaseStorage(env), key).catch(() => ({}));
          if (bytes) {
            ctx?.waitUntil?.(caches.default.put(at, new Response(bytes, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400' } })).catch(() => {}));
            return show(bytes);
          }
        }
        // Pass byte ranges through: the iPhone's player asks for parts of a file to stream it.
        const range = request.headers.get('range') || '';
        // Songs never change once uploaded: keep them at Cloudflare's edge near the listener, so a
        // song starts at once instead of going to the storage server every time.
        // Waves (videos, photos, covers) never change once posted either: kept at the edge the same way.
        const audio = key.startsWith('audio/') || key.startsWith('waves/');
        const edge = audio ? caches.default : null;
        // (A wave's for a day at most: once it's closed to people, its old address stops working here too.)
        const wave = key.startsWith('waves/');
        const edgeKey = new Request(url.origin + path + (wave ? '?day' : ''), { method: 'GET' });
        if (edge) {
          const hit = await edge.match(new Request(edgeKey.url, { headers: range ? { range } : {} })).catch(() => null);
          if (hit) { const h = fileHeaders(hit.headers); if (shut) h.set('cache-control', CLOSED_KEEP); return new Response(hit.body, { status: hit.status, headers: h }); }
          // Filled once, from the player's first request (the start of the file).
          if (ctx?.waitUntil && (!range || /^bytes=0-/.test(range))) ctx.waitUntil((async () => {
            const whole = await createSupabaseStorage(env).download(key, '', { play: true });
            if (!whole.ok) return;
            const keep = fileHeaders({ 'content-type': whole.headers.get('content-type') || 'audio/mp4', 'cache-control': 'public, max-age=31536000,' + (wave ? ' s-maxage=86400,' : ' s-maxage=604800,') + ' immutable', 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff' });
            const length = whole.headers.get('content-length'); if (length) keep.set('content-length', length);
            await edge.put(edgeKey, new Response(whole.body, { status: 200, headers: keep }));
          })().catch(() => {}));
        }
        const object = await createSupabaseStorage(env).download(key, /^bytes=\d*-\d*$/.test(range) ? range : '', { play: true });
        if (!object.ok) return textResponse(object.status === 404 ? 'Not found' : 'Media storage unavailable', object.status === 404 ? 404 : 502);
        const headers = applySecurityHeaders(fileHeaders(object.headers));
        headers.set('cache-control', shut ? CLOSED_KEEP : 'public, max-age=31536000, immutable');
        headers.set('accept-ranges', 'bytes');
        return new Response(object.body, { status: object.status === 206 ? 206 : 200, headers });
      }

      // --- Anonymous aggregate page-view counter (no IP or personal data stored) ---
      if (path === '/api/visit' && request.method === 'POST') {
        if (!sameOrigin(request, url)) return json({ error: 'طلب غير مسموح' }, 403);

        const supabase = createSupabase(env);
        const visitDate = riyadhDate();
        const country = String(request.cf?.country || '').toUpperCase();
        await supabase.rpc('increment_site_visit',{p_visit_date:visitDate});
        // Store only Cloudflare's aggregate country code. No IP address or visitor identity is retained.
        // A country breakdown failure must never prevent the primary visit counter from working.
        if (/^[A-Z]{2}$/.test(country)) {
          try { await supabase.rpc('increment_site_place',{p_visit_date:visitDate,p_country_code:country}); }
          catch (error) { console.error('Country analytics update failed:', error?.message || error); }
        }
        return json({ ok: true });
      }

      // --- Platform metadata preview (provider allowlist only, Studio users only) ---
      if (path === '/api/media/preview' && request.method === 'GET') {
        let previewSession = null;
        try { previewSession = await getAdminSession(request, env); } catch {}
        if (!previewSession) return json({ ok: false, error: 'يلزم تسجيل الدخول' }, 401);
        try {
          const preview = await previewPlatformLink(url.searchParams.get('url'));
          return json(preview, 200, { 'cache-control': 'private, max-age=3600' });
        } catch (error) { return json({ ok: false, error: error.message || 'تعذر قراءة الرابط' }, 400); }
      }

      // --- Public APIs ---
      if (path === '/api/public' && request.method === 'GET') {
        const [settings, content, studioLibrary] = await Promise.all([
          getSettings(env),
          publicContent(env),
          publicStudioLibrary(env)
        ]);
        return json({ settings: publicSettings(settings), content, studioLibrary });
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
          if (!sameOrigin(request, url)) return json({ error: 'طلب غير مسموح' }, 403);
          if (await consumeRateLimit(request, 'ticket-create', 6, 10 * 60)) return tooManyRequests();
          const body = await request.json();
          const name = cleanText(body.name, 120);
          const email = ''; // Public tickets no longer collect email.
          const subject = 'inquiry';
          const message = cleanText(body.message, 50000);
          const image_url = safeTicketImage(body.image_url);
          if (!name || !message) return json({ error: 'الاسم والرسالة مطلوبان' }, 400);
          const supabase = createSupabase(env);
          const inserted = await supabase.insert('tickets', {
            name,email,subject,message,image_url,status:'open',
            created_at:new Date().toISOString(),updated_at:new Date().toISOString()
          });
          const ticketId=Number(inserted?.[0]?.id||0);
          if(!ticketId)return json({error:'تم إرسال الطلب لكن تعذر إنشاء رابط التذكرة. تواصل مع الدعم.'},500);
          return json({ok:true,ticketId,ticketKey:await ticketAccessKey(env,ticketId)});
        } catch (err) {
          console.error('Public ticket creation failed:', String(err?.message || err).slice(0,180));
          return json({ error: 'فشل حفظ التذكرة. حاول مرة أخرى.' }, 500);
        }
      }

      // --- Copyright takedown (from /copyright.html): a rights owner asks for content on LuKa to come
      // down. It opens a ticket marked "copyright" for the team, with a link to follow it.
      if (path === '/api/public/takedown' && request.method === 'POST') {
        try {
          if (!sameOrigin(request, url)) return json({ error: 'طلب غير مسموح' }, 403);
          if (await consumeRateLimit(request, 'takedown', 5, 60 * 60)) return tooManyRequests();
          const body = await request.json();
          const name = cleanText(body.name, 120);
          const email = cleanText(body.email, 254).toLowerCase();
          const owner = cleanText(body.owner, 200);
          const work = cleanText(body.work, 3000);
          const links = cleanText(body.links, 4000);
          const signature = cleanText(body.signature, 120);
          if (!name || !owner || !work || !links || !signature) return json({ error: 'Fill in every field. / عبّ كل الخانات.' }, 400);
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Enter a valid email. / اكتب إيميل صحيح.' }, 400);
          if (!/lukahere\.com|\/wave\?id=|\/track\//i.test(links)) return json({ error: 'Add the links to the content on LuKa. / حط روابط المحتوى في LuKa.' }, 400);
          if (body.goodFaith !== true || body.accurate !== true) return json({ error: 'Confirm both statements. / أكّد الإقرارين.' }, 400);
          const message = [
            'Copyright takedown request',
            'Rights owner: ' + owner,
            'Sent by: ' + name + ' <' + email + '>',
            '', 'The work:', work,
            '', 'Content on LuKa:', links,
            '', 'Statements: good faith belief the use is not authorised; the information is accurate and the sender is the owner or may act for them.',
            'Signed: ' + signature,
          ].join('\n');
          const now = new Date().toISOString();
          const inserted = await createSupabase(env).insert('tickets', { name, email, subject: 'copyright', message, image_url: '', status: 'open', created_at: now, updated_at: now });
          const ticketId = Number(inserted?.[0]?.id || 0);
          if (!ticketId) return json({ error: 'Not saved. Try again. / ما انحفظ، جرّب مرة ثانية.' }, 500);
          return json({ ok: true, ticketId, ticketKey: await ticketAccessKey(env, ticketId) });
        } catch (err) {
          console.error('Takedown request failed:', String(err?.message || err).slice(0, 180));
          return json({ error: 'Not saved. Try again. / ما انحفظ، جرّب مرة ثانية.' }, 500);
        }
      }

      // --- Public Ticket Upload (Image) ---
      if (path === '/api/public/upload' && request.method === 'POST') {
        try {
          if (!sameOrigin(request, url)) return json({ error: 'طلب غير مسموح' }, 403);
          if (await consumeRateLimit(request, 'ticket-upload', 20, 10 * 60)) return tooManyRequests();
          const form = await request.formData();
          const file = form.get('file');
          if (!(file instanceof File)) return json({ error: 'اختر صورة أولاً' }, 400);
          if (file.size > 5 * 1024 * 1024) return json({ error: 'الحد الأقصى لحجم الصورة 5MB' }, 413);
          // Only real JPEG, PNG, GIF or WebP images are accepted from visitors.
          const image = await detectImage(file);
          if (!image) return json({ error: 'الصيغة غير مدعومة. ارفع صورة JPG أو PNG أو WebP أو GIF.' }, 415);
          const key = `tickets/${crypto.randomUUID()}.${image.ext}`;
          await createSupabaseStorage(env).upload(key, file, { contentType: image.type });

          return json({ ok: true, url: `/media/${key}` });
        } catch (err) {
          console.error('Public image upload failed:', String(err?.message || err).slice(0,180));
          return json({ error: 'فشل رفع الصورة. حاول مرة أخرى.' }, 500);
        }
      }

      // --- Public Ticket Lookup (by ID) ---
      const publicTicketMatch = path.match(/^\/api\/public\/tickets\/(\d+)$/);
      if (publicTicketMatch && request.method === 'GET') {
        try {
          const id = Number(publicTicketMatch[1]);
          // Unknown and unauthorized tickets look the same, so IDs cannot be probed.
          if (!(await canAccessTicket(request, env, id, url.searchParams.get('key') || ''))) return json({ error: 'التذكرة غير موجودة' }, 404);
          const supabase = createSupabase(env);
          const rows = await supabase.select('tickets','select=*&id=eq.'+id+'&limit=1');
          const ticket = rows?.[0];
          if (!ticket) return json({ error: 'التذكرة غير موجودة' }, 404);
          const typing = (at) => Boolean(at && Date.now() - new Date(at).getTime() < 4000);
          const shown = { ...(await withListeners(supabase, [ticketShown(ticket)]))[0], user_typing: typing(ticket.user_typing_at), admin_typing: typing(ticket.admin_typing_at) || Boolean(ticket.ai_thinking) };
          delete shown.user_typing_at; delete shown.admin_typing_at; delete shown.device_hash; delete shown.listener_id;
          return json({ ticket: shown });
        } catch (err) {
          console.error('Public ticket lookup failed:', String(err?.message || err).slice(0,180));
          return json({ error: 'تعذر تحميل التذكرة. حاول مرة أخرى.' }, 500);
        }
      }

      // --- Public Ticket Reply (by ID) ---
      const publicReplyMatch = path.match(/^\/api\/public\/tickets\/(\d+)\/reply$/);
      if (publicReplyMatch && request.method === 'POST') {
        try {
          if (!sameOrigin(request, url)) return json({ error: 'طلب غير مسموح' }, 403);
          if (await consumeRateLimit(request, 'ticket-reply', 30, 10 * 60)) return tooManyRequests();
          const id = Number(publicReplyMatch[1]);
          const body = await request.json();
          if (!(await canAccessTicket(request, env, id, String(body.key || url.searchParams.get('key') || '')))) return json({ error: 'التذكرة غير موجودة' }, 404);
          const message = cleanText(body.message, 50000);
          const image_url = safeTicketImage(body.image_url);
          if (!message) return json({ error: 'اكتب رسالة أولاً' }, 400);
          const supabase = createSupabase(env);
          const rows = await supabase.select('tickets','select=*&id=eq.'+id+'&limit=1');
          const ticket = rows?.[0];
          if (!ticket) return json({ error: 'التذكرة غير موجودة' }, 404);
          if (ticket.status === 'closed') return json({ error: 'التذكرة مغلقة، لا يمكن الرد' }, 400);
          await supabase.rpc('app_ticket_say', { p_id: id, p_say: { sender:'visitor', message, image_url, at:new Date().toISOString() } });
          await supabase.update('tickets','id=eq.'+id,{
            status:'open',updated_at:new Date().toISOString()
          },{returning:false});
          return json({ ok: true });
        } catch (err) {
          console.error('Public ticket reply failed:', String(err?.message || err).slice(0,180));
          return json({ error: 'تعذر إرسال الرد. حاول مرة أخرى.' }, 500);
        }
      }

      // --- Protected Admin Routes ---
      if (path.startsWith('/api/admin/')) {
        const adminSession=await getAdminSession(request,env);
        if (!adminSession) return json({ error: 'يلزم تسجيل الدخول' }, 401);
        if (!['GET','HEAD','OPTIONS'].includes(request.method) && !sameOrigin(request, url)) return json({ error: 'طلب غير مسموح' }, 403);
        const role=adminSession.role || 'owner';
        const isRead=['GET','HEAD','OPTIONS'].includes(request.method);
        const isTeam=path.startsWith('/api/admin/team');
        if (role==='analyst' && (!isRead || isTeam)) return json({error:'صلاحية المحلل للقراءة فقط.'},403);
        if (role==='support' && (!path.startsWith('/api/admin/tickets') || !['GET','HEAD','OPTIONS','PUT'].includes(request.method))) return json({error:'ليس لديك صلاحية لهذا القسم.'},403);
        const editorWriteAllowed=['/api/admin/content','/api/admin/releases','/api/admin/studio-library','/api/admin/upload','/api/admin/media','/api/admin/campaigns','/api/admin/milestones','/api/admin/settings'].some(prefix=>path===prefix||path.startsWith(prefix+'/'));
        if (role==='editor' && (path.startsWith('/api/admin/tickets') || (!isRead && !editorWriteAllowed))) return json({error:'ليس لديك صلاحية لتنفيذ هذا الإجراء.'},403);
        // The App page in LuKa Studio: listeners and alerts.
        if (path.startsWith('/api/admin/app/')) {
          const done = await handleAppAdmin(request, env, url, role, ctx);
          // A change from the dashboard shows in the app within two seconds.
          if (!isRead && done?.ok) ctx.waitUntil(bumpCatalog(env));
          return done;
        }
        // Requests to be verified: the owner's alone.
        if (path.startsWith('/api/admin/verify')) {
          const done = await handleVerifyAdmin({ path, method: request.method, request, env, db: createSupabase(env), role, by: adminSession.by || 'owner', json, later: (job) => ctx.waitUntil(Promise.resolve(job).catch(() => {})), bump: () => bumpCatalog(env) });
          return done || json({ error: 'Not found' }, 404);
        }
        // The number LuKaWaves sends from: the owner's alone.
        if (path === '/api/admin/whatsapp') {
          if (role !== 'owner') return json({ error: 'هذي الصفحة للمالك فقط.' }, 403);
          return handleWhatsApp({ request, env, json, db: createSupabase(env) });
        }
        // Supabase is active for public content, settings, CMS libraries,
        // release metadata, support tickets, analytics and activity.
        // Supabase is the active store for sessions, content, and YouTube OAuth state.
        // Supabase connectivity probe for the active primary database.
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


        // Team management — invitations are delivered by Supabase Auth.
        if (path === '/api/admin/team' && request.method === 'GET') {
          if (!['owner','admin'].includes(role)) return json({error:'إدارة الفريق غير متاحة لهذا الدور.'},403);
          const supabase=createSupabase(env);
          const members=await supabase.select('studio_members','select=id,email,full_name,role,status,created_at,updated_at,last_seen_at&order=created_at.desc');
          return json({members});
        }
        if (path === '/api/admin/team/invite' && request.method === 'POST') {
          if (!['owner','admin'].includes(role)) return json({error:'إدارة الفريق غير متاحة لهذا الدور.'},403);
          const body=await request.json(),email=cleanText(body.email,200).toLowerCase(),fullName=cleanText(body.full_name,120),memberRole=String(body.role||'editor');
          if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({error:'البريد الإلكتروني غير صالح.'},400);
          if(!['admin','editor','analyst','support'].includes(memberRole)) return json({error:'الدور غير صالح.'},400);
          if(memberRole==='admin' && role!=='owner') return json({error:'المالك فقط يستطيع دعوة مدير.'},403);
          const supabase=createSupabase(env);
          const existing=await supabase.select('studio_members','select=id,status&email=eq.'+encodeURIComponent(email)+'&limit=1');
          if(existing?.length) return json({error:'هذا البريد مسجل بالفعل ضمن الفريق.'},409);
          const base=String(env.SUPABASE_URL||'').replace(/\/+$/,''),key=String(env.SUPABASE_SERVICE_ROLE_KEY||'');
          const redirect=url.origin+'/accept-invite.html';
          const inviteResponse=await fetch(base+'/auth/v1/invite?redirect_to='+encodeURIComponent(redirect),{
            method:'POST',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},
            body:JSON.stringify({email,data:{full_name:fullName,studio_role:memberRole}})
          });
          const inviteData=await inviteResponse.json().catch(()=>({}));
          const invitedUser=inviteData.user||inviteData;
          if(!inviteResponse.ok || !invitedUser.id) return json({error:cleanText(inviteData.msg||inviteData.message||inviteData.error_description||'تعذر إرسال الدعوة. تحقق من إعدادات بريد Supabase وقائمة Redirect URLs.',260)},502);
          const inserted=await supabase.insert('studio_members',{auth_user_id:invitedUser.id,email,full_name:fullName,role:memberRole,status:'invited',invited_by:adminSession.user_id?'team-member':'LuKa'});
          const memberId=Number(inserted?.[0]?.id||0);
          await recordStudioActivity(env,'invited','team member',memberId,'Invited '+email+' as '+memberRole);
          return json({ok:true,id:memberId,email,role:memberRole,status:'invited'});
        }
        const teamMemberMatch=path.match(/^\/api\/admin\/team\/(\d+)$/);
        if(teamMemberMatch && request.method==='PUT'){
          if(!['owner','admin'].includes(role)) return json({error:'إدارة الفريق غير متاحة لهذا الدور.'},403);
          const id=Number(teamMemberMatch[1]),body=await request.json(),memberRole=String(body.role||'editor'),status=String(body.status||'active');
          if(!['admin','editor','analyst','support'].includes(memberRole)||!['invited','active','suspended'].includes(status)) return json({error:'الدور أو الحالة غير صالحين.'},400);
          const supabase=createSupabase(env);
          // Only the owner may grant admin access or change another admin.
          const current=(await supabase.select('studio_members','select=id,role,status&id=eq.'+id+'&limit=1'))?.[0];
          if(!current) return json({error:'عضو الفريق غير موجود.'},404);
          if(role!=='owner' && (current.role==='admin' || memberRole==='admin' || Number(adminSession.member_id)===id)) return json({error:'المالك فقط يستطيع تعديل صلاحيات المديرين أو حسابك أنت.'},403);
          const updated=await supabase.update('studio_members','id=eq.'+id,{role:memberRole,status,full_name:cleanText(body.full_name,120),updated_at:new Date().toISOString()});
          if(!updated?.length) return json({error:'عضو الفريق غير موجود.'},404);
          // Role or status changes take effect immediately: end the member's open sessions.
          if(status==='suspended' || current.role!==memberRole) await supabase.remove('admin_sessions','member_id=eq.'+id,{returning:false});
          await recordStudioActivity(env,'updated','team member',id,'Updated team member role or status');
          return json({ok:true,id});
        }
        if(teamMemberMatch && request.method==='DELETE'){
          if(role!=='owner') return json({error:'المالك فقط يستطيع إيقاف أعضاء الفريق.'},403);
          const id=Number(teamMemberMatch[1]),supabase=createSupabase(env);
          const updated=await supabase.update('studio_members','id=eq.'+id,{status:'suspended',updated_at:new Date().toISOString()});
          if(!updated?.length) return json({error:'عضو الفريق غير موجود.'},404);
          await supabase.remove('admin_sessions','member_id=eq.'+id,{returning:false});
          await recordStudioActivity(env,'suspended','team member',id,'Suspended team member access');
          return json({ok:true,id});
        }

        // Primary database and all application persistence: Supabase.
        if (path === '/api/admin/diagnostics' && request.method === 'GET') {
          const result = await runAdminDiagnostics(env);
          return json(result);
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
          const body=await request.json(), category=String(body.category||'audio');
          if(!['audio','video','frequency'].includes(category)) return json({error:'نوع المجموعة غير صالح.'},400);
          // Title, description, media URL and artwork are intentionally optional.
          // Keep the database's non-null title column populated with a harmless fallback.
          const title=cleanText(body.title,120)||(category==='audio'?'Untitled audio':category==='video'?'Untitled video':'Untitled item');
          const supabase = createSupabase(env);
          const inserted=await supabase.insert('studio_library', {
            category,title,description:cleanText(body.description,1000),
            media_url:cleanText(body.media_url,1000),external_url:cleanText(body.external_url,1000),
            artwork_url:cleanText(body.artwork_url,1000),published:Number(body.published)?1:0,
            sort_order:Number.isFinite(Number(body.sort_order))?Number(body.sort_order):0
          });
          const id=Number(inserted?.[0]?.id||0);
          await recordStudioActivity(env,'created',category,id,'Added '+category+': '+title);
          // A new published song or frequency lets app listeners know.
          if(Number(body.published)&&category!=='video'&&ctx?.waitUntil) ctx.waitUntil(announceRelease(env,{id,title}));
          return json({ok:true,id});
        }
        const studioItemMatch=path.match(/^\/api\/admin\/studio-library\/(\d+)$/);
        if(studioItemMatch&&request.method==='PUT'){
          const id=Number(studioItemMatch[1]),body=await request.json(),category=String(body.category||'audio');
          if(!['audio','video','frequency'].includes(category))return json({error:'نوع المجموعة غير صالح.'},400);
          const title=cleanText(body.title,120)||(category==='audio'?'Untitled audio':category==='video'?'Untitled video':'Untitled item');
          const supabase = createSupabase(env);
          const updated=await supabase.update('studio_library','id=eq.'+id,{
            category,title,description:cleanText(body.description,1000),media_url:cleanText(body.media_url,1000),
            external_url:cleanText(body.external_url,1000),artwork_url:cleanText(body.artwork_url,1000),
            published:Number(body.published)?1:0,sort_order:Number.isFinite(Number(body.sort_order))?Number(body.sort_order):0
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

        // Imported platform reports are normalized and stored without pretending to have a live Apple API connection.
        if (path === '/api/admin/metrics' && request.method === 'GET') {
          const allowedRanges=[7,30,90,365],requested=Number(url.searchParams.get('range')||30),rangeDays=allowedRanges.includes(requested)?requested:30;
          const today=riyadhDate(),start=new Date(today+'T00:00:00Z');start.setUTCDate(start.getUTCDate()-(rangeDays-1));
          const startDate=start.toISOString().slice(0,10),source=url.searchParams.get('source')||'',metric=url.searchParams.get('metric')||'';
          const filters=['metric_date=gte.'+startDate];
          if(['apple_music','spotify','youtube','shazam','manual'].includes(source))filters.push('source=eq.'+source);
          if(/^[a-z_]{2,40}$/.test(metric))filters.push('metric=eq.'+metric);
          const supabase=createSupabase(env);
          const metrics=await supabase.select('artist_metrics','select=id,source,metric,metric_date,value,track_title,country_code,city&'+filters.join('&')+'&order=metric_date.asc&limit=10000');
          return json({metrics,rangeDays,startDate,today});
        }
        if (path === '/api/admin/metrics/import' && request.method === 'POST') {
          const body=await request.json(),source=String(body.source||'');
          if(!['apple_music','spotify','youtube','shazam','manual'].includes(source))return json({error:'مصدر التقرير غير صالح.'},400);
          if(!Array.isArray(body.rows)||body.rows.length<1||body.rows.length>5000)return json({error:'ملف التقرير يجب أن يحتوي من 1 إلى 5000 صف.'},400);
          const allowedMetrics=new Set(['plays','listeners','shazam_count','radio_spins','song_purchases','album_purchases','video_views']);
          const unique=new Map();
          for(const row of body.rows){
            const date=String(row.metric_date||''),metric=String(row.metric||''),value=Number(row.value);
                        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!allowedMetrics.has(metric)||!Number.isFinite(value)||value<0)continue;
            const item={source,metric,metric_date:date,value,track_title:cleanText(row.track_title,180),country_code:/^[A-Za-z]{2}$/.test(String(row.country_code||''))?String(row.country_code).toUpperCase():'',city:cleanText(row.city,100)};
            unique.set([item.source,item.metric,item.metric_date,item.track_title,item.country_code,item.city].join('¦'),item);
          }
          const rows=[...unique.values()];
          if(!rows.length)return json({error:'لم يتم العثور على صفوف صالحة. تحقق من التاريخ ونوع المؤشر والقيمة.'},400);
          const supabase=createSupabase(env);
          await supabase.upsert('artist_metrics',rows,{onConflict:'source,metric,metric_date,track_title,country_code,city',returning:false});
          await recordStudioActivity(env,'imported','artist metrics',source,'Imported '+rows.length+' '+source+' report rows');
          return json({ok:true,imported:rows.length,source});
        }

        // Aggregate analytics — daily counts only; no visitor IPs or identities.
        if (path === '/api/admin/analytics' && request.method === 'GET') {
          const allowedRanges = [7, 30, 90, 365];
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
          const [rows, placeRows] = await Promise.all([
            supabase.select('site_visits','select=visit_date,visits&order=visit_date.asc'),
            supabase.select('site_places','select=visit_date,country_code,visits&visit_date=gte.'+currentStart+'&visit_date=lte.'+today+'&order=visits.desc&limit=1000')
          ]);
          const totalVisits = (rows || []).reduce((sum,row)=>sum+Number(row.visits||0),0);
          const todayVisits = Number((rows || []).find(row=>row.visit_date===today)?.visits||0);
          const daily = (rows || []).filter(row=>row.visit_date>=currentStart && row.visit_date<=today);
          const periodVisits = daily.reduce((sum,row)=>sum+Number(row.visits||0),0);
          const previousPeriodVisits = (rows || [])
            .filter(row=>row.visit_date>=previousStart && row.visit_date<currentStart)
            .reduce((sum,row)=>sum+Number(row.visits||0),0);
          const placeTotals = new Map();
          for (const row of placeRows || []) placeTotals.set(row.country_code,(placeTotals.get(row.country_code)||0)+Number(row.visits||0));
          const places = [...placeTotals.entries()].map(([country_code,visits])=>({country_code,visits})).sort((a,b)=>b.visits-a.visits);
          return json({totalVisits,todayVisits,periodVisits,previousPeriodVisits,rangeDays,daily,places,placesAvailable:true});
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

        // Lyrics are stored per release and do not overwrite other release metadata.
                const lyricsMatch = path.match(/^\/api\/admin\/releases\/(\d+)\/lyrics$/);
        if (lyricsMatch && request.method === 'GET') {
          const contentId = Number(lyricsMatch[1]);
          const supabase = createSupabase(env);
          const releases = await supabase.select('content','select=id,title&kind=eq.release&id=eq.'+contentId+'&limit=1');
          if (!releases?.length) return json({ error: 'الإصدار غير موجود.' },404);
          const rows = await supabase.select('release_metadata','select=lyrics&content_id=eq.'+contentId+'&limit=1');
          return json({ content_id:contentId, title:releases[0].title, lyrics:rows?.[0]?.lyrics||'' });
        }
        if (lyricsMatch && request.method === 'PUT') {
          const contentId = Number(lyricsMatch[1]), body = await request.json();
          const supabase = createSupabase(env);
          const releases = await supabase.select('content','select=id,title&kind=eq.release&id=eq.'+contentId+'&limit=1');
          if (!releases?.length) return json({ error: 'الإصدار غير موجود.' },404);
          await supabase.upsert('release_metadata',{content_id:contentId,lyrics:String(body.lyrics||'').slice(0,30000),updated_at:new Date().toISOString()},{onConflict:'content_id',returning:false});
          await recordStudioActivity(env,'updated','lyrics',contentId,'Updated lyrics: '+releases[0].title);
          return json({ok:true,content_id:contentId});
        }

        // Campaign planning — private artist workspace records stored in Supabase.
        if (path === '/api/admin/campaigns' && request.method === 'GET') {
          const supabase=createSupabase(env);
          const campaigns=await supabase.select('artist_campaigns','select=*&order=created_at.desc');
          return json({campaigns});
        }
        if (path === '/api/admin/campaigns' && request.method === 'POST') {
          const body=await request.json(),title=cleanText(body.title,140),type=String(body.campaign_type||'release'),status=String(body.status||'draft'),budget=Number(body.budget||0);
          if(!title)return json({error:'Campaign title is required.'},400);
          if(!['release','pre_save','social','video','playlist_pitch','other'].includes(type)||!['draft','planned','active','paused','completed'].includes(status))return json({error:'Invalid campaign type or status.'},400);
          if(!Number.isFinite(budget)||budget<0||budget>10000000)return json({error:'Campaign budget is invalid.'},400);
          if(body.start_date&&body.end_date&&String(body.end_date)<String(body.start_date))return json({error:'End date cannot be before start date.'},400);
          const landing=String(body.landing_url||'').trim();if(landing){try{if(new URL(landing).protocol!=='https:')throw Error();}catch{return json({error:'Campaign destination must be a valid HTTPS URL.'},400)}}
          const supabase=createSupabase(env),payload={title,campaign_type:type,status,release_id:body.release_id?Number(body.release_id):null,goal:cleanText(body.goal,500),budget,start_date:body.start_date||null,end_date:body.end_date||null,landing_url:landing,notes:cleanText(body.notes,5000)};
          const inserted=await supabase.insert('artist_campaigns',payload),id=Number(inserted?.[0]?.id||0);
          await recordStudioActivity(env,'created','campaign',id,'Created campaign: '+title);
          return json({ok:true,id});
        }
        const campaignMatch=path.match(/^\/api\/admin\/campaigns\/(\d+)$/);
        if(campaignMatch&&request.method==='PUT'){
          const id=Number(campaignMatch[1]),body=await request.json(),title=cleanText(body.title,140),type=String(body.campaign_type||'release'),status=String(body.status||'draft'),budget=Number(body.budget||0);
          if(!title)return json({error:'Campaign title is required.'},400);
          if(!['release','pre_save','social','video','playlist_pitch','other'].includes(type)||!['draft','planned','active','paused','completed'].includes(status))return json({error:'Invalid campaign type or status.'},400);
          if(!Number.isFinite(budget)||budget<0||budget>10000000)return json({error:'Campaign budget is invalid.'},400);
          if(body.start_date&&body.end_date&&String(body.end_date)<String(body.start_date))return json({error:'End date cannot be before start date.'},400);
          const landing=String(body.landing_url||'').trim();if(landing){try{if(new URL(landing).protocol!=='https:')throw Error();}catch{return json({error:'Campaign destination must be a valid HTTPS URL.'},400)}}
          const supabase=createSupabase(env),payload={title,campaign_type:type,status,release_id:body.release_id?Number(body.release_id):null,goal:cleanText(body.goal,500),budget,start_date:body.start_date||null,end_date:body.end_date||null,landing_url:landing,notes:cleanText(body.notes,5000),updated_at:new Date().toISOString()};
          const updated=await supabase.update('artist_campaigns','id=eq.'+id,payload);
          if(!updated?.length)return json({error:'Campaign not found.'},404);
          await recordStudioActivity(env,'updated','campaign',id,'Updated campaign: '+title);
          return json({ok:true,id});
        }
        if(campaignMatch&&request.method==='DELETE'){
          const id=Number(campaignMatch[1]),supabase=createSupabase(env),deleted=await supabase.remove('artist_campaigns','id=eq.'+id);
          if(!deleted?.length)return json({error:'Campaign not found.'},404);
          await recordStudioActivity(env,'deleted','campaign',id,'Deleted campaign');
          return json({ok:true,id});
        }

        // Artist milestones — manually verified achievements, never inferred from fabricated stream data.
        if (path === '/api/admin/milestones' && request.method === 'GET') {
          const supabase = createSupabase(env);
          const milestones = await supabase.select('artist_milestones','select=*&order=milestone_date.desc,id.desc');
          return json({milestones});
        }
        if (path === '/api/admin/milestones' && request.method === 'POST') {
          const body = await request.json(), title = cleanText(body.title,140);
          if (!title) return json({error:'عنوان الإنجاز مطلوب.'},400);
          const supabase = createSupabase(env);
          const inserted = await supabase.insert('artist_milestones',{
            title,description:cleanText(body.description,1500),milestone_date:cleanText(body.milestone_date,20),
            source:cleanText(body.source,100),artwork_url:cleanText(body.artwork_url,1000),published:Number(body.published)?1:0
          });
          const id = Number(inserted?.[0]?.id||0);
          await recordStudioActivity(env,'created','milestone',id,'Added milestone: '+title);
          return json({ok:true,id});
        }
                const milestoneMatch = path.match(/^\/api\/admin\/milestones\/(\d+)$/);
        if (milestoneMatch && request.method === 'PUT') {
          const id=Number(milestoneMatch[1]),body=await request.json(),title=cleanText(body.title,140);
          if(!title)return json({error:'عنوان الإنجاز مطلوب.'},400);
          const supabase=createSupabase(env);
          const updated=await supabase.update('artist_milestones','id=eq.'+id,{
            title,description:cleanText(body.description,1500),milestone_date:cleanText(body.milestone_date,20),
            source:cleanText(body.source,100),artwork_url:cleanText(body.artwork_url,1000),published:Number(body.published)?1:0
          });
          if(!updated?.length)return json({error:'الإنجاز غير موجود.'},404);
          await recordStudioActivity(env,'updated','milestone',id,'Updated milestone: '+title);
          return json({ok:true,id});
        }
        if (milestoneMatch && request.method === 'DELETE') {
          const id=Number(milestoneMatch[1]),supabase=createSupabase(env);
          const deleted=await supabase.remove('artist_milestones','id=eq.'+id);
          if(!deleted?.length)return json({error:'الإنجاز غير موجود.'},404);
          await recordStudioActivity(env,'deleted','milestone',id,'Deleted milestone');
          return json({ok:true,id});
        }

        // Media library — only objects created under the controlled uploads prefix.
        if (path === '/api/admin/media' && request.method === 'GET') {
          const cursor = url.searchParams.get('cursor') || undefined;
          const result = await createSupabaseStorage(env).list('uploads/', { limit: 100, offset: Number(cursor || 0) });
          const objects = (result || []).map(object => ({
            key: object.name ? 'uploads/' + object.name : '',
            size: Number(object.metadata?.size || 0),
            uploaded: object.created_at || null,
            contentType: object.metadata?.mimetype || '',
            name: object.name || ''
          }));
          const nextOffset = objects.length === 100 ? Number(cursor || 0) + objects.length : null;
          return json({ objects, cursor: nextOffset === null ? null : String(nextOffset), truncated: nextOffset !== null });
        }
        const mediaMatch = path.match(/^\/api\/admin\/media\/(.+)$/);
        if (mediaMatch && request.method === 'DELETE') {
          let key = '';
          try { key = decodeURIComponent(mediaMatch[1]); } catch { return json({ error: 'معرّف الملف غير صالح.' }, 400); }
          if (!key.startsWith('uploads/') || key.includes('..') || key.includes('\\\\')) return json({ error: 'مسار الملف غير مسموح.' }, 400);
          await createSupabaseStorage(env).remove(key);
          await recordStudioActivity(env, 'deleted', 'media', key, 'Deleted media file');
          return json({ ok: true, key });
        }

        // Recent administrative activity.
        if (path === '/api/admin/activity' && request.method === 'GET') {
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 50)));
          const supabase = createSupabase(env);
          const activity = await supabase.select('studio_activity','select=id,action,entity,entity_id,detail,created_at&order=id.desc&limit='+limit);
          return json({ activity: role === 'owner' ? await undoable(supabase, activity || []) : activity });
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
          const featured = await supabase.select('settings', 'select=value&key=eq.featured_content_id&limit=1');
          if (String(featured?.[0]?.value || '') === String(id)) await supabase.update('settings', 'key=eq.featured_content_id', { value: '' }, { returning: false });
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
            'footer_text', 'profile_config', 'maintenance_mode', 'intro_enabled', 'app_config'
          ];
          if (!['owner','admin'].includes(role) && Object.keys(body).some(key => ADMIN_ONLY_SETTING_KEYS.includes(key))) {
            return json({ error: 'المالك أو المدير فقط يستطيع تشغيل أو إيقاف وضع الصيانة.' }, 403);
          }
          if (body.maintenance_mode !== undefined && !['on','off'].includes(String(body.maintenance_mode))) {
            return json({ error: 'قيمة وضع الصيانة غير صالحة.' }, 400);
          }
          const rows = Object.entries(body)
            .filter(([key]) => allowed.includes(key))
            .map(([key, value]) => ({ key, value: cleanText(value, ['profile_config', 'app_config'].includes(key) ? 12000 : 1500) }));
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
          const allowedExt = ['mp3','m4a','m4b','m4p','aac','wav','wave','ogg','oga','opus','flac','aiff','aif','alac','wma','amr','3gp','mka','caf','au','mid','midi','ape','mpc','wv','dsf','dff','tta','tak','ra','ram','ac3','eac3','dts','m4r','voc','snd','spx','jpg','jpeg','png','webp','gif','mp4','webm','mov','m4v'];
          if (!(mime.startsWith('audio/') || mime.startsWith('image/') || mime.startsWith('video/')) && !allowedExt.includes(ext)) {
            return json({ error: 'نوع الملف غير مدعوم. ارفع ملف صوت أو صورة أو فيديو.' }, 415);
          }
          const key = `uploads/${crypto.randomUUID()}.${ext || 'bin'}`;
          const audioMimeByExt = {
            mp3:'audio/mpeg', m4a:'audio/mp4', m4b:'audio/mp4', m4p:'audio/mp4',
            aac:'audio/aac', m4r:'audio/mp4', wav:'audio/wav', wave:'audio/wav',
            ogg:'audio/ogg', oga:'audio/ogg', opus:'audio/ogg', flac:'audio/flac',
            aiff:'audio/aiff', aif:'audio/aiff', alac:'audio/mp4', wma:'audio/x-ms-wma',
            amr:'audio/amr', '3gp':'audio/3gpp', mka:'audio/x-matroska', caf:'audio/x-caf',
            au:'audio/basic', mid:'audio/midi', midi:'audio/midi', ape:'audio/ape',
            mpc:'audio/x-musepack', wv:'audio/wavpack', dsf:'audio/dsf', dff:'audio/dff',
            tta:'audio/tta', tak:'audio/tak', ra:'audio/vnd.rn-realaudio', ram:'audio/vnd.rn-realaudio',
            ac3:'audio/ac3', eac3:'audio/eac3', dts:'audio/vnd.dts', voc:'audio/x-voc',
            snd:'audio/basic', spx:'audio/ogg'
          };
          const contentType = mime || audioMimeByExt[ext] || 'application/octet-stream';
          await createSupabaseStorage(env).upload(key, file, { contentType });
          await recordStudioActivity(env, 'uploaded', 'media', key, 'Uploaded: ' + cleanText(file.name, 120));
          return json({ ok: true, key, url: `/media/${key}`, name: cleanText(file.name, 180), size: file.size });
        }

        // Ticket quick replies — saved answers the team can insert into a reply.
        if (path === '/api/admin/tickets/quick-replies' && request.method === 'GET') {
          return json({ quickReplies: quickReplies(await getSettings(env)) });
        }
        if (path === '/api/admin/tickets/quick-replies' && request.method === 'PUT') {
          if (role === 'analyst') return json({ error: 'صلاحية المحلل للقراءة فقط.' }, 403);
          const body = await request.json();
          const list = (Array.isArray(body.quickReplies) ? body.quickReplies : [])
            .map(item => ({ title: cleanText(item?.title, 60), text: cleanText(item?.text, 2000) }))
            .filter(item => item.text)
            .slice(0, 30);
          const supabase = createSupabase(env);
          await supabase.upsert('settings', [{ key: 'ticket_quick_replies', value: JSON.stringify(list) }], { onConflict: 'key', returning: false });
          await recordStudioActivity(env, 'updated', 'quick replies', 'tickets', 'Updated ticket quick replies (' + list.length + ')');
          return json({ ok: true, quickReplies: list });
        }

        // Tickets (List)
        if (path === '/api/admin/tickets' && request.method === 'GET') {
          try {
            const supabase = createSupabase(env);
            const tickets = await withListeners(supabase, await supabase.select('tickets','select=*&order=created_at.desc'));
            // (The app has no session of the dashboard's: its links to pictures carry their marks.)
            return json({ tickets: handed.has(request) ? tickets.map((t) => ticketShown(t, url.origin)) : tickets });
          } catch (err) {
            return json({ tickets: [], error: cleanText(err.message,240) }, 500);
          }
        }

        // Tickets (Update / Delete)
        // LuKa AI for the whole support inbox: on or off (and whether its key is set).
        if (path === '/api/admin/tickets/ai' && request.method === 'GET') {
          const row = (await createSupabase(env).select('app_private','select=value&key=eq.support_ai&limit=1').catch(() => []))?.[0];
          return json({ on: String(row?.value || 'on') !== 'off', ready: Boolean(env.ANTHROPIC_API_KEY || env.XAI_API_KEY), engine: env.ANTHROPIC_API_KEY ? 'Claude' : env.XAI_API_KEY ? 'Grok' : '' });
        }
        if (path === '/api/admin/tickets/ai' && request.method === 'PUT') {
          const body = await request.json().catch(() => ({}));
          await createSupabase(env).upsert('app_private',[{ key:'support_ai', value: body.on ? 'on' : 'off' }],{ onConflict:'key', returning:false });
          return json({ ok: true, on: Boolean(body.on) });
        }
        // LuKa Studio is typing a reply: the listener sees "typing…" in the app for a few seconds.
        const typingMatch = path.match(/^\/api\/admin\/tickets\/(\d+)\/typing$/);
        if (typingMatch && request.method === 'PUT') {
          await createSupabase(env).update('tickets','id=eq.'+Number(typingMatch[1]),{ admin_typing_at:new Date().toISOString() },{ returning:false }).catch(() => {});
          return json({ ok: true });
        }
        const ticketMatch = path.match(/^\/api\/admin\/tickets\/(\d+)$/);
        if (ticketMatch && request.method === 'PUT') {
          try {
            const body = await request.json();
            const id = Number(ticketMatch[1]);
            const supabase = createSupabase(env);
            const existing = await supabase.select('tickets','select=id,status,user_replies,listener_id&id=eq.'+id+'&limit=1');
            const ticket = existing?.[0];
            if (!ticket) return json({ error:'التذكرة غير موجودة' },404);

            const values = { updated_at:new Date().toISOString() };
            // LuKa AI on or off for this one ticket.
            if (typeof body.ai_mode === 'boolean') { values.ai_mode = body.ai_mode; if (body.ai_mode) values.ai_handoff = false; }
            if (body.status !== undefined) {
              const allowedStatuses = ['open', 'in_progress', 'closed'];
              if (!allowedStatuses.includes(body.status)) return json({ error: 'حالة غير صالحة' }, 400);
              values.status = body.status;
            }

            if (body.admin_reply !== undefined || body.admin_image_url !== undefined) {
              const reply = cleanText(body.admin_reply,50000);
              const image = safeTicketImage(body.admin_image_url);
              if (reply || image) {
                const at=new Date().toISOString();
                await supabase.rpc('app_ticket_say',{p_id:id,p_say:{sender:'admin',message:reply,image_url:image,at}});
                values.admin_reply=reply;
                values.admin_reply_at=at;
                values.admin_typing_at=null;
                // The developer took over: LuKa AI stays quiet on this ticket from now on.
                values.ai_mode=false;
                values.ai_handoff=false;
              }
            }

            const updated = await supabase.update('tickets','id=eq.'+id,values);
            let saved = Array.isArray(updated) ? updated[0] : null;
            if (!saved) {
              const verification = await supabase.select('tickets','select=id,status&id=eq.'+id+'&limit=1');
              saved = verification?.[0] || null;
            }
            if (!saved || (values.status && saved.status !== values.status)) {
              return json({ error:'لم يتم حفظ التغييرات في قاعدة البيانات. أعد المحاولة.' },500);
            }
            // A ticket sent from the app: tell that listener on their phone that LuKa replied.
            if (ticket.listener_id && values.admin_reply_at) {
              const preview = String(values.admin_reply || 'صورة').replace(/\s+/g, ' ').slice(0, 140);
              await supabase.insert('app_alerts', { title: 'رد عليك LuKa Studio', body: 'تذكرة #' + id + ': ' + preview, listener_id: Number(ticket.listener_id), ticket_id: id }, { returning: false }).catch(() => {});
              ctx.waitUntil(tellTicket({ db: supabase, env, ticket: id, account: ticket.listener_id }).catch(() => {}));
              // Their open ticket shows the reply at once.
              await tellLive(env, null, ticket.listener_id, { t: 'ticket', id: Number(id) });
            }
            // Moved to another state with no reply (a reply is told by itself).
            else if (ticket.listener_id && values.status && values.status !== ticket.status) ctx.waitUntil(tellTicket({ db: supabase, env, ticket: id, account: ticket.listener_id, kind: 'ticket_' + values.status }).catch(() => {}));
            await recordStudioActivity(env, 'updated', 'ticket', id, 'Updated support ticket status or reply');
            return json({ ok: true, status:saved.status || values.status || ticket.status });
          } catch (err) {
            console.error('Ticket update failed:', { status:err?.status||null, code:err?.code||null, message:String(err?.message||'unknown').slice(0,180) });
            return json({ error:cleanText(err?.message||'تعذر تحديث التذكرة',240) },500);
          }
        }

        if (ticketMatch && request.method === 'DELETE') {
          const supabase = createSupabase(env);
          const deleted = await supabase.remove('tickets','id=eq.'+Number(ticketMatch[1]));
          if (!deleted?.length) return json({error:'التذكرة غير موجودة'},404);
          await recordStudioActivity(env, 'deleted', 'ticket', Number(ticketMatch[1]), 'Deleted support ticket');
          return json({ ok: true });
        }
      }

      if (path.startsWith('/api/')) return json({ error: 'غير موجود' }, 404);
      if (!env.ASSETS || typeof env.ASSETS.fetch !== 'function') {
        console.error('Missing ASSETS binding for static asset request:', path);
        return textResponse('Static assets binding is not configured. Check wrangler.toml.', 503, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
      }
      // The old preview address moved: the app now runs at app.lukahere.com for everyone.
      if (path === '/app-preview' || path.startsWith('/app-preview/')) {
        return Response.redirect('https://' + APP_HOST + (path.replace(/^\/app-preview\/?/, '/') || '/') + url.search, 301);
      }
      const assetResponse = await env.ASSETS.fetch(request);
      const served = secureResponse(assetResponse);
      // Scripts and styles are checked with the server on every visit, so an update shows up after one refresh.
      if (/^\/(assets\/admin|js|css)\//.test(path) || path.endsWith('.html') || path === '/') served.headers.set('cache-control', 'no-cache');
      return served;
    } catch (error) {
      if (error?.badFile) { ctx?.waitUntil?.((async () => noteBadFile(createSupabase(env), { who: await whoIsAsking(request) }))().catch(() => {})); return json({ error: 'الملف مو مثل ما يقول عن نفسه، فما انرفع.' }, 415); }
      console.error('Worker request failed:', error && error.stack ? error.stack : error);
      return json({ error: 'حدث خطأ في الخادم. حاول مرة أخرى.' }, 500);
    }
  },

  // Run ticket cleanup on the configured Cron Trigger, not on every request.
  async scheduled(controller, env, ctx) {
    // The database is on its way: only its copying goes on.
    if (isMoving(env)) { ctx.waitUntil(Promise.resolve(keepCopying(env))); return; }
    // Files that came or changed, looked at from the inside: a round of its own, since one run may only make so many calls.
    // Every fourth of those rounds instead: files that aren't for everyone go into the closed room, and songs follow whether they're private.
    if (controller.cron === WATCH && new Date(controller.scheduledTime || Date.now()).getUTCMinutes() % 20 === 2) { ctx.waitUntil((async () => { const db = createSupabase(env), store = createSupabaseStorage(env); const faces = await openFaces(db, store); const songs = await closeSongs(db, store); if (faces || songs) await bumpCatalog(env); await closeOld(db, store); })().catch((e) => console.error('closed files: ' + (e?.message || e)))); return; }
    if (controller.cron === WATCH && new Date(controller.scheduledTime || Date.now()).getUTCMinutes() % 20 === 12) { ctx.waitUntil(dropLeft(createSupabase(env), createSupabaseStorage(env)).catch((e) => console.error('files left: ' + (e?.message || e)))); return; }
    if (controller.cron === WATCH) { ctx.waitUntil(watchFiles(createSupabase(env), env).catch((e) => console.error('watch files: ' + (e?.message || e)))); return; }
    // Every 5 minutes: scheduled waves whose time has come go live. Nothing else runs that often.
    if (controller.cron === '*/5 * * * *') {
      ctx.waitUntil(keepCopy(env).catch((e) => console.error('keep: ' + (e?.message || e))));
      // Once an hour, here and not with the hourly work: one run may only make so many calls, and that one uses them up.
      const at = new Date(controller.scheduledTime || Date.now()).getUTCMinutes(); if (at >= 30 && at < 35) ctx.waitUntil(lookAgain(env, createSupabase(env), settleWave).catch((e) => console.error('look again: ' + (e?.message || e))));
      else ctx.waitUntil(closeFiles(createSupabase(env), env).catch((e) => console.error('close files: ' + (e?.message || e))));
      ctx.waitUntil(findWords(createSupabase(env)).catch((e) => console.error('words: ' + (e?.message || e))));
      ctx.waitUntil(hearSong(env, createSupabase(env), createSupabaseStorage(env)).catch((e) => console.error('hear: ' + (e?.message || e))));
      ctx.waitUntil(verifyClock(createSupabase(env), createSupabaseStorage(env)).catch((e) => console.error('verify: ' + (e?.message || e))));
      ctx.waitUntil(readLengths(createSupabase(env), createSupabaseStorage(env)).catch((e) => console.error('lengths: ' + (e?.message || e))));
      ctx.waitUntil(chatClock(createSupabase(env), env, ctx).catch(() => {})); ctx.waitUntil(songsOut(env, createSupabase(env), bumpCatalog).catch(() => {})); ctx.waitUntil(publishScheduled(createSupabase(env), env).catch(() => {})); ctx.waitUntil(settleWaiting(createSupabase(env), env).catch(() => {})); ctx.waitUntil(soundsWaiting(createSupabase(env)).then((yes) => yes && kickWorkflow(env, 'content-id.yml', { more: '0' })).catch(() => {})); ctx.waitUntil(fillVectors(env, createSupabase(env)).catch((e) => console.error('vectors: ' + (e?.message || e)))); return; }
    if (controller.cron !== '0 3 * * *') ctx.waitUntil(watchSignIns(createSupabase(env)).catch(() => {}));
    // Every hour: song files left half way are given up, and one still waiting is started again.
    if (controller.cron !== '0 3 * * *') ctx.waitUntil(tidySongFiles(env, createSupabase(env), kickWorkflow, createSupabaseStorage).catch(() => {}));
    // Every hour: two more songs get their print for Content ID (few at a time: storage traffic is limited).
    if (controller.cron !== '0 3 * * *') ctx.waitUntil(kickWorkflow(env, 'content-id.yml', { more: '3' }).catch(() => {}));
    // Every hour, first of all: start reading the artists' channels and pulling their audio on GitHub.
    // (Two quick calls, so they always go out, even when the heavier work below runs out of time.)
    if (controller.cron !== '0 3 * * *') ctx.waitUntil(Promise.all([startAudioPuller(env), kickWorkflow(env, 'channels.yml')]).catch(() => {}));
    // Every hour: the waves' numbers are counted again from what's behind them (all of them once a day).
    ctx.waitUntil(createSupabase(env).rpc('app_counts_check', { p_days: controller.cron === '0 3 * * *' ? null : 60 }).catch(() => {}));
    // At eight in the evening (Riyadh): streaks that end tonight.
    if (controller.cron !== '0 3 * * *' && new Date().getUTCHours() === 17) { ctx.waitUntil(remindStreaks(createSupabase(env)).catch(() => {})); ctx.waitUntil(clearOldNotes(createSupabase(env))); }
    // Every hour: round numbers reached (followers, a wave's views).
    if (controller.cron !== '0 3 * * *') ctx.waitUntil(watchMilestones(createSupabase(env)).catch(() => {}));
    // Every hour: tell the owner when new kinds of errors showed up (crashes, server failures).
    if (controller.cron !== '0 3 * * *') ctx.waitUntil(watchErrors(env).catch(() => {}));
    // Every hour: For You's candidates ranked again (rising waves come up within the hour).
    if (controller.cron !== '0 3 * * *') ctx.waitUntil(rankWaves(createSupabase(env)).catch(() => {}));
    // Every hour: who likes what, and which waves go together. Once a day: songs played by the same people.
    ctx.waitUntil(createSupabase(env).rpc(controller.cron === '0 3 * * *' ? 'app_refresh_track_near' : 'app_refresh_waves_taste', {}).catch(() => {}));
    // Every hour: stories past their day (and a day more) leave storage.
    if (controller.cron !== '0 3 * * *') ctx.waitUntil(Promise.all([cleanStories(createSupabase(env), createSupabaseStorage(env)).catch(() => {}), cleanWaves(createSupabase(env), createSupabaseStorage(env)).catch(() => {})]));
    // Every hour: new videos from the app's artists. Once a day: old tickets.
    if (controller.cron === '0 3 * * *') ctx.waitUntil(cleanupTickets(env));
    // New songs found here are pulled by the next puller (it carries on while songs are waiting).
    else ctx.waitUntil(syncAllArtists(env).catch(() => {}).finally(() => Promise.all([startAudioPuller(env), spotifyRound(env).catch(() => {}), extrasRound(env, createSupabase(env)).catch(() => {})])));
  }
};
usePanel((request, env, url, ctx) => worker.panel(request, env, url, ctx));
export default worker;
