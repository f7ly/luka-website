// A small in-memory stand-in for Supabase (its REST API, RPCs, storage signing and auth), so the
// Worker's real code runs in tests without a network or a database. It understands the PostgREST
// filters the Worker uses: eq, neq, gt, gte, lt, lte, in, is, not.is, cs, ilike, or=(…, and(…)),
// order (with nullslast), limit, on_conflict and count=exact.
export const FAKE_URL = 'https://fake.supabase.test';

export function createFake() {
  const tables = new Map();
  const ids = new Map();
  const rpcs = new Map();
  const calls = [];
  // Reads that fail for now: failing.set('app_message_blocks', 2) refuses the next two of that table's.
  const failing = new Map();
  const refused = (name) => { const n = failing.get(name) || 0; if (n > 0) failing.set(name, n - 1); return n > 0; };
  const rowsOf = (name) => { if (!tables.has(name)) tables.set(name, []); return tables.get(name); };
  const nextId = (name) => { const n = (ids.get(name) || 0) + 1; ids.set(name, n); return n; };

  const seed = (name, list) => {
    const rows = rowsOf(name);
    for (const r of list) {
      const row = { ...r };
      if (row.id === undefined && !NO_ID.has(name)) row.id = nextId(name);
      else if (typeof row.id === 'number') ids.set(name, Math.max(ids.get(name) || 0, row.id));
      if (row.created_at === undefined) row.created_at = new Date().toISOString();
      rows.push(row);
    }
  };

  // ---- query parsing ----
  const splitTop = (text) => {
    const out = []; let depth = 0; let cur = '';
    for (const ch of text) {
      if (ch === '(' ) depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  };
  const value = (v) => (v === 'null' ? null : v === 'true' ? true : v === 'false' ? false : v);
  const same = (a, b) => {
    if (a === null || a === undefined || b === null) return (a ?? null) === b;
    if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b);
    if (a !== '' && b !== '' && !isNaN(Number(a)) && !isNaN(Number(b))) return Number(a) === Number(b);
    return String(a) === String(b);
  };
  const cmp = (a, b) => {
    if (a === null || a === undefined) return null;
    if (!isNaN(Number(a)) && !isNaN(Number(b)) && String(a).trim() !== '' && !/^\d{4}-\d\d-\d\d/.test(String(b))) return Number(a) - Number(b);
    return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
  };
  // One condition "col.op.value" (as in or=(…)) or col + "op.value" (as a query parameter).
  const test = (row, col, expr) => {
    let negate = false;
    if (expr.startsWith('not.')) { negate = true; expr = expr.slice(4); }
    const dot = expr.indexOf('.');
    const op = expr.slice(0, dot); const raw = decodeURIComponent(expr.slice(dot + 1));
    const deep = decodeURIComponent(col).split('->>');
    // The database keeps app_waves.explore itself: for everyone, from an account that isn't private.
    const v = col === 'explore' ? row.status === 'live' && (row.visibility || 'everyone') === 'everyone' && !rowsOf('app_wave_settings').some((x) => Number(x.account_id) === Number(row.account_id) && x.private) : deep.length > 1 ? row[deep[0]]?.[deep[1]] : row[col];
    let ok;
    switch (op) {
      case 'eq': ok = same(v, value(raw)); break;
      case 'neq': ok = !same(v, value(raw)); break;
      case 'gt': ok = cmp(v, raw) > 0; break;
      case 'gte': ok = v != null && cmp(v, raw) >= 0; break;
      case 'lt': ok = cmp(v, raw) < 0; break;
      case 'lte': ok = v != null && cmp(v, raw) <= 0; break;
      case 'is': ok = raw === 'null' ? v === null || v === undefined : same(v, value(raw)); break;
      case 'in': { const list = splitTop(raw.replace(/^\(|\)$/g, '')).map((x) => x.replace(/^"|"$/g, '')); ok = list.some((x) => same(v, value(x))); break; }
      case 'cs': { const want = raw.replace(/^\{|\}$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')).filter(Boolean); ok = Array.isArray(v) && want.every((x) => v.map(String).includes(x)); break; }
      case 'ov': { const want = raw.replace(/^\{|\}$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')).filter(Boolean); ok = Array.isArray(v) && want.some((x) => v.map(String).includes(x)); break; }
      case 'ilike': case 'like': { const re = new RegExp('^' + raw.replace(/\\(.)|[*%]|_|[.+?^${}()|[\]]/gs, (c, kept) => (kept ? kept.replace(/[.+?^${}()|[\]\\*]/, '\\$&') : c === '*' || c === '%' ? '.*' : c === '_' ? '.' : '\\' + c)) + '$', op === 'ilike' ? 'is' : 's'); ok = re.test(String(v ?? '')); break; }
      default: throw new Error('fake-supabase: unsupported operator ' + op);
    }
    return negate ? !ok : ok;
  };
  const logic = (row, text, any) => {
    const parts = splitTop(text.replace(/^\(|\)$/g, ''));
    const check = (p) => {
      if (p.startsWith('and(')) return logic(row, p.slice(3), false);
      if (p.startsWith('or(')) return logic(row, p.slice(2), true);
      const dot = p.indexOf('.');
      return test(row, p.slice(0, dot), p.slice(dot + 1));
    };
    return any ? parts.some(check) : parts.every(check);
  };
  // The same reads as plain parts (app_reads).
  const meets = (row, c) => (c.any ? c.any.some((x) => meets(row, x)) : c.all ? c.all.every((x) => meets(row, x))
    : test(row, c[0], (c[1] ? 'not.' : '') + c[2] + '.' + encodeURIComponent(Array.isArray(c[3]) ? '(' + c[3].map((x) => '"' + x + '"').join(',') + ')' : c[3])));
  const partsOf = (r) => [['select', r.c.length ? r.c.join(',') : '*'], ...(r.o.length ? [['order', r.o.map(([c, d, first]) => c + (d ? '.desc' : '.asc') + (first ? '.nullsfirst' : '.nullslast')).join(',')]] : []), ['limit', String(r.l)], ['offset', String(r.s)]];
  const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict']);
  const parse = (query) => {
    const params = [];
    for (const part of String(query || '').split('&').filter(Boolean)) {
      const eq = part.indexOf('=');
      params.push([decodeURIComponent(part.slice(0, eq)), part.slice(eq + 1)]);
    }
    return params;
  };
  const filterRows = (rows, params) => rows.filter((row) => params.every(([k, v]) => {
    if (RESERVED.has(k)) return true;
    if (k === 'or') return logic(row, decodeURIComponent(v), true);
    if (k === 'and') return logic(row, decodeURIComponent(v), false);
    return test(row, k, v);
  }));
  const shape = (rows, params) => {
    let out = [...rows];
    const order = params.find(([k]) => k === 'order')?.[1];
    if (order) {
      const keys = decodeURIComponent(order).split(',').map((s) => { const [col, dir = 'asc', nulls] = s.split('.'); return { col, desc: dir === 'desc', nullsLast: nulls === 'nullslast' || (dir === 'asc' && nulls !== 'nullsfirst') }; });
      out.sort((a, b) => {
        for (const k of keys) {
          const x = a[k.col]; const y = b[k.col];
          if ((x ?? null) === null && (y ?? null) === null) continue;
          if ((x ?? null) === null) return k.nullsLast ? 1 : -1;
          if ((y ?? null) === null) return k.nullsLast ? -1 : 1;
          const c = cmp(x, y);
          if (c) return k.desc ? -c : c;
        }
        return 0;
      });
    }
    const offset = Number(params.find(([k]) => k === 'offset')?.[1]) || 0;
    if (offset) out = out.slice(offset);
    const limit = Number(params.find(([k]) => k === 'limit')?.[1]);
    // As the real one: never more than a thousand rows at a time.
    out = out.slice(0, Math.min(limit || 1000, 1000));
    const select = decodeURIComponent(params.find(([k]) => k === 'select')?.[1] || '*');
    if (select !== '*') {
      const cols = splitTop(select).filter((c) => !c.includes('('));
      out = out.map((r) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null])));
    } else out = out.map((r) => ({ ...r }));
    return out;
  };
  const json = (data, status = 200, headers = {}) => new Response(data === undefined ? null : JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });

  async function handle(url, init = {}) {
    const u = new URL(url);
    const method = (init.method || 'GET').toUpperCase();
    const body = typeof init.body === 'string' && init.body ? JSON.parse(init.body) : undefined;
    const headers = new Headers(init.headers || {});
    const prefer = headers.get('prefer') || '';
    calls.push({ method, path: u.pathname, query: u.search, body });
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      const name = decodeURIComponent(u.pathname.slice('/rest/v1/rpc/'.length));
      if (name === 'app_reads') return json(body.p.map((r) => { calls.push({ method: 'READ', path: r.t }); if (failing.get(r.t) > 0) return null; return shape(rowsOf(r.t).filter((row) => r.w.every((c) => meets(row, c))), partsOf(r)); }));
      const fn = rpcs.get(name) || BUILTIN_RPCS[name];
      return json(fn ? (await fn(body || {}, api)) ?? null : null);
    }
    if (u.pathname.startsWith('/rest/v1/')) {
      const name = decodeURIComponent(u.pathname.slice('/rest/v1/'.length));
      const params = parse(u.search.slice(1));
      const rows = rowsOf(name);
      if (method === 'GET') {
        if (refused(name)) return json({ message: 'the database is busy' }, 500);
        const found = filterRows(rows, params);
        if (prefer.includes('count=exact')) return json(shape(found, params).slice(0, 1), 200, { 'content-range': `0-0/${found.length}` });
        return json(shape(found, params));
      }
      if (method === 'POST') {
        const list = Array.isArray(body) ? body : [body];
        const conflict = decodeURIComponent(params.find(([k]) => k === 'on_conflict')?.[1] || '');
        const keys = conflict ? conflict.split(',') : (UNIQUE[name] || null);
        const out = [];
        for (const r of list) {
          if (['app_waves', 'app_stories'].includes(name) && r.post_key && rows.some((x) => x.post_key === r.post_key && x.account_id === r.account_id)) return json({ message: 'duplicate key value violates unique constraint', code: '23505' }, 409);
          const existing = keys ? rows.find((x) => keys.every((k) => same(x[k], r[k] ?? null))) : null;
          if (existing) {
            if (prefer.includes('ignore-duplicates')) continue;
            if (conflict && prefer.includes('merge-duplicates')) Object.assign(existing, r);
            else if (!conflict) return json({ message: 'duplicate key value violates unique constraint', code: '23505' }, 409);
            out.push(existing);
          } else {
            const row = { ...r };
            if (row.id === undefined && !NO_ID.has(name)) row.id = nextId(name);
            if (row.created_at === undefined) row.created_at = new Date().toISOString();
            rows.push(row); out.push(row);
          }
        }
        return prefer.includes('return=representation') ? json(out.map((r) => ({ ...r })), 201) : json(undefined, 201);
      }
      if (method === 'PATCH') {
        const found = filterRows(rows, params);
        for (const r of found) Object.assign(r, body);
        return prefer.includes('return=representation') ? json(found.map((r) => ({ ...r }))) : json(undefined, 204);
      }
      if (method === 'DELETE') {
        const found = new Set(filterRows(rows, params));
        tables.set(name, rows.filter((r) => !found.has(r)));
        return prefer.includes('return=representation') ? json([...found]) : json(undefined, 204);
      }
    }
    if (u.pathname.startsWith('/storage/v1/object/public/')) return new Response(new Uint8Array([255, 216, 255, 217]), { status: 200, headers: { 'content-type': 'image/jpeg' } });
    if (u.pathname.startsWith('/storage/v1/object/upload/sign/')) return json({ url: '/object/upload/sign/' + u.pathname.split('/upload/sign/')[1] + '?token=fake' });
    // The two rooms files live in, and moving them about.
    if (/^\/storage\/v1\/object\/(copy|move)$/.test(u.pathname)) { api.files.push([u.pathname.split('/').pop(), JSON.parse(init.body)]); return json({}); }
    if (/^\/storage\/v1\/object\/luka-(media|private)$/.test(u.pathname) && method === 'DELETE') { api.files.push(['delete', { room: u.pathname.split('/').pop(), ...JSON.parse(init.body) }]); return json([]); }
    if (/^\/storage\/v1\/object\/luka-(media|private)\//.test(u.pathname) && method === 'GET' && !headers.get('range') && /\.(jpe?g|png|webp|gif)$/.test(u.pathname)) return new Response(new Uint8Array([255, 216, 255, 217]), { status: 200, headers: { 'content-type': 'image/jpeg' } });
    if (/^\/storage\/v1\/object\/luka-(media|private)\//.test(u.pathname) && ['POST', 'PUT'].includes(method)) return json({ Key: u.pathname.split('/object/')[1] });
    if (u.pathname.startsWith('/auth/v1/')) return u.pathname.endsWith('/verify') ? json({ msg: 'Token has expired or is invalid' }, 403) : json({});
    return json({ message: 'fake-supabase: nothing at ' + u.pathname }, 404);
  }

  const api = { files: [], tables, failing, rowsOf, seed, rpcs, calls, handle, rows: (n) => rowsOf(n) };
  return api;
}

// Tables keyed by something other than an id column.
const NO_ID = new Set(['app_sound_featured', 'app_music_pins', 'app_fan_spotlight', 'app_backup_codes', 'app_email_changes', 'app_login_tickets', 'app_repost_reply_likes', 'app_paused', 'app_milestones', 'app_notes', 'app_chat_timers', 'app_message_votes', 'app_message_stars', 'app_restricts', 'app_wave_bells', 'app_wave_appeals', 'app_signups', 'app_message_hidden', 'app_group_hidden', 'app_presence', 'app_chart_days', 'app_story_steps', 'app_highlight_seen', 'app_repost_likes', 'app_repost_prompts', 'app_story_reshares', 'app_wave_partners', 'app_group_reactions', 'app_group_members', 'app_story_chain_items', 'app_sessions', 'app_wave_likes', 'app_wave_saves', 'app_wave_reposts', 'app_wave_not_interested', 'app_people_follows', 'app_follows', 'app_message_blocks', 'app_wave_settings', 'app_wave_comment_likes', 'app_wave_comment_dislikes', 'app_close_friends', 'app_likes', 'app_sound_saves', 'app_follow_requests', 'app_wave_collection_items', 'app_wave_playlist_items', 'app_wave_votes', 'app_tag_follows', 'app_wave_less', 'app_wave_searches', 'app_message_reactions', 'app_message_marks', 'app_blends']);
// Unique keys that make a plain insert fail on a repeat (like the real tables).
const UNIQUE = {
  app_wave_reports: ['wave_id', 'reporter_id'], app_story_reports: ['story_id', 'reporter_id'], app_comment_reports: ['comment_id', 'reporter_id'], app_errors: ['fingerprint'] };

const setting = (db, id) => db.rowsOf('app_wave_settings').find((s) => Number(s.account_id) === Number(id)) || {};
const blockedOf = (db, me) => new Set([...db.rowsOf('app_paused').map((p) => Number(p.account_id)).filter((x) => x !== Number(me)), ...db.rowsOf('app_message_blocks').flatMap((b) => (Number(b.blocker_id) === Number(me) ? [Number(b.blocked_id)] : Number(b.blocked_id) === Number(me) ? [Number(b.blocker_id)] : []))]);
const followed = (db, me) => { const off = blockedOf(db, me); const runs = new Set(db.rowsOf('app_follows').filter((f) => Number(f.listener_id) === Number(me)).map((f) => Number(f.artist_id)));
  return new Set([...db.rowsOf('app_people_follows').filter((f) => Number(f.follower_id) === Number(me)).map((f) => Number(f.followee_id)), ...db.rowsOf('app_artists').filter((a) => a.account_id && !Number(a.listener_page) && runs.has(Number(a.id))).map((a) => Number(a.account_id))].filter((x) => x !== Number(me) && !off.has(x))); };
const faceOf = (db, id) => { const l = db.rowsOf('app_listeners').find((x) => Number(x.id) === Number(id)); const a = db.rowsOf('app_artists').find((x) => Number(x.account_id) === Number(id) && !Number(x.listener_page));
  return l ? { id: Number(id), ...(a ? { artistId: Number(a.id) } : {}), name: a ? a.wave_name || a.name : l.name || '', username: (a ? a.wave_username || a.username : l.username) || '', avatar: (a ? a.wave_avatar || a.avatar_url : l.avatar_url) || '', verified: Boolean(Number((a || l).verified)) } : null; };
const BUILTIN_RPCS = {
  // As supabase/migrations/20270214_panel_quick.sql has them (tried on a real database in panel-sql.test.mjs).
  app_panel_tickets: ({ p_kind, p_most }, db) => {
    const all = db.rowsOf('tickets').map((t) => { let l = null; try { l = JSON.parse(t.user_replies || '[]').at(-1) || null; } catch { /* none */ } return { t, l, waiting: t.status !== 'closed' && (l ? !(['admin', 'ai'].includes(l.sender) || l.type === 'admin') || Boolean(t.ai_handoff && l.sender === 'ai') : !t.admin_reply) }; });
    const of = { waiting: (x) => x.waiting, answered: (x) => !x.waiting && x.t.status !== 'closed', closed: (x) => x.t.status === 'closed' }[p_kind];
    return { waiting: all.filter((x) => x.waiting).length, rows: all.filter(of).sort((a, b) => String(b.t.updated_at).localeCompare(String(a.t.updated_at)) || b.t.id - a.t.id).slice(0, p_most + 1).map(({ t, l }) => ({ id: t.id, name: t.name, status: t.status, text: l?.message || t.message || '', at: l?.at || t.created_at, account: t.listener_id || null })) };
  },
  app_panel_songs: ({ p_q, p_state, p_artist, p_from, p_most }, db) => {
    const artist = new Map(db.rowsOf('app_artists').map((a) => [Number(a.id), a])); const words = String(p_q || '').toLowerCase().split(/\s+/).filter(Boolean);
    return db.rowsOf('app_tracks').filter((t) => { const a = artist.get(Number(t.artist_id)); const said = (t.title + ' ' + (a?.name || '')).toLowerCase(); return (p_artist ? Number(t.artist_id) === Number(p_artist) : !a?.removed) && words.every((w) => said.includes(w)) && ({ on: t.published === 1, draft: t.published === 0, file: t.published === 1 && !t.media_url && Boolean(t.youtube_id) }[p_state] ?? true); })
      .sort((a, b) => b.id - a.id).slice(p_from, p_from + p_most).map((t) => ({ id: t.id, title: t.title, artist_id: t.artist_id, artist: artist.get(Number(t.artist_id))?.name || '', art: t.artwork_url || '', published: t.published, file: Boolean(t.media_url) }));
  },
  // As supabase/migrations/20270216_account_facts.sql has it (tried on a real database in panel-sql.test.mjs).
  app_panel_account: ({ p_id }, db) => { const l = db.rowsOf('app_listeners').find((x) => Number(x.id) === Number(p_id)); const ways = db.rowsOf('app_sign_ins').filter((x) => Number(x.listener_id) === Number(p_id)); const n = (t, k) => db.rowsOf(t).filter((x) => Number(x[k]) === Number(p_id)).length;
    return l ? { email: l.email, password: Boolean(l.password_hash), born: l.born || null, country: l.country || null, city: l.city || null, created_at: l.created_at, private: false, two_step: false, paused_at: null, phone: ways.find((w) => w.way === 'phone')?.sub || null, ways: ways.map((w) => ({ way: w.way, at: w.created_at })), seen_at: db.rowsOf('app_presence').find((x) => Number(x.account_id) === Number(p_id))?.seen_at || null,
      opens: db.rowsOf('app_opens').filter((x) => Number(x.account_id) === Number(p_id)).map((o) => ({ came: o.came_at, left: o.left_at })), phones: [], following: n('app_people_follows', 'follower_id'), plays: 0, played_at: null, likes: n('app_wave_likes', 'account_id'), comments: n('app_wave_comments', 'account_id'), reports: 0, tickets: n('tickets', 'listener_id') } : null; },
  // As supabase/migrations/20270217_account_use.sql has it: enough of it for the worker's own part.
  app_panel_account_list: ({ p_id, p_kind, p_from, p_most }, db) => { const mine = (t, k) => db.rowsOf(t).filter((x) => Number(x[k]) === Number(p_id)); const rows = { following: () => mine('app_people_follows', 'follower_id').map((f) => ({ kind: 'person', ref: f.followee_id, account: f.followee_id, at: f.created_at })), tickets: () => mine('tickets', 'listener_id').map((x) => ({ kind: 'ticket', ref: x.id, at: x.created_at, status: x.status, text: x.message })) }[p_kind]?.() || []; return rows.slice(p_from, p_from + p_most); },
  app_panel_waves: ({ p_q, p_state, p_account, p_from, p_most }, db) => {
    const held = (w) => db.rowsOf('app_full_holds').some((h) => h.kind === 'wave' && Number(h.ref) === Number(w.id)); const words = String(p_q || '').toLowerCase().split(/\s+/).filter(Boolean);
    return db.rowsOf('app_waves').map((w) => ({ w, state: { live: 'on', review: 'review', removed: 'off', blocked: 'off', hidden: held(w) ? 'off' : '' }[w.status] || '' }))
      .filter(({ w, state }) => state && !w.removed_at && !['me', 'friends', 'direct'].includes(w.visibility) && (!p_state || p_state === state) && (!p_account || Number(w.account_id) === Number(p_account)) && words.every((x) => ((w.title || '') + ' ' + (w.caption || '') + ' ' + (faceOf(db, w.account_id)?.name || '')).toLowerCase().includes(x)))
      .sort((a, b) => String(b.w.created_at).localeCompare(String(a.w.created_at)) || b.w.id - a.w.id).slice(p_from, p_from + p_most).map(({ w, state }) => ({ id: w.id, account_id: w.account_id, kind: w.kind, poster_path: w.poster_path, video_path: w.video_path, text: w.title || w.caption || '', views: w.views, likes: w.likes, comments: w.comments, created_at: w.created_at, state, reports: db.rowsOf('app_wave_reports').filter((r) => Number(r.wave_id) === Number(w.id) && !r.handled).length }));
  },
  app_panel_wave_do: ({ p_actor, p_chief, p_refs, p_act }, db) => p_refs.flatMap((id) => {
    const w = db.rowsOf('app_waves').find((x) => Number(x.id) === id); const holds = db.rowsOf('app_full_holds'); const at = holds.findIndex((h) => h.kind === 'wave' && Number(h.ref) === id); const l = w && db.rowsOf('app_listeners').find((x) => Number(x.id) === Number(w.account_id));
    if (!w || w.removed_at || ['me', 'friends', 'direct'].includes(w.visibility) || (!p_chief && Number(w.account_id) !== p_actor && (l?.owner_account || [6, 19].includes(Number(w.account_id)) || db.rowsOf('app_affiliates').some((t) => Number(t.main_id) === 19 && Number(t.account_id) === Number(w.account_id))))) return [];
    const was = { id, account_id: w.account_id, status: w.status, poster_path: w.poster_path };
    if (p_act === 'hide') { if (w.status !== 'live') return []; holds.push({ kind: 'wave', ref: id, was: {} }); w.status = 'hidden'; }
    else if (p_act === 'show') { if (w.status === 'live') return []; if (at >= 0) holds.splice(at, 1); w.status = 'live'; }
    else { w.status = 'removed'; w.removed_at = '2020-01-01T00:00:00Z'; }
    return [was];
  }),
  app_panel_sound: (_a, db) => { const m = new Map(); for (const t of db.rowsOf('app_tracks')) { if (!t.artist_id) continue; const c = m.get(t.artist_id) || { id: t.artist_id, tracks: 0, live: 0, ready: 0, waiting: 0, failed: 0 }; m.set(t.artist_id, c); c.tracks++; if (Number(t.published)) { c.live++; c[t.media_url ? 'ready' : Number(t.audio_tries) >= 3 ? 'failed' : 'waiting']++; } } return [...m.values()]; },
  // As supabase/migrations/20270125_more_settings.sql has it.
  app_tag_say: ({ p_wave, p_me, p_yes }, db) => {
    const w = db.rowsOf('app_waves').find((r) => Number(r.id) === Number(p_wave)); const has = (k) => (w?.[k] || []).map(Number).includes(Number(p_me)); const less = (k) => (w[k] || []).map(Number).filter((x) => x !== Number(p_me));
    if (p_yes ? !has('people_asked') : !has('people') && !has('people_asked')) return false;
    w.people = p_yes ? [...less('people'), Number(p_me)] : less('people'); w.people_asked = less('people_asked'); for (const k of ['people', 'people_asked']) if (!w[k].length) w[k] = null; return true;
  },
  app_ticket_say: ({ p_id, p_say }, db) => { const t = db.rowsOf('tickets').find((r) => Number(r.id) === Number(p_id)); if (t) t.user_replies = JSON.stringify([...JSON.parse(t.user_replies || '[]'), p_say]); },
  // As supabase/migrations/20270122_song_gates.sql has it.
  app_chart_songs: ({ p_since, p_limit }, db) => {
    const artist = new Map(db.rowsOf('app_artists').map((a) => [Number(a.id), a])); const banned = new Set(db.rowsOf('app_listeners').filter((l) => l.locked === 'ban').map((l) => Number(l.id)));
    const songs = db.rowsOf('app_tracks').filter((t) => { const a = artist.get(Number(t.artist_id)); return Number(t.published) === 1 && !Number(t.private) && t.media_url && !(Date.parse(t.publish_at || 0) > Date.now()) && !(Date.parse(t.early_until || 0) > Date.now()) && (!a || (Number(a.published) !== 0 && !banned.has(Number(a.account_id)))); });
    const count = (from) => { const m = new Map(); for (const l of db.rowsOf('app_track_listens')) if (l.day >= from) m.set(Number(l.track_id), (m.get(Number(l.track_id)) || 0) + 1); return m; };
    const week = count(p_since); const ever = count(''); const turn = new Map();
    const list = [...songs].sort((a, b) => String(b.released_at || '').localeCompare(String(a.released_at || '')) || b.id - a.id).map((t) => { const n = (turn.get(t.artist_id) || 0) + 1; turn.set(t.artist_id, n); return { id: Number(t.id), n }; });
    return list.sort((a, b) => (week.get(b.id) || 0) - (week.get(a.id) || 0) || (ever.get(b.id) || 0) - (ever.get(a.id) || 0) || a.n - b.n || b.id - a.id).slice(0, p_limit).map((x) => ({ track_id: x.id, listeners: week.get(x.id) || 0 }));
  },
  app_music_uses: ({ p_artist, p_account }, db) => db.rowsOf('app_tracks').filter((t) => Number(t.artist_id) === Number(p_artist)).map((t) => {
    const used = db.rowsOf('app_waves').filter((w) => w.status === 'live' && [w.track_id, w.matched_track_id].some((x) => Number(x) === Number(t.id)));
    return { track_id: t.id, uses: used.filter((w) => w.explore).length, made: Boolean(p_account) && used.some((w) => Number(w.account_id) === Number(p_account)) };
  }),
  app_wave_bump: ({ p_wave, p_field, p_delta }, db) => { const w = db.rowsOf('app_waves').find((x) => Number(x.id) === Number(p_wave)); if (w) w[p_field] = (Number(w[p_field]) || 0) + Number(p_delta); },
  app_wave_comment_bump: ({ p_comment, p_delta }, db) => { const c = db.rowsOf('app_wave_comments').find((x) => Number(x.id) === Number(p_comment)); if (c) c.likes = (Number(c.likes) || 0) + Number(p_delta); },
  app_wave_comment_dislike_bump: ({ p_comment, p_delta }, db) => { const c = db.rowsOf('app_wave_comments').find((x) => Number(x.id) === Number(p_comment)); if (c) c.dislikes = (Number(c.dislikes) || 0) + Number(p_delta); },
  app_delete_account: ({ p_id }, db) => {
    const id = Number(p_id);
    const mine = new Set(db.rowsOf('app_waves').filter((w) => Number(w.account_id) === id).map((w) => Number(w.id)));
    for (const t of ['app_wave_likes', 'app_wave_saves', 'app_wave_comments', 'app_wave_views', 'app_wave_reposts']) db.tables.set(t, db.rowsOf(t).filter((r) => Number(r.account_id) !== id && !mine.has(Number(r.wave_id))));
    db.tables.set('app_waves', db.rowsOf('app_waves').filter((w) => Number(w.account_id) !== id));
    for (const w of db.rowsOf('app_waves')) { w.likes = db.rowsOf('app_wave_likes').filter((l) => Number(l.wave_id) === Number(w.id)).length; w.comments = db.rowsOf('app_wave_comments').filter((c) => Number(c.wave_id) === Number(w.id)).length; }
    db.tables.set('app_listeners', db.rowsOf('app_listeners').filter((l) => Number(l.id) !== id));
  },
  app_wave_recent_stats: ({ p_hours }, db) => {
    const since = Date.now() - Number(p_hours || 24) * 36e5;
    const out = new Map();
    for (const v of db.rowsOf('app_wave_views')) {
      if (Date.parse(v.created_at || 0) < since) continue;
      const r = out.get(Number(v.wave_id)) || { wave_id: Number(v.wave_id), views: 0, finished: 0, seconds: 0 };
      r.views += 1; if (v.done) r.finished += 1; r.seconds += Number(v.seconds) || 0;
      out.set(r.wave_id, r);
    }
    return [...out.values()];
  },
  // As supabase/migrations/20261224_reposts_whole.sql has them.
  app_repost_line: ({ p_me, p_ids }, db) => {
    const ing = followed(db, p_me);
    return p_ids.map((id) => {
      const w = db.rowsOf('app_waves').find((x) => Number(x.id) === Number(id)); if (!w) return null;
      const of = (t) => db.rowsOf(t).filter((r) => Number(r.wave_id) === Number(id) && ing.has(Number(r.account_id)) && Number(r.account_id) !== Number(w.account_id)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      const re = of('app_wave_reposts'); const li = of('app_wave_likes').filter((r) => setting(db, r.account_id).show_likes !== false);
      return { wave_id: Number(id), n: re.length, reposted: re.slice(0, 3).map((r) => ({ ...faceOf(db, r.account_id), ...(r.note ? { note: r.note } : {}) })), liked: li.slice(0, 3).map((r) => faceOf(db, r.account_id)),
        note: db.rowsOf('app_wave_reposts').find((r) => Number(r.wave_id) === Number(id) && Number(r.account_id) === Number(p_me))?.note || '' };
    }).filter((r) => r && (r.n || r.liked.length || r.note));
  },
  app_wave_likers: ({ p_wave, p_me, p_skip, p_limit }, db) => {
    const off = blockedOf(db, p_me); const ing = followed(db, p_me);
    const seen = db.rowsOf('app_wave_likes').filter((l) => Number(l.wave_id) === Number(p_wave) && !off.has(Number(l.account_id))).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    return { total: seen.length, items: seen.slice(p_skip, p_skip + p_limit).map((l) => ({ ...faceOf(db, l.account_id), at: l.created_at, me: Number(l.account_id) === Number(p_me), following: ing.has(Number(l.account_id)), here: Number(l.account_id) === Number(p_me) })) };
  },
  app_repost_list: ({ p_wave, p_me, p_skip, p_limit }, db) => {
    const ing = followed(db, p_me); const off = blockedOf(db, p_me); const hearts = db.rowsOf('app_repost_likes').filter((h) => Number(h.wave_id) === Number(p_wave));
    const seen = db.rowsOf('app_wave_reposts').filter((r) => { const x = Number(r.account_id); return Number(r.wave_id) === Number(p_wave) && (x === Number(p_me) || (!off.has(x) && (!setting(db, x).private || ing.has(x)))); })
      .map((r) => { const x = Number(r.account_id); return { person: faceOf(db, x), at: r.created_at, note: r.note || '', mine: x === Number(p_me), following: ing.has(x), likes: hearts.filter((h) => Number(h.owner_id) === x).length, liked: hearts.some((h) => Number(h.owner_id) === x && Number(h.account_id) === Number(p_me)),
        replies: db.rowsOf('app_repost_replies').filter((y) => Number(y.wave_id) === Number(p_wave) && Number(y.owner_id) === x && !off.has(Number(y.account_id))).map((y) => ({ id: y.id, person: faceOf(db, y.account_id), to: Number(y.to_id) === x ? null : faceOf(db, y.to_id), body: y.body, at: y.created_at, mine: Number(y.account_id) === Number(p_me), likes: db.rowsOf('app_repost_reply_likes').filter((h) => Number(h.reply_id) === Number(y.id)).length, liked: db.rowsOf('app_repost_reply_likes').some((h) => Number(h.reply_id) === Number(y.id) && Number(h.account_id) === Number(p_me)) })) }; })
      .sort((a, b) => Number(b.mine) - Number(a.mine) || Number(b.following) - Number(a.following) || Date.parse(b.at) - Date.parse(a.at));
    return { total: seen.length, following: seen.filter((x) => x.following).length, items: seen.slice(p_skip, p_skip + p_limit) };
  },
  app_error_log: (a, db) => {
    const rows = db.rowsOf('app_errors');
    const have = rows.find((r) => r.fingerprint === a.p_fingerprint);
    if (have) { have.count += 1; have.last_at = new Date().toISOString(); return; }
    db.seed('app_errors', [{ fingerprint: a.p_fingerprint, source: a.p_source, message: a.p_message, stack: a.p_stack, place: a.p_place, account_id: a.p_account, count: 1, first_at: new Date().toISOString(), last_at: new Date().toISOString() }]);
  },
};
