// The same in a chat of two and a group: polls, starred messages, messages sent later, messages that go by themselves
// after a while, and a photo that can be looked at once (between two people only).
import { fileLink } from './closed-files.js';
import { createSupabaseStorage } from './supabase-db.js';
import { ACCEPT_FIRST, noticeOf, notTaken, stillAsking } from './requests.js';
import { tellLive } from './live-notes.js';
import { filesOf, madeOut } from './messages-more.js';

const nums = (list, key) => [...new Set((list || []).map((r) => Number(r[key])).filter(Boolean))];
const ROWS = { chat: 'app_messages', group: 'app_group_messages' };
export const TIMES = [0, 24, 168, 2160];
const spot = (kind, me, id) => (kind === 'group' ? [id, 0] : [Math.min(me, id), Math.max(me, id)]);
export async function timerOf(db, kind, me, id) {
  const [a, b] = spot(kind, me, id);
  return Number(((await db.select('app_chat_timers', 'select=hours&kind=eq.' + kind + '&a=eq.' + a + '&b=eq.' + b + '&limit=1').catch(() => [])) || [])[0]?.hours) || 0;
}
/** What a new message carries when its chat clears itself. */
export const endsAt = async (db, kind, me, id) => { const h = await timerOf(db, kind, me, id); return h ? { expires_at: new Date(Date.now() + h * 36e5).toISOString() } : {}; };
export const stillHere = (m) => !m.expires_at || Date.parse(m.expires_at) > Date.now();

export function pollIn(m) {
  if (m?.kind !== 'poll') return null;
  const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const options = (Array.isArray(m.options) ? m.options : []).map((o) => clean(o, 60)).filter(Boolean).slice(0, 6);
  return options.length >= 2 ? { kind: 'poll', question: clean(m.question, 120), options } : null;
}
/** Each poll among these messages: its counts and your answer. Gives a function that adds them to what's sent out. */
export async function votesOn(db, kind, rows, me) {
  const ids = rows.filter((m) => m.media?.kind === 'poll').map((m) => Number(m.id));
  const all = ids.length ? ((await db.select('app_message_votes', 'select=message_id,account_id,option&kind=eq.' + kind + '&message_id=in.(' + ids.join(',') + ')&limit=5000').catch(() => [])) || []) : [];
  return (m, out) => {
    if (out?.kind !== 'poll') return out;
    const mine = all.filter((v) => Number(v.message_id) === Number(m.id)); const own = mine.find((v) => Number(v.account_id) === me);
    return { ...out, total: mine.length, voted: own ? Number(own.option) : null, results: out.options.map((_, i) => mine.filter((v) => Number(v.option) === i).length) };
  };
}
export const starsOf = async (db, kind, me, ids) => new Set(ids.length ? nums(await db.select('app_message_stars', 'select=message_id&account_id=eq.' + me + '&kind=eq.' + kind + '&message_id=in.(' + ids.join(',') + ')').catch(() => []), 'message_id') : []);

async function dropFiles(env, paths) {
  const list = paths.filter((p) => /^dm\/\d+\//.test(String(p || '')));
  if (list.length) await createSupabaseStorage(env).removeMany(list).catch(() => {});
}

export async function handleChatMore({ path, method, request, env, ctx, db, me, reply, fail, body, text, allowed }) {
  const x = path.match(/^\/api\/app\/s\/more\/(chat|group)\/(\d+)\/(timer|vote|star|later|open)(?:\/(\d+))?$/);
  if (!x) return null;
  const kind = x[1]; const id = Number(x[2]); const what = x[3]; const target = Number(x[4]) || 0; const group = kind === 'group';
  if (!group && id === me) return fail('Pick someone else.');
  const inside = group ? nums(await db.select('app_group_members', 'select=account_id&group_id=eq.' + id + '&limit=200'), 'account_id') : [me, id];
  if (!inside.includes(me)) return fail('You’re not in this group.', 404);
  const ring = () => { if (group) inside.forEach((p) => tellLive(env, ctx, p, { t: 'group', id })); else { tellLive(env, ctx, id, { t: 'message', from: me }); tellLive(env, ctx, me, { t: 'message', from: me, to: id }); } };
  const blocked = async () => !group && ((await db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + me + ',blocked_id.eq.' + id + '),and(blocker_id.eq.' + id + ',blocked_id.eq.' + me + '))&limit=1')) || []).length > 0;

  if (what === 'timer') {
    if (method === 'GET') return reply({ hours: await timerOf(db, kind, me, id) });
    if (method !== 'PUT') return fail('Not found.', 404);
    const hours = Number((await body(request)).hours) || 0; const [a, b] = spot(kind, me, id);
    if (!TIMES.includes(hours)) return fail('Pick one of these.');
    if (await blocked()) return fail('You can\'t send messages to this account.', 403);
    if (!group && (await stillAsking(db, id, me))) return fail('They haven’t accepted your message yet.', 403);
    if (hours) await db.upsert('app_chat_timers', [{ kind, a, b, hours, set_by: me }], { onConflict: 'kind,a,b', returning: false });
    else await db.remove('app_chat_timers', 'kind=eq.' + kind + '&a=eq.' + a + '&b=eq.' + b, { returning: false });
    ring(); return reply({ hours });
  }
  if (what === 'later') {
    if (method === 'GET') return reply({ list: ((await db.select('app_messages_later', 'select=id,body,track_id,send_at&account_id=eq.' + me + '&kind=eq.' + kind + '&to_id=eq.' + id + '&state=eq.waiting&order=send_at.asc&limit=50')) || []).map((r) => ({ id: Number(r.id), body: r.body, trackId: Number(r.track_id) || null, at: r.send_at })) });
    if (method === 'DELETE' && target) { await db.remove('app_messages_later', 'id=eq.' + target + '&account_id=eq.' + me + '&state=eq.waiting', { returning: false }); return reply({ ok: true }); }
    if (method !== 'POST') return fail('Not found.', 404);
    const data = await body(request); const words = text(data.body, 1000); const track = Number(data.track_id) || null; const at = Date.parse(data.at);
    if (!words && !track) return fail('Write a message.');
    if (!(at > Date.now() + 60e3) || at > Date.now() + 90 * 864e5) return fail('Pick a time within the next 90 days.');
    if (await blocked()) return fail('You can\'t send messages to this account.', 403);
    if (!group) { const no = await notTaken(db, me, id); if (no) return fail(no, 403); }
    if (!(await allowed('later', 50, 1440))) return fail('Slow down a little.', 429);
    await db.insert('app_messages_later', { account_id: me, kind, to_id: id, body: words, track_id: track, send_at: new Date(at).toISOString(), state: 'waiting' }, { returning: false });
    return reply({ ok: true });
  }

  // The rest is about one message of this chat.
  const m = target ? ((await db.select(ROWS[kind], 'select=id,from_id,media' + (group ? ',group_id' : ',to_id') + '&id=eq.' + target + '&gone_at=is.null&limit=1')) || [])[0] : null;
  const ours = m && (group ? Number(m.group_id) === id : [me, id].includes(Number(m.from_id)) && [me, id].includes(Number(m.to_id)));
  if (!ours) return fail('This message is gone.', 404);
  if (what === 'star') {
    if (method === 'POST') await db.upsert('app_message_stars', [{ account_id: me, kind, message_id: target }], { onConflict: 'account_id,kind,message_id', ignoreDuplicates: true, returning: false });
    else if (method === 'DELETE') await db.remove('app_message_stars', 'account_id=eq.' + me + '&kind=eq.' + kind + '&message_id=eq.' + target, { returning: false });
    else return fail('Not found.', 404);
    return reply({ ok: true });
  }
  // One made in the camera, brought to the phone ahead of time: its files are given, and it isn't opened by that.
  const ahead = method === 'GET' && what === 'open';
  if (method !== 'POST' && !ahead) return fail('Not found.', 404);
  if (!group && Number(m.from_id) !== me && await stillAsking(db, me, id)) return fail(ACCEPT_FIRST, 403);
  if (what === 'vote') {
    const option = Number((await body(request)).option);
    if (m.media?.kind !== 'poll' || !Number.isInteger(option) || option < 0 || option >= m.media.options.length) return fail('Pick one of these.');
    if (await blocked()) return fail('You can\'t send messages to this account.', 403);
    await db.upsert('app_message_votes', [{ kind, message_id: target, account_id: me, option }], { onConflict: 'kind,message_id,account_id', returning: false });
    ring(); return reply({ ok: true });
  }
  // Looked at once: after its last look its address isn't given again, and the file goes a few minutes after.
  if (group || !m.media?.once || Number(m.from_id) === me) return fail('Not found.', 404);
  // One that may be played again: the first look is noted, the second is the last.
  const mark = m.media.again && !m.media.first ? 'first' : 'opened';
  const had = m.media.kind === 'video' ? 'This video was already opened.' : 'This photo was already opened.';
  if (m.media.opened) return fail(had, 410);
  const origin = new URL(request.url).origin; const link = (p) => origin + fileLink(p);
  const files = { url: link(m.media.path), kind: m.media.kind, w: m.media.w || 0, h: m.media.h || 0, seconds: m.media.seconds || 0, ...(m.media.poster ? { poster: link(m.media.poster) } : {}), ...madeOut(m.media, origin) };
  if (ahead) return reply({ ...files, first: Boolean(m.media.first) });
  // The first look told again, because its answer was lost: not a second one.
  if (m.media.first && (await body(request).catch(() => ({})))?.first) return reply({ ...files, last: false });
  const now = await db.update('app_messages', 'id=eq.' + target + '&media-%3E%3E' + mark + '=is.null', { media: { ...m.media, [mark]: new Date().toISOString() } });
  if (!now?.length) return fail(had, 410);
  ring();
  return reply({ ...files, last: mark === 'opened' });
}

/** Every 5 minutes: what was to be sent by now goes, what has run out goes, and photos looked at once lose their file. */
export async function chatClock(db, env, ctx) {
  const now = new Date().toISOString(); const q = encodeURIComponent(now); let done = 0;
  const due = (await db.select('app_messages_later', 'select=id,account_id,kind,to_id,body,track_id,send_at&state=eq.waiting&send_at=lte.' + q + '&order=send_at.asc&limit=30').catch(() => [])) || [];
  for (const d of due) { let there = false; let taken = false; try {
    // Taken first, so two clocks never send it twice.
    if (!(await db.update('app_messages_later', 'id=eq.' + Number(d.id) + '&state=eq.waiting', { state: 'sent' }))?.length) continue; taken = true;
    const from = Number(d.account_id), to = Number(d.to_id); const name = ((await db.select('app_listeners', 'select=name&id=eq.' + from + '&limit=1')) || [])[0]?.name || 'LuKaWaves';
    const ends = await endsAt(db, d.kind, from, to);
    if (d.kind === 'group') {
      const people = (await db.select('app_group_members', 'select=account_id,muted&group_id=eq.' + to + '&limit=200')) || [];
      if (!people.some((p) => Number(p.account_id) === from)) continue;
      await db.insert('app_group_messages', { group_id: to, from_id: from, body: d.body, track_id: d.track_id, media: null, reply_to: null, ...ends }, { returning: false }); there = true;
      await db.update('app_groups', 'id=eq.' + to, { last_at: now }, { returning: false });
      const rest = people.filter((p) => Number(p.account_id) !== from && !p.muted);
      if (rest.length) await db.insert('app_alerts', rest.map((p) => ({ title: name.slice(0, 80), body: (d.body || '🎵').slice(0, 140), listener_id: Number(p.account_id), link: '/group?id=' + to })), { returning: false }).catch(() => {});
      people.forEach((p) => tellLive(env, ctx, Number(p.account_id), { t: 'group', id: to, from }));
    } else {
      const off = ((await db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + from + ',blocked_id.eq.' + to + '),and(blocker_id.eq.' + to + ',blocked_id.eq.' + from + '))&limit=1')) || []).length;
      if (off || (await notTaken(db, from, to))) continue;
      await db.insert('app_messages', { from_id: from, to_id: to, body: d.body, track_id: d.track_id, ...ends }, { returning: false }); there = true;
      const quiet = await Promise.all([db.select('app_message_marks', 'select=muted&listener_id=eq.' + to + '&other_id=eq.' + from + '&muted=eq.true&limit=1'), db.select('app_restricts', 'select=other_id&account_id=eq.' + to + '&other_id=eq.' + from + '&limit=1')]).then((r) => r.some((l) => l?.length)).catch(() => false);
      const say = quiet ? null : await noticeOf(db, to, from, d.body, d.body || '🎵');
      if (say) await db.insert('app_alerts', { title: name.slice(0, 80), body: say.body.slice(0, 140), listener_id: to, link: say.link }, { returning: false }).catch(() => {});
      tellLive(env, ctx, to, { t: 'message', from }); tellLive(env, ctx, from, { t: 'message', from, to });
    }
    done += 1;
  } catch (e) {
    // It didn't go (the database was busy): it waits for the next time, for a day at most, and the ones after it still go.
    console.error('later: ' + (e?.message || e));
    if (taken && !there && Date.parse(d.send_at) > Date.now() - 864e5) await db.update('app_messages_later', 'id=eq.' + Number(d.id) + '&state=eq.sent', { state: 'waiting' }, { returning: false }).catch(() => {});
  } }
  const files = [];
  for (const table of Object.values(ROWS)) {
    const rows = (await db.select(table, 'select=id,media&gone_at=is.null&expires_at=lte.' + q + '&limit=300').catch(() => [])) || [];
    if (!rows.length) continue;
    files.push(...rows.flatMap((r) => filesOf(r.media)));
    await db.update(table, 'id=in.(' + nums(rows, 'id').join(',') + ')', { body: '', track_id: null, media: null, first_body: null, gone_at: now }, { returning: false });
  }
  const once = 'select=id,media&gone_at=is.null&media-%3E%3Eonce=eq.true&media-%3E%3Epath=not.is.null&media-%3E%3E'; const ago = (ms) => '=lte.' + encodeURIComponent(new Date(Date.now() - ms).toISOString()) + '&limit=100';
  // Opened for the last time a few minutes ago; or opened yesterday and never played again.
  const seen = (await Promise.all([db.select('app_messages', once + 'opened' + ago(3 * 60e3)).catch(() => []), db.select('app_messages', once + 'opened=is.null&media-%3E%3Efirst' + ago(864e5)).catch(() => [])])).flatMap((r) => r || []);
  for (const m of seen) { files.push(...filesOf(m.media)); await db.update('app_messages', 'id=eq.' + Number(m.id), { media: { ...m.media, path: null, poster: null, over: null, opened: m.media.opened || new Date().toISOString() } }, { returning: false }); }
  await dropFiles(env, files.filter(Boolean));
  return done;
}
