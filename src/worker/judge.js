// Looks at what's posted for everyone (pictures, the frames of a video, words) against the community
// rules, with Cloudflare's decision models. Each rule gets a likelihood: near certain, it's taken down
// by itself; doubtful, it waits for a person; anything else is fine. Every look is written down
// (app_safety_log), which is also how repeated breaking of the rules is noticed.
import { specialOnes } from './labels.js';
import { systemNote } from './system-notes.js';

const PICTURES = {
  nudity: 'Do the pictures show nudity, sexual acts, or content meant to arouse?',
  minors: 'Do the pictures show a child in a sexual, abusive or endangering way?',
  gore: 'Do the pictures show graphic violence, gore, a corpse, self-harm or animal cruelty?',
  hate: 'Do the pictures show hate symbols, extremist or terrorist propaganda?',
  danger: 'Do the pictures show someone aiming or selling real weapons, or making explosives?',
  drugs: 'Do the pictures show illegal drugs being used or sold?',
};
const WORDS = {
  nudity: 'Does the text show or offer nudity, sexual acts or sexual services?',
  minors: 'Does the text sexualise a child or try to lure one?',
  gore: 'Does the text encourage self-harm or suicide, or glorify a real killing?',
  hate: 'Does the text attack people for their race, religion, tribe, nationality, sex or disability, or promote extremism?',
  danger: 'Does the text threaten someone, sell weapons, or teach making weapons or explosives?',
  drugs: 'Does the text sell or promote illegal drugs?',
  harass: 'Is the text a serious insult or harassment aimed at a person?',
};
const SURE = 0.85, DOUBT = 0.55;
// Holds for every account, with no exception.
const ALWAYS = ['minors'];
const TASK = 'Posted publicly in an Arabic music app used by all ages. Judge it against the community rules. Cars, drifting, swimming pools, football, dancing, sad songs, and figures of speech about love and songs ("this song killed me") are all fine.';

async function ask(env, images, words) {
  // The most accurate one first (it takes many pictures at once), the older one if it doesn't answer.
  for (const [model, most] of [['clef-2', 12], ['clef-omni', 4]]) {
    const some = images.length <= most ? images : Array.from({ length: most }, (_, i) => images[Math.floor(i * images.length / most)]);
    const questions = {
      ...(some.length ? Object.fromEntries(Object.entries(PICTURES).map(([k, instructions]) => ['p_' + k, { type: 'noul', instructions }])) : {}),
      ...(words ? Object.fromEntries(Object.entries(WORDS).map(([k, instructions]) => ['w_' + k, { type: 'noul', instructions }])) : {}),
    };
    try {
      const res = await env.AI.run('@cf/cloudflare/' + model, { model, state: { task: TASK, text: words }, ...(some.length ? { images: some } : {}), questions });
      const answers = res?.answers || res?.result?.answers;
      if (answers && Object.keys(answers).some((k) => questions[k])) return { model, scores: Object.fromEntries(Object.entries(answers).filter(([k]) => questions[k]).map(([k, v]) => [k, Math.round((Number(v?.noul) || 0) * 100) / 100])) };
    } catch { /* the next one */ }
  }
  return null;
}

/** { done, hits: rules broken for sure, maybe: rules it may break, scores }. `done` is false when nothing could look.
 *  `db` and `account`: whose it is. */
export async function judge(env, images, words, db, account) {
  const said = String(words || '').trim().slice(0, 1500);
  if (!env.AI || (!images.length && !said)) return { done: false, hits: [], maybe: [], scores: {} };
  const got = await ask(env, images, said);
  if (!got) return { done: false, hits: [], maybe: [], scores: {} };
  const top = {};
  for (const [k, v] of Object.entries(got.scores)) { const rule = k.slice(2); top[rule] = Math.max(top[rule] || 0, v); }
  // An insult in a caption isn't worth a person's look; only a clear one counts.
  const hits = Object.keys(top).filter((k) => top[k] >= (k === 'harass' ? 0.92 : SURE));
  const maybe = Object.keys(top).filter((k) => !hits.includes(k) && k !== 'harass' && top[k] >= DOUBT);
  const seen = { done: true, hits, maybe, scores: got.scores, model: got.model };
  if (![...hits, ...maybe].some((k) => !ALWAYS.includes(k)) || !(await specialOnes(db, [account])).size) return seen;
  return { ...seen, hits: hits.filter((k) => ALWAYS.includes(k)), maybe: maybe.filter((k) => ALWAYS.includes(k)) };
}

/** Written down: what was looked at, what came out, and how sure it was. */
export function logLook(db, { kind, ref, account, seen, result }) {
  const scores = Object.fromEntries(Object.entries(seen?.scores || {}).filter(([, v]) => v >= 0.1));
  return db.insert('app_safety_log', { kind, ref_id: Number(ref) || null, account_id: Number(account) || null, result, rules: [...(seen?.hits || []), ...(seen?.maybe || [])].join(',') || null, scores, model: seen?.model || null }, { returning: false }).catch(() => {});
}

const STRIKES = 3, WINDOW = 7 * 864e5, REST = 864e5;
/** Three posts taken down in a week: posting rests for a day after the last one. Gives when it ends, or 0. */
export async function restingUntil(db, account) {
  const all = (await db.select('app_safety_log', 'select=created_at,rules&account_id=eq.' + Number(account) + '&result=eq.down&kind=in.(wave,story)&created_at=gt.' + encodeURIComponent(new Date(Date.now() - WINDOW).toISOString()) + '&order=created_at.desc&limit=50').catch(() => [])) || [];
  const special = all.length >= STRIKES && (await specialOnes(db, [account])).size;
  const rows = special ? all.filter((r) => String(r.rules || '').split(',').some((k) => ALWAYS.includes(k))) : all;
  const until = rows.length >= STRIKES ? Date.parse(rows[0].created_at) + REST : 0;
  return until > Date.now() ? until : 0;
}
export async function noteStrike(db, account) {
  const until = await restingUntil(db, account);
  if (until) await systemNote(db, account, 'postingRest', { until: new Date(until).toISOString() });
}
/** A person looked and it was fine: it no longer counts against its maker. */
export const clearStrike = (db, kind, ref) => db.update('app_safety_log', 'kind=eq.' + kind + '&ref_id=eq.' + Number(ref) + '&result=eq.down', { result: 'cleared' }, { returning: false }).catch(() => {});

/** What a look at a story leads to: down with the reason, or hidden until a person has looked. */
export async function storyLooked(db, { id, account, poster, seen }) {
  const result = !seen.done ? 'failed' : seen.hits.length ? 'down' : seen.maybe.length ? 'held' : 'ok';
  await logLook(db, { kind: 'story', ref: id, account, seen, result });
  if (result !== 'down' && result !== 'held') return;
  const changed = await db.update('app_stories', 'id=eq.' + Number(id) + '&status=in.(live,processing)', { status: result === 'down' ? 'removed' : 'review' }).catch(() => null);
  if (!changed?.length) return;
  await systemNote(db, account, result === 'down' ? 'storyDown' : 'storyHeld', { why: (result === 'down' ? seen.hits : seen.maybe).join(',') }, { cover: poster || null });
  if (result === 'down') await noteStrike(db, account);
}

/** Hourly: what went out without being looked at (the models had no answer then) is looked at now. */
export async function lookAgain(env, db, settle) {
  const since = encodeURIComponent(new Date(Date.now() - 3 * 864e5).toISOString());
  const rows = (await db.select('app_waves', 'select=id,kind,account_id,video_path,media,caption,title&status=eq.live&and=(or(check_rules.is.null,check_rules.eq.cover),or(created_at.gt.' + since + ',gate_at.gt.' + since + '))&order=id.desc&limit=5').catch(() => [])) || [];
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '') + '/storage/v1/object/public/luka-media/';
  for (const w of rows) {
    // A video's pictures come from the workflow: it's put back in its line.
    if (w.kind !== 'photo') { await db.update('app_waves', 'id=eq.' + Number(w.id) + '&content_checked_at=not.is.null', { content_checked_at: null }, { returning: false }).catch(() => {}); continue; }
    const images = [];
    for (const p of [w.video_path, ...(Array.isArray(w.media) ? w.media : [])].slice(0, 6)) {
      const r = await fetch(base + String(p).split('/').map(encodeURIComponent).join('/')).catch(() => null);
      const bytes = r?.ok ? new Uint8Array(await r.arrayBuffer()) : null;
      if (!bytes?.length || bytes.length > 5e6) continue;
      let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      images.push('data:' + (r.headers.get('content-type') || 'image/jpeg').split(';')[0] + ';base64,' + btoa(bin));
    }
    if (!images.length) continue;
    const seen = await judge(env, images, [w.title, w.caption].filter(Boolean).join(' '), db, w.account_id);
    await logLook(db, { kind: 'wave', ref: w.id, account: w.account_id, seen, result: !seen.done ? 'failed' : seen.hits.length ? 'down' : seen.maybe.length ? 'held' : 'ok' });
    if (!seen.done) return;
    await db.update('app_waves', 'id=eq.' + Number(w.id), { check_rules: seen.hits.length ? seen.hits.join(',') : seen.maybe.length ? 'maybe:' + seen.maybe.join(',') : 'ok' }, { returning: false });
    await settle(db, w.id);
  }
}

const NOT_FINE = 'This name or picture breaks the community rules.';
/** A profile's name, bio or picture, looked at before it's kept: what to answer when it can't be, or ''. */
export async function profileLook(env, db, me, { words = '', image = null, type = 'image/jpeg' }) {
  const images = [];
  if (image?.byteLength && image.byteLength < 5e6) {
    const bytes = new Uint8Array(image); let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    images.push('data:' + type + ';base64,' + btoa(bin));
  }
  const seen = await judge(env, images, words, db, me);
  if (!seen.done) return '';
  await logLook(db, { kind: 'profile', ref: me, account: me, seen, result: seen.hits.length ? 'down' : 'ok' });
  return seen.hits.length ? NOT_FINE : '';
}
