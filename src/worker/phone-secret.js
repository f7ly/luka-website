// A number that's only being tried is never kept as it is: the limits count a keyed hash of it, and what the rest of coming
// in needs is locked with the server's own key.
const enc = new TextEncoder(); const dec = new TextDecoder();
const keyed = async (env, use) => crypto.subtle.digest('SHA-256', enc.encode('luka-phone-' + use + ':' + String(env.WHATSAPP_APP_SECRET || '').trim()));
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const bytes = (h) => Uint8Array.from(String(h).match(/../g) || [], (x) => parseInt(x, 16));

export async function markOf(env, phone) {
  const key = await crypto.subtle.importKey('raw', await keyed(env, 'mark'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(phone)));
}
const lock = async (env) => crypto.subtle.importKey('raw', await keyed(env, 'lock'), 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function seal(env, phone) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return hex(iv) + '.' + hex(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lock(env), enc.encode(phone)));
}
/** The number again, or '' when it isn't one of ours. */
export async function unseal(env, kept) {
  try { const [iv, box] = String(kept).split('.'); return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv) }, await lock(env), bytes(box))); } catch { return ''; }
}
