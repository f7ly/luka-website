// Whoever a change touches hears about it at once (their Live room), so the numbers and lists on their screen move
// without pulling: a follow, a like, a comment, a story, a wave. Only that something changed is said, never what.
import { tellLive } from './live-notes.js';

const QUIET = /\/(here|typing|view|views|seen|watched|plays|metrics|errors|batch|searched|repost-offer|read|less|alerts|rest|listen|steps|not-interested)(\/|$)/;
const one = async (db, table, q) => ((await db.select(table, q + '&limit=1').catch(() => [])) || [])[0];
/** Who else a change is about: account ids, and the wave it's on. */
export async function touched(db, path, me) {
  let m = path.match(/^\/api\/app\/people\/(\d+)\/follow$/) || path.match(/^\/api\/app\/s\/messages\/(\d+)\/block$/) || path.match(/^\/api\/app\/w\/(?:followers|requests)\/(\d+)$/);
  if (m) return { who: [Number(m[1])] };
  if ((m = path.match(/^\/api\/app\/follows\/(\d+)$/))) return { who: [Number((await one(db, 'app_artists', 'select=account_id&id=eq.' + m[1]))?.account_id) || 0] };
  if ((m = path.match(/^\/api\/app\/w\/waves\/(\d+)\/(?:like|save|repost|share|comments|vote)$/))) return { who: [Number((await one(db, 'app_waves', 'select=account_id&id=eq.' + m[1]))?.account_id) || 0], wave: Number(m[1]) };
  if ((m = path.match(/^\/api\/app\/w\/waves\/(\d+)\/reposts\/(\d+)\/(?:replies|like)$/))) return { who: [Number(m[2])], wave: Number(m[1]) };
  if ((m = path.match(/^\/api\/app\/w\/comments\/(\d+)(?:\/(?:like|dislike|pin))?$/))) {
    const c = await one(db, 'app_wave_comments', 'select=wave_id,account_id&id=eq.' + m[1]); if (!c) return { who: [] };
    return { who: [Number(c.account_id), Number((await one(db, 'app_waves', 'select=account_id&id=eq.' + Number(c.wave_id)))?.account_id) || 0], wave: Number(c.wave_id) };
  }
  // Something of theirs changed by the app's own account.
  if ((m = path.match(/^\/api\/app\/w\/full\/(wave|story|comment)\/(\d+)$/))) {
    const r = await one(db, { wave: 'app_waves', story: 'app_stories', comment: 'app_wave_comments' }[m[1]], 'select=*&id=eq.' + m[2]); if (!r) return { who: [] };
    return { who: [Number(r.account_id)], ...(m[1] === 'story' ? { what: 'stories' } : { wave: Number(m[1] === 'wave' ? r.id : r.wave_id) }) };
  }
  // A story of yours, or one taken down: the people who follow you see the ring come and go.
  if (/^\/api\/app\/w\/stories(\/\d+)?$/.test(path)) return { who: await fansOf(db, me), what: 'stories' };
  return { who: [] };
}
/** The people who follow an account (it, or the artist page it runs): the newest 40. */
export async function fansOf(db, id) {
  const page = await one(db, 'app_artists', 'select=id&listener_page=eq.0&account_id=eq.' + Number(id));
  const [a, b] = await Promise.all([
    db.select('app_people_follows', 'select=follower_id&followee_id=eq.' + Number(id) + '&order=created_at.desc&limit=40').then((r) => (r || []).map((x) => Number(x.follower_id))).catch(() => []),
    page ? db.select('app_follows', 'select=listener_id&artist_id=eq.' + Number(page.id) + '&order=created_at.desc&limit=40').then((r) => (r || []).map((x) => Number(x.listener_id))).catch(() => []) : [],
  ]);
  return [...new Set([...a, ...b])].slice(0, 40);
}
/** After a change went through: tells its people, and the account's own other phones. */
export function ringChange({ env, ctx, db, method, path, status, account, tell = tellLive }) {
  if ((!env?.LIVE && tell === tellLive) || method === 'GET' || method === 'HEAD' || status >= 300 || QUIET.test(path)) return null;
  const job = (async () => {
    const me = await account(); if (!me) return;
    const { who, wave, what } = await touched(db, path, me);
    await tell(env, null, me, { t: 'fresh', ...(wave ? { id: wave } : {}) });
    await Promise.all([...new Set(who)].filter((x) => x && x !== me).map((x) => tell(env, null, x, { t: 'fresh', ...(wave ? { id: wave } : {}), ...(what ? { what } : {}) })));
  })().catch(() => {});
  ctx?.waitUntil?.(job);
  return job;
}
/** A wave has gone up: its maker, and the people who follow them. */
export async function ringWave(env, db, w) {
  if (!env?.LIVE) return;
  await Promise.all([Number(w.account_id), ...(['me'].includes(w.visibility) ? [] : await fansOf(db, w.account_id))].map((x) => tellLive(env, null, x, { t: 'fresh', what: 'waves' })));
}
