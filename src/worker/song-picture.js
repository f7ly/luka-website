// A song's cover for the phone's lock screen, in its own shape: YouTube's usual picture has black bands above and under it, and the
// ones without them aren't there for every video, so the biggest one there is is given.
const SIZES = ['maxresdefault', 'hq720', 'mqdefault'];
/** /media/song/<video>.jpg, or null when it's something else. */
export async function songPicture(path, ctx) {
  const id = /^\/media\/song\/([\w-]{11})\.jpg$/.exec(path)?.[1]; if (!id) return null;
  const edge = typeof caches === 'undefined' ? null : caches.default; const key = 'https://song-picture.invalid/' + id;
  const kept = await edge?.match(key).catch(() => null); if (kept) return kept;
  for (const size of SIZES) {
    const got = await fetch(`https://i.ytimg.com/vi/${id}/${size}.jpg`).catch(() => null);
    if (!got?.ok || !/^image\//.test(got.headers.get('content-type') || '')) { await got?.body?.cancel(); continue; }
    const out = new Response(got.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=604800', 'x-content-type-options': 'nosniff' } });
    if (edge) { const copy = edge.put(key, out.clone()).catch(() => {}); if (ctx?.waitUntil) ctx.waitUntil(copy); else await copy; }
    return out;
  }
  return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
}
