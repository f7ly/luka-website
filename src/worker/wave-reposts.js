// Reposts: who sent a wave on (the people you follow first) with what they said, a heart on each, and
// which waves offer "Repost to followers" by themselves. And the feeds of a city and of the community.
import { SAUDI_CITIES } from './saudi-cities.js';

const nums = (rows, k) => [...new Set((rows || []).map((r) => Number(r[k])).filter(Boolean))];

/** The offer comes up on some waves only: ones people you follow sent on or made, and about one in four
 *  of the rest; about one in eight once the last six offers were all passed on; never the same one twice. */
export async function withNudge(db, waves, me) {
  const open = waves.filter((w) => !w.mine && !w.reposted && (!w.visibility || w.visibility === 'everyone'));
  if (!me || !open.length) return waves;
  const [had, last] = await Promise.all([
    db.select('app_repost_prompts', 'select=wave_id&account_id=eq.' + me + '&wave_id=in.(' + open.map((w) => w.id).join(',') + ')').then((r) => new Set(nums(r, 'wave_id'))).catch(() => new Set()),
    db.select('app_repost_prompts', 'select=took&account_id=eq.' + me + '&order=shown_at.desc&limit=6').then((r) => r || []).catch(() => []),
  ]);
  const every = last.length === 6 && !last.some((x) => x.took) ? 8 : 4;
  const pick = new Set(open.filter((w) => !had.has(Number(w.id)) && ((every === 4 && (w.repostedBy?.length || w.author?.following)) || (Number(w.id) * 2654435761 + me * 97) % every === 0)).map((w) => w.id));
  return waves.map((w) => (pick.has(w.id) ? { ...w, nudge: true } : w));
}

export async function handleReposts({ path, method, request, db, me, reply, fail, body, text, mediaUrl, blockedWith, canSee, allowed, faces, lookAt, ctx, name }) {
  const offered = path.match(/^\/api\/app\/w\/waves\/(\d+)\/repost-offer$/);
  if (offered && method === 'POST') {
    if (!me) return reply({ ok: true });
    const took = (await body(request)).took === true;
    if (took) await db.update('app_repost_prompts', 'account_id=eq.' + me + '&wave_id=eq.' + Number(offered[1]), { took: true }, { returning: false }).catch(() => {});
    else await db.upsert('app_repost_prompts', [{ account_id: me, wave_id: Number(offered[1]) }], { onConflict: 'account_id,wave_id', ignoreDuplicates: true, returning: false }).catch(() => {});
    return reply({ ok: true });
  }
  // A reply under a repost: a heart on it, or gone (by whoever wrote it, or whose repost it is).
  const r = path.match(/^\/api\/app\/w\/reposts\/replies\/(\d+)(\/like)?$/);
  if (r && (method === 'POST' || method === 'DELETE')) {
    if (!me) return fail('Sign in first.', 401);
    const said = ((await db.select('app_repost_replies', 'select=id,wave_id,owner_id,account_id&id=eq.' + Number(r[1]) + '&limit=1').catch(() => [])) || [])[0];
    if (!r[2]) {
      if (method !== 'DELETE') return null;
      if (said && ![Number(said.account_id), Number(said.owner_id)].includes(me)) return fail('Not yours.', 403);
      if (said) await db.remove('app_repost_replies', 'id=eq.' + Number(said.id), { returning: false });
      return reply({ ok: true });
    }
    if (method === 'DELETE') { await db.remove('app_repost_reply_likes', 'reply_id=eq.' + Number(r[1]) + '&account_id=eq.' + me, { returning: false }); return reply({ ok: true }); }
    if (!said || !(await canSee(Number(said.wave_id))) || (await blockedWith()).has(Number(said.account_id))) return fail('This reply is gone.', 404);
    if (!(await allowed('repost-like', 60, 10))) return fail('Slow down a little.', 429);
    await db.upsert('app_repost_reply_likes', [{ reply_id: Number(said.id), account_id: me }], { onConflict: 'reply_id,account_id', ignoreDuplicates: true, returning: false });
    return reply({ ok: true });
  }
  const w = path.match(/^\/api\/app\/w\/waves\/(\d+)\/reposts\/(\d+)\/replies$/);
  if (w && method === 'POST') {
    if (!me) return fail('Sign in first.', 401);
    const wave = Number(w[1]), owner = Number(w[2]); const data = await body(request); const said = text(data.body, 300); const to = Number(data.to) || owner;
    if (!said) return fail('Write a few words.');
    if (!(await canSee(wave))) return fail('This wave is gone.', 404);
    const off = await blockedWith();
    const there = ((await db.select('app_wave_reposts', 'select=account_id&wave_id=eq.' + wave + '&account_id=eq.' + owner + '&limit=1').catch(() => [])) || []).length;
    if (!there || off.has(owner) || off.has(to)) return fail('This repost is gone.', 404);
    if (to !== owner && !((await db.select('app_repost_replies', 'select=id&wave_id=eq.' + wave + '&owner_id=eq.' + owner + '&account_id=eq.' + to + '&limit=1').catch(() => [])) || []).length) return fail('This reply is gone.', 404);
    if (!(await allowed('repost-reply', 8, 1))) return fail('Slow down a little.', 429);
    const made = await db.insert('app_repost_replies', { wave_id: wave, owner_id: owner, account_id: me, to_id: to, body: said }); const row = Array.isArray(made) ? made[0] : made;
    const tell = [...new Set([to, owner])].filter((x) => x !== me);
    if (tell.length) ctx.waitUntil(db.insert('app_alerts', tell.map((x) => ({ title: x === owner ? 'New reply to your repost' : 'New reply to your comment', body: (name + ': ' + said).slice(0, 140), listener_id: x, link: '/wave?id=' + wave + '&reposts=1' })), { returning: false }).catch(() => {}));
    // Looked at like a comment: one that breaks the rules is taken down.
    ctx.waitUntil((async () => { const seen = await lookAt([], said, { kind: 'comment', ref: Number(row?.id) || 0 }); if (seen?.hits?.length) await db.remove('app_repost_replies', 'id=eq.' + Number(row.id), { returning: false }); })().catch(() => {}));
    const face = await faces([me, to]);
    return reply({ reply: { id: Number(row?.id) || 0, person: face(me), to: to === owner ? null : face(to), body: said, at: new Date().toISOString(), mine: true, likes: 0, liked: false } });
  }
  const m = path.match(/^\/api\/app\/w\/waves\/(\d+)\/reposts(?:\/(\d+)\/like)?$/);
  if (!m) return null;
  const id = Number(m[1]);
  if (!(await canSee(id))) return fail('This wave is gone.', 404);
  if (m[2]) {
    if (!me) return fail('Sign in first.', 401);
    const owner = Number(m[2]);
    if (method === 'DELETE') { await db.remove('app_repost_likes', 'wave_id=eq.' + id + '&owner_id=eq.' + owner + '&account_id=eq.' + me, { returning: false }); return reply({ ok: true }); }
    if (method !== 'POST') return null;
    if (!(await allowed('repost-like', 60, 10))) return fail('Slow down a little.', 429);
    const there = ((await db.select('app_wave_reposts', 'select=account_id&wave_id=eq.' + id + '&account_id=eq.' + owner + '&limit=1').catch(() => [])) || []).length;
    if (!there || (await blockedWith()).has(owner)) return fail('This repost is gone.', 404);
    await db.upsert('app_repost_likes', [{ wave_id: id, owner_id: owner, account_id: me }], { onConflict: 'wave_id,owner_id,account_id', ignoreDuplicates: true, returning: false });
    return reply({ ok: true });
  }
  if (method !== 'GET') return null;
  // Yours, the people you follow, then the rest: counted and put in order by the database, a page at a time.
  const q = new URL(request.url).searchParams; const whole = (k, most, not) => Math.max(0, Math.min(most, Math.floor(Number(q.get(k) ?? not)) || 0));
  const skip = whole('skip', 1e6, 0); const got = await db.rpc('app_repost_list', { p_wave: id, p_me: me || 0, p_skip: skip, p_limit: whole('limit', 200, 60) || 60 });
  const all = (Array.isArray(got) ? got[0] : got) || { total: 0, following: 0, items: [] };
  const shown = (p) => (p ? { ...p, avatar: mediaUrl(p.avatar || '') } : null);
  const items = (all.items || []).filter((x) => x.person).map((x) => ({ ...x, person: shown(x.person), replies: (x.replies || []).filter((y) => y.person).map((y) => ({ ...y, person: shown(y.person), to: shown(y.to) })) }));
  return reply({ total: Number(all.total) || 0, following: Number(all.following) || 0, items, more: skip + items.length < Number(all.total) });
}

// Cities people write in either language, so "جدة" and "Jeddah" are the same place.
const ABROAD = [['Dubai', 'دبي'], ['Abu Dhabi', 'أبوظبي', 'ابوظبي'], ['Sharjah', 'الشارقة', 'الشارقه'], ['Kuwait City', 'الكويت', 'Kuwait'], ['Doha', 'الدوحة', 'الدوحه', 'قطر'], ['Manama', 'المنامة', 'المنامه', 'البحرين'], ['Muscat', 'مسقط'], ['Cairo', 'القاهرة', 'القاهره'], ['Amman', 'عمّان', 'عمان'], ['Baghdad', 'بغداد'], ["Sana'a", 'صنعاء', 'Sanaa'], ['Aden', 'عدن']];
const CITIES = [...SAUDI_CITIES, ...ABROAD];
// The big ones are found in what people write too. A small one's name is often a common word (الوجه, بدر), so there only the
// place put on the wave counts, or its name as a tag.
const BIG = 18;
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const shaped = (known) => { const at = SAUDI_CITIES.indexOf(known); return { en: known[0], ar: known[1], all: known, small: at >= BIG }; };
/** The city a request came from: its names. Nothing about it is kept. */
export function cityOf(request) {
  const c = String(request.cf?.city || '').trim();
  if (!c) return null;
  const known = CITIES.find((n) => n.some((x) => same(x, c)));
  return known ? shaped(known) : { en: c, ar: c, all: [c] };
}
/** One picked from the list, by its English name. */
export function cityPicked(name) { const known = SAUDI_CITIES.find((c) => c[0] === String(name || '')); return known ? shaped(known) : null; }
/** What makes a wave from there, for the database. */
export function fromCity(place) {
  const like = (k, n) => k + '.ilike.' + encodeURIComponent('*' + n.replace(/[,()*%"\\]/g, ' ') + '*');
  return place.all.flatMap((n) => (place.small ? [like('location', n), like('caption', '#' + n.replace(/ /g, '_'))] : ['location', 'caption', 'title'].map((k) => like(k, n)))).join(',');
}
