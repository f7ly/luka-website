// What people say under a story: seen, and written, by whoever can open the story. The words that went up with
// it stand as its maker's own first comment (the app puts them there). Yours can be changed for a quarter of an hour.
import { sure } from './blocks.js';
import { filteredBy } from './comment-filter.js';
import { followersAmong } from './ties.js';
import { isOfficial, specialOnes } from './labels.js';
import { tellLive } from './live-notes.js';
import { isRestricted } from './restricts.js';
import { storyFor } from './story-activity.js';
import { systemNote } from './system-notes.js';

const nums = (list, key) => [...new Set((list || []).map((r) => Number(r[key])).filter(Boolean))];
const COLUMNS = 'id,story_id,account_id,body,parent_id,hidden,edited_at,created_at';
export const CHANGE_FOR = 15 * 60e3;

/** Of these stories, the comments this account sees, newest first: story id → rows. */
export async function storySaid(db, stories, { me, blocked, settingsOf }) {
  const of = new Map(stories.map((s) => [Number(s.id), Number(s.account_id)])); const out = new Map(); if (!of.size) return out;
  const all = (await sure(() => db.select('app_story_comments', 'select=' + COLUMNS + '&story_id=in.(' + [...of.keys()].join(',') + ')&order=id.desc&limit=' + (of.size > 1 ? 3000 : 1000)))) || [];
  if (!all.length) return out;
  const owners = [...new Set(all.map((c) => of.get(Number(c.story_id))))].filter((x) => x !== me);
  const [limits, confs, reports] = await Promise.all([
    owners.length ? sure(() => db.select('app_restricts', 'select=account_id,other_id&account_id=in.(' + owners.join(',') + ')&limit=5000')) : [],
    settingsOf(owners),
    db.select('app_story_comment_reports', 'select=comment_id,reporter_id&comment_id=in.(' + nums(all, 'id').join(',') + ')').then((r) => r || []).catch(() => []),
  ]);
  const limited = new Set((limits || []).map((r) => Number(r.account_id) + ':' + Number(r.other_id))); const filters = new Map(owners.map((x) => [x, filteredBy(confs(x))]));
  const by = new Map(); for (const r of reports) by.set(Number(r.comment_id), (by.get(Number(r.comment_id)) || new Set()).add(Number(r.reporter_id)));
  // Reported by three: gone till a person has looked (Special Access: it stays until then).
  const many = all.filter((c) => (by.get(Number(c.id))?.size || 0) >= 3); const kept = await specialOnes(db, many.map((c) => c.account_id));
  const seen = (c) => {
    const who = Number(c.account_id); const owner = of.get(Number(c.story_id)); const said = by.get(Number(c.id));
    if (blocked.has(who) || (c.hidden && !isOfficial(me)) || said?.has(me)) return false;
    if (who === me) return true;
    if ((said?.size || 0) >= 3 && !kept.has(who)) return false;
    return owner === me || (!limited.has(owner + ':' + who) && !filters.get(owner)?.(c.body));
  };
  const on = all.filter(seen); const there = new Set(nums(on, 'id'));
  for (const c of on) { if (c.parent_id && !there.has(Number(c.parent_id))) continue; const k = Number(c.story_id); if (!out.has(k)) out.set(k, []); out.get(k).push(c); }
  return out;
}

const shown = (c, { me, owner, face }) => ({
  id: Number(c.id), body: c.body, at: c.created_at, edited: Boolean(c.edited_at), mine: Number(c.account_id) === me, author: Number(c.account_id) === owner, parentId: Number(c.parent_id) || null,
  ...(Number(c.account_id) === me && Date.now() - Date.parse(c.created_at) < CHANGE_FOR ? { change: true } : {}), ...(c.hidden ? { hidden: true } : {}), person: face(Number(c.account_id)) || { id: Number(c.account_id), name: '', username: '', avatar: '', verified: false },
});

/** For each story: how many, and the last one said (it's shown on the story). */
export async function storyWords(db, stories, { me, blocked, settingsOf, faces }) {
  const said = await storySaid(db, stories, { me, blocked, settingsOf }).catch(() => new Map()); if (!said.size) return new Map();
  const face = await faces([...said.values()].map((l) => Number(l[0].account_id)));
  return new Map([...said].map(([id, l]) => { const p = face(Number(l[0].account_id)); return [id, { comments: l.length, comment: { id: Number(l[0].id), body: l[0].body, name: p?.name || '', avatar: p?.avatar || '' } }]; }));
}

/** May this account write under it: null, or why not. */
async function shut(db, me, s) {
  const owner = Number(s.account_id);
  if (s.allow_replies === false) return 'Comments are off for this story.';
  if (owner === me) return null;
  const rule = ((await sure(() => db.select('app_wave_settings', 'select=story_replies&account_id=eq.' + owner + '&limit=1'))) || [])[0]?.story_replies || 'everyone';
  if (rule === 'off') return 'Comments are off for this story.';
  if (rule === 'followers' && !(await followersAmong(db, me, [owner]).catch(() => new Set())).has(owner)) return 'Only people they follow can comment.';
  return null;
}

/** /stories/ID/comments: what's said under it (GET), or something new (POST). */
export async function handleStorySaid({ method, request, env, ctx, db, me, viewer, s, canSeeStory, reply, fail, text, body, faces, blockedWith, settingsOf, allowed, lookAt, mentionAlert }) {
  const id = Number(s.id); const owner = Number(s.account_id);
  if (!(await canSeeStory())) return fail('This story is gone.', 404);
  if (method === 'GET') {
    const [said, off] = await Promise.all([storySaid(db, [s], { me, blocked: await blockedWith(), settingsOf }), shut(db, me, s)]);
    const rows = said.get(id) || []; const face = await faces([owner, ...nums(rows, 'account_id')]);
    return reply({ comments: rows.map((c) => shown(c, { me, owner, face })), author: face(owner), open: !off });
  }
  if (method !== 'POST') return null;
  const data = await body(request); const message = text(data.body, 500);
  if (!message) return fail('Write a comment.');
  const off = await shut(db, me, s); if (off) return fail(off, 403);
  if (s.status !== 'live') return fail('This story is gone.', 404);
  if (!(await allowed('story-comment', 8, 1))) return fail('Slow down a little.', 429);
  // An answer sits under a comment of this same story, one level deep.
  const under = Number(data.parentId) ? ((await sure(() => db.select('app_story_comments', 'select=id,parent_id,account_id&id=eq.' + Number(data.parentId) + '&story_id=eq.' + id + '&limit=1'))) || [])[0] : null;
  if (Number(data.parentId) && !under) return fail('This comment is gone.', 404);
  if (under && (await blockedWith()).has(Number(under.account_id))) return fail('This comment is gone.', 404);
  const rows = await db.insert('app_story_comments', { story_id: id, account_id: me, body: message, parent_id: under ? Number(under.parent_id) || Number(under.id) : null });
  const row = Array.isArray(rows) ? rows[0] : rows;
  tellLive(env, ctx, owner, { t: 'story', id });
  const spot = '/story?id=' + id + '&comments=1';
  // (One its owner filters out, or someone they limited: seen by its writer only, nobody hears of it.)
  const quiet = owner !== me && (filteredBy((await settingsOf([owner]))(owner))(message) || (await isRestricted(db, owner, me)));
  if (!quiet) ctx.waitUntil((async () => {
    const say = (to, title) => db.insert('app_alerts', { title, body: ((viewer?.name || viewer?.username || 'Someone') + ': ' + message).slice(0, 140), listener_id: to, link: spot }, { returning: false }).catch(() => {});
    if (owner !== me) await say(owner, 'New comment on your story');
    const other = under ? Number(under.account_id) : 0;
    const told = other && other !== me && other !== owner && !(await blockedWith()).has(other) && !(await isRestricted(db, other, me)) && (await storyFor(db, s, [other])).length > 0;
    if (told) await say(other, 'New reply to your comment');
    await mentionAlert(message, 'mentioned you in a comment', spot, null, async (ids) => storyFor(db, s, ids.filter((x) => x !== other)));
  })());
  if (row?.id) ctx.waitUntil(look({ db, me, id: Number(row.id), message, lookAt }));
  const face = await faces([me]);
  return reply({ comment: shown({ ...row, account_id: me, body: message, created_at: row?.created_at || new Date().toISOString() }, { me, owner, face }) });
}

/** What it says is checked: one that breaks the rules is taken down, and its writer told why. */
async function look({ db, me, id, message, lookAt }) {
  const seen = await lookAt([], message, { kind: 'story-comment', ref: id }); if (!seen.hits.length) return;
  await db.remove('app_story_comments', 'id=eq.' + id, { returning: false }).catch(() => {});
  await systemNote(db, me, 'commentDown', { why: seen.hits.join(','), text: message.slice(0, 120) });
}

/** /stories/comments/ID: change yours, take one away (yours, or under your story), or report it. */
export async function handleStoryComment({ path, method, request, env, ctx, db, me, reply, fail, text, body, lookAt, reported, storyOf }) {
  const at = path.match(/^\/api\/app\/w\/stories\/comments\/(\d+)(\/report)?$/); if (!at || !me) return null;
  const c = ((await sure(() => db.select('app_story_comments', 'select=' + COLUMNS + '&id=eq.' + Number(at[1]) + '&limit=1'))) || [])[0];
  if (!c) return !at[2] && method === 'DELETE' ? reply({ ok: true }) : fail('This comment is gone.', 404);
  const id = Number(c.id); const mine = Number(c.account_id) === me;
  if (at[2]) {
    if (method !== 'POST') return null;
    if (mine) return fail('That’s yours.');
    if (!(await storyOf(Number(c.story_id)))) return fail('This comment is gone.', 404);
    await reported('app_story_comment_reports', { comment_id: id, reporter_id: me, reason: text((await body(request)).reason, 40) || 'other' });
    return reply({ ok: true });
  }
  if (method === 'DELETE') {
    const owner = Number(((await sure(() => db.select('app_stories', 'select=account_id&id=eq.' + Number(c.story_id) + '&limit=1'))) || [])[0]?.account_id);
    if (!mine && owner !== me) return fail('Not yours.', 403);
    await db.remove('app_story_comments', 'or=(id.eq.' + id + ',parent_id.eq.' + id + ')', { returning: false });
    tellLive(env, ctx, owner, { t: 'story', id: Number(c.story_id) });
    return reply({ ok: true });
  }
  if (method === 'PATCH') {
    if (!mine) return fail('Not yours.', 403);
    if (Date.now() - Date.parse(c.created_at) >= CHANGE_FOR) return fail('It can’t be changed any more.', 403);
    const message = text((await body(request)).body, 500); if (!message) return fail('Write a comment.');
    if (!(await storyOf(Number(c.story_id)))) return fail('This story is gone.', 404);
    await db.update('app_story_comments', 'id=eq.' + id, { body: message, edited_at: new Date().toISOString() }, { returning: false });
    ctx.waitUntil(look({ db, me, id, message, lookAt }));
    return reply({ ok: true });
  }
  return null;
}
