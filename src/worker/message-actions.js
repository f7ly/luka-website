// More things to do with a message, in a chat of two or a group: change its words (within an hour), delete it for yourself only, forward someone's photo or voice note.
// And who is here: "Active now", or how long ago, between people who write to each other.

import { limitedMe } from './restricts.js';
export const EDIT_FOR = 60 * 60e3;
const T = { chat: { rows: 'app_messages', hidden: 'app_message_hidden' }, group: { rows: 'app_group_messages', hidden: 'app_group_hidden' } };
const nums = (list, key) => [...new Set((list || []).map((r) => Number(r[key])).filter(Boolean))];

/** What `ids` holds that this account deleted for itself. */
export async function hiddenOf(db, kind, me, ids) {
  if (!ids.length) return new Set();
  return new Set(nums(await db.select(T[kind].hidden, 'select=message_id&account_id=eq.' + me + '&message_id=in.(' + ids.join(',') + ')'), 'message_id'));
}

/** Changes or hides one message. `m`: the row (its chat already checked). */
export async function actOn({ kind, act, m, me, data, db, reply, fail, text, ring }) {
  const { rows, hidden } = T[kind]; const id = Number(m.id);
  if (act === 'edit') {
    if (Number(m.from_id) !== me) return fail('Only your own messages.', 403);
    if (m.note || m.media || m.story_note || (!m.body && !m.track_id)) return fail('Only words can be changed.');
    if (Date.now() - Date.parse(m.created_at) > EDIT_FOR) return fail('A message can be changed for an hour.', 403);
    const words = text(data.body, 1000);
    if (!words && !m.track_id) return fail('Write a message.');
    if (words !== m.body) await db.update(rows, 'id=eq.' + id, { body: words, edited_at: new Date().toISOString(), ...(m.first_body == null ? { first_body: m.body || '' } : {}) }, { returning: false });
    ring();
    return reply({ ok: true, body: words });
  }
  // Only for you: the other side keeps it.
  await db.upsert(hidden, [{ message_id: id, account_id: me }], { onConflict: 'account_id,message_id', ignoreDuplicates: true, returning: false });
  return reply({ ok: true });
}

/** A photo or voice note from a message you can see, copied into your own folder to be sent on. */
export async function carriedMedia({ id, group, me, db, env }) {
  const m = ((await db.select(group ? 'app_group_messages' : 'app_messages', 'select=id,media,' + (group ? 'group_id' : 'from_id,to_id') + '&id=eq.' + Number(id) + '&gone_at=is.null&limit=1')) || [])[0];
  if (!m?.media?.path || m.media.once) return null;
  if (group ? !((await db.select('app_group_members', 'select=group_id&group_id=eq.' + Number(m.group_id) + '&account_id=eq.' + me + '&limit=1')) || []).length : Number(m.from_id) !== me && Number(m.to_id) !== me) return null;
  // A sticker is the same file for everyone.
  if (m.media.kind === 'sticker') return m.media;
  const copy = async (from) => {
  const to = 'dm/' + me + '/' + crypto.randomUUID() + (String(from).match(/\.[a-z0-9]{2,4}$/)?.[0] || '.jpg');
  const key = env.SUPABASE_SERVICE_ROLE_KEY || '';
  const r = await fetch(String(env.SUPABASE_URL || '').replace(/\/$/, '') + '/storage/v1/object/copy', { method: 'POST', headers: { apikey: key, ...(key.startsWith('eyJ') ? { authorization: 'Bearer ' + key } : {}), 'content-type': 'application/json' }, body: JSON.stringify({ bucketId: 'luka-media', sourceKey: from, destinationKey: to }) });
  return r.ok ? to : null;
  };
  const path = await copy(m.media.path); if (!path) return null;
  const poster = m.media.poster ? await copy(m.media.poster).catch(() => null) : null;
  const over = m.media.over ? await copy(m.media.over).catch(() => null) : null;
  return { ...m.media, path, ...(m.media.poster ? { poster: poster || undefined } : {}), ...(m.media.over ? { over: over || undefined } : {}) };
}

const HERE = 100e3;
/** The phone says it's here (once a minute while the app is on screen). */
export const markHere = (db, me) => db.upsert('app_presence', [{ account_id: me, seen_at: new Date().toISOString() }], { onConflict: 'account_id', returning: false });
/** Who of these is here, or was within a day: only when both of you show it. Also whether "Seen" may be shown. */
export async function presenceOf(db, me, ids) {
  if (!ids.length) return { active: new Map(), seen: () => false };
  const [conf, rows, limit] = await Promise.all([
    db.select('app_wave_settings', 'select=account_id,show_active,read_status&account_id=in.(' + [me, ...ids].join(',') + ')').then((r) => new Map((r || []).map((c) => [Number(c.account_id), c]))),
    db.select('app_presence', 'select=account_id,seen_at&account_id=in.(' + ids.join(',') + ')&seen_at=gt.' + encodeURIComponent(new Date(Date.now() - 864e5).toISOString())),
    limitedMe(db, me, ids),
  ]);
  const active = new Map();
  if (conf.get(me)?.show_active !== false) for (const r of rows || []) if (conf.get(Number(r.account_id))?.show_active !== false && !limit.has(Number(r.account_id))) active.set(Number(r.account_id), { now: Date.now() - Date.parse(r.seen_at) < HERE, at: r.seen_at });
  return { active, seen: (id) => !limit.has(Number(id)) && conf.get(me)?.read_status !== false && conf.get(Number(id))?.read_status !== false };
}
