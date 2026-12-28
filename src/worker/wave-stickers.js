// Moving stickers on a wave: ours (public/assets/stickers), and GIFs and stickers looked for at KLIPY, which is there only
// once its key is (KLIPY_KEY). Who's looking is never sent there.
const HOST = 'https://api.klipy.com/api/v1/';
const link = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)klipy\.com$/.test(x.hostname) && !x.username && u.length <= 400 ? x.href : ''; } catch { return ''; } };

/** A picture on a wave, as it's kept: one of ours by its name, or one from KLIPY by its address. Nothing else gets through. */
export function cleanPicture(p) {
  if (!p || typeof p.u !== 'string') return {};
  if (/^s\/[0-9a-f_]{4,60}$/.test(p.u)) return { pic: { u: p.u, w: 1, h: 1 } };
  const u = link(p.u); const w = Math.round(Number(p.w)), h = Math.round(Number(p.h));
  return u && w > 0 && h > 0 && w <= 4000 && h <= 4000 && w / h < 6 && h / w < 6 ? { pic: { u, w, h } } : {};
}

const file = (sizes, order) => { for (const k of order) { const f = sizes?.[k]?.webp || sizes?.[k]?.gif; const u = f && link(f.url); if (u && f.width > 0 && f.height > 0) return { u, w: f.width, h: f.height }; } return null; };
/** What's shown in the list (small) and what goes on the wave. Anything that isn't a picture (an ad) is left out. */
export const picturesOf = (body) => (body?.data?.data || []).filter((x) => ['gif', 'sticker'].includes(x?.type)).map((x) => {
  const put = file(x.file, ['md', 'sm', 'hd', 'xs']); const small = file(x.file, ['sm', 'xs', 'md']);
  return put && small ? { ...put, s: small.u } : null;
}).filter(Boolean);

export async function lookForStickers(env, url, ctx) {
  const key = env?.KLIPY_KEY; if (!key) return { on: false, items: [], next: 0 };
  const kind = url.searchParams.get('kind') === 'gifs' ? 'gifs' : 'stickers'; const q = String(url.searchParams.get('q') || '').trim().slice(0, 50).toLowerCase();
  const page = Math.min(20, Math.max(1, Math.floor(Number(url.searchParams.get('page')) || 1)));
  const ask = new URLSearchParams({ page: String(page), per_page: '24', content_filter: 'high', rating: 'pg', ...(q ? { q } : {}) });
  const edge = typeof caches === 'undefined' ? null : caches.default; const name = 'https://stickers.invalid/' + kind + '?' + ask;
  const kept = await edge?.match(name).catch(() => null); if (kept) return kept.json();
  const got = await fetch(`${HOST}${encodeURIComponent(key)}/${kind}/${q ? 'search' : 'trending'}?${ask}`, { signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!got?.ok) { await got?.body?.cancel(); return { on: true, items: [], next: 0, failed: true }; }
  const body = await got.json().catch(() => null); const out = { on: true, items: picturesOf(body), next: body?.data?.has_next && page < 20 ? page + 1 : 0 };
  if (edge && out.items.length) { const put = edge.put(name, new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } })).catch(() => {}); if (ctx?.waitUntil) ctx.waitUntil(put); else await put; }
  return out;
}
