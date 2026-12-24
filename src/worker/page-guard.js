// What a visitor's browser is told about every page: which scripts may run, who may show the page in a
// frame, what it may ask the phone for. And files people uploaded: data only, never a page of ours.
const YOUTUBE = 'https://www.youtube.com https://www.youtube-nocookie.com';
const COMMON = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=63072000',
  'cross-origin-opener-policy': 'same-origin-allow-popups',
};
const digests = new Map();
async function digestOf(text) {
  if (!digests.has(text)) {
    if (digests.size > 200) digests.clear();
    digests.set(text, "'sha256-" + btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))) + "'");
  }
  return digests.get(text);
}
/** The scripts written inside our own page (not the ones it loads, nor its data for search engines). */
async function ownScripts(html) {
  const inside = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter((m) => m[2] && !/\bsrc\s*=|application\/(ld\+)?json/i.test(m[1]));
  return [...new Set(await Promise.all(inside.map((m) => digestOf(m[2]))))];
}

/** A page on its way out, with its rules. Anything else goes as it is. */
export async function guardPage(response, { app = false } = {}) {
  if (!response || response.webSocket || response.status === 101 || !/^text\/html/i.test(response.headers.get('content-type') || '')) return response;
  const html = response.body ? await response.text() : null;
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(COMMON)) headers.set(name, value);
  // LuKa Studio shows the app inside it. Other sites can't.
  if (app) headers.delete('x-frame-options'); else headers.set('x-frame-options', 'SAMEORIGIN');
  headers.set('permissions-policy', app ? 'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=()' : 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (html !== null) headers.set('content-security-policy', [
    "default-src 'self'",
    `script-src 'self' ${[...await ownScripts(html), "'wasm-unsafe-eval'"].join(' ')} https://www.youtube.com https://static.cloudflareinsights.com`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' https: data: blob:",
    "media-src 'self' https: data: blob:",
    "connect-src 'self' https: wss: data: blob:",
    "worker-src 'self' blob:",
    `frame-src 'self' ${app ? YOUTUBE : 'https:'}`,
    "object-src 'none'", "base-uri 'self'", "form-action 'self'",
    `frame-ancestors 'self'${app ? ' https://lukahere.com https://www.lukahere.com' : ''}`,
  ].join('; '));
  return new Response(html, { status: response.status, statusText: response.statusText, headers });
}

// Shown in place; anything else that was uploaded is only ever a download, whatever it calls itself.
const SHOWN = /^(image\/(png|jpe?g|gif|webp|avif|hei[cf])|audio\/[\w.+-]+|video\/[\w.+-]+)$/;
/** The headers an uploaded file goes out with, wherever it came from (storage or the edge). */
export function fileHeaders(input) {
  const headers = new Headers(input);
  const kind = (headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!SHOWN.test(kind)) { headers.set('content-type', 'application/octet-stream'); headers.set('content-disposition', 'attachment'); }
  headers.set('content-security-policy', "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox");
  headers.set('x-content-type-options', 'nosniff');
  return headers;
}
