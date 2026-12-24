import { ownersOf } from './labels.js';
import { systemNote } from './system-notes.js';
// Audio files that don't come from YouTube: your own files from the phone, or a link to them
// (Google Drive, Dropbox, OneDrive, or the file's own address). Also remembers when the YouTube
// sign-in has run out, so songs aren't marked as failed for it.
const MOST = 48 * 1024 * 1024;
const EXT = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'aac', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/aiff': 'aiff', 'audio/x-aiff': 'aiff' };
const TYPE = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', aiff: 'audio/aiff', aif: 'audio/aiff' };

/** The address a shared link's file really downloads from. Null for something that isn't a public https link. */
export function fileAddress(link) {
  let u; try { u = new URL(String(link || '').trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return null;
  const host = u.hostname.toLowerCase();
  // Only names on the internet: no bare numbers, no inside addresses.
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || /(^|\.)(localhost|local|internal|lan|home)$/.test(host)) return null;
  if (host === 'drive.google.com' || host === 'docs.google.com') {
    const id = (u.pathname.match(/\/d\/([\w-]{10,})/) || [])[1] || u.searchParams.get('id');
    return id && /^[\w-]{10,}$/.test(id) ? 'https://drive.usercontent.google.com/download?id=' + id + '&export=download&confirm=t' : null;
  }
  if (host === 'dropbox.com' || host.endsWith('.dropbox.com')) { u.searchParams.delete('raw'); u.searchParams.set('dl', '1'); return u.toString(); }
  if (host === '1drv.ms' || host === 'onedrive.live.com') return 'https://api.onedrive.com/v1.0/shares/u!' + btoa(u.toString()).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_') + '/root/content';
  // Pages of music services aren't files.
  if (/(^|\.)(youtube\.com|youtu\.be|spotify\.com|apple\.com|soundcloud\.com|anghami\.com|deezer\.com|tidal\.com)$/.test(host)) return null;
  return u.toString();
}
const nameOf = (response, address) => {
  const d = response.headers.get('content-disposition') || '';
  const star = d.match(/filename\*=(?:UTF-8'')?([^;]+)/i); const plain = d.match(/filename="?([^";]+)"?/i);
  let name = '';
  try { name = star ? decodeURIComponent(star[1].replace(/"/g, '')) : plain ? plain[1] : decodeURIComponent(new URL(address).pathname.split('/').pop() || ''); } catch { name = plain?.[1] || ''; }
  return name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 180);
};
/** Looks at the first bytes: a page that says "sign in" must never be kept as a song. */
export function soundKind(b) {
  const s = (from, n) => String.fromCharCode(...b.slice(from, from + n));
  if (s(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return 'mp3';
  if (s(4, 4) === 'ftyp') return 'm4a';
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WAVE') return 'wav';
  if (s(0, 4) === 'fLaC') return 'flac';
  if (s(0, 4) === 'FORM' && /^AIF/.test(s(8, 4))) return 'aiff';
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return 'aac';
  return '';
}
export async function fetchSound(link) {
  const address = fileAddress(link);
  if (!address) return { error: 'This link doesn’t lead to a file. Use Google Drive, Dropbox, OneDrive or the file’s own link.' };
  const response = await fetch(address, { redirect: 'follow', headers: { accept: 'audio/*,*/*;q=0.5' }, signal: AbortSignal.timeout(60000) }).catch(() => null);
  if (!response || !response.ok) return { error: 'The file couldn’t be opened. Make sure anyone with the link can see it.' };
  // Wherever the link led in the end is held to the same rules.
  if (response.url && !fileAddress(response.url)) return { error: 'This link doesn’t lead to a file. Use Google Drive, Dropbox, OneDrive or the file’s own link.' };
  if (Number(response.headers.get('content-length')) > MOST) return { error: 'The file is too big (48 MB at most).' };
  const reader = response.body?.getReader(); const parts = []; let size = 0;
  if (!reader) return { error: 'The file couldn’t be opened. Make sure anyone with the link can see it.' };
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    if (!size && value.length >= 12 && !soundKind(value)) { reader.cancel().catch(() => {}); return { error: 'This isn’t a sound file, or the link isn’t open to everyone.' }; }
    size += value.length; parts.push(value);
    if (size > MOST) { reader.cancel().catch(() => {}); return { error: 'The file is too big (48 MB at most).' }; }
  }
  const bytes = new Uint8Array(size); let at = 0; for (const p of parts) { bytes.set(p, at); at += p.length; }
  const kind = size > 10000 ? soundKind(bytes) : '';
  if (!kind) return { error: 'This isn’t a sound file, or the link isn’t open to everyone.' };
  return { bytes, ext: kind, type: TYPE[kind] || EXT[kind], name: nameOf(response, address) };
}

// ---------- The YouTube sign-in ----------
export const needsSignIn = (reason) => /not a bot|use --cookies|cookies are no longer valid/i.test(String(reason || ''));
const KEY = 'youtube_state';
export async function signInState(db) {
  const row = ((await db.select('app_private', 'select=value&key=eq.' + KEY + '&limit=1').catch(() => [])) || [])[0];
  try { const v = JSON.parse(row?.value || '{}'); return { misses: Number(v.misses) || 0, expiredAt: v.expiredAt || null }; } catch { return { misses: 0, expiredAt: null }; }
}
const keep = (db, value) => db.upsert('app_private', [{ key: KEY, value: JSON.stringify(value), updated_at: new Date().toISOString() }], { onConflict: 'key', returning: false });
export const signInWorks = async (db) => { const s = await signInState(db); if (s.misses || s.expiredAt) await keep(db, { misses: 0, expiredAt: null }).catch(() => {}); };
/** YouTube asked to sign in. After three in a row the sign-in has run out: pulling stops and the owner hears once. */
export async function signInRefused(db) {
  const s = await signInState(db);
  if (s.expiredAt) return true;
  const misses = s.misses + 1;
  if (misses < 3) { await keep(db, { misses, expiredAt: null }); return false; }
  await keep(db, { misses, expiredAt: new Date().toISOString() });
  for (const owner of await ownersOf(db)) await systemNote(db, owner, 'text', { title: 'LuKa Studio', body: 'تسجيل دخول يوتيوب انتهى، والسحب وقف. حط cookies جديدة من لوحة التحكم: التطبيق › ملفات الصوت.' });
  return true;
}

/** Dashboard: the songs without a file, a file from a link, and putting a file on its song. */
export async function handleAudioImport({ path, method, request, db, json, body, manager, storage }) {
  if (path === '/api/admin/app/audio/missing' && method === 'GET') {
    const [rows, artists] = await Promise.all([
      db.select('app_tracks', 'select=id,title,artist_id,artwork_url&published=eq.1&kind=neq.video&or=(media_url.is.null,media_url.eq.)&order=artist_id.asc,id.desc&limit=1000'),
      db.select('app_artists', 'select=id,name'),
    ]);
    const name = new Map((artists || []).map((a) => [Number(a.id), a.name]));
    return json({ tracks: (rows || []).map((r) => ({ id: Number(r.id), title: r.title, artist: name.get(Number(r.artist_id)) || '', artistId: Number(r.artist_id) })) });
  }
  if (path === '/api/admin/app/audio/from-link' && method === 'POST') {
    if (!manager) return json({ error: 'Only the owner or an admin can do this.' }, 403);
    const got = await fetchSound((await body(request)).url);
    if (got.error) return json({ error: got.error }, 400);
    const key = 'uploads/' + crypto.randomUUID() + '.' + got.ext;
    await storage().upload(key, got.bytes, { contentType: got.type });
    return json({ ok: true, url: '/media/' + key, name: got.name, size: got.bytes.length });
  }
  if (path === '/api/admin/app/audio/attach' && method === 'POST') {
    if (!manager) return json({ error: 'Only the owner or an admin can do this.' }, 403);
    const data = await body(request); const id = Number(data.id); const file = String(data.url || '');
    if (!id || !/^\/media\/uploads\/[\w-]+\.[a-z0-9]{2,5}$/.test(file)) return json({ error: 'Pick the song and its file.' }, 400);
    const row = ((await db.select('app_tracks', 'select=id,media_url&id=eq.' + id + '&limit=1')) || [])[0];
    if (!row) return json({ error: 'This song is gone.' }, 404);
    // A song that already plays is never replaced from here.
    if (row.media_url) return json({ error: 'This song already has its file.' }, 409);
    await db.update('app_tracks', 'id=eq.' + id, { media_url: file, audio_tries: 0, audio_error: '' }, { returning: false });
    return json({ ok: true });
  }
  return null;
}
