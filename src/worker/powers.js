// What Special Access may do from someone's profile: ban, the blue mark and the Artist label. The rules themselves
// (who, on whom, ten bans a day) are in the database, in the same step as the change: app_power_act.
import { isOfficial, labelsOf, ownersOf } from './labels.js';
import { systemNote } from './system-notes.js';

export const REASONS = { spam: ['Spam', 'سبام'], abuse: ['Abuse', 'إساءة'], nudity: ['Nudity', 'عري'], violence: ['Violence', 'عنف'], rights: ['Rights', 'حقوق'], other: ['Other', 'سبب ثاني'] };
const ACTS = ['ban', 'unban', 'verify', 'unverify', 'label', 'unlabel'];
const NO = { no: ['Not allowed.', 403], gone: ['Not found.', 404], mark: ['Not allowed.', 403], limit: ['Ten bans a day. Try again tomorrow.', 429], reason: ['Pick a reason.', 400] };

/** Accounts banned: nothing of theirs shows, songs included. */
export const bannedOnes = async (db) => new Set(((await db.select('app_listeners', "select=id&locked=eq.ban&limit=5000")) || []).map((r) => Number(r.id)));

/** What `me` may do to this account now, or null: { ban, verify, label } each naming what a tap would do. */
export async function powersFor(db, me, account) {
  const id = Number(account); if (!me || !id || id === Number(me)) return null;
  const special = (await db.select('app_special_access', 'select=account_id,can_ban,can_verify,can_label&account_id=in.(' + Number(me) + ',' + id + ')').catch(() => [])) || [];
  const mine = special.find((r) => Number(r.account_id) === Number(me)); if (!mine) return null;
  const theirs = special.some((r) => Number(r.account_id) === id);
  const [people, pages, labels] = await Promise.all([
    db.select('app_listeners', 'select=id,verified,locked,owner_account&id=in.(' + Number(me) + ',' + id + ')').catch(() => []),
    db.select('app_artists', 'select=id,verified,owner&listener_page=eq.0&account_id=eq.' + id).catch(() => []),
    labelsOf(db, id),
  ]);
  const them = people?.find((p) => Number(p.id) === id); if (!them) return null;
  if ((theirs || them.owner_account) && !people.find((p) => Number(p.id) === Number(me))?.owner_account) return null;
  const marks = [them, ...(pages || [])]; const fixed = marks.some((x) => Number(x.verified) > 1 || Number(x.owner));
  const out = {
    ...(mine.can_ban ? { ban: them.locked === 'ban' ? 'unban' : 'ban' } : {}),
    ...(mine.can_verify && !fixed ? { verify: (pages?.length ? pages : [them]).some((x) => Number(x.verified)) ? 'unverify' : 'verify' } : {}),
    // Special Access (or Official) shows in its place, so there's nothing to give or take.
    ...(mine.can_label && !theirs && !isOfficial(id) ? { label: labels.includes('artist') ? 'unlabel' : 'label' } : {}),
  };
  return Object.keys(out).length ? out : null;
}

export async function handlePower({ path, method, request, db, me, viewer, reply, fail, body, ctx, shut, bump }) {
  if (path !== '/api/app/w/power' || method !== 'POST') return null;
  const data = await body(request); const id = Number(data.account) || 0; const act = String(data.act || '');
  if (!me || !id || !ACTS.includes(act)) return fail('Not allowed.', 403);
  if (isOfficial(id) && /label/.test(act)) return fail('Not allowed.', 403);
  const why = act === 'ban' ? REASONS[data.reason] : null;
  const said = await db.rpc('app_power_act', { p_actor: me, p_target: id, p_act: act, p_reason: why?.[0] || '' });
  if (said !== 'ok' && said !== 'same') return fail(...(NO[said] || NO.no));
  if (said === 'ok' && act === 'ban') {
    ctx.waitUntil(shut(id));
    ctx.waitUntil((async () => {
      const who = ((await db.select('app_listeners', 'select=name,username&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
      const text = `${viewer?.name || ''} بند ${who?.name || ''}${who?.username ? ' (@' + who.username + ')' : ''} · ${why[1]}`;
      for (const owner of await ownersOf(db)) await systemNote(db, owner, 'text', { title: 'LuKa Studio', body: text });
    })().catch(() => {}));
  }
  if (said === 'ok') ctx.waitUntil(bump());
  return reply({ ok: true, powers: await powersFor(db, me, id) });
}

/** LuKa Studio, the owner alone: each of the three on or off for someone, and taking one back. */
export async function handlePowerAdmin({ path, method, request, db, role, json, body, shut, bump }) {
  const one = path.match(/^\/api\/admin\/app\/listeners\/(\d+)\/powers$/); const back = path.match(/^\/api\/admin\/app\/powers\/(\d+)\/undo$/);
  if (!(one && method === 'PATCH') && !(back && method === 'POST')) return null;
  if (role !== 'owner') return json({ error: 'Only the owner can do this.' }, 403);
  if (one) {
    const data = await body(request);
    for (const p of ['ban', 'verify', 'label']) if (typeof data[p] === 'boolean' && (await db.rpc('app_set_power', { p_account: Number(one[1]), p_power: p, p_on: data[p] })) === null) return json({ error: 'Not found.' }, 404);
    return json({ ok: true });
  }
  const said = await db.rpc('app_power_undo', { p_id: Number(back[1]) });
  if (said === 'newer') return json({ error: 'Something newer changed this. Undo that first.' }, 409);
  if (said !== 'ok' && said !== 'same') return json({ error: 'Not found.' }, 404);
  const row = ((await db.select('app_power_log', 'select=target_id,act&id=eq.' + Number(back[1]) + '&limit=1').catch(() => [])) || [])[0];
  if (row?.act === 'unban') await shut(Number(row.target_id));
  await bump();
  return json({ ok: true });
}

/** The activity log's lines that can still be taken back, each with the number to do it with. */
export async function undoable(db, lines) {
  const ids = lines.filter((x) => x.entity === 'app account').map((x) => Number(x.id)); if (!ids.length) return lines;
  const rows = (await db.select('app_power_log', 'select=id,activity_id&undone_at=is.null&actor_id=not.is.null&activity_id=in.(' + ids.join(',') + ')').catch(() => [])) || [];
  const by = new Map(rows.map((r) => [Number(r.activity_id), Number(r.id)]));
  return lines.map((x) => (by.has(Number(x.id)) ? { ...x, undo: by.get(Number(x.id)) } : x));
}
