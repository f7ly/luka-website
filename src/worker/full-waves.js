// The app's own account over anyone's wave, story or comment: its words, and hiding, banning or deleting it.
// (Who is asking was checked before this, in full-access.js, and is again in the database: app_full_post.)
import { clearStrike, logLook, noteStrike } from './judge.js';
import { isOfficial } from './labels.js';
import { REASONS } from './powers.js';
import { systemNote } from './system-notes.js';
import { waveMoved, waveReportsDone } from './wave-appeals.js';

const NO = { no: ['Not allowed.', 403], gone: ['Not found.', 404], reason: ['Pick a reason.', 400] };
const ACTS = ['hide', 'show', 'ban', 'unban', 'delete'];
const TABLES = { wave: ['app_waves', 'id,account_id,status,removed_at,visibility,title,caption,location,alt,allow_comments,allow_download,poster_path'], story: ['app_stories', 'id,account_id,status,audience,caption,allow_replies,poster_path'], comment: ['app_wave_comments', 'id,account_id,wave_id,body,hidden'] };
const first = (rows) => (rows || [])[0] || null;
const own = (kind, row) => ['me', 'friends', 'direct'].includes(kind === 'story' ? row.audience : row.visibility);
const holdOf = (db, kind, id) => db.select('app_full_holds', 'select=was&kind=eq.' + kind + '&ref=eq.' + Number(id) + '&limit=1').then(first);

/** Of these waves or stories, the ones that are up; for the app's own account also what it hid or banned (and a wave taken down
 *  in LuKa Studio), so it can bring them back. */
export async function withHeld(db, me, kind, rows) {
  const off = isOfficial(me) ? (rows || []).filter((r) => ['hidden', 'removed'].includes(r.status) && !r.removed_at && Number(r.account_id) !== me && !own(kind, r)) : [];
  const held = off.length ? new Map(((await db.select('app_full_holds', 'select=ref,was&kind=eq.' + kind + '&ref=in.(' + off.map((r) => Number(r.id)).join(',') + ')').catch(() => [])) || []).map((h) => [Number(h.ref), h.was || {}])) : new Map();
  return (rows || []).filter((r) => r.status === 'live' || (off.includes(r) && (r.status === 'hidden' ? held.has(Number(r.id)) : kind === 'wave' || held.get(Number(r.id))?.ban)));
}

function optionsOf(kind, row, held, safe) {
  const banned = Boolean(held?.was?.ban) || (kind === 'wave' && row.status === 'removed'); const up = kind === 'comment' ? !row.hidden : row.status === 'live';
  return { edit: true, ...(banned ? {} : held ? { hide: 'show' } : up ? { hide: 'hide' } : {}), ...(banned ? { ban: 'unban' } : safe ? {} : { ban: 'ban' }), delete: 'delete' };
}

export async function handleFullPost({ kind, id, method, request, ctx, db, me, reply, fail, body, text, tagsOf }) {
  const [table, cols] = TABLES[kind];
  const read = () => db.select(table, 'select=' + cols + '&id=eq.' + id + '&limit=1').then(first);
  const row = await read(); if (!row || Number(row.account_id) === me) return fail('Not found.', 404);
  const [held, who, on] = await Promise.all([holdOf(db, kind, id), db.select('app_listeners', 'select=id,owner_account&id=eq.' + Number(row.account_id) + '&limit=1').then(first),
    kind === 'comment' ? db.select('app_waves', 'select=visibility&id=eq.' + Number(row.wave_id) + '&limit=1').then(first) : row]);
  // Not what's kept for its maker or for close friends, nor what its maker deleted or hid.
  if (!held && (!on || own(kind, on) || row.removed_at || (kind === 'story' && row.status !== 'live') || (kind === 'wave' && !['live', 'removed'].includes(row.status)))) return fail('Not found.', 404);
  if (row.removed_at || (kind === 'story' && row.status === 'removed' && !held?.was?.ban)) return fail('Not found.', 404);
  const safe = Boolean(who?.owner_account) || Number(who?.id) === 6;
  if (method === 'GET') {
    const full = optionsOf(kind, row, held, safe);
    return reply(kind === 'wave' ? { full, headline: row.title || '', about: row.caption || '', place: row.location || '', alt: row.alt || '', allow_comments: row.allow_comments !== false, allow_download: row.allow_download !== false }
      : kind === 'story' ? { full, about: row.caption || '', allow_replies: row.allow_replies !== false } : { full, said: row.body || '' });
  }
  if (method === 'PATCH') {
    const data = await body(request); const patch = {};
    const words = (k, col, max) => { if (data[k] !== undefined) patch[col] = text(data[k], max); };
    if (kind === 'comment') { words('said', 'body', 500); if (patch.body === '') return fail('Write a comment.'); }
    else {
      words('about', 'caption', kind === 'wave' ? 2200 : 200);
      if (kind === 'wave') {
        words('headline', 'title', 90); words('place', 'location', 80); words('alt', 'alt', 500); if (patch.alt === '') patch.alt = null;
        if (patch.caption !== undefined) patch.tags = tagsOf(patch.caption);
      }
      for (const k of kind === 'wave' ? ['allow_comments', 'allow_download'] : ['allow_replies']) if (data[k] !== undefined) patch[k] = Boolean(data[k]);
    }
    const what = Object.keys(patch); if (!what.length) return fail('Nothing to change.');
    // (Kept in the log as it was, before anything changes.)
    await db.rpc('app_full_note', { p_actor: me, p_kind: kind, p_ref: id, p_account: Number(row.account_id), p_act: 'edit', p_detail: { was: Object.fromEntries(what.filter((k) => k !== 'tags').map((k) => [k, row[k] ?? null])) } });
    await db.update(table, 'id=eq.' + id, patch, { returning: false });
    return reply({ ok: true });
  }
  if (method === 'POST') {
    const data = await body(request); const act = String(data.act || '');
    if (!ACTS.includes(act)) return fail('Not allowed.', 403);
    // It doesn't come back: only when it was confirmed.
    if (act === 'delete' && data.sure !== true) return fail('Not allowed.', 400);
    const said = await db.rpc('app_full_post', { p_actor: me, p_kind: kind, p_ref: id, p_act: act, p_reason: act === 'ban' ? REASONS[data.reason]?.[0] || '' : '' });
    if (said !== 'ok' && said !== 'same') return fail(...(NO[said] || NO.no));
    if (said === 'ok') ctx.waitUntil(told(db, kind, id, row, act).catch(() => {}));
    if (act === 'delete') return reply({ ok: true, full: null });
    const [now, hold] = await Promise.all([read(), holdOf(db, kind, id)]);
    return reply({ ok: true, full: now ? optionsOf(kind, now, hold, safe) : null });
  }
  return fail('Not found.', 404);
}

/** Banned or let back: its maker hears, and it counts (or stops counting) like one taken down in LuKa Studio. */
async function told(db, kind, id, row, act) {
  if (kind === 'wave') {
    if (act === 'ban' || act === 'unban') await waveMoved(db, id, { ...row, status: '' }, act === 'ban' ? 'removed' : 'live');
    if (act !== 'hide' && act !== 'show') await waveReportsDone(db, id, act !== 'unban');
    return;
  }
  if (act === 'ban') {
    await logLook(db, { kind, ref: id, account: row.account_id, seen: { hits: ['person'] }, result: 'down' });
    if (kind === 'story') { await systemNote(db, row.account_id, 'storyDown', {}, { cover: row.poster_path || null }); await noteStrike(db, row.account_id); }
    else await systemNote(db, row.account_id, 'commentDown', { text: String(row.body || '').slice(0, 120) }, { link: '/wave?id=' + Number(row.wave_id) });
  }
  if (act === 'unban') { await clearStrike(db, kind, id); if (kind === 'story') await systemNote(db, row.account_id, 'storyBack', {}, { cover: row.poster_path || null }); }
}
