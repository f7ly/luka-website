// Notes: a few words (and a song, if you like) over your picture for a day. Yours is one at a time; who sees it is up to
// you: everyone, your followers, or your close friends.
import { profileLook } from './judge.js';

const DAY = 864e5; const nums = (rows, k) => [...new Set((rows || []).map((r) => Number(r[k])).filter(Boolean))];
const COLS = 'select=account_id,body,track_id,audience,created_at,expires_at';
const out = (n) => ({ body: n.body, trackId: Number(n.track_id) || null, at: n.created_at, until: n.expires_at });
export async function handleNotes({ path, method, request, env, db, me, reply, fail, text, body, faces, blockedWith, settingsOf, myFollows, allowed }) {
  const oneX = path.match(/^\/api\/app\/w\/notes\/of\/(\d+)$/);
  if (path !== '/api/app/w/notes' && !oneX) return null;
  if (!me) return oneX ? reply({ note: null }) : fail('Sign in first.', 401);
  const live = '&expires_at=gt.' + encodeURIComponent(new Date().toISOString());
  if (path === '/api/app/w/notes' && method === 'PUT') {
    const data = await body(request); const said = text(data.body, 60); const track = Number(data.trackId) || null;
    if (!said && !track) return fail('Write a few words.');
    if (!(await allowed('note', 30, 1440))) return fail('That’s a lot of notes today. Try again tomorrow.', 429);
    const no = said ? await profileLook(env, db, me, { words: said }) : ''; if (no) return fail(no);
    const row = { account_id: me, body: said, track_id: track, audience: ['everyone', 'followers', 'close'].includes(data.audience) ? data.audience : 'everyone', created_at: new Date().toISOString(), expires_at: new Date(Date.now() + DAY).toISOString() };
    await db.upsert('app_notes', [row], { onConflict: 'account_id', returning: false });
    return reply({ note: { ...out(row), audience: row.audience } });
  }
  if (path === '/api/app/w/notes' && method === 'DELETE') { await db.remove('app_notes', 'account_id=eq.' + me, { returning: false }); return reply({ ok: true }); }
  if (method !== 'GET') return fail('Not found.', 404);
  const [f, blocked] = await Promise.all([myFollows(), blockedWith()]);
  // Following an artist is following the account that runs the page.
  const follows = async (ids) => {
    const pages = f.artists.size ? nums(await db.select('app_artists', 'select=account_id&listener_page=eq.0&account_id=' + (ids ? 'in.(' + ids.join(',') + ')' : 'not.is.null') + '&id=in.(' + [...f.artists].slice(0, 400).join(',') + ')').catch(() => []), 'account_id') : [];
    return new Set([...f.people, ...pages]);
  };
  const seen = async (rows, mine) => {
    const others = rows.filter((n) => Number(n.account_id) !== me); const ids = nums(others, 'account_id');
    const [conf, close] = await Promise.all([settingsOf(ids), others.some((n) => n.audience === 'close') ? db.select('app_close_friends', 'select=owner_id&friend_id=eq.' + me + '&owner_id=in.(' + ids.join(',') + ')').then((r) => new Set(nums(r, 'owner_id'))).catch(() => new Set()) : new Set()]);
    return rows.filter((n) => { const o = Number(n.account_id); if (o === me) return true; if (blocked.has(o)) return false; if (n.audience === 'close') return close.has(o); return mine.has(o) || (n.audience === 'everyone' && !conf(o).private); });
  };
  if (oneX) {
    const id = Number(oneX[1]); const rows = (await db.select('app_notes', COLS + '&account_id=eq.' + id + live + '&limit=1').catch(() => [])) || [];
    if (!rows.length) return reply({ note: null });
    const ok = (await seen(rows, id === me ? new Set() : await follows([id])))[0];
    return reply({ note: ok ? { ...out(ok), ...(id === me ? { audience: ok.audience } : {}) } : null });
  }
  const mine = await follows(null); const ids = [me, ...[...mine].filter((x) => x !== me)].slice(0, 500);
  const rows = await seen((await db.select('app_notes', COLS + '&account_id=in.(' + ids.join(',') + ')' + live + '&order=created_at.desc&limit=60').catch(() => [])) || [], mine);
  const face = await faces(nums(rows, 'account_id')); const own = rows.find((n) => Number(n.account_id) === me);
  return reply({ mine: own ? { ...out(own), audience: own.audience } : null, notes: rows.filter((n) => Number(n.account_id) !== me).map((n) => ({ ...out(n), person: face(n.account_id) })).filter((n) => n.person?.name) });
}
