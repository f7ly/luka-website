// How many accounts one phone keeps. (The phone proves itself with its own random secret; only its hash is kept.)
export const PHONE_ACCOUNTS = 5;
export const PHONE_FULL = 'This phone has 5 accounts. Remove one to add another.';

/** Whether this phone already keeps as many accounts as it can, not counting `id` (one of its own can always come back in). */
export async function phoneFull(db, request, hash, id = 0) {
  const secret = String(request?.headers.get('x-luka-device') || '');
  if (!/^[\w-]{32,100}$/.test(secret)) return false;
  const rows = (await db.select('app_devices', 'select=listener_id&device_hash=eq.' + encodeURIComponent(await hash('device:' + secret)) + '&limit=20').catch(() => [])) || [];
  const here = new Set(rows.map((r) => Number(r.listener_id)));
  return !here.has(Number(id)) && here.size >= PHONE_ACCOUNTS;
}
