// LuKa Studio › Waves › Safety: stories and comments waiting for a person, and what the checks have been
// doing. Taking something down or putting it back tells whoever posted it and whoever reported it.
import { fileLink } from './closed-files.js';
import { clearStrike, logLook, noteStrike } from './judge.js';
import { systemNote } from './system-notes.js';
import { waitingAppeals } from './wave-appeals.js';

const nums = (list, key) => [...new Set((list || []).map((r) => Number(r[key])).filter(Boolean))];

export async function handleSafetyAdmin({ path, method, request, env, db, json, body, manager }) {
  if (path === '/api/admin/app/safety' && method === 'GET') {
    const week = encodeURIComponent(new Date(Date.now() - 7 * 864e5).toISOString());
    const base = (p) => new URL(request.url).origin + fileLink(p);
    const [held, sr, cr, log, scr] = await Promise.all([
      db.select('app_stories', 'select=id,account_id,kind,media_path,poster_path,caption,status,created_at&status=eq.review&order=id.desc&limit=100'),
      db.select('app_story_reports', 'select=story_id,reason&order=id.desc&limit=300'),
      db.select('app_comment_reports', 'select=comment_id,reason&order=id.desc&limit=300'),
      db.select('app_safety_log', 'select=kind,ref_id,account_id,result,rules,scores,model,created_at&created_at=gt.' + week + '&order=id.desc&limit=1000'),
      db.select('app_story_comment_reports', 'select=comment_id,reason&order=created_at.desc&limit=300'),
    ]);
    const more = nums(sr, 'story_id').filter((id) => !(held || []).some((s) => Number(s.id) === id));
    const [reported, comments, underStories] = await Promise.all([
      more.length ? db.select('app_stories', 'select=id,account_id,kind,media_path,poster_path,caption,status,created_at&status=eq.live&id=in.(' + more.join(',') + ')') : [],
      cr?.length ? db.select('app_wave_comments', 'select=id,wave_id,account_id,body,media_path,media_kind,created_at&id=in.(' + nums(cr, 'comment_id').join(',') + ')') : [],
      scr?.length ? db.select('app_story_comments', 'select=id,story_id,account_id,body,created_at&id=in.(' + nums(scr, 'comment_id').join(',') + ')') : [],
    ]);
    const people = [...new Set([...nums(held, 'account_id'), ...nums(reported, 'account_id'), ...nums(comments, 'account_id'), ...nums(underStories, 'account_id'), ...nums(log, 'account_id')])];
    const who = new Map(((people.length ? await db.select('app_listeners', 'select=id,name&id=in.(' + people.join(',') + ')') : []) || []).map((p) => [Number(p.id), p.name]));
    const why = (list, key, id) => [...new Set((list || []).filter((r) => Number(r[key]) === id).map((r) => r.reason || 'other'))].join('، ');
    const rulesOf = (kind, id) => (log || []).find((l) => l.kind === kind && Number(l.ref_id) === id && l.rules)?.rules || '';
    const count = {};
    for (const l of log || []) count[l.result] = (count[l.result] || 0) + 1;
    return json({
      appeals: await waitingAppeals(db, base),
      stories: [...(held || []), ...(reported || [])].map((s) => ({ id: Number(s.id), author: who.get(Number(s.account_id)) || '', media: base(s.media_path), poster: s.poster_path || s.kind === 'photo' ? base(s.poster_path || s.media_path) : '', caption: s.caption || '', status: s.status, why: why(sr, 'story_id', Number(s.id)) || rulesOf('story', Number(s.id)), at: s.created_at })),
      comments: (comments || []).map((c) => ({ id: Number(c.id), waveId: Number(c.wave_id), author: who.get(Number(c.account_id)) || '', body: c.body || '', media: c.media_path && c.media_kind !== 'voice' ? base(c.media_path) : '', why: why(cr, 'comment_id', Number(c.id)), at: c.created_at })),
      storyComments: (underStories || []).map((c) => ({ id: Number(c.id), storyId: Number(c.story_id), author: who.get(Number(c.account_id)) || '', body: c.body || '', media: '', why: why(scr, 'comment_id', Number(c.id)), at: c.created_at })),
      week: { looked: (log || []).length, ok: count.ok || 0, down: count.down || 0, held: count.held || 0, failed: count.failed || 0 },
      log: (log || []).filter((l) => l.result !== 'ok').slice(0, 60).map((l) => ({ kind: l.kind, id: Number(l.ref_id) || null, author: who.get(Number(l.account_id)) || '', result: l.result, rules: l.rules || '', scores: l.scores || {}, at: l.created_at })),
    });
  }
  const one = path.match(/^\/api\/admin\/app\/safety\/(story|comment|story-comment)\/(\d+)$/);
  if (one && method === 'PATCH') {
    if (!manager) return json({ error: 'Only managers can do this.' }, 403);
    const id = Number(one[2]); const remove = Boolean((await body(request)).remove);
    const [table, reports, key] = one[1] === 'story' ? ['app_stories', 'app_story_reports', 'story_id'] : one[1] === 'comment' ? ['app_wave_comments', 'app_comment_reports', 'comment_id'] : ['app_story_comments', 'app_story_comment_reports', 'comment_id'];
    const row = ((await db.select(table, 'select=*&id=eq.' + id + '&limit=1')) || [])[0];
    const by = nums(await db.select(reports, 'select=reporter_id&' + key + '=eq.' + id + '&limit=500'), 'reporter_id');
    if (row) {
      if (one[1] === 'story') {
        if (!remove) await db.rpc('app_full_let_go', { p_kind: 'story', p_ref: id }).catch(() => null);
        await db.update(table, 'id=eq.' + id, remove ? { status: 'removed' } : { status: 'live' }, { returning: false });
        if (remove) await systemNote(db, row.account_id, 'storyDown', {}, { cover: row.poster_path || null });
        else if (row.status === 'review') await systemNote(db, row.account_id, 'storyBack', {}, { cover: row.poster_path || null });
      } else if (remove) {
        await db.remove(table, 'id=eq.' + id, { returning: false });
        await systemNote(db, row.account_id, 'commentDown', { text: String(row.body || '').slice(0, 120) }, row.wave_id ? { link: '/wave?id=' + Number(row.wave_id) } : {});
      }
      if (remove) { await logLook(db, { kind: one[1], ref: id, account: row.account_id, seen: { hits: ['person'] }, result: 'down' }); if (one[1] === 'story') await noteStrike(db, row.account_id); }
      else await clearStrike(db, one[1], id);
    }
    await db.remove(reports, key + '=eq.' + id, { returning: false });
    for (const r of by) await systemNote(db, r, 'reportDone', { removed: remove });
    return json({ ok: true });
  }
  return null;
}
