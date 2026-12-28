// A profile keeps only the pictures it shows: the one before leaves the storage as soon as a new one is up.
import { createSupabaseStorage } from './supabase-db.js';

const OURS = /^(?:faces\/|listeners\/\d+-|artists\/\d+-(?:avatar|cover)-|waves\/\d+\/)[A-Za-z0-9-]+\.[a-z0-9]+$/;
/** Deletes these files unless something still shows them. Unsure (the question failed): they stay, and it says -1. */
export async function dropPictures(db, env, links, storage = createSupabaseStorage) {
  const files = [...new Set(links.map((v) => String(v || '').replace(/^\/media\//, '')).filter((p) => OURS.test(p)))];
  if (!files.length) return 0;
  const used = await db.rpc('app_files_used', { p_paths: files }).catch(() => null);
  if (!Array.isArray(used)) return -1;
  const kept = new Set(used.map((r) => (typeof r === 'string' ? r : r?.app_files_used)));
  const go = files.filter((p) => !kept.has(p));
  if (go.length) await storage(env).removeMany(go);
  return go.length;
}

const GIF_LIMIT = 5 * 1024 * 1024;
/** A GIF sent straight to the storage: really one, and no bigger than allowed. Gives what's wrong, or ''. */
export async function gifStop(env, path, storage = createSupabaseStorage) {
  if (!/\.gif$/.test(String(path || ''))) return '';
  const r = await storage(env).download(path, 'bytes=0-5').catch(() => null);
  if (!r?.ok) return 'Send a photo.';
  const size = Number(String(r.headers.get('content-range') || '').split('/')[1]) || Number(r.headers.get('content-length')) || 0;
  const head = await r.body?.getReader().read().catch(() => null);
  if (new TextDecoder().decode((head?.value || new Uint8Array()).slice(0, 4)) !== 'GIF8') return 'Send a photo.';
  return size > GIF_LIMIT ? 'The photo is too big.' : '';
}
