// What's behind a link in a chat: its title, a line about it, its picture and its site. Read once a day at most, only from
// open web addresses, and only the top of the page.
const PRIVATE = /^(localhost|.*\.(local|internal|localhost|home|lan))$|^[\d.]+$|^\[|:/i;
const plain = (v) => String(v || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#x27;/gi, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch { return ''; } }).replace(/\s+/g, ' ').trim();
export function openAddress(v) {
  try { const u = new URL(v); return ['http:', 'https:'].includes(u.protocol) && !u.port && !u.username && u.hostname.includes('.') && !PRIVATE.test(u.hostname) ? u : null; } catch { return null; }
}
export function readCard(html, at) {
  const tags = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attr = (n) => (m[0].match(new RegExp('\\b' + n + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i')) || []).slice(2).find((x) => x !== undefined) || '';
    const k = (attr('property') || attr('name')).toLowerCase(); if (k && !tags[k]) tags[k] = attr('content');
  }
  let image = ''; try { const i = openAddress(new URL(plain(tags['og:image'] || tags['twitter:image'] || ''), at).href); if ((tags['og:image'] || tags['twitter:image']) && i?.protocol === 'https:') image = i.href; } catch { /* none */ }
  return { title: plain(tags['og:title'] || tags['twitter:title'] || (html.match(/<title[^>]*>([^<]*)/i) || [])[1]).slice(0, 140), text: plain(tags['og:description'] || tags.description).slice(0, 200), image: image.slice(0, 1000), site: plain(tags['og:site_name']).slice(0, 60) || at.hostname.replace(/^www\./, '') };
}
export async function linkCard({ url, me, reply, fail, ctx, allowed }) {
  if (!me) return fail('Sign in first.', 401);
  let at = openAddress(url.searchParams.get('u') || ''); if (!at) return fail('Not a link.');
  const store = globalThis.caches?.default; const key = 'https://link.luka/' + encodeURIComponent(at.href).slice(0, 1500);
  const had = store ? await store.match(key).then((r) => (r ? r.json() : null)).catch(() => null) : null; if (had) return reply({ card: had.title ? had : null });
  if (!(await allowed('link', 200, 1440))) return reply({ card: null });
  let card = { title: '' };
  try {
    let res = null;
    // Each step of a redirect is checked too.
    for (let i = 0; i < 4 && at; i += 1) {
      res = await fetch(at.href, { redirect: 'manual', signal: AbortSignal.timeout(5000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; LuKaWaves link preview)', accept: 'text/html' } });
      if (res.status < 300 || res.status > 399) break;
      at = openAddress(new URL(res.headers.get('location') || '', at).href);
    }
    if (at && res?.ok && /text\/html/i.test(res.headers.get('content-type') || '')) {
      const read = res.body.getReader(); const words = new TextDecoder(); let html = '';
      while (html.length < 300000 && !/<\/head>/i.test(html)) { const { done, value } = await read.read(); if (done) break; html += words.decode(value, { stream: true }); }
      read.cancel().catch(() => {}); card = readCard(html, at);
    }
  } catch { /* no card */ }
  if (store) ctx?.waitUntil?.(store.put(key, new Response(JSON.stringify(card), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=86400' } })).catch(() => {}));
  return reply({ card: card.title ? card : null });
}
