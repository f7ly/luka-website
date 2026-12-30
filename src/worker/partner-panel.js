// The control panel inside the app, for LuKaWaves and its partners (the accounts tied to it as Affiliates). Who is asking is
// looked up again on every request: untied or locked, and the panel is closed to them at once. Most of it is the dashboard's
// own work, handed on by name (OPEN below); what isn't on that list isn't reachable from the app. Every change is written in
// the activity log with who made it.
import { badge } from './badge.js';
import { isOfficial, labelsOf } from './labels.js';
import { savedLink } from './closed-files.js';
import { handlePanelSong } from './panel-song.js';
import { handlePanelWaves } from './panel-waves.js';
import { handlePanelRights } from './rights.js';
import { panelUse, USES } from './panel-use.js';
import { shownMail } from './outside.js';
import { REASONS } from './powers.js';

const OFFICIAL = 19;
const first = (rows) => (rows || [])[0] || null;
const list = (p) => p.then((r) => r || []);

/** Who may open it: { id, name, chief }, or null. `chief`: the owner's own accounts and @LuKaWaves. */
export async function partnerOf(db, me) {
  const id = Number(me?.id) || 0; if (!id || me.locked) return null;
  const [row, tie] = await Promise.all([
    db.select('app_listeners', 'select=id,name,username,locked,owner_account&id=eq.' + id + '&limit=1').then(first),
    db.select('app_affiliates', 'select=account_id&account_id=eq.' + id + '&main_id=eq.' + OFFICIAL + '&limit=1').then(first),
  ]);
  if (!row || row.locked) return null;
  const chief = isOfficial(id) || Boolean(row.owner_account);
  if (!chief && !tie) return null;
  let name = row.username; if (!name) name = first(await list(db.select('app_artists', 'select=username&listener_page=eq.0&account_id=eq.' + id + '&limit=1')))?.username;
  return { id, chief, name: name ? '@' + name : row.name || '' };
}

/** The dashboard's own routes the app may use: [methods, what follows /api/admin/, what it is in the log]. */
const OPEN = [
  [['GET'], /^app\/(overview|artists|tracks|waves|safety|audio|errors)$/],
  [['POST'], /^app\/tracks$/, 'song'], [['PUT', 'DELETE'], /^app\/tracks\/(\d+)$/, 'song'], [['PATCH'], /^app\/tracks\/(\d+)\/words$/, 'lyrics'],
  [['POST'], /^app\/artists$/, 'artist'], [['PUT', 'DELETE'], /^app\/artists\/(\d+)$/, 'artist'],
  [['POST'], /^app\/artists\/(\d+)\/(sync|publish|link|invite|unlink|back|spotify|username)$/, 'artist'],
  [['PATCH'], /^app\/waves\/(\d+)$/, 'wave'], [['PATCH'], /^app\/safety\/(story|comment|story-comment)\/(\d+)$/, 'report'],
  [['POST'], /^app\/notify$/, 'alert'], [['DELETE'], /^app\/errors\/(\d+)$/, ''],
  [['GET'], /^app\/config$/], [['PATCH'], /^app\/config$/, 'switch'],
  [['GET'], /^tickets(\/quick-replies|\/ai)?$/], [['PUT'], /^tickets\/(quick-replies|ai)$/, 'tickets'],
  [['PUT', 'DELETE'], /^tickets\/(\d+)$/, 'ticket'], [['PUT'], /^tickets\/(\d+)\/typing$/, ''],
  [['GET'], /^verify(\/count|\/\d+|\/photo\/\d+)?$/], [['POST'], /^verify\/(open|take|\d+\/photo|\d+\/decide|reports\/\d+)$/, 'verification'],
  [['GET'], /^activity$/],
  [['POST'], /^upload$/, 'file'],
];
export const openTo = (method, rest) => OPEN.find(([methods, rx]) => methods.includes(method) && rx.test(rest)) || null;

export async function handlePartnerPanel({ request, env, url, ctx, db, me, json, hand, note, shut, bump, faces, picture, file, ticket, tools }) {
  const path = url.pathname; const method = request.method; const who = await partnerOf(db, me);
  if (path === '/api/app/panel' && method === 'GET') return json(who ? { ok: true, chief: who.chief } : { ok: false });
  if (!who) return json({ error: 'Not allowed.' }, 403);
  const rest = path.slice('/api/app/panel/'.length); const later = (job) => ctx?.waitUntil?.(Promise.resolve(job).catch(() => {}));
  const log = (action, entity, id, words) => note(action, entity, String(id || ''), who.name + (words ? ' · ' + words : ''));

  if (rest === 'home' && method === 'GET') {
    const week = encodeURIComponent(new Date(Date.now() - 7 * 864e5).toISOString()); const gone = (await list(db.select('app_artists', 'select=id&removed=is.true'))).map((a) => Number(a.id)); const mine = gone.length ? '&artist_id=not.in.(' + gone.join(',') + ')' : '';
    const days = Number(url.searchParams.get('days')) || 30; const n = (table, q) => db.count(table, q).catch(() => 0);
    const [pulse, tickets, asks, reports, held, drafts, stuck, people, songs] = await Promise.all([
      db.rpc('app_panel_pulse', { p_days: days }), db.rpc('app_panel_tickets', { p_kind: 'waiting', p_most: 5 }).catch(() => null),
      list(db.select('app_verify_requests', 'select=id,account_id,created_at&status=eq.open&order=id.asc&limit=50')).catch(() => []),
      list(db.select('app_wave_reports', 'select=wave_id,reason,created_at&handled=eq.false&order=created_at.desc&limit=200')).catch(() => []),
      list(db.select('app_waves', 'select=id&status=eq.review&limit=100')).catch(() => []),
      list(db.select('app_tracks', 'select=id,title,artist_id,artwork_url,created_at&published=eq.0&or=(media_url.neq.,youtube_id.not.is.null)&created_at=gte.' + week + mine + '&order=id.desc&limit=4')).catch(() => []),
      n('app_tracks', 'select=id&published=eq.1&media_url=eq.&youtube_id=neq.' + mine), n('app_listeners', 'select=id'), n('app_tracks', 'select=id&published=eq.1' + mine),
    ]);
    const open = (tickets?.rows || []).slice(0, 5); const waves = [...new Set([...held.map((w) => Number(w.id)), ...reports.map((r) => Number(r.wave_id))])];
    const rows = waves.length ? await list(db.select('app_waves', 'select=id,account_id,poster_path,caption,created_at&id=in.(' + waves.slice(0, 5).join(',') + ')')) : [];
    const found = await faces([...new Set([...open.map((t) => Number(t.account)), ...asks.map((a) => Number(a.account_id)), ...rows.map((w) => Number(w.account_id))].filter(Boolean))]);
    const names = drafts.length ? await list(db.select('app_artists', 'select=id,name&id=in.(' + [...new Set(drafts.map((d) => Number(d.artist_id)).filter(Boolean)), 0].join(',') + ')')) : [];
    const person = (id) => { const f = id ? found.get(Number(id)) : null; return f?.name ? { id: Number(id), name: f.name, avatar: f.avatar || '', verified: f.verified } : null; };
    return json({ ...(pulse || {}), top: (pulse?.top || []).map((x) => ({ ...x, art: picture(x.art || '') })), total: { people, songs }, counts: { tickets: Number(tickets?.waiting) || 0, verify: asks.length, waves: waves.length, stuck },
      todo: [
        ...open.map((t) => ({ kind: 'ticket', id: Number(t.id), who: person(t.account) || { name: t.name || '#' + t.id, avatar: '' }, text: t.text || '', at: t.at })),
        ...asks.slice(0, 5).map((a) => ({ kind: 'verify', id: Number(a.id), who: person(a.account_id), at: a.created_at })).filter((a) => a.who),
        ...rows.map((w) => ({ kind: 'wave', id: Number(w.id), who: person(w.account_id), text: String(w.caption || '').slice(0, 120), picture: w.poster_path ? file(w.poster_path) : '', reason: reports.find((r) => Number(r.wave_id) === Number(w.id))?.reason || '', at: w.created_at })).filter((w) => w.who),
        ...drafts.map((d) => ({ kind: 'draft', id: Number(d.id), title: d.title, artist: names.find((a) => Number(a.id) === Number(d.artist_id))?.name || '', picture: picture(d.artwork_url || ''), at: d.created_at })),
      ].sort((a, b) => ['ticket', 'verify', 'wave', 'draft'].indexOf(a.kind) - ['ticket', 'verify', 'wave', 'draft'].indexOf(b.kind)) });
  }

  // Everyone with an account. (E-mails and phone numbers are on one account's own page, for the owner's accounts and LuKaWaves only.)
  if (rest === 'people' && method === 'GET') {
    const [people, pages, ties, tags] = await Promise.all([
      list(db.select('app_listeners', 'select=id,name,username,avatar_url,verified,locked,owner_account,created_at&order=created_at.desc&limit=1000')),
      list(db.select('app_artists', 'select=id,account_id,name,username,avatar_url,wave_name,wave_username,wave_avatar,verified,owner&listener_page=eq.0&account_id=not.is.null')),
      list(db.select('app_affiliates', 'select=account_id&main_id=eq.' + OFFICIAL)), list(db.select('app_artist_labels', 'select=account_id,shown')).catch(() => []),
    ]);
    const tied = new Set(ties.map((r) => Number(r.account_id))); const by = (rows) => new Map(rows.map((r) => [Number(r.account_id), r])); const pageOf = by([...pages].reverse()), tagOf = by([...tags].reverse());
    return json({ people: people.map((p) => { const id = Number(p.id); const a = pageOf.get(id); const tag = tagOf.get(id);
      return { id, artistId: a ? Number(a.id) : null, name: a?.wave_name || a?.name || p.name || '', username: a?.wave_username || a?.username || p.username || '', avatar: picture(a?.wave_avatar || a?.avatar_url || p.avatar_url || ''), verified: badge(a) || badge(p), banned: p.locked === 'ban', artist: tag ? Boolean(tag.shown) : Boolean(a), partner: tied.has(id) || isOfficial(id), since: p.created_at }; }) });
  }
  const use = rest.match(/^people\/(\d+)\/([a-z]+)$/);
  if (use && method === 'GET') return who.chief && USES.includes(use[2]) ? panelUse({ db, id: Number(use[1]), kind: use[2], from: url.searchParams.get('from'), json, faces, file, picture }) : json({ error: 'Not allowed.' }, 403);
  const one = rest.match(/^people\/(\d+)$/);
  if (one) {
    const id = Number(one[1]);
    const [them, page, tie] = await Promise.all([db.select('app_listeners', 'select=id,name,username,avatar_url,verified,locked,owner_account,created_at&id=eq.' + id + '&limit=1').then(first),
      db.select('app_artists', 'select=id,verified,owner&listener_page=eq.0&account_id=eq.' + id + '&limit=1').then(first), db.select('app_affiliates', 'select=account_id&main_id=eq.' + OFFICIAL + '&account_id=eq.' + id + '&limit=1').then(first)]);
    if (!them) return json({ error: 'Not found.' }, 404);
    const fixed = [them, page].some((x) => Number(x?.verified) > 1 || Number(x?.owner)); const banned = them.locked === 'ban';
    // The owner's accounts and LuKaWaves are nobody's to touch, and partners aren't each other's: only the owner's to ban.
    const own = Boolean(them.owner_account) || isOfficial(id) || id === who.id; const safe = own || (Boolean(tie) && !who.chief);
    const can = async () => { const labels = await labelsOf(db, id); return { ...(fixed ? {} : { verify: Number(them.verified) || Number(page?.verified) ? 'unverify' : 'verify' }), ...(labels.some((l) => l !== 'artist') ? {} : { label: labels.includes('artist') ? 'unlabel' : 'label' }), ...(safe ? {} : { ban: banned ? 'unban' : 'ban', delete: 'delete' }) }; };
    if (method === 'GET') {
      const n = (table, q) => db.count(table, q).catch(() => 0);
      const [followers, waves, songs, may, info] = await Promise.all([page ? n('app_follows', 'select=listener_id&artist_id=eq.' + Number(page.id)) : n('app_people_follows', 'select=follower_id&followee_id=eq.' + id), n('app_waves', 'select=id&status=eq.live&account_id=eq.' + id), page ? n('app_tracks', 'select=id&published=eq.1&artist_id=eq.' + Number(page.id)) : 0, can(), who.chief ? db.rpc('app_panel_account', { p_id: id }).catch(() => null) : null]);
      return json({ id, artistId: page ? Number(page.id) : null, followers, waves, songs, banned, since: them.created_at, can: may, ...(info ? { info: { ...info, email: shownMail(info.email || '') || '', phone: info.phone ? '+' + String(info.phone).replace(/^\+/, '') : '' } } : {}) });
    }
    if (method === 'POST') {
      const data = await request.json().catch(() => ({})); const act = String(data.act || ''); const may = await can();
      if (!Object.values(may).includes(act)) return json({ error: 'Not allowed.' }, 403);
      if (act === 'delete') {
        // It doesn't come back: only when it was confirmed.
        if (data.sure !== true) return json({ error: 'Not allowed.' }, 400);
        const done = await hand('DELETE', 'app/listeners/' + id); if (!done.ok) return done;
        await log('deleted', 'app account', id, them.name); return json({ ok: true, gone: true });
      }
      const why = act === 'ban' ? REASONS[data.reason]?.[0] : ''; if (act === 'ban' && !why) return json({ error: 'Pick a reason.' }, 400);
      const said = await db.rpc('app_power_do', { p_actor: who.id, p_target: id, p_act: act, p_reason: why });
      if (said !== 'ok' && said !== 'same') return json({ error: said === 'gone' ? 'Not found.' : 'Not allowed.' }, said === 'gone' ? 404 : 403);
      if (said === 'ok' && act === 'ban') later(shut(id));
      later(bump());
      return json({ ok: true, can: { ...may, [{ ban: 'ban', unban: 'ban', verify: 'verify', unverify: 'verify', label: 'label', unlabel: 'label' }[act]]: { ban: 'unban', unban: 'ban', verify: 'unverify', unverify: 'verify', label: 'unlabel', unlabel: 'label' }[act] } });
    }
    return json({ error: 'Not found.' }, 404);
  }

  // Songs, looked for here: there are thousands. (Removed artists' are left out.)
  if (rest === 'songs' && method === 'GET') {
    const q = String(url.searchParams.get('q') || '').replace(/[,()"\\*%&=]/g, ' ').trim().slice(0, 60); const state = url.searchParams.get('state'); const artist = Number(url.searchParams.get('artist')) || 0; const from = Math.max(0, Number(url.searchParams.get('from')) || 0);
    // Any word of the title or the artist's name, however it's written; the closest first.
    const rows = (await db.rpc('app_panel_songs', { p_q: q, p_state: ['on', 'draft', 'file'].includes(state) ? state : '', p_artist: artist || null, p_from: from, p_most: 51 })) || [];
    return json({ more: rows.length > 50, songs: rows.slice(0, 50).map((r) => ({ id: Number(r.id), title: r.title || '', artistId: Number(r.artist_id) || null, artist: r.artist || '', art: picture(r.art || ''), state: !Number(r.published) ? 'draft' : r.file ? 'on' : 'file' })) });
  }
  // One song (or several): everything about it, and its sound file.
  if (/^songs(\/|$)/.test(rest)) {
    const done = await handlePanelSong({ to: rest.slice(6), method, request, env, ctx, db, json, picture, tools, me: who.id, log });
    if (done) { if (done.ok && method !== 'GET') later(bump()); return done; }
  }
  if (rest === 'rights' || rest.startsWith('rights/')) return handlePanelRights({ rest, method, request, url, db, who, json, faces, file, picture, log });
  if (rest === 'waves') return handlePanelWaves({ method, request, url, db, json, faces, file, who, log, later });
  // Tickets: a page of one kind with what was said last in each; everything said comes with the one that's open.
  if (rest === 'tickets' && method === 'GET') {
    const kind = ['answered', 'closed'].includes(url.searchParams.get('kind')) ? url.searchParams.get('kind') : 'waiting'; const most = Math.min(500, Math.max(1, Number(url.searchParams.get('most')) || 50));
    const got = (await db.rpc('app_panel_tickets', { p_kind: kind, p_most: most })) || {}; const rows = got.rows || []; const page = rows.slice(0, most); const who = await faces(page.map((r) => Number(r.account)).filter(Boolean));
    return json({ waiting: Number(got.waiting) || 0, more: rows.length > most, tickets: page.map((r) => { const f = who.get(Number(r.account)); return { id: Number(r.id), who: f ? { id: f.id, name: f.name, avatar: f.avatar || '', verified: f.verified } : { name: r.name || '#' + r.id, avatar: '' }, text: r.text || '', at: r.at }; }) });
  }
  const talk = rest.match(/^tickets\/(\d+)$/);
  if (talk && method === 'GET') {
    const row = first(await list(db.select('tickets', 'select=*&id=eq.' + Number(talk[1]) + '&limit=1'))); if (!row) return json({ error: 'Not found.' }, 404);
    const { email: _mail, device_hash: _device, ...shown } = ticket(row); const f = (await faces([Number(row.listener_id)].filter(Boolean))).get(Number(row.listener_id));
    return json({ ticket: { ...shown, ...(f ? { listener: { id: f.id, name: f.name, avatar: f.avatar || '', verified: f.verified } } : {}) } });
  }
  // One artist: only what's sent changes, the rest is kept as it is.
  const thing = rest.match(/^artists\/(\d+)$/);
  if (thing && (method === 'GET' || method === 'PATCH')) {
    const row = first(await list(db.select('app_artists', 'select=*&id=eq.' + Number(thing[1]) + '&limit=1'))); if (!row) return json({ error: 'Not found.' }, 404);
    if (method === 'GET') {
      const [sound, account, followers] = await Promise.all([db.rpc('app_panel_sound', {}).catch(() => []), row.account_id ? faces([Number(row.account_id)]).then((m) => m.get(Number(row.account_id))) : null, db.count('app_follows', 'select=listener_id&artist_id=eq.' + Number(row.id)).catch(() => 0)]);
      const of = (sound || []).find((x) => Number(x.id) === Number(row.id)) || {};
      return json({ id: Number(row.id), name: row.name || '', username: row.username || '', bio: row.bio || '', avatar: picture(row.avatar_url || ''), cover: picture(row.cover_url || ''), channel_url: row.channel_url || '', topic_url: row.topic_url || '', spotify_url: row.spotify_url || '', published: Boolean(Number(row.published)), audio_ok: Boolean(Number(row.audio_ok)), auto_publish: Boolean(Number(row.auto_publish)), owner: Boolean(Number(row.owner)), invite_code: row.invite_code || '', followers,
        account: account ? { id: account.id, name: account.name, avatar: account.avatar || '', verified: account.verified } : null, songs: { tracks: Number(of.tracks) || 0, live: Number(of.live) || 0, ready: Number(of.ready) || 0, waiting: Number(of.waiting) || 0, failed: Number(of.failed) || 0 } });
    }
    const data = await request.json().catch(() => ({})); const may = ['name', 'bio', 'avatar_url', 'cover_url', 'channel_url', 'topic_url', 'spotify_url', 'published', 'audio_ok', 'auto_publish', 'verified', 'sure'];
    const sent = Object.fromEntries(may.filter((k) => data[k] !== undefined).map((k) => [k, typeof data[k] === 'boolean' ? Number(data[k]) : data[k]])); if (!Object.keys(sent).length) return json({ error: 'Nothing to change.' }, 400);
    // What's written on the page and whether it shows is saved as it is; links and pulling the audio go the dashboard's way.
    if (!['channel_url', 'topic_url', 'spotify_url', 'audio_ok', 'verified'].some((k) => sent[k] !== undefined)) {
      const patch = {}; const str = (v, max) => String(v ?? '').trim().slice(0, max);
      if (sent.name !== undefined) { patch.name = str(sent.name, 80); if (!patch.name) return json({ error: 'Write a name.' }, 400); } if (sent.bio !== undefined) patch.bio = str(sent.bio, 1500);
      for (const k of ['avatar_url', 'cover_url']) if (sent[k] !== undefined) { const v = savedLink(str(sent[k], 500)); if (v && !/^\/media\/[\w./-]+$/.test(v)) return json({ error: 'Send a photo.' }, 400); patch[k] = v; }
      for (const k of ['published', 'auto_publish']) if (sent[k] !== undefined) patch[k] = Number(sent[k]) ? 1 : 0;
      if (patch.published) await tools.letGo(db, 'artist', Number(row.id));
      await db.update('app_artists', 'id=eq.' + Number(row.id), patch, { returning: false }); later(log('updated', 'artist', row.id, patch.name || row.name)); later(bump()); return json({ ok: true });
    }
    const { username: _kept, ...was } = row; const done = await hand('PUT', 'app/artists/' + Number(row.id), { ...was, ...sent });
    if (done.ok) later(log('updated', 'artist', row.id, sent.name || row.name)); return done;
  }

  // The website's maintenance screen, and nothing else of its settings.
  if (rest === 'site') {
    if (method === 'GET') { const row = first(await list(db.select('settings', 'select=value&key=eq.maintenance_mode&limit=1'))); return json({ maintenance: String(row?.value || '') === 'on' }); }
    if (method === 'PUT') { const on = (await request.json().catch(() => ({}))).maintenance === true; const done = await hand('PUT', 'settings', { maintenance_mode: on ? 'on' : 'off' }); if (done.ok) await log(on ? 'turned on' : 'turned off', 'maintenance', ''); return done.ok ? json({ ok: true, maintenance: on }) : done; }
  }

  if (rest.startsWith('x/')) {
    const to = rest.slice(2); const way = openTo(method, to); if (!way) return json({ error: 'Not found.' }, 404);
    const done = await hand(method, to + url.search, null, request);
    if (done?.ok && method !== 'GET' && way[2]) later(log(method === 'POST' ? 'added' : method === 'DELETE' ? 'deleted' : 'updated', way[2], to.match(/\d+/)?.[0]));
    return done;
  }
  return json({ error: 'Not found.' }, 404);
}
