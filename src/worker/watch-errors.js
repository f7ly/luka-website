import { ownersOf } from './labels.js';
import { createSupabase } from './supabase-db.js';
import { systemNote } from './system-notes.js';

// New errors in the last hour (kinds not seen before, or crashes and server failures happening a lot)
// reach the owner's phone as an alert, so they're fixed before people complain.
export async function watchErrors(env) {
  const db = createSupabase(env);
  const hour = new Date(Date.now() - 3600e3).toISOString();
  const rows = (await db.select('app_errors', 'select=source,message,count,first_at,place,people&last_at=gt.' + hour + '&limit=200').catch(() => [])) || [];
  // Somebody's network dropping is not news; several people's in the same hour may be us.
  const drops = rows.filter((r) => r.source === 'network' && Object.values(r.people || {}).filter((at) => at > hour).length > 1);
  const fresh = rows.filter((r) => r.first_at > hour && r.source !== 'network');
  const loud = rows.filter((r) => (r.source === 'app-crash' || r.source === 'server') && Number(r.count) >= 5);
  if (!fresh.length && !loud.length && !drops.length) return;
  const one = fresh[0] || loud[0]; const top = one ? one.message.slice(0, 90) : 'The network keeps dropping for several people' + (drops[0].place ? ' (' + drops[0].place + ')' : '');
  const body = (fresh.length ? '⚠️ ' + fresh.length + ' new error kinds in the last hour. ' : '⚠️ Errors keep happening. ') + top + ' — LuKa Studio › System health';
  for (const owner of await ownersOf(db)) await systemNote(db, owner, 'text', { title: 'LuKa errors', body: body.slice(0, 180) });
}
