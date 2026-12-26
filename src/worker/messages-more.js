import { ACCEPT_FIRST, stillAsking } from './requests.js';
import { sure } from './blocks.js';
import { pollIn } from './chat-more.js';
import { FILTER_KEYS } from './waves-more.js';
import { actOn, markHere } from './message-actions.js';
// More of messages: photos and voice notes, replies, reactions, taking a message back, pinned and muted chats.
export const EMOJI = /^(\p{Extended_Pictographic}|\p{Regional_Indicator}{2})[\p{Emoji_Modifier}\u200d\ufe0f\p{Extended_Pictographic}]*$/u;

/** Every file a message brought with it. */
export const filesOf = (m) => [m?.path, m?.poster, m?.over].filter(Boolean);
const at = (v, low, high, or) => { const n = Number(v); return Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : or; };
/** Made in the chat's camera: how often it may be opened, its look, its song, and what's drawn and written over it. */
function madeIn(m, me) {
  const l = m.layout && typeof m.layout === 'object' ? m.layout : null; const b = l?.back?.type === 'color' ? (Array.isArray(l.back.colors) ? l.back.colors : []).filter((c) => /^#[0-9a-f]{6}$/i.test(c || '')).slice(0, 3) : [];
  const from = at(l?.trim?.from, 0, 36000, 0); const to = Math.min(at(l?.trim?.to, 0, 36000, 0), from + 61);
  return {
    ...(m.once ? { once: true, ...(m.again ? { again: true } : {}) } : {}),
    ...(new RegExp('^dm/' + me + '/[a-f0-9-]{36}\\.png$').test(String(m.over || '')) ? { over: String(m.over) } : {}),
    ...(FILTER_KEYS.includes(m.filter) ? { filter: m.filter } : {}), ...(m.muted ? { muted: true } : {}), ...(Number(m.track) > 0 ? { track: Math.round(Number(m.track)) } : {}),
    ...(l ? { layout: { fit: l.fit === 'contain' ? 'contain' : 'cover', ratio: at(l.ratio, 0.1, 10, 0.5625), x: at(l.x, -1, 1, 0), y: at(l.y, -1, 1, 0), scale: at(l.scale, 0.2, 5, 1), rotate: at(l.rotate, -360, 360, 0), ...(to > from ? { trim: { from, to } } : {}), back: b.length ? { type: 'color', colors: b } : { type: 'blur' } } } : {}),
  };
}

/** A photo or a voice note, only from the sender's own folder. */
export function mediaIn(m, me) {
  if (m?.kind === 'poll') return pollIn(m);
  if (!m || !['photo', 'voice', 'video'].includes(m.kind)) return null;
  const path = String(m.path || '');
  if (m.kind === 'video') {
    const own = (p, ext) => new RegExp('^dm/' + me + '/[a-f0-9-]{36}\\.(' + ext + ')$').test(String(p || ''));
    if (!own(path, 'mp4|mov')) return null;
    const n = (v, hi) => Math.max(0, Math.min(hi, Math.round(Number(v) || 0)));
    return { kind: 'video', path, ...(own(m.poster, 'jpg') ? { poster: String(m.poster) } : {}), w: n(m.w, 10000), h: n(m.h, 10000), seconds: n(m.seconds, 600), ...madeIn(m, me) };
  }
  if (!new RegExp('^dm/' + me + '/[a-f0-9-]{36}\\.(jpg|m4a)$').test(path) || path.endsWith('.jpg') !== (m.kind === 'photo')) return null;
  const n = (v, hi) => Math.max(0, Math.min(hi, Number(v) || 0));
  return m.kind === 'photo' ? { kind: 'photo', path, ...madeIn(m, me), w: Math.round(n(m.w, 10000)), h: Math.round(n(m.h, 10000)) } : { kind: 'voice', path, seconds: Math.round(n(m.seconds, 300) * 10) / 10 };
}
const link = (p, origin) => origin + '/media/' + String(p).split('/').map(encodeURIComponent).join('/');
/** What the camera's own viewer needs beside the file. */
export const madeOut = (m, origin) => ({ ...(m.over ? { over: link(m.over, origin) } : {}), ...(m.filter ? { filter: m.filter } : {}), ...(m.layout ? { layout: m.layout } : {}), ...(m.track ? { track: m.track } : {}), ...(m.muted ? { muted: true } : {}) });
export const mediaOut = (m, origin) => (m?.kind === 'poll' ? { kind: 'poll', url: '', w: 0, h: 0, seconds: 0, question: m.question || '', options: m.options || [] }
  // Looked at once: its address is only given when it's opened.
  : m?.once ? { kind: m.kind || 'photo', url: '', w: m.w || 0, h: m.h || 0, seconds: 0, once: true, opened: Boolean(m.opened), ...(m.again ? { again: true, first: Boolean(m.first) } : {}) }
  : m?.path ? { kind: m.kind, url: link(m.path, origin), w: m.w || 0, h: m.h || 0, seconds: m.seconds || 0, ...(m.poster ? { poster: link(m.poster, origin) } : {}), ...madeOut(m, origin), ...(m.kind === 'sticker' ? { path: m.path } : {}) } : null);
/** Made in the camera and still to be looked at: one to open once that wasn't, or a kept one in a message not read yet. */
export const isShot = (m) => { const x = m.media; return Boolean(['photo', 'video'].includes(x?.kind) && x.path && (x.once ? !x.opened && !x.first : !m.read_at && (x.over || x.filter || x.layout || x.track || x.muted))); };
/** One line for the list of chats and the alert. */
export const mediaWord = (m) => (m?.kind === 'photo' ? '📷 Photo' : m?.kind === 'video' ? '🎥 Video' : m?.kind === 'poll' ? '📊 Poll' : m?.kind === 'voice' ? '🎤 Voice note' : m?.kind === 'sticker' ? '🌟 Sticker' : '');

/** This file is in a message already: the phone asked again because the answer never reached it. */
export const sentBefore = async (db, table, me, media) => (['photo', 'video'].includes(media?.kind) ? Number(((await db.select(table, 'select=id&from_id=eq.' + me + '&media-%3E%3Epath=eq.' + encodeURIComponent(media.path) + '&limit=1').catch(() => [])) || [])[0]?.id) || 0 : 0);

export async function reactionsOf(db, ids, me) {
  const rows = ids.length ? ((await db.select('app_message_reactions', 'select=message_id,account_id,emoji&message_id=in.(' + ids.join(',') + ')').catch(() => [])) || []) : [];
  const by = new Map();
  for (const r of rows) { const k = Number(r.message_id); if (!by.has(k)) by.set(k, []); by.get(k).push({ emoji: r.emoji, mine: Number(r.account_id) === me }); }
  return by;
}

export async function handleMessagesMore({ path, method, request, env, ctx, db, me, viewer, reply, fail, body, tellLive, alert, allowed }) {
  const base = String(env.SUPABASE_URL || '').replace(/\/$/, '') + '/storage/v1';
  const key = env.SUPABASE_SERVICE_ROLE_KEY || '';
  const auth = { apikey: key, ...(key.startsWith('eyJ') ? { authorization: 'Bearer ' + key } : {}) };

  if (path === '/api/app/s/message-upload' && method === 'POST') {
    if (!(await allowed('dm-upload', 60, 60))) return fail('Slow down a little.', 429);
    const want = String((await body(request)).ext || ''); const ext = ['m4a', 'mp4', 'mov', 'png'].includes(want) ? want : 'jpg';
    // A name no one can guess: only the two people in the chat get its address.
    const file = 'dm/' + me + '/' + crypto.randomUUID() + '.' + ext;
    const res = await fetch(base + '/object/upload/sign/luka-media/' + file, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: '{}' });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.url) return fail('Upload is not ready.', 502);
    return reply({ url: base + (String(out.url).startsWith('/') ? '' : '/') + out.url, path: file });
  }

  const oneX = path.match(/^\/api\/app\/s\/message\/(\d+)(\/react|\/hide)?$/);
  if (oneX) {
    const id = Number(oneX[1]);
    const m = ((await db.select('app_messages', 'select=id,from_id,to_id,body,track_id,media,story_note,gone_at,created_at,first_body&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
    const inIt = m && (Number(m.from_id) === me || Number(m.to_id) === me);
    if (!inIt || m.gone_at) return fail('This message is gone.', 404);
    const other = Number(m.from_id) === me ? Number(m.to_id) : Number(m.from_id);
    const ring = () => { tellLive(env, ctx, other, { t: 'message', from: me }); tellLive(env, ctx, me, { t: 'message', from: me, to: other }); };
    const acts = { '/hide': 'hide', '': method === 'PATCH' ? 'edit' : '' }[oneX[2] || ''];
    // Nothing new reaches them once there's a block, in old messages either.
    if (acts === 'edit' && ((await sure(() => db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + me + ',blocked_id.eq.' + other + '),and(blocker_id.eq.' + other + ',blocked_id.eq.' + me + '))'))) || []).length) return fail('You can\'t send messages to this account.', 403);
    if (acts) return actOn({ kind: 'chat', act: acts, m, me, data: method === 'PATCH' ? await body(request) : {}, db, reply, fail, text: (v, n) => String(v ?? '').trim().slice(0, n), ring });
    if (oneX[2]) {
      if (method === 'DELETE') { await db.remove('app_message_reactions', 'message_id=eq.' + id + '&account_id=eq.' + me, { returning: false }); ring(); return reply({ ok: true }); }
      if (method !== 'POST') return fail('Not found.', 404);
      const emoji = String((await body(request)).emoji || '').trim();
      if (!EMOJI.test(emoji) || emoji.length > 16) return fail('Pick an emoji.');
      const blocks = (await sure(() => db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + me + ',blocked_id.eq.' + other + '),and(blocker_id.eq.' + other + ',blocked_id.eq.' + me + '))'))) || [];
      if (blocks.length) return fail('You can\'t send messages to this account.', 403);
      if (Number(m.from_id) !== me && await stillAsking(db, me, other)) return fail(ACCEPT_FIRST, 403);
      const had = ((await db.select('app_message_reactions', 'select=emoji&message_id=eq.' + id + '&account_id=eq.' + me + '&limit=1').catch(() => [])) || []).length > 0;
      await db.upsert('app_message_reactions', [{ message_id: id, account_id: me, emoji }], { onConflict: 'message_id,account_id', returning: false });
      ring();
      if (!had && Number(m.from_id) !== me) await alert(other, viewer.name, 'Reacted ' + emoji + ' to your message', '/chat?id=' + me);
      return reply({ ok: true });
    }
    // Taking your own message back: gone for both, words and file.
    if (method === 'DELETE') {
      if (Number(m.from_id) !== me) return fail('Not yours.', 403);
      await db.update('app_messages', 'id=eq.' + id, { body: '', track_id: null, media: null, first_body: null, gone_at: new Date().toISOString() }, { returning: false });
      for (const f of filesOf(m.media)) if (String(f).startsWith('dm/' + me + '/')) ctx.waitUntil(fetch(base + '/object/luka-media/' + f, { method: 'DELETE', headers: auth }).catch(() => {}));
      ring();
      return reply({ ok: true });
    }
  }

  // Here now: once a minute while the app is on screen.
  if (path === '/api/app/s/here' && method === 'POST') {
    // Told with it: who's here of the people you may see (app_who_is_here), and yourself when yours is on.
    const [, here, conf] = await Promise.all([markHere(db, me).catch(() => {}), db.rpc('app_who_is_here', { p_me: me }).catch(() => null), db.select('app_wave_settings', 'select=show_active&account_id=eq.' + me + '&limit=1').catch(() => null)]);
    const ids = Array.isArray(here) ? (Array.isArray(here[0]) ? here[0] : here).map(Number).filter(Boolean) : [];
    return reply({ ok: true, here: conf && (conf[0] ? conf[0].show_active !== false : true) ? [me, ...ids] : [] });
  }

  // Pinned to the top of your list, or quiet (no alerts from this chat). Only you know.
  const markX = path.match(/^\/api\/app\/s\/messages\/(\d+)\/(pin|mute|unread)$/);
  if (markX && (method === 'POST' || method === 'DELETE')) {
    const other = Number(markX[1]); const on = method === 'POST';
    if (!other || other === me) return fail('Pick someone else.');
    if (markX[2] === 'pin' && on && (await db.count('app_message_marks', 'select=other_id&listener_id=eq.' + me + '&pinned_at=not.is.null').catch(() => 0)) >= 5) return fail('You can pin up to 5 chats.');
    await db.upsert('app_message_marks', [{ listener_id: me, other_id: other, ...(markX[2] === 'pin' ? { pinned_at: on ? new Date().toISOString() : null } : markX[2] === 'unread' ? { unread: on } : { muted: on }) }], { onConflict: 'listener_id,other_id', returning: false });
    // Marked as read from the list, without opening it (they aren't shown "Seen" for that).
    if (markX[2] === 'unread' && !on) { await db.update('app_messages', 'to_id=eq.' + me + '&from_id=eq.' + other + '&read_at=is.null', { read_at: new Date().toISOString() }, { returning: false }); tellLive(env, ctx, me, { t: 'read', with: other }); }
    return reply({ ok: true });
  }
  return null;
}
