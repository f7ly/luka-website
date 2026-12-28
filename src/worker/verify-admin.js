// LuKa Studio › Verification, the owner alone. The checks only say what they found: nothing is accepted or refused by itself.
// An ID picture opens with a link good for one minute, for the owner's own session, and every opening is written down. Its
// date of birth is read in the owner's browser; what was read never comes here.
import { badge } from './badge.js';
import { hmac } from './closed-files.js';
import { plain } from './find-names.js';
import { isOfficial, labelsOf } from './labels.js';
import { createSupabaseStorage } from './supabase-db.js';
import { systemNote } from './system-notes.js';
import { dropIdPhoto, noteVerify, REASONS, setVerifyOpen, verifyOpen } from './verify.js';

const one = (rows) => (rows || [])[0] || null;
const list = (p) => p.then((r) => r || []);
const ids = (rows, k = 'account_id') => [...new Set(rows.map((r) => Number(r[k])).filter(Boolean))];
const MINUTE = 60e3;

/** Accounts as Studio shows them. (An artist is their page: its name, picture and mark.) */
async function peopleOf(db, wanted) {
  if (!wanted.length) return new Map();
  const inside = wanted.join(',');
  const [people, pages] = await Promise.all([
    list(db.select('app_listeners', 'select=id,name,username,avatar_url,verified,created_at,owner_account&id=in.(' + inside + ')')),
    list(db.select('app_artists', 'select=id,account_id,name,username,avatar_url,verified,owner&listener_page=eq.0&account_id=in.(' + inside + ')')),
  ]);
  return new Map(people.map((p) => { const a = pages.find((x) => Number(x.account_id) === Number(p.id));
    return [Number(p.id), { id: Number(p.id), name: a?.name || p.name, username: a?.username || p.username || '', avatar: a?.avatar_url || p.avatar_url || '', verified: badge(a) || badge(p), fixed: Boolean(p.owner_account) || isOfficial(p.id), since: p.created_at }]; }));
}

/** A name with look-alike letters written one way: what someone's eye would take for another's. */
const looks = (v) => plain(v).replace(/ /g, '').replace(/0/g, 'o').replace(/[1|]/g, 'l').replace(/i/g, 'l').replace(/5/g, 's').replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/(.)\1+/g, '$1');
function slips(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
/** Whether two names could be taken for one another. */
export function closeNames(a, b) {
  const x = looks(a); const y = looks(b); if (!x || !y) return false;
  if (x === y) return true;
  const short = Math.min(x.length, y.length);
  return (short >= 4 && (x.includes(y) || y.includes(x)) && short / Math.max(x.length, y.length) >= 0.6) || (short >= 5 && slips(x, y, short >= 9 ? 2 : 1) <= (short >= 9 ? 2 : 1));
}
const closeTo = (who, others) => others.find((o) => o.id !== who.id && [who.name, who.username].some((a) => a && [o.name, o.username].some((b) => b && closeNames(a, b)))) || null;
async function markedPeople(db) {
  const [people, pages] = await Promise.all([list(db.select('app_listeners', 'select=id&verified=gt.0&limit=1000')), list(db.select('app_artists', 'select=account_id&listener_page=eq.0&account_id=not.is.null&or=(verified.gt.0,owner.eq.1)&limit=1000'))]);
  return [...(await peopleOf(db, [...new Set([...ids(people, 'id'), ...ids(pages)])])).values()];
}

// ---- What each site says about a link: good, look (see for yourself), or bad (it isn't there). ----
const ask = (url, more = {}) => fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'manual', headers: { accept: 'application/json,text/html', 'user-agent': 'Mozilla/5.0 (compatible; link check)' }, ...more });
const open = { good: { state: 'good', said: 'opens' }, gone: { state: 'bad', said: 'gone' }, look: { state: 'look', said: 'blocked' } };
const byStatus = (r) => (r.ok ? open.good : [404, 410].includes(r.status) ? open.gone : open.look);
export const SITE_CHECKS = {
  async youtube(link, env) {
    if (!env.YOUTUBE_API_KEY) return open.look;
    const m = link.match(/^youtube\.com\/(?:@(.+)|channel\/(UC[\w-]{22})|user\/(.+))$/); if (!m) return open.look;
    const r = await ask('https://www.googleapis.com/youtube/v3/channels?' + new URLSearchParams({ part: 'snippet,statistics', key: env.YOUTUBE_API_KEY, ...(m[1] ? { forHandle: '@' + m[1] } : m[2] ? { id: m[2] } : { forUsername: m[3] }) }));
    if (!r.ok) return open.look;
    const c = (await r.json())?.items?.[0]; if (!c) return open.gone;
    return { state: 'good', said: 'channel', subscribers: c.statistics?.hiddenSubscriberCount ? null : Number(c.statistics?.subscriberCount) || 0, since: String(c.snippet?.publishedAt || '').slice(0, 4) };
  },
  async tiktok(link) {
    const r = await ask('https://www.tiktok.com/oembed?url=' + encodeURIComponent('https://www.' + link));
    // It answers the same way to one that isn't there and to one it won't tell about.
    return r.ok && (await r.json().catch(() => null))?.author_url ? open.good : open.look;
  },
  async instagram(link) {
    const r = await ask('https://www.' + link + '/'); if (r.status >= 300) return byStatus(r);
    // Its sign-in page comes back for any name at all: only a page that names the account counts.
    const page = (await r.text()).slice(0, 400000).toLowerCase(); const name = link.split('/')[1].toLowerCase();
    return page.includes('(&#064;' + name + ')') || page.includes('(@' + name + ')') ? open.good : open.look;
  },
  async spotify(link) {
    if (!link.includes('/artist/')) return open.look;
    return byStatus(await ask('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://' + link)));
  },
};

async function checksFor(db, env, row, who) {
  const id = Number(row.account_id); const links = Object.entries(row.links || {});
  const [sites, others, marked, waves, looked, strikes] = await Promise.all([
    Promise.all(links.map(([site, link]) => SITE_CHECKS[site]?.(link, env).catch(() => open.look))),
    links.length ? list(db.select('app_verify_requests', 'select=account_id,links&status=in.(open,yes)&account_id=neq.' + id + '&limit=2000')) : [],
    markedPeople(db),
    list(db.select('app_waves', 'select=id&account_id=eq.' + id + '&status=eq.removed&removed_at=is.null&limit=100')).catch(() => []),
    list(db.select('app_safety_log', 'select=id&account_id=eq.' + id + '&result=eq.down&limit=100')).catch(() => []),
    list(db.select('app_message_reports', 'select=reporter_id&handled=is.false&reported_id=eq.' + id + '&limit=100')).catch(() => []),
  ]);
  const near = closeTo(who, marked);
  const sharer = (link) => others.find((o) => Object.values(o.links || {}).some((l) => String(l).toLowerCase() === String(link).toLowerCase()));
  const shared = new Map(links.map(([site, link]) => [site, sharer(link)]).filter(([, o]) => o)); const names = await peopleOf(db, ids([...shared.values()]));
  const broke = Math.max(waves.length, looked.length); const days = Math.floor((Date.now() - Date.parse(who.since)) / 864e5);
  return [
    ...links.map(([site, link], i) => { const o = shared.get(site); return { key: site, link: 'https://' + link, ...(o ? { state: 'look', said: 'shared', name: names.get(Number(o.account_id))?.username || '' } : sites[i] || open.look) }; }),
    { key: 'name', ...(near ? { state: 'look', said: 'near', name: near.username || near.name } : { state: 'good', said: 'alone' }) },
    { key: 'broke', ...(broke || strikes.length ? { state: 'look', said: broke ? 'broke' : 'reported', n: broke || new Set(strikes.map((s) => Number(s.reporter_id))).size } : { state: 'good', said: 'none' }) },
    { key: 'since', state: days < 7 ? 'look' : 'good', said: 'since', at: who.since },
  ];
}

const ticketOf = (env, id, path, until) => hmac(String(env.SESSION_SECRET || '') + ':id-photo:v1', id + '\n' + path + '\n' + until);

export async function handleVerifyAdmin({ path, method, request, env, db, role, by = 'owner', json, later, bump }) {
  if (!/^\/api\/admin\/verify(\/|$)/.test(path)) return null;
  if (role !== 'owner') return json({ error: 'Only the owner can do this.' }, 403);
  const storage = createSupabaseStorage(env); const rest = path.slice(17); const data = method === 'POST' ? await request.json().catch(() => ({})) : {};
  const rowOf = async (id) => one(await db.select('app_verify_requests', 'select=*&id=eq.' + Number(id) + '&limit=1'));

  if (rest === '/count' && method === 'GET') return json({ n: (await list(db.select('app_verify_requests', 'select=id&status=eq.open&limit=1000'))).length });
  if (rest === '' && method === 'GET') {
    const [isOpen, rows, log, reports, marked] = await Promise.all([verifyOpen(db),
      list(db.select('app_verify_requests', 'select=id,account_id,kind,was,created_at&status=eq.open&order=id.asc&limit=200')),
      list(db.select('app_verify_log', 'select=id,account_id,act,by_who,reason,created_at&order=id.desc&limit=100')),
      list(db.select('app_message_reports', 'select=id,reporter_id,reported_id,reasons,note,created_at&handled=is.false&order=id.desc&limit=300')), markedPeople(db)]);
    const people = await peopleOf(db, [...new Set([...ids(rows), ...ids(log), ...ids(reports, 'reporter_id'), ...ids(reports, 'reported_id')])]); const isMarked = new Set(marked.map((m) => m.id));
    // Someone passing for a verified account comes first: said so by the one it looks like, or looking like one.
    const urgent = (r) => { const them = people.get(Number(r.reported_id)); if (!them || them.verified) return null;
      const like = closeTo(them, marked); if (like) return like;
      return isMarked.has(Number(r.reporter_id)) && (r.reasons || []).some((x) => /fake|pretend|نتحل/i.test(x)) ? people.get(Number(r.reporter_id)) : null; };
    return json({ open: isOpen,
      requests: rows.map((r) => ({ id: Number(r.id), kind: r.kind, at: r.created_at, was: r.was, who: people.get(Number(r.account_id)) })).filter((r) => r.who),
      verified: marked.sort((a, b) => a.name.localeCompare(b.name)),
      log: log.map((l) => ({ id: Number(l.id), act: l.act, by: l.by_who, reason: l.reason || '', at: l.created_at, who: people.get(Number(l.account_id)) })),
      reports: reports.map((r) => ({ id: Number(r.id), at: r.created_at, reasons: r.reasons || [], note: r.note || '', by: people.get(Number(r.reporter_id)), who: people.get(Number(r.reported_id)), like: urgent(r) }))
        .filter((r) => r.who).sort((a, b) => Number(Boolean(b.like)) - Number(Boolean(a.like)) || b.id - a.id).slice(0, 100) });
  }
  if (rest === '/open' && method === 'POST') { await setVerifyOpen(db, data.on === true); return json({ ok: true }); }
  const report = rest.match(/^\/reports\/(\d+)$/);
  if (report && method === 'POST') { await db.update('app_message_reports', 'id=eq.' + Number(report[1]), { handled: true }, { returning: false }); return json({ ok: true }); }

  const seen = rest.match(/^\/photo\/(\d+)$/);
  if (seen && method === 'GET') {
    const url = new URL(request.url); const until = Number(url.searchParams.get('until')); const row = await rowOf(seen[1]);
    const right = row?.id_path && row.status === 'open' && until > Date.now() && until <= Date.now() + MINUTE && String(env.SESSION_SECRET || '').length >= 32 && ticketOf(env, row.id, row.id_path, until) === url.searchParams.get('k');
    const file = right ? await storage.download(row.id_path) : null;
    if (!file?.ok) return json({ error: 'Not found.' }, 404);
    return new Response(file.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store, private', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex', 'cross-origin-resource-policy': 'same-origin' } });
  }
  if (rest === '/take' && method === 'POST') {
    const id = Number(data.account); const words = String(data.reason || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!words) return json({ error: 'Write a reason.' }, 400);
    const said = await db.rpc('app_verify_take', { p_account: id, p_reason: words });
    if (said === 'mark') return json({ error: 'This mark can’t be taken.' }, 403);
    if (said !== 'ok') return json({ error: 'Not found.' }, 404);
    await noteVerify(db, id, null, 'taken', by, words);
    await db.update('app_verify_requests', 'account_id=eq.' + id + '&kind=eq.renamed&status=eq.open', { status: 'no', reason: 'own', words, decided_at: new Date().toISOString() }, { returning: false });
    later(systemNote(db, id, 'verifyTaken', { text: words }, { link: '/support' })); later(bump());
    return json({ ok: true });
  }

  const at = rest.match(/^\/(\d+)(\/photo|\/decide)?$/); if (!at) return null;
  const row = await rowOf(at[1]); const who = row ? (await peopleOf(db, [Number(row.account_id)])).get(Number(row.account_id)) : null;
  if (!row || !who) return json({ error: 'Not found.' }, 404);
  if (!at[2] && method === 'GET') {
    const labels = await labelsOf(db, who.id);
    return json({ id: Number(row.id), kind: row.kind, status: row.status, at: row.created_at, was: row.was, who: { ...who, label: labels[0] || '' }, idKind: row.id_kind, photo: Boolean(row.id_path), ageOk: Boolean(row.age_ok), checks: await checksFor(db, env, row, who) });
  }
  if (row.status !== 'open') return json({ error: 'This request has been decided already.' }, 409);
  if (at[2] === '/photo' && method === 'POST') {
    if (!row.id_path) return json({ error: 'Not found.' }, 404);
    // Written down before it opens: with no line in the log it doesn't.
    await noteVerify(db, who.id, row.id, data.read === true ? 'read' : 'opened', by);
    const until = Date.now() + MINUTE;
    return json({ url: `/api/admin/verify/photo/${Number(row.id)}?until=${until}&k=${ticketOf(env, row.id, row.id_path, until)}` });
  }
  if (at[2] === '/decide' && method === 'POST') {
    const now = new Date().toISOString(); const yes = data.yes === true; const ask = row.kind === 'ask';
    const reason = yes ? null : REASONS[data.reason] && data.reason !== 'late' ? data.reason : null;
    if (!yes && !reason) return json({ error: 'Pick a reason.' }, 400);
    const words = String(data.words || '').replace(/\s+/g, ' ').trim().slice(0, 200) || null;
    if (reason === 'own' && !words) return json({ error: 'Write a reason.' }, 400);
    if (!ask && !yes) return json({ error: 'Pick a reason.' }, 400);
    // Yes means someone looked and they're 18; with a no, only if that was said.
    const aged = yes ? ask : reason !== 'young' && reason !== 'id' && (Boolean(row.age_ok) || data.ageOk === true);
    const wait = yes ? 0 : reason === 'own' && data.wait === false ? 0 : REASONS[reason].days;
    const fix = yes || wait ? [] : reason === 'id' ? ['id'] : aged ? ['links'] : ['id', 'links'];
    const patch = { status: yes ? 'yes' : 'no', reason, words: reason === 'own' ? words : null, fix, age_ok: aged, again_at: wait ? new Date(Date.now() + wait * 864e5).toISOString() : null, decided_at: now };
    if (!(await db.update('app_verify_requests', 'id=eq.' + Number(row.id) + '&status=eq.open', patch))?.length) return json({ error: 'This request has been decided already.' }, 409);
    if (yes && ask) {
      let said = null; try { said = await db.rpc('app_power_do', { p_actor: null, p_target: who.id, p_act: 'verify', p_reason: '' }); } catch { /* below */ }
      // ('mark': it has one of its own already.)
      if (said !== 'ok' && said !== 'mark') { await db.update('app_verify_requests', 'id=eq.' + Number(row.id), { status: 'open', decided_at: null, age_ok: Boolean(row.age_ok) }, { returning: false }); return json({ error: 'That didn’t work. Try again.' }, 502); }
    }
    let deleted = true;
    await dropIdPhoto(db, storage, row).catch((e) => { deleted = false; console.error('id photo not deleted yet: ' + String(e?.status || 'failed')); });
    await noteVerify(db, who.id, row.id, yes ? (ask ? 'yes' : 'kept') : 'no', by, reason === 'own' ? words : reason);
    if (ask) later(systemNote(db, who.id, yes ? 'verifyYes' : 'verifyNo', yes ? {} : { why: reason, ...(reason === 'own' ? { text: words } : {}) }, { link: '/verify' }));
    if (yes) later(bump());
    return json({ ok: true, deleted });
  }
  return null;
}
