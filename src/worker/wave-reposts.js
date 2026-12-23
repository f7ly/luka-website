// Reposts: who sent a wave on (the people you follow first) with what they said, a heart on each, and
// which waves offer "Repost to followers" by themselves. And the feeds of a city and of the community.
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

export async function handleReposts({ path, method, request, db, me, reply, fail, body, faces, blockedWith, settingsOf, myFollows, canSee, allowed }) {
  const offered = path.match(/^\/api\/app\/w\/waves\/(\d+)\/repost-offer$/);
  if (offered && method === 'POST') {
    if (!me) return reply({ ok: true });
    const took = (await body(request)).took === true;
    if (took) await db.update('app_repost_prompts', 'account_id=eq.' + me + '&wave_id=eq.' + Number(offered[1]), { took: true }, { returning: false }).catch(() => {});
    else await db.upsert('app_repost_prompts', [{ account_id: me, wave_id: Number(offered[1]) }], { onConflict: 'account_id,wave_id', ignoreDuplicates: true, returning: false }).catch(() => {});
    return reply({ ok: true });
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
  const rows = (await db.select('app_wave_reposts', 'select=account_id,created_at,note&wave_id=eq.' + id + '&order=created_at.desc&limit=300').catch(() => [])) || [];
  const [blocked, f, conf, hearts] = await Promise.all([blockedWith(), myFollows(), settingsOf(rows.map((r) => r.account_id)),
    rows.length ? db.select('app_repost_likes', 'select=owner_id,account_id&wave_id=eq.' + id + '&limit=5000').then((r) => r || []).catch(() => []) : []]);
  // A private account's repost is for its followers.
  const open = rows.filter((r) => { const x = Number(r.account_id); return x === me || (!blocked.has(x) && (!conf(x).private || f.people.has(x))); });
  const face = await faces(open.map((r) => r.account_id));
  const items = open.map((r) => { const x = Number(r.account_id); const p = face(x); return p && { person: p, at: r.created_at, note: r.note || '', mine: x === me, following: f.people.has(x), likes: hearts.filter((h) => Number(h.owner_id) === x).length, liked: hearts.some((h) => Number(h.owner_id) === x && Number(h.account_id) === me) }; }).filter(Boolean)
    .sort((a, b) => Number(b.mine) - Number(a.mine) || Number(b.following) - Number(a.following));
  return reply({ total: items.length, following: items.filter((x) => x.following).length, items: items.slice(0, 100) });
}

// Cities people write in either language, so "جدة" and "Jeddah" are the same place.
const CITIES = [['Jeddah', 'جدة', 'جده', 'Jiddah'], ['Riyadh', 'الرياض', 'Ar Riyad'], ['Mecca', 'مكة', 'مكه', 'Makkah', 'Makkah al Mukarramah'], ['Medina', 'المدينة المنورة', 'المدينه', 'Madinah', 'Al Madinah'], ['Dammam', 'الدمام', 'Ad Dammam'], ['Khobar', 'الخبر', 'Al Khobar', 'Al Khubar'], ['Taif', 'الطائف', 'الطايف', "At Ta'if"], ['Tabuk', 'تبوك'], ['Abha', 'أبها', 'ابها'], ['Khamis Mushait', 'خميس مشيط', 'Khamis Mushayt'], ['Najran', 'نجران'], ['Jazan', 'جازان', 'جيزان', 'Jizan'], ['Hail', 'حائل', 'حايل', "Ha'il"], ['Buraydah', 'بريدة', 'بريده', 'Buraidah'], ['Yanbu', 'ينبع'], ['Al Ahsa', 'الأحساء', 'الاحساء', 'Hofuf', 'Al Hufuf'], ['Jubail', 'الجبيل', 'Al Jubail'], ['Sharurah', 'شرورة', 'شروره'],
  ['Dubai', 'دبي'], ['Abu Dhabi', 'أبوظبي', 'ابوظبي'], ['Sharjah', 'الشارقة', 'الشارقه'], ['Kuwait City', 'الكويت', 'Kuwait'], ['Doha', 'الدوحة', 'الدوحه', 'قطر'], ['Manama', 'المنامة', 'المنامه', 'البحرين'], ['Muscat', 'مسقط'], ['Cairo', 'القاهرة', 'القاهره'], ['Amman', 'عمّان', 'عمان'], ['Baghdad', 'بغداد'], ["Sana'a", 'صنعاء', 'Sanaa'], ['Aden', 'عدن']];
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
/** The city a request came from: its names. Nothing about it is kept. */
export function cityOf(request) {
  const c = String(request.cf?.city || '').trim();
  if (!c) return null;
  const known = CITIES.find((n) => n.some((x) => same(x, c)));
  return known ? { en: known[0], ar: known[1], all: known } : { en: c, ar: c, all: [c] };
}
