// The gate: a new wave is only its maker's until it has been checked (its file, its pictures and words
// against the rules, its sound). Sound: it goes out to everyone. Against the rules: it's taken down by
// itself, and its maker sees why and can only delete it.

const RULES = {
  nudity: 'Do the pictures show nudity or sexual content?',
  gore: 'Do the pictures show graphic violence, gore, or self-harm?',
  hate: 'Do the pictures show hate symbols or extremist propaganda?',
};
/** Looks at pictures (data addresses) and words: { done } says whether they could be looked at at all. */
export async function judge(env, images, caption) {
  if (!env.AI || !images.length) return { done: false, hits: [] };
  try {
    const res = await env.AI.run('@cf/cloudflare/clef-omni', {
      model: 'clef-omni',
      state: { task: 'Pictures posted publicly in a music app used by all ages. Judge them against its community rules.', caption: String(caption || '').slice(0, 500) },
      images,
      questions: Object.fromEntries(Object.entries(RULES).map(([k, instructions]) => [k, { type: 'noul', instructions }])),
    });
    const answers = res?.answers || res?.result?.answers;
    if (!answers) return { done: false, hits: [] };
    return { done: true, hits: Object.entries(answers).filter(([k, v]) => RULES[k] && Number(v?.noul) >= 0.85).map(([k]) => k) };
  } catch { return { done: false, hits: [] }; }
}

const LATE = 15 * 60e3; // a check that can't be made doesn't hold a wave longer than this
const passed = (r) => r === 'ok';
const against = (r) => Boolean(r) && !['ok', 'cover'].includes(r);

/** Moves a wave on from what's known about it; gives its state. */
export async function settleWave(db, id) {
  const w = ((await db.select('app_waves', 'select=id,kind,account_id,status,caption,visibility,people,reply_comment_id,created_at,content_checked_at,check_file,check_rules&id=eq.' + Number(id) + '&limit=1')) || [])[0];
  if (!w || !['checking', 'live', 'scheduled', 'processing'].includes(w.status)) return w?.status || null;
  const why = against(w.check_rules) ? w.check_rules : w.check_file === 'bad' ? 'file' : '';
  if (why) {
    const down = await db.update('app_waves', 'id=eq.' + Number(w.id) + '&status=in.(checking,live,scheduled,processing)', { status: 'blocked', publish_at: null });
    if (down?.length) {
      if (why !== 'file') await db.insert('app_wave_reports', { wave_id: Number(w.id), reporter_id: null, reason: 'auto: ' + why }, { returning: false }).catch(() => {});
      await db.insert('app_alerts', { title: 'LuKa Waves', body: why === 'file' ? 'Your wave’s video can’t be played. Delete it and post it again.' : 'Your wave was taken down: it breaks the community rules. Delete it.', listener_id: Number(w.account_id), link: '/wave?id=' + Number(w.id) }, { returning: false }).catch(() => {});
    }
    return 'blocked';
  }
  if (w.status !== 'checking') return w.status;
  const ready = passed(w.check_rules) && (w.kind === 'photo' || w.content_checked_at);
  if (!ready && Date.now() - Date.parse(w.created_at) < LATE) return 'checking';
  const out = await db.update('app_waves', 'id=eq.' + Number(w.id) + '&status=eq.checking', { status: 'live' });
  if (out?.length) await tellPeople(db, w).catch(() => {});
  return 'live';
}

/** Every few minutes: the ones still at the gate. */
export async function settleWaiting(db) {
  const rows = (await db.select('app_waves', 'select=id&status=eq.checking&order=id.asc&limit=40').catch(() => [])) || [];
  for (const r of rows) await settleWave(db, r.id).catch(() => {});
  return rows.length;
}

/** Once it's out: people tagged or mentioned in it, and whoever's comment it answers, are told. */
async function tellPeople(db, w) {
  const me = Number(w.account_id); const link = '/wave?id=' + Number(w.id);
  const names = [...new Set([...String(w.caption || '').matchAll(/@([A-Za-z0-9._]{1,30})/g)].map((m) => m[1].toLowerCase()))].slice(0, 10);
  const [maker, blocks, named, answered] = await Promise.all([
    db.select('app_listeners', 'select=name&id=eq.' + me + '&limit=1').then((r) => r?.[0]?.name || 'Someone'),
    db.select('app_message_blocks', 'select=blocker_id,blocked_id&or=(blocker_id.eq.' + me + ',blocked_id.eq.' + me + ')').then((r) => new Set((r || []).map((b) => Number(Number(b.blocker_id) === me ? b.blocked_id : b.blocker_id)))),
    names.length ? db.select('app_listeners', 'select=id&or=(' + names.map((n) => 'username.ilike.' + encodeURIComponent(n)).join(',') + ')').then((r) => (r || []).map((p) => Number(p.id))) : [],
    w.reply_comment_id ? db.select('app_wave_comments', 'select=account_id&id=eq.' + Number(w.reply_comment_id) + '&limit=1').then((r) => Number(r?.[0]?.account_id) || 0) : 0,
  ]);
  const mentioned = named.filter((x) => x !== me && !blocks.has(x));
  const [rules, fans] = mentioned.length ? await Promise.all([
    db.select('app_wave_settings', 'select=account_id,mentions&account_id=in.(' + mentioned.join(',') + ')').then((r) => new Map((r || []).map((x) => [Number(x.account_id), x.mentions]))),
    db.select('app_people_follows', 'select=follower_id&followee_id=eq.' + me + '&follower_id=in.(' + mentioned.join(',') + ')').then((r) => new Set((r || []).map((x) => Number(x.follower_id)))),
  ]) : [new Map(), new Set()];
  const list = [
    ...(w.visibility === 'me' ? [] : (w.people || []).map(Number).filter((x) => x && x !== me && !blocks.has(x)).map((x) => ({ title: 'You were tagged', body: maker + ' tagged you in a wave', listener_id: x }))),
    ...mentioned.filter((x) => rules.get(x) !== 'none' && (rules.get(x) !== 'followers' || fans.has(x))).map((x) => ({ title: 'You were mentioned', body: maker + ' mentioned you in a wave', listener_id: x })),
    ...(answered && answered !== me && !blocks.has(answered) ? [{ title: 'New reply to your comment', body: maker + ' answered your comment with a wave', listener_id: answered }] : []),
  ].map((a) => ({ ...a, body: a.body.slice(0, 140), link }));
  if (list.length) await db.insert('app_alerts', list, { returning: false });
}
