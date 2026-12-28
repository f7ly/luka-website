// Notes: a few words (and a song, if you like) over your picture for a day. Yours is one at a time, and only for
// your friends (you follow each other), or just the close ones among them.
import { songFor } from './song-gate.js';
import { profileLook } from './judge.js';

const DAY = 864e5; const nums = (rows, k) => [...new Set((rows || []).map((r) => Number(r[k])).filter(Boolean))];
const COLS = 'select=account_id,body,track_id,audience,created_at,expires_at';
const out = (n) => ({ body: n.body, trackId: Number(n.track_id) || null, at: n.created_at, until: n.expires_at });
export async function handleNotes({ path, method, request, env, db, me, reply, fail, text, body, faces, allowed }) {
  const oneX = path.match(/^\/api\/app\/w\/notes\/of\/(\d+)$/);
  if (path !== '/api/app/w/notes' && !oneX) return null;
  if (!me) return oneX ? reply({ note: null }) : fail('Sign in first.', 401);
  const live = '&expires_at=gt.' + encodeURIComponent(new Date().toISOString());
  if (path === '/api/app/w/notes' && method === 'PUT') {
    const data = await body(request); const said = text(data.body, 60); const track = Number(data.trackId) && (await songFor(db, Number(data.trackId), 0)) ? Number(data.trackId) : null;
    if (!said && !track) return fail('Write a few words.');
    if (!(await allowed('note', 30, 1440))) return fail('That’s a lot of notes today. Try again tomorrow.', 429);
    const no = said ? await profileLook(env, db, me, { words: said }) : ''; if (no) return fail(no);
    const row = { account_id: me, body: said, track_id: track, audience: data.audience === 'close' ? 'close' : 'friends', created_at: new Date().toISOString(), expires_at: new Date(Date.now() + DAY).toISOString() };
    await db.upsert('app_notes', [row], { onConflict: 'account_id', returning: false });
    return reply({ note: { ...out(row), audience: row.audience } });
  }
  if (path === '/api/app/w/notes' && method === 'DELETE') { await db.remove('app_notes', 'account_id=eq.' + me, { returning: false }); return reply({ ok: true }); }
  if (method !== 'GET') return fail('Not found.', 404);
  // Friends as the database has them: following each other, no block between them, neither paused. Whatever a note was once
  // set to, nobody else sees it.
  const friends = new Set(nums(await db.rpc('app_friend_ids', { p_me: me }).catch(() => []), 'id'));
  const seen = async (rows) => {
    const ids = nums(rows.filter((n) => n.audience === 'close' && Number(n.account_id) !== me), 'account_id');
    const close = ids.length ? await db.select('app_close_friends', 'select=owner_id&friend_id=eq.' + me + '&owner_id=in.(' + ids.join(',') + ')').then((r) => new Set(nums(r, 'owner_id'))).catch(() => new Set()) : new Set();
    return rows.filter((n) => { const o = Number(n.account_id); return o === me || (friends.has(o) && (n.audience !== 'close' || close.has(o))); });
  };
  const own = (n) => ({ ...out(n), audience: n.audience === 'close' ? 'close' : 'friends' });
  if (oneX) {
    const id = Number(oneX[1]); if (id !== me && !friends.has(id)) return reply({ note: null });
    const ok = (await seen((await db.select('app_notes', COLS + '&account_id=eq.' + id + live + '&limit=1').catch(() => [])) || []))[0];
    return reply({ note: ok ? (id === me ? own(ok) : out(ok)) : null });
  }
  const ids = [me, ...friends].slice(0, 500);
  const rows = await seen((await db.select('app_notes', COLS + '&account_id=in.(' + ids.join(',') + ')' + live + '&order=created_at.desc&limit=60').catch(() => [])) || []);
  const face = await faces(nums(rows, 'account_id')); const yours = rows.find((n) => Number(n.account_id) === me);
  return reply({ mine: yours ? own(yours) : null, notes: rows.filter((n) => Number(n.account_id) !== me).map((n) => ({ ...out(n), person: face(n.account_id) })).filter((n) => n.person?.name) });
}
