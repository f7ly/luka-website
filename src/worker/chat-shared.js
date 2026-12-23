// What a chat holds, in one place: its photos, songs, waves, links and voice notes, and its words searched, from
// the first message on. The same for a chat of two and a group; only for the people in it, and never what was
// taken back, what you deleted for yourself, or (in a group) what someone you've blocked wrote.
import { hiddenOf } from './message-actions.js';
import { mediaOut } from './messages-more.js';

const nums = (rows, k) => [...new Set((rows || []).map((r) => Number(r[k])).filter(Boolean))];
const KIND = {
  photos: '&media-%3E%3Ekind=in.(photo,video)&media-%3E%3Eonce=is.null', stars: '', voice: '&media-%3E%3Ekind=eq.voice', songs: '&track_id=not.is.null',
  waves: '&body=ilike.*' + encodeURIComponent('/wave?id=') + '*', links: '&body=ilike.*http*&body=not.ilike.*' + encodeURIComponent('/wave?id=') + '*',
};
export async function handleChatShared({ path, method, url, db, me, people, reply, fail, origin }) {
  const x = path.match(/^\/api\/app\/s\/shared\/(chat|group)\/(\d+)$/);
  if (!x || method !== 'GET') return null;
  const group = x[1] === 'group'; const id = Number(x[2]);
  const kind = url.searchParams.get('kind') || ''; const q = String(url.searchParams.get('q') || '').trim().slice(0, 60).replace(/[*%_\\,()"]/g, ' ').trim(); const before = Number(url.searchParams.get('before')) || 0;
  if (KIND[kind] === undefined && q.length < 2) return reply({ items: [], more: false });
  let off = [];
  if (group) {
    if (!((await db.select('app_group_members', 'select=group_id&group_id=eq.' + id + '&account_id=eq.' + me + '&limit=1')) || []).length) return fail('Not found.', 404);
    off = nums(await db.select('app_message_blocks', 'select=blocked_id&blocker_id=eq.' + me + '&limit=1000'), 'blocked_id');
  }
  const where = group ? 'group_id=eq.' + id + '&note=is.null' + (off.length ? '&from_id=not.in.(' + off.join(',') + ')' : '') : 'or=(and(from_id.eq.' + me + ',to_id.eq.' + id + '),and(from_id.eq.' + id + ',to_id.eq.' + me + '))';
  // The ones you starred.
  const starred = kind === 'stars' ? nums(await db.select('app_message_stars', 'select=message_id&account_id=eq.' + me + '&kind=eq.' + x[1] + '&order=created_at.desc&limit=300').catch(() => []), 'message_id') : null;
  if (starred && !starred.length) return reply({ items: [], more: false });
  const rows = (await db.select(group ? 'app_group_messages' : 'app_messages', 'select=id,from_id,body,track_id,media,created_at&' + where + '&gone_at=is.null' + (starred ? '&id=in.(' + starred.join(',') + ')' : KIND[kind] || '&body=ilike.*' + encodeURIComponent(q) + '*') + (before ? '&id=lt.' + before : '') + '&order=id.desc&limit=60')) || [];
  const hidden = await hiddenOf(db, x[1], me, nums(rows, 'id'));
  const list = rows.filter((m) => !hidden.has(Number(m.id)));
  const who = await people(nums(list, 'from_id'));
  return reply({ more: rows.length === 60, last: rows.length ? Number(rows[rows.length - 1].id) : 0, items: list.map((m) => ({ id: Number(m.id), mine: Number(m.from_id) === me, by: who.get(Number(m.from_id))?.name || '', at: m.created_at, body: m.body || '', trackId: Number(m.track_id) || null, media: mediaOut(m.media, origin) })) });
}

/** A sticker of yours sent in a chat (one you saved). */
export async function stickerIn(db, m, me) {
  if (m?.kind !== 'sticker') return null;
  const s = ((await db.select('app_comment_stickers', 'select=path,width,height&account_id=eq.' + me + '&path=eq.' + encodeURIComponent(String(m.path || '').slice(0, 200)) + '&limit=1')) || [])[0];
  return s ? { kind: 'sticker', path: s.path, w: Number(s.width) || 0, h: Number(s.height) || 0 } : null;
}
