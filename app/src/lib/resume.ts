// A file going up in pieces of 6 MB to its signed address, carried on from the last piece that arrived when the network
// drops or the app closes (the storage's own resumable uploads, "tus"). What's up already is never sent again.
import AsyncStorage from './storage';

export const CHUNK = 6 * 1024 * 1024;
type Kept = { at: number; /** Where this file's upload lives on the storage. */ to?: string; done?: boolean };
const KEY = 'luka.resume'; const DAY = 23 * 36e5;
let kept: Record<string, Kept> | null = null;
const read = async () => {
  if (!kept) { let k: Record<string, Kept> = {}; try { k = JSON.parse((await AsyncStorage.getItem(KEY)) || '{}') || {}; } catch { /* none */ } kept ||= Object.fromEntries(Object.entries(k).filter(([, v]) => Date.now() - v.at < DAY)); }
  return kept;
};
const note = async (path: string, v: Kept | null) => { const k = await read(); if (v) k[path] = v; else delete k[path]; AsyncStorage.setItem(KEY, JSON.stringify(k)).catch(() => {}); };

const parts = (url: string) => /^(https?:\/\/[^/]+\/storage\/v1)\/object\/upload\/sign\/([^/]+)\/([^?]+)\?(?:.*&)?token=([^&]+)/.exec(url);
// (With its address: the same place can be given again for another file.)
const keyOf = (m: RegExpExecArray) => m[3] + '#' + m[4].slice(-24);
/** This file is up already (its answer may have been lost, or the ones after it weren't). */
export const isUp = async (url: string) => { const m = parts(url); return Boolean(m && (await read())[keyOf(m)]?.done); };
export const noteUp = async (url: string) => { const m = parts(url); if (m) await note(keyOf(m), { at: Date.now(), done: true }); };

const b64 = (s: string) => btoa(s);
const problem = (status: number) => Object.assign(new Error('upload ' + status), { status: [400, 401, 403, 413].includes(status) ? status : 0 });
type Ask = (method: string, url: string, headers: Record<string, string>) => Promise<{ status: number; header: (n: string) => string | null }>;
type Send = (at: number, length: number, url: string, headers: Record<string, string>, onPart: (p: number) => void) => Promise<number>;
let without = false;
// Never got one piece through this way, time after time: the plain way is tried in between.
const misses = new Map<string, number>();
/** False: this storage doesn't take files this way (they go in one piece). */
export async function sendResumed(url: string, type: string, size: number, ask: Ask, send: Send, onPart: (part: number) => void): Promise<boolean> {
  const m = parts(url); if (!m || without || size <= CHUNK) return false;
  const [, base, bucket, path, token] = m; const key = keyOf(m);
  const always = { 'tus-resumable': '1.0.0', 'x-signature': decodeURIComponent(token) };
  if ((misses.get(key) || 0) >= 3) { misses.delete(key); return false; }
  misses.set(key, (misses.get(key) || 0) + 1);
  let to = (await read())[key]?.to; let at = 0;
  if (to) {
    const r = await ask('HEAD', to, always);
    if (r.status >= 200 && r.status < 300) at = Number(r.header('upload-offset')) || 0; else if (r.status >= 500 || r.status === 423) throw problem(r.status); else to = undefined;
  }
  if (!to) {
    const meta = { bucketName: bucket, objectName: decodeURIComponent(path), contentType: type, cacheControl: '31536000' };
    const r = await ask('POST', base + '/upload/resumable/sign', { ...always, 'x-upsert': 'true', 'upload-length': String(size), 'upload-metadata': Object.entries(meta).map(([k, v]) => k + ' ' + b64(v)).join(',') });
    const there = r.header('location');
    if (r.status >= 500) throw problem(r.status);
    if (r.status !== 201 || !there) { without = true; return false; }
    to = there.startsWith('/') ? base.replace(/^(https?:\/\/[^/]+).*/, '$1') + there : there;
    if (base.startsWith('https:')) to = to.replace(/^http:/, 'https:');
    await note(key, { at: Date.now(), to });
  }
  if (at) misses.set(key, -1e9);
  onPart(at / size);
  while (at < size) {
    const length = Math.min(CHUNK, size - at); const from = at;
    const status = await send(from, length, to, { ...always, 'content-type': 'application/offset+octet-stream', 'upload-offset': String(from) }, (p) => onPart((from + length * p) / size));
    // Its place there is gone: begun again the next time.
    if (status === 404 || status === 410) { await note(key, null); throw problem(0); }
    if (status < 200 || status >= 300) throw problem(status);
    at += length; misses.set(key, -1e9);
  }
  return true;
}
