// Message requests: what someone you don't follow and never wrote to sends you waits on a page of its own,
// unread and unseen, until you accept it (or write back). What looks unwanted goes to a second folder, quietly.
import { followedAmong, followersAmong } from './ties.js';
import { isOfficial } from './labels.js';

const nums = (rows, k) => new Set((rows || []).map((r) => Number(r[k])));
const LINK = /(https?:\/\/|www\.|\.com\b|t\.me\/|wa\.me\/)/i;
const OWN = /https?:\/\/(app\.)?lukahere\.com\/\S*/gi;
const RUDE = /(^|[^\p{L}])(fuck\w*|bitch\w*|nudes?|porn\w*|sexy?|dick|pussy|whore|slut|سكس|نيك|شرموط[ةه]?|قحب[ةه]|زب|كس|عاهر[ةه]|منيوك|سحاق|ديوث)(?=$|[^\p{L}])/iu;
/** Whether these words read as unwanted: rude, a link out of the app, one letter over and over, or a word you filter. */
export function unwanted(words, mine = []) {
  const s = String(words || '').replace(OWN, ' ').normalize('NFKC'); const low = s.toLowerCase();
  return LINK.test(s) || RUDE.test(s) || /(.)\1{11,}/u.test(s) || mine.some((w) => w && low.includes(String(w).toLowerCase()));
}

/** Of these people, the ones whose chat with `me` is still a request. */
export async function requestsAmong(db, me, ids) {
  const list = [...new Set((ids || []).map(Number))].filter((x) => x && x !== Number(me) && !isOfficial(x));
  if (!me || !list.length) return new Set();
  const those = list.join(',');
  const [followed, wrote, taken] = await Promise.all([
    followedAmong(db, me, list),
    // One line of mine to each is enough to know; asked one by one so a long chat never hides another.
    Promise.all(list.map((x) => db.select('app_messages', 'select=to_id&from_id=eq.' + Number(me) + '&to_id=eq.' + x + '&limit=1'))).then((r) => nums(r.flatMap((y) => y || []), 'to_id')),
    db.select('app_message_marks', 'select=other_id&listener_id=eq.' + Number(me) + '&accepted=eq.true&other_id=in.(' + those + ')').then((r) => nums(r, 'other_id')),
  ]);
  return new Set(list.filter((x) => !followed.has(x) && !wrote.has(x) && !taken.has(x)));
}

/** How `me` takes requests. */
export const rulesOf = async (db, me) => {
  const r = ((await db.select('app_wave_settings', 'select=messages,hide_unwanted,filter_words&account_id=eq.' + Number(me) + '&limit=1')) || [])[0] || {};
  return { who: r.messages || 'everyone', hide: r.hide_unwanted !== false, words: r.filter_words || [] };
};

/** Of these people, the ones who take a message from `me`: whoever follows me, wrote to me or accepted me always does. */
export async function takersOf(db, me, ids) {
  const list = [...new Set((ids || []).map(Number))].filter(Boolean); if (!list.length) return new Set();
  const rows = (await db.select('app_wave_settings', 'select=account_id,messages&account_id=in.(' + list.join(',') + ')')) || [];
  const rule = new Map(rows.map((r) => [Number(r.account_id), r.messages || 'everyone']));
  const asked = list.filter((x) => ['fans', 'followers'].includes(rule.get(x)));
  const known = new Set(); let fanOf = new Set();
  if (asked.length) {
    const q = asked.join(',');
    const [followMe, wrote, taken, mine] = await Promise.all([
      followersAmong(db, me, asked),
      Promise.all(asked.map((x) => db.select('app_messages', 'select=from_id&from_id=eq.' + x + '&to_id=eq.' + Number(me) + '&limit=1'))).then((r) => nums(r.flatMap((y) => y || []), 'from_id')),
      db.select('app_message_marks', 'select=listener_id&other_id=eq.' + Number(me) + '&accepted=eq.true&listener_id=in.(' + q + ')').then((r) => nums(r, 'listener_id')),
      asked.some((x) => rule.get(x) === 'fans') ? followedAmong(db, me, asked) : new Set(),
    ]);
    for (const s of [followMe, wrote, taken]) for (const x of s) known.add(x);
    fanOf = mine;
  }
  return new Set(list.filter((x) => { const r = rule.get(x) || 'everyone'; return r === 'everyone' || (r !== 'none' && (known.has(x) || (r === 'fans' && fanOf.has(x)))); }));
}
/** Why `other` doesn't take messages from `me`, or ''. */
export async function notTaken(db, me, other) {
  if ((await takersOf(db, me, [other])).has(Number(other))) return '';
  const who = (await rulesOf(db, other)).who;
  return who === 'followers' ? 'Only people they follow can message them.' : who === 'fans' ? 'Only their followers can message them.' : 'This account doesn\'t take messages.';
}

/** What `to` is told about a message from `from`: as it is, that someone wants to write, or nothing (unwanted). */
export async function noticeOf(db, to, from, words, seen) {
  try {
    if (!(await requestsAmong(db, to, [from])).has(Number(from))) return { body: seen, link: '/chat?id=' + from };
    const r = await rulesOf(db, to); if (r.hide && unwanted(words, r.words)) return null;
    return { body: 'Wants to send you a message', link: '/message-requests' };
  } catch { return { body: seen, link: '/chat?id=' + from }; }
}

/** GET: the two folders. POST { ids | all: 'known' | 'spam', accept }: take them in, or clear them away. */
export async function handleRequests({ path, method, request, db, me, reply, fail, body, threads, tell }) {
  if (path !== '/api/app/s/requests') return null;
  const read = async () => {
    const [list, rules] = await Promise.all([threads(), rulesOf(db, me)]);
    const bad = new Set(list.filter((x) => rules.hide && x.said.some((w) => unwanted(w, rules.words))).map((x) => x.thread.person.id));
    return { rules, known: list.filter((x) => !bad.has(x.thread.person.id)).map((x) => x.thread), spam: list.filter((x) => bad.has(x.thread.person.id)).map((x) => x.thread) };
  };
  if (method === 'GET') { const r = await read(); return reply({ known: r.known, spam: r.spam, who: r.rules.who, hide: r.rules.hide }); }
  if (method !== 'POST') return fail('Not found.', 404);
  const data = await body(request); const r = await read();
  const there = data.all === 'known' ? r.known : data.all === 'spam' ? r.spam : [...r.known, ...r.spam];
  const want = data.all ? null : new Set((Array.isArray(data.ids) ? data.ids : []).map(Number));
  const ids = there.map((x) => x.person.id).filter((x) => !want || want.has(x));
  if (!ids.length) return reply({ ok: true });
  if (data.accept === true) await db.upsert('app_message_marks', ids.map((x) => ({ listener_id: me, other_id: x, accepted: true })), { onConflict: 'listener_id,other_id', returning: false });
  else { const at = new Date().toISOString(); await db.upsert('app_message_archive', ids.map((x) => ({ listener_id: me, other_id: x, archived_at: at })), { onConflict: 'listener_id,other_id', returning: false }); }
  tell(); return reply({ ok: true });
}
