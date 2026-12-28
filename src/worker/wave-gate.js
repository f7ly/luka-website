// The gate: a new wave is only its maker's until it has been checked (its file, its pictures and words
// against the rules, its sound). Sound: it goes out to everyone. Against the rules: it's taken down by
// itself, and its maker sees why and can only delete it.
import { followedAmong } from './ties.js';
import { likeName, mentionsOf } from './names.js';
import { ringWave } from './live-changes.js';
import { noteStrike } from './judge.js';
import { bellsFor } from './bells.js';
import { systemNote } from './system-notes.js';
import { whoSees } from './wave-seen-by.js';

const LATE = 15 * 60e3; // a check that can't be made doesn't hold a wave longer than this
const passed = (r) => r === 'ok';
const doubtful = (r) => String(r || '').startsWith('maybe:');
const against = (r) => Boolean(r) && !['ok', 'cover'].includes(r) && !doubtful(r);
/** What `check_rules` says after a look: broken for sure, 'maybe:' with what's doubtful, or `fine`. */
export const verdict = (seen, fine) => (seen.hits.length ? seen.hits.join(',') : seen.maybe.length ? 'maybe:' + seen.maybe.join(',') : fine).slice(0, 80);

/** Moves a wave on from what's known about it; gives its state. */
export async function settleWave(db, id, env = null) {
  const w = ((await db.select('app_waves', 'select=id,kind,account_id,status,caption,overlays,visibility,people,people_asked,reply_comment_id,created_at,gate_at,content_checked_at,check_file,check_rules,poster_path,tell_out&id=eq.' + Number(id) + '&limit=1')) || [])[0];
  if (!w || !['checking', 'live', 'scheduled', 'processing'].includes(w.status)) return w?.status || null;
  const why = against(w.check_rules) ? w.check_rules : w.check_file === 'bad' ? 'file' : '';
  if (why) {
    const down = await db.update('app_waves', 'id=eq.' + Number(w.id) + '&status=in.(checking,live,scheduled,processing)', { status: 'blocked', publish_at: null });
    if (down?.length) {
      if (why !== 'file') await db.insert('app_wave_reports', { wave_id: Number(w.id), reporter_id: null, reason: 'auto: ' + why }, { returning: false }).catch(() => {});
      await systemNote(db, w.account_id, why === 'file' ? 'waveBroken' : 'waveDown', { why, waveId: Number(w.id) }, { link: (why === 'file' ? '/wave?id=' : '/wave-appeal?id=') + Number(w.id), cover: w.poster_path || null });
      if (why !== 'file') await noteStrike(db, w.account_id);
    }
    return 'blocked';
  }
  // Doubtful: only its maker sees it until a person has looked (LuKa Studio › Waves).
  if (doubtful(w.check_rules)) {
    const held = await db.update('app_waves', 'id=eq.' + Number(w.id) + '&status=in.(checking,live,scheduled)', { status: 'review', publish_at: null });
    if (held?.length) {
      await db.insert('app_wave_reports', { wave_id: Number(w.id), reporter_id: null, reason: 'auto? ' + w.check_rules.slice(6) }, { returning: false }).catch(() => {});
      await systemNote(db, w.account_id, 'waveHeld', { why: w.check_rules.slice(6), waveId: Number(w.id) }, { link: '/wave?id=' + Number(w.id), cover: w.poster_path || null });
    }
    return held?.length ? 'review' : w.status;
  }
  if (w.status !== 'checking') return w.status;
  const ready = passed(w.check_rules) && (w.kind === 'photo' || w.content_checked_at);
  if (!ready && Date.now() - Date.parse(w.gate_at || w.created_at) < LATE) return 'checking';
  const out = await db.update('app_waves', 'id=eq.' + Number(w.id) + '&status=eq.checking', { status: 'live' });
  // One that was scheduled: its maker hears it's posted now that it is.
  if (out?.length && w.tell_out) await systemNote(db, w.account_id, 'wavePosted', { waveId: Number(w.id) }, { link: '/wave?id=' + Number(w.id), cover: w.poster_path || null });
  if (out?.length) { await tellPeople(db, w).catch(() => {}); if (env) await ringWave(env, db, w).catch(() => {}); }
  return 'live';
}

/** Every few minutes: the ones still at the gate. */
export async function settleWaiting(db, env = null) {
  const rows = (await db.select('app_waves', 'select=id&status=eq.checking&order=id.asc&limit=40').catch(() => [])) || [];
  for (const r of rows) await settleWave(db, r.id, env).catch(() => {});
  return rows.length;
}

/** Once it's out: people tagged or mentioned in it, and whoever's comment it answers, are told. */
export async function tellPeople(db, w) {
  const me = Number(w.account_id); const link = '/wave?id=' + Number(w.id);
  // In the words under it, or the ones on the picture.
  const names = mentionsOf([w.caption, ...(Array.isArray(w.overlays) ? w.overlays : []).map((o) => o?.text)].filter(Boolean).join(' '));
  const [maker, blocks, named, answered, asked] = await Promise.all([
    db.select('app_listeners', 'select=name&id=eq.' + me + '&limit=1').then((r) => r?.[0]?.name || 'Someone'),
    db.select('app_message_blocks', 'select=blocker_id,blocked_id&or=(blocker_id.eq.' + me + ',blocked_id.eq.' + me + ')').then((r) => new Set((r || []).map((b) => Number(Number(b.blocker_id) === me ? b.blocked_id : b.blocker_id)))),
    // Only you can see it: nobody is told. An artist is called by their page's name: whoever runs it is told.
    names.length && w.visibility !== 'me' ? Promise.all([
      db.select('app_listeners', 'select=id&or=(' + names.map((n) => 'username.ilike.' + likeName(n)).join(',') + ')').then((r) => (r || []).map((p) => Number(p.id))),
      db.select('app_artists', 'select=account_id&listener_page=eq.0&account_id=not.is.null&or=(' + names.flatMap((n) => ['username.ilike.' + likeName(n), 'wave_username.ilike.' + likeName(n)]).join(',') + ')').then((r) => (r || []).map((a) => Number(a.account_id))),
    ]).then((all) => [...new Set(all.flat())]) : [],
    w.reply_comment_id ? db.select('app_wave_comments', 'select=account_id&id=eq.' + Number(w.reply_comment_id) + '&limit=1').then((r) => Number(r?.[0]?.account_id) || 0) : 0,
    db.select('app_wave_partners', 'select=account_id&wave_id=eq.' + Number(w.id) + '&joined=eq.false').then((r) => (r || []).map((x) => Number(x.account_id))).catch(() => []),
  ]);
  const mentioned = named.filter((x) => x !== me && !blocks.has(x));
  const [rules, fans] = mentioned.length ? await Promise.all([
    db.select('app_wave_settings', 'select=account_id,mentions&account_id=in.(' + mentioned.join(',') + ')').then((r) => new Map((r || []).map((x) => [Number(x.account_id), x.mentions]))),
    followedAmong(db, me, mentioned),
  ]) : [new Map(), new Set()];
  // Nobody hears of a wave they can't open.
  const sees = await whoSees(db, w, [...mentioned, ...(w.people || []), ...(w.people_asked || []), ...asked, answered]);
  const list = [
    ...asked.filter((x) => x !== me && !blocks.has(x) && sees.has(x)).map((x) => ({ title: 'You were tagged', body: maker + ' wants to share a wave with you', listener_id: x })),
    ...(w.visibility === 'me' ? [] : (w.people || []).map(Number).filter((x) => x && !blocks.has(x) && sees.has(x)).map((x) => ({ title: 'You were tagged', body: maker + ' tagged you in a wave', listener_id: x }))),
    ...(w.visibility === 'me' ? [] : (w.people_asked || []).map(Number).filter((x) => x && !blocks.has(x) && sees.has(x)).map((x) => ({ title: 'You were tagged', body: maker + ' wants to tag you in a wave', listener_id: x }))),
    ...mentioned.filter((x) => sees.has(x)).filter((x) => rules.get(x) !== 'none' && (rules.get(x) !== 'followers' || fans.has(x))).map((x) => ({ title: 'You were mentioned', body: maker + ' mentioned you in a wave', listener_id: x })),
    ...(answered && !blocks.has(answered) && sees.has(answered) ? [{ title: 'New reply to your comment', body: maker + ' answered your comment with a wave', listener_id: answered }] : []),
  ].map((a) => ({ ...a, body: a.body.slice(0, 140), link }));
  if (list.length) await db.insert('app_alerts', list, { returning: false });
  // Whoever turned their bell on.
  const rung = await bellsFor(db, w, { blocks, told: new Set(list.map((a) => a.listener_id)) }).catch(() => []);
  const body = (maker + ' posted a new wave').slice(0, 140);
  for (let i = 0; i < rung.length; i += 500) await db.insert('app_alerts', rung.slice(i, i + 500).map((x) => ({ title: 'New wave', body, listener_id: x, link, note: { kind: 'newWave', data: { name: maker, title: 'New wave', body } } })), { returning: false });
}
