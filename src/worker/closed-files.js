// Files that aren't for everyone: pictures of messages, waves, stories, comments, tickets, and songs kept private.
// They live in a storage room nobody can open from outside. What the server shows someone who may see it is a link
// that carries a mark only the server can make, for that one file, and it ends within a day.
const OPEN = 'luka-media';
export const CLOSED = 'luka-private';
const INSIDE = /^(?:dm|waves|tickets|closed|verify)\//;
/** Pictures of IDs: no link opens these, whoever has it (see verify-admin.js). */
export const isIdPhoto = (path) => /^verify\//i.test(String(path || ''));
export const isClosed = (path) => INSIDE.test(String(path || ''));
export const roomOf = (path) => (isClosed(path) ? CLOSED : OPEN);

const HALF_DAY = 432e5;
let secret = ''; const made = new Map();
/** Told at the start of every call (it's the same for all of them). */
export function useFileKey(env) { const s = String(env?.SESSION_SECRET || ''); if (s && s !== secret) { secret = s; made.clear(); } }

/** The mark for a file until `end` (counted in half days). */
const markOf = (path, end) => hmac(secret + ':file-links:v1', path + '\n' + end).slice(0, 32);
/** /media/… for a file, with its mark when it isn't for everyone. */
export function fileLink(path, now = Date.now()) {
  if (isIdPhoto(path)) return '';
  const plain = '/media/' + String(path).split('/').map(encodeURIComponent).join('/');
  if (!isClosed(path) || !secret) return plain;
  // The same link for half a day, so phones and the edge keep what they have; good for 12 to 24 hours.
  const end = Math.floor(now / HALF_DAY) + 2; const key = end + ' ' + path;
  let k = made.get(key);
  if (!k) { if (made.size > 5000) made.clear(); k = end.toString(36) + '.' + markOf(path, end); made.set(key, k); }
  return plain + '?k=' + k;
}
/** Whether this link still opens the file (files for everyone need no mark). */
export function mayOpen(path, k, now = Date.now()) {
  if (isIdPhoto(path)) return false;
  if (!isClosed(path)) return true;
  const [e, mark] = String(k || '').split('.'); const end = parseInt(e, 36);
  if (!secret || !mark || !Number.isFinite(end) || end * HALF_DAY <= now || end > Math.floor(now / HALF_DAY) + 2) return false;
  const right = markOf(path, end); if (mark.length !== right.length) return false;
  let off = 0; for (let i = 0; i < right.length; i++) off |= right.charCodeAt(i) ^ mark.charCodeAt(i);
  return off === 0;
}
/** A saved "/media/…" as a whole link when it needs a mark; anything else as it is. */
export const shownLink = (v, origin) => { const p = String(v || '').startsWith('/media/') ? v.slice(7) : ''; return isClosed(p) ? origin + fileLink(p) : v; };
/** What came back from a page as a whole link, as it's saved. */
export const savedLink = (v) => { const m = String(v || '').match(/^(?:https:\/\/[a-z.]*lukahere\.com)?(\/media\/(?:dm|waves|tickets|closed)\/[^?#]+)(?:\?k=[\w.-]*)?$/); return m ? m[1] : v; };

/** A picture sent up as a post's becomes a profile's, which everyone sees: a copy of it in the open room. */
export async function openCopy(storage, path) {
  const to = 'faces/' + crypto.randomUUID() + (String(path).match(/\.[a-z0-9]{2,4}$/)?.[0] || '.jpg');
  await storage.copy(path, to);
  return to;
}

// ---- Every 5 minutes ----
/** Files of before (or sent to an old link) go into the closed room. Nothing is deleted: the same file, moved. */
export async function closeOld(db, storage, most = 20) {
  const rows = (await db.rpc('app_files_to_close', { p_limit: most })) || []; let moved = 0;
  for (const r of rows) { const p = typeof r === 'string' ? r : r?.app_files_to_close; if (isClosed(p)) try { await storage.move(p, p, OPEN); moved += 1; } catch (e) { console.error('close old: ' + (e?.message || e)); } }
  return moved;
}
/** A profile's picture from before, still among the waves: it gets its open copy. */
export async function openFaces(db, storage) {
  const q = (k) => 'select=id,' + k + '&' + k + '=like.' + encodeURIComponent('/media/waves/*') + '&limit=5'; let done = 0;
  for (const [table, k] of [['app_listeners', 'avatar_url'], ['app_artists', 'avatar_url'], ['app_artists', 'cover_url'], ['app_artists', 'wave_avatar'], ['app_tracks', 'artwork_url']]) {
    for (const r of (await db.select(table, q(k)).catch(() => [])) || []) {
      try { const to = await openCopy(storage, r[k].slice(7)); await db.update(table, 'id=eq.' + Number(r.id) + '&' + k + '=eq.' + encodeURIComponent(r[k]), { [k]: '/media/' + to }, { returning: false }); done += 1; } catch (e) { console.error('open faces: ' + (e?.message || e)); }
    }
  }
  return done;
}
const newKey = (p, inside) => (inside ? 'closed/audio/' : 'audio/') + p.split('/').pop().replace(/\.[a-z0-9]+$/, '').replace(/-[a-z0-9]{12}$/, '') + '-' + crypto.randomUUID().replace(/-/g, '').slice(0, 12) + (p.match(/\.[a-z0-9]+$/)?.[0] || '.m4a');
/** A song kept private (or taken down) has its sound in the closed room under a new name; out again, it comes back. */
export async function closeSongs(db, storage, most = 5) {
  const like = (v) => 'media_url=like.' + encodeURIComponent(v);
  const [shut, open] = await Promise.all([
    db.select('app_tracks', 'select=id,media_url&' + like('/media/audio/*') + '&or=(private.eq.1,published.eq.0)&order=id.asc&limit=' + most),
    db.select('app_tracks', 'select=id,media_url&' + like('/media/closed/*') + '&private=eq.0&published=eq.1&order=id.asc&limit=' + most),
  ]);
  let moved = 0;
  for (const [rows, inside] of [[shut || [], true], [open || [], false]]) for (const t of rows) {
    const from = t.media_url.slice(7); const at = 'media_url=eq.' + encodeURIComponent(t.media_url);
    // The same file under two songs: it stays where it is.
    if (((await db.select('app_tracks', 'select=id&' + at + '&limit=2')) || []).length !== 1) continue;
    const to = newKey(from, inside);
    try {
      await storage.move(from, to);
      const done = await db.update('app_tracks', 'id=eq.' + Number(t.id) + '&' + at, { media_url: '/media/' + to }).catch(() => null);
      if (done?.length) moved += 1; else await storage.move(to, from);
    } catch (e) { console.error('close songs: ' + (e?.message || e)); }
  }
  return moved;
}

// ---- HMAC-SHA-256 in plain steps: links are made in the middle of building an answer, where nothing can wait ----
const K = []; const H0 = [];
(() => { const root = (x, p) => { const v = x ** p; return ((v - Math.floor(v)) * 2 ** 32) | 0; }; for (let n = 2; K.length < 64; n++) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (prime) { if (H0.length < 8) H0.push(root(n, 1 / 2)); K.push(root(n, 1 / 3)); } } })();
function sha256(bytes) {
  const n = bytes.length; const all = new Uint8Array(((n + 72) >> 6) << 6); all.set(bytes); all[n] = 0x80;
  const v = new DataView(all.buffer); v.setUint32(all.length - 8, Math.floor(n / 2 ** 29)); v.setUint32(all.length - 4, (n << 3) >>> 0);
  const h = H0.slice(); const w = new Int32Array(64); const r = (x, s) => (x >>> s) | (x << (32 - s));
  for (let o = 0; o < all.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getInt32(o + i * 4);
    for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = (w[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + w[i - 7] + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) | 0; }
    let [a, b, c, d, e, f, g, z] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (z + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0; const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      z = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, z].forEach((x, i) => { h[i] = (h[i] + x) | 0; });
  }
  const out = new Uint8Array(32); const ov = new DataView(out.buffer); h.forEach((x, i) => ov.setInt32(i * 4, x)); return out;
}
/** Hex of HMAC-SHA-256 (checked against the platform's own in the tests). */
export function hmac(key, words) {
  const enc = new TextEncoder(); let k = enc.encode(key); if (k.length > 64) k = sha256(k);
  const pad = (x) => { const p = new Uint8Array(64).fill(x); k.forEach((b, i) => { p[i] ^= b; }); return p; };
  const join = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  return [...sha256(join(pad(0x5c), sha256(join(pad(0x36), enc.encode(words)))))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const words = (rows, name) => (rows || []).map((r) => (typeof r === 'string' ? r : r?.[name])).filter(Boolean);
/** The same, when the files are kept beside another database: this one says what nothing uses, that one what is there. */
async function leftInside(db, most) {
  const due = words(await db.rpc('app_files_due', { p_limit: most }), 'app_files_due'); if (!due.length) return [];
  const inside = words(await db.rpc('app_files_inside', { p_paths: due }), 'app_files_inside');
  await db.rpc('app_files_gone', { p_paths: due, p_inside: inside }); return inside;
}
/** An account that's gone: every file under its own name is left behind (where the files are elsewhere, deleting it can't see them). */
export async function leaveFiles(db, id) {
  if (!db.filesElsewhere) return;
  const all = words(await db.rpc('app_files_of', { p_id: Number(id) }), 'app_files_of');
  for (let i = 0; i < all.length; i += 500) await db.upsert('app_files_left', all.slice(i, i + 500).map((path) => ({ path })), { onConflict: 'path', ignoreDuplicates: true, returning: false });
}

/** Files nothing uses any more (a deleted song, message, wave or account): the database says which, a while after. */
export async function dropLeft(db, storage, most = 60) {
  const rows = db.filesElsewhere ? await leftInside(db, most) : (await db.rpc('app_files_to_drop', { p_limit: most })) || [];
  const go = rows.map((r) => (typeof r === 'string' ? r : r?.app_files_to_drop)).filter(Boolean).slice(0, 200);
  if (go.length) await storage.removeMany(go);
  return go.length;
}
