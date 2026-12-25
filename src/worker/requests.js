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

// Who among `list` has a message on one side of a chat with `me`. Asked together, a thousand lines at a time: a long
// chat fills a page by itself, so whoever is still missing is asked for again without it.
async function wroteAmong(db, col, mine, me, list) {
  const have = new Set(); let left = [...list];
  for (let turn = 0; left.length && turn < 6; turn++) {
    const rows = (await db.select('app_messages', 'select=' + col + '&' + mine + '=eq.' + Number(me) + '&' + col + '=in.(' + left.join(',') + ')&order=id.desc&limit=1000')) || [];
    for (const x of nums(rows, col)) have.add(x);
    if (rows.length < 1000) break;
    left = left.filter((x) => !have.has(x));
  }
  return have;
}

/** Of these people, the ones whose chat with `me` is still a request. `wrote`: whom I'm known to have written to. */
export async function requestsAmong(db, me, ids, wrote = new Set()) {
  const list = [...new Set((ids || []).map(Number))].filter((x) => x && x !== Number(me) && !isOfficial(x) && !wrote.has(x));
  if (!me || !list.length) return new Set();
  const [followed, taken] = await Promise.all([
    followedAmong(db, me, list),
    db.select('app_message_marks', 'select=other_id&listener_id=eq.' + Number(me) + '&accepted=eq.true&other_id=in.(' + list.join(',') + ')').then((r) => nums(r, 'other_id')),
  ]);
  const left = list.filter((x) => !followed.has(x) && !taken.has(x));
  const mine = await wroteAmong(db, 'to_id', 'from_id', me, left);
  return new Set(left.filter((x) => !mine.has(x)));
}
/** Of these people, the ones who know `me`: they follow me, wrote to me, or accepted me. */
async function knownBy(db, me, ids) {
  const list = [...new Set((ids || []).map(Number))].filter((x) => x && x !== Number(me)); if (!list.length) return new Set();
  const [follow, taken] = await Promise.all([
    followersAmong(db, me, list),
    db.select('app_message_marks', 'select=listener_id&other_id=eq.' + Number(me) + '&accepted=eq.true&listener_id=in.(' + list.join(',') + ')').then((r) => nums(r, 'listener_id')),
  ]);
  const wrote = await wroteAmong(db, 'from_id', 'to_id', me, list.filter((x) => !follow.has(x) && !taken.has(x)));
  return new Set([...follow, ...taken, ...wrote]);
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
  const [known, fanOf] = await Promise.all([knownBy(db, me, asked), asked.some((x) => rule.get(x) === 'fans') ? followedAmong(db, me, asked) : new Set()]);
  return new Set(list.filter((x) => { const r = rule.get(x) || 'everyone'; return r === 'everyone' || (r !== 'none' && (known.has(x) || (r === 'fans' && fanOf.has(x)))); }));
}
/** Why `other` doesn't take messages from `me`, or ''. */
export async function notTaken(db, me, other) {
  if ((await takersOf(db, me, [other])).has(Number(other))) return '';
  const who = (await rulesOf(db, other)).who;
  return who === 'followers' ? 'Only people they follow can message them.' : who === 'fans' ? 'Only their followers can message them.' : 'This account doesn\'t take messages.';
}

/** What each of `tos` is told about a message from `from`: as it is, that someone wants to write, or nothing (unwanted). */
export async function noticesOf(db, tos, from, words, seen) {
  const list = [...new Set((tos || []).map(Number))]; const plain = { body: seen, link: '/chat?id=' + from };
  if (!list.length) return new Map();
  try {
    const known = isOfficial(from) ? new Set(list) : await knownBy(db, from, list); const strange = list.filter((x) => !known.has(x));
    const rows = strange.length ? (await db.select('app_wave_settings', 'select=account_id,hide_unwanted,filter_words&account_id=in.(' + strange.join(',') + ')')) || [] : [];
    const rule = new Map(rows.map((r) => [Number(r.account_id), r]));
    return new Map(list.map((x) => {
      if (known.has(x)) return [x, plain];
      const r = rule.get(x) || {}; return [x, r.hide_unwanted !== false && unwanted(words, r.filter_words || []) ? null : { body: 'Wants to send you a message', link: '/message-requests' }];
    }));
  } catch { return new Map(list.map((x) => [x, plain])); }
}
export const noticeOf = async (db, to, from, words, seen) => (await noticesOf(db, [to], from, words, seen)).get(Number(to)) || null;
/** Something that would tell them it was seen (a reaction, a vote, opening what's seen once) waits for the request to be accepted. */
export const stillAsking = async (db, me, other) => (await requestsAmong(db, me, [other])).has(Number(other));
export const ACCEPT_FIRST = 'Accept the request first.';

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
