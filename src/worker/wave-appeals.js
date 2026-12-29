// A wave taken down for the rules, and its maker says that was wrong: once per wave, looked at by a person in LuKa Studio.
// Taken down is the machine's 'blocked', or a person's 'removed' (one you deleted yourself has a removed_at).
import { tellPeople } from './wave-gate.js';
import { clearStrike, logLook, noteStrike } from './judge.js';
import { systemNote } from './system-notes.js';

export const takenDown = (w) => w?.status === 'blocked' || (w?.status === 'removed' && !w.removed_at);
const COLS = 'select=id,account_id,status,removed_at,poster_path,check_rules,check_file';

export async function handleAppeals({ path, method, request, db, me, reply, fail, text, body, allowed, publicFile }) {
  const x = path.match(/^\/api\/app\/w\/waves\/(\d+)\/appeal$/);
  if (!x) return null;
  const id = Number(x[1]);
  const [w, had] = await Promise.all([db.select('app_waves', COLS + '&id=eq.' + id + '&limit=1').then((r) => (r || [])[0]), db.select('app_wave_appeals', 'select=state,words,created_at&wave_id=eq.' + id + '&limit=1').then((r) => (r || [])[0])]);
  if (!w || Number(w.account_id) !== me) return fail('Not yours.', 403);
  // Not shown because of the song in it: that's said, and answered, on its own page (rights.js).
  if (w.check_rules === 'rights') { const m = (await db.select('app_sound_matches', 'select=id&kind=eq.wave&state=eq.blocked&item_id=eq.' + id + '&limit=1').catch(() => []))?.[0]; if (method !== 'GET') return fail('This wave isn’t taken down.'); return reply({ can: false, state: '', words: '', cover: w.poster_path ? publicFile(w.poster_path) : '', why: 'rights', match: Number(m?.id) || 0 }); }
  const can = takenDown(w) && w.check_file !== 'bad';
  if (method === 'GET') return reply({ can, state: had?.state || '', words: had?.words || '', cover: w.poster_path ? publicFile(w.poster_path) : '', why: String(w.check_rules || '') });
  if (method !== 'POST') return fail('Not found.', 404);
  if (!can) return fail('This wave isn’t taken down.');
  if (had) return fail('You already appealed this one.', 409);
  if (!(await allowed('appeal', 10, 1440))) return fail('Slow down a little.', 429);
  await db.upsert('app_wave_appeals', [{ wave_id: id, account_id: me, words: text((await body(request)).words, 500), state: 'waiting' }], { onConflict: 'wave_id', ignoreDuplicates: true, returning: false });
  return reply({ ok: true, state: 'waiting' });
}

/** A person took it down or put it back: its maker hears, and it counts against them or no longer does. */
export async function waveMoved(db, id, was, status) {
  const live = status === 'live';
  if (was && was.status !== status) {
    if (live) await clearStrike(db, 'wave', id); else { await logLook(db, { kind: 'wave', ref: id, account: was.account_id, seen: { hits: ['person'] }, result: 'down' }); await noteStrike(db, was.account_id); }
    await systemNote(db, was.account_id, live ? 'staffBack' : 'staffDown', { waveId: id }, { link: (live ? '/wave?id=' : '/wave-appeal?id=') + id, cover: was.poster_path || null });
  }
  if (live) await closeAppeal(db, id, 'accepted');
  // Never out until now: whoever is in it hears of it, as when one passes by itself.
  if (live && ['review', 'blocked'].includes(was?.status)) { const link = '/wave?id=' + Number(id); const before = (await db.select('app_alerts', 'select=id&link=eq.' + encodeURIComponent(link) + '&title=in.("You were tagged","You were mentioned","New wave","New reply to your comment")&limit=1').catch(() => [])) || []; const w = ((await db.select('app_waves', 'select=id,account_id,caption,overlays,visibility,people,reply_comment_id&id=eq.' + Number(id) + '&limit=1').catch(() => [])) || [])[0]; if (w && !before.length) await tellPeople(db, w).catch(() => {}); }
}
/** Whoever reported it hears how it ended. */
export async function waveReportsDone(db, id, removed) {
  const by = ((await db.select('app_wave_reports', 'select=reporter_id&wave_id=eq.' + Number(id) + '&handled=eq.false&reporter_id=not.is.null&limit=500').catch(() => [])) || []).map((r) => Number(r.reporter_id));
  await db.update('app_wave_reports', 'wave_id=eq.' + Number(id) + '&handled=eq.false', { handled: true }, { returning: false }).catch(() => {});
  await Promise.all([...new Set(by)].map((r) => systemNote(db, r, 'reportDone', { removed })));
}

/** Waiting for a person, oldest first. */
export async function waitingAppeals(db, base) {
  const rows = (await db.select('app_wave_appeals', 'select=wave_id,account_id,words,created_at&state=eq.waiting&order=created_at.asc&limit=100').catch(() => [])) || [];
  if (!rows.length) return [];
  const [waves, people] = await Promise.all([db.select('app_waves', 'select=id,video_path,poster_path,caption,check_rules&id=in.(' + rows.map((r) => Number(r.wave_id)).join(',') + ')'), db.select('app_listeners', 'select=id,name&id=in.(' + [...new Set(rows.map((r) => Number(r.account_id)))].join(',') + ')')]);
  return rows.map((r) => { const w = (waves || []).find((v) => Number(v.id) === Number(r.wave_id)); return w ? { id: Number(r.wave_id), author: (people || []).find((p) => Number(p.id) === Number(r.account_id))?.name || '', words: r.words, media: base(w.video_path), poster: w.poster_path ? base(w.poster_path) : '', caption: w.caption || '', why: w.check_rules || '', at: r.created_at } : null; }).filter(Boolean);
}
/** Decided; true when one was waiting. */
export async function closeAppeal(db, id, state) {
  return Boolean((await db.update('app_wave_appeals', 'wave_id=eq.' + Number(id) + '&state=eq.waiting', { state, decided_at: new Date().toISOString() }).catch(() => []))?.length);
}
