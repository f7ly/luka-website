// "About this account": what anyone may know of it, with nothing private in it (no email, city or birthday).
import { isOfficial } from './labels.js';
import { lockedOnes } from './blocks.js';

/** The country someone is in, as its two letters; nothing when it isn't known (or it's hidden, as with Tor). */
export const countryOf = (request) => { const c = String(request.cf?.country || '').toUpperCase(); return /^[A-Z]{2}$/.test(c) && c !== 'XX' ? { country: c } : {}; };

/** The country an account was created in is kept as it's made; one from before that gets it the first time it opens the app. Once known it stays. */
export async function keepCountry(db, request, id) {
  const { country } = countryOf(request); if (!country || isOfficial(id)) return;
  const was = (await db.select('app_listeners', 'select=country&id=eq.' + Number(id) + '&limit=1'))?.[0]; if (!was || was.country) return;
  await db.update('app_listeners', 'id=eq.' + Number(id), { country }, { returning: false });
}

export async function handleAbout({ path, method, db, me, reply, fail, faces, blockedWith }) {
  const x = path.match(/^\/api\/app\/w\/about\/(\d+)$/);
  if (!x || method !== 'GET') return null;
  const id = Number(x[1]);
  const [p, page, blocked, shut] = await Promise.all([
    db.select('app_listeners', 'select=id,created_at,country,verified,verified_at,handle_changes,handle_at,locked&id=eq.' + id + '&limit=1').then((r) => r?.[0]),
    db.select('app_artists', 'select=id,verified,owner,verified_at,handle_changes,handle_at&account_id=eq.' + id + '&listener_page=eq.0&limit=1').then((r) => r?.[0]),
    blockedWith(), lockedOnes(db, me, [id])]);
  if (!p || blocked.has(id) || (p.locked && !isOfficial(me) && id !== me)) return fail('Not found.', 404);
  // Private: only its name, picture and numbers, until they let you in.
  if (shut.has(id)) return fail('This account is private.', 403);
  const shown = page || p; const times = (Number(p.handle_changes) || 0) + (Number(page?.handle_changes) || 0);
  const last = [p.handle_at, page?.handle_at].filter(Boolean).sort().pop() || null;
  return reply({ author: (await faces([id]))(id), createdAt: p.created_at || null, country: p.country || '',
    verified: Boolean(Number(shown.verified) || Number(shown.owner)), verifiedAt: Number(shown.verified) ? shown.verified_at || null : null,
    ...(times ? { renamed: { times, last } } : {}) });
}
