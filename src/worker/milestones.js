// Reaching a round number: followers, or a wave's views. Told once each.
import { systemNote } from './system-notes.js';

const STEPS = [100, 500, 1e3, 5e3, 1e4, 5e4, 1e5, 5e5, 1e6, 5e6, 1e7];
export const stepOf = (n) => [...STEPS].reverse().find((s) => n >= s) || 0;
export async function watchMilestones(db) {
  const month = encodeURIComponent(new Date(Date.now() - 60 * 864e5).toISOString()); let told = 0;
  const [waves, follows, pages] = await Promise.all([
    db.select('app_waves', 'select=id,account_id,views,poster_path&status=eq.live&views=gte.1000&created_at=gt.' + month + '&order=views.desc&limit=400'),
    db.rpc('app_follower_totals', {}), null,
  ]).catch(() => [[], [], null]);
  const now = [...(waves || []).map((w) => ({ account_id: Number(w.account_id), kind: 'views', ref: Number(w.id), level: stepOf(Number(w.views)), cover: w.poster_path })), ...(Array.isArray(follows) ? follows : []).map((f) => ({ account_id: Number(f.account_id), kind: 'followers', ref: 0, level: stepOf(Number(f.n)) }))].filter((x) => x.account_id && x.level);
  if (!now.length) return 0;
  const had = new Map(((await db.select('app_milestones', 'select=account_id,kind,ref,level&limit=5000')) || []).map((r) => [r.kind + r.account_id + ':' + r.ref, Number(r.level)]));
  const fresh = now.filter((x) => x.level > (had.get(x.kind + x.account_id + ':' + x.ref) || 0)); if (!fresh.length) return 0;
  await db.upsert('app_milestones', fresh.map(({ cover, ...x }) => ({ ...x, at: new Date().toISOString() })), { onConflict: 'kind,account_id,ref', returning: false });
  for (const x of fresh.slice(0, 40)) { await systemNote(db, x.account_id, x.kind === 'views' ? 'milestoneViews' : 'milestoneFollowers', { n: x.level }, { link: x.kind === 'views' ? '/wave?id=' + x.ref : '/wave-profile', cover: x.cover || null }); told += 1; }
  return told;
}
