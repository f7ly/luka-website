// A small copy of a wave's or a story's picture, for grids and rows: a tenth of the size, kept beside the picture in the same
// closed room, opened with the picture's own mark, and deleted with it (see removeMany). Made once, when it's posted or first asked for.
const PICTURE = /^waves\/.+\.(?:jpe?g|png|webp|heic)$/i;
const END = '.small.jpg';
/** Where a picture's small copy goes ('' when it has none). */
export const smallOf = (path) => { const p = String(path || ''); return PICTURE.test(p) && !p.endsWith(END) ? p + END : ''; };
/** Makes it and keeps it. Null when it can't be made: the picture itself is shown then. */
export async function makeSmall(env, storage, path) {
  const to = smallOf(path); if (!to || !env?.IMAGES) return null;
  try {
    const whole = await storage.download(path); if (!whole.ok || !whole.body) return null;
    const made = (await env.IMAGES.input(whole.body).transform({ width: 480, height: 1040, fit: 'scale-down' }).output({ format: 'image/jpeg', quality: 76 })).response();
    if (!made.ok) return null;
    const bytes = await made.arrayBuffer(); if (!bytes.byteLength) return null;
    await storage.upload(to, bytes, { contentType: 'image/jpeg' });
    return bytes;
  } catch (e) { console.error('small picture: ' + (e?.message || e)); return null; }
}
/** The small copy, made now if it isn't there yet. Says which it was. */
export async function smallCopy(env, storage, path) {
  const to = smallOf(path); if (!to) return { bytes: null, had: false };
  const there = await storage.download(to).catch(() => null);
  if (there?.ok) return { bytes: await there.arrayBuffer(), had: true };
  await there?.body?.cancel().catch(() => {});
  return { bytes: await makeSmall(env, storage, path), had: false };
}
