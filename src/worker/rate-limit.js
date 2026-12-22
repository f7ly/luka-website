// Abuse protection: best-effort counters kept in the Cloudflare edge cache. Only a hash of the
// visitor's IP is used as the key and nothing is written to the database.
const sha = async (v) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function rateLimitKey(request, bucket) {
  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (!ip || typeof caches === 'undefined' || !caches.default) return null;
  const origin = new URL(request.url).origin;
  return new Request(origin + '/__rate-limit/' + bucket + '/' + await sha(bucket + ':' + ip));
}
export async function readRateLimit(request, bucket) {
  try {
    const key = await rateLimitKey(request, bucket);
    if (!key) return { count: 0, resetAt: 0 };
    const hit = await caches.default.match(key);
    if (!hit) return { count: 0, resetAt: 0 };
    const data = await hit.json();
    const now = Math.floor(Date.now() / 1000);
    return Number(data.resetAt) > now ? { count: Number(data.count) || 0, resetAt: Number(data.resetAt) } : { count: 0, resetAt: 0 };
  } catch { return { count: 0, resetAt: 0 }; }
}
export async function recordRateLimit(request, bucket, windowSeconds) {
  try {
    const key = await rateLimitKey(request, bucket);
    if (!key) return;
    const now = Math.floor(Date.now() / 1000);
    const current = await readRateLimit(request, bucket);
    const resetAt = current.resetAt > now ? current.resetAt : now + windowSeconds;
    await caches.default.put(key, new Response(JSON.stringify({ count: current.count + 1, resetAt }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'max-age=' + Math.max(1, resetAt - now) }
    }));
  } catch {}
}
// Returns true when the request should be rejected; otherwise counts it.
export async function consumeRateLimit(request, bucket, limit, windowSeconds) {
  const current = await readRateLimit(request, bucket);
  if (current.count >= limit) return true;
  await recordRateLimit(request, bucket, windowSeconds);
  return false;
}
