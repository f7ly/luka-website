import { smallOf } from './small-pictures.js';
import { wrongWithWhole } from './file-kinds.js';
import { CLOSED, isClosed, roomOf } from './closed-files.js';
// Supabase REST data layer for the LuKa Cloudflare Worker.
// Server-side only: SUPABASE_SERVICE_ROLE_KEY must remain a Worker Secret.
import { ringingAlerts } from './live-notes.js';
import { firstHome, homeOf, isMoving, isSecond, notNow, STAYS } from './db-home.js';
import { JUST_READS, READS, tablesOf, WIDE } from './memory.js';
import { ALONE } from './one-trip.js';

/** Every alert it writes also rings that person's open phones (live-notes.js). */
export const createSupabase = (env) => ringingAlerts(plain(env), env);
function plain(env) {
  const { base: baseUrl, key: serviceKey } = homeOf(env); const shut = isMoving(env);

  if (!baseUrl || !/^https:\/\//i.test(baseUrl)) {
    throw new Error('SUPABASE_URL is missing or invalid.');
  }
  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured.');
  }

  // Inside a batch (see near-db.js): the same read asked twice at once is one trip. Any write starts over.
  const reads = env.READS; const memory = env.MEMORY;
  // What this page asks is noted, for it to be asked together next time (see ahead.js).
  const noted = (kind, name, said, rows) => {
    if (!env.ASKED) return rows;
    const q = { kind, name, said }; env.ASKED.push(q);
    // (Too much of it to be kept: it would only be asked twice.)
    rows.then((r) => { if (Array.isArray(r) && r.length > WIDE) q.big = true; }, () => { q.big = true; }); return rows;
  };
  async function request(table, options = {}) {
    const { method = 'GET', query = '', headers } = options;
    // Beside the database, a moment's memory of what it said (see memory.js).
    if (memory && method === 'GET') {
      const rows = memory.read(tablesOf(table, query), table + '?' + query + JSON.stringify(headers || '') + (options.prefer || ''), () => ask(table, options));
      return headers && Object.keys(headers).length || options.prefer ? rows : noted('get', table, query, rows);
    }
    if (memory) return memory.write(table, method, () => ask(table, options));
    if (!reads) return ask(table, options);
    if (method !== 'GET') { reads.clear(); return ask(table, options); }
    const key = table + '?' + query + JSON.stringify(headers || '') + (options.prefer || '');
    if (!reads.has(key)) reads.set(key, ask(table, options));
    // Each gets a copy of its own: what one changes in its rows never shows in another's.
    return structuredClone(await reads.get(key));
  }

  // Beside the database (near-db.js), reads asked at the same moment go in one trip (one-trip.js).
  async function ask(table, options = {}) {
    const { method = 'GET', query = '', prefer = '', headers } = options;
    if (env.TRIP && method === 'GET' && !prefer && !(headers && Object.keys(headers).length)) {
      env.TRIP.send ||= (list) => rpc('app_reads', { p: list });
      const answer = env.TRIP.ask(table, query);
      if (answer) { const rows = await answer; if (rows !== ALONE) return rows; }
    }
    return askAlone(table, options);
  }

  async function askAlone(table, {
    method = 'GET',
    query = '',
    body,
    prefer = '',
    headers = {}
  } = {}) {
    if (!/^[a-z_][a-z0-9_]*$/i.test(table)) throw new Error('Invalid Supabase table name.');
    if (shut && method !== 'GET') throw notNow();
    const url = baseUrl + '/rest/v1/' + encodeURIComponent(table) + (query ? '?' + query : '');
    const send = (ms) => fetch(url, {
      method,
      headers: {
        apikey: serviceKey,
        ...(serviceKey.startsWith('eyJ') ? { authorization: 'Bearer ' + serviceKey } : {}),
        'content-type': 'application/json',
        ...(prefer ? { Prefer: prefer } : {}),
        ...headers
      },
      signal: AbortSignal.timeout(ms),
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    // A read that hangs or drops (the database far away having a slow moment) is asked once more,
    // with a shorter wait; writes are never sent twice.
    let response;
    try {
      response = await send(method === 'GET' ? 8000 : 12000);
    } catch (problem) {
      if (method !== 'GET') throw problem;
      response = await send(8000);
    }

    const raw = await response.text();
    let data = null;
    if (raw) {
      try { data = JSON.parse(raw); }
      catch { data = raw; }
    }
    if (!response.ok) {
      const message = data && typeof data === 'object'
        ? (data.message || data.details || data.hint || data.code || 'Supabase request failed')
        : 'Supabase request failed';
      const error = new Error(String(message).slice(0, 500));
      error.status = response.status;
      error.code = data && typeof data === 'object' ? data.code : undefined;
      throw error;
    }
    return data;
  }

  // The database gives a thousand rows at a time and no more: asked for more than that, the rest is asked for too.
  async function many(table, query, most) {
    const out = [];
    for (let from = 0; from < Math.min(most, 30000); from += 1000) {
      const size = Math.min(1000, most - from);
      const rows = (await request(table, { query: query.replace(/(^|&)limit=\d+/, '$1limit=' + size) + (from ? '&offset=' + from : '') })) || [];
      out.push(...rows); if (rows.length < size) break;
    }
    return out;
  }

  async function count(table, query = 'select=*') {
    if (!/^[a-z_][a-z0-9_]*$/i.test(table)) throw new Error('Invalid Supabase table name.');
    const url = baseUrl + '/rest/v1/' + encodeURIComponent(table) + (query ? '?' + query : '');
    const response = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(12000),
      headers: {
        apikey: serviceKey,
        ...(serviceKey.startsWith('eyJ') ? { authorization: 'Bearer ' + serviceKey } : {}),
        Prefer: 'count=exact',
        Range: '0-0'
      }
    });
    if (!response.ok) {
      const raw = await response.text();
      let data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch {}
      const message = data && typeof data === 'object'
        ? (data.message || data.details || data.hint || data.code || 'Supabase count failed')
        : 'Supabase count failed';
      const error = new Error(String(message).slice(0, 500));
      error.status = response.status;
      error.code = data && typeof data === 'object' ? data.code : undefined;
      throw error;
    }
    const contentRange = response.headers.get('content-range') || '';
    const match = contentRange.match(/\/(\d+|\*)$/);
    if (!match || match[1] === '*') throw new Error('Supabase did not return an exact row count for ' + table + '.');
    return Number(match[1]);
  }

  async function rpc(functionName, args = {}) {
    if (!/^[a-z_][a-z0-9_]*$/i.test(functionName)) throw new Error('Invalid Supabase function name.');
    if (shut && !READS[functionName] && !JUST_READS.has(functionName) && !STAYS.has(functionName)) throw notNow();
    const { base: baseUrl, key: serviceKey } = STAYS.has(functionName) ? firstHome(env) : homeOf(env);
    const response = await fetch(baseUrl + '/rest/v1/rpc/' + encodeURIComponent(functionName), {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        ...(serviceKey.startsWith('eyJ') ? { authorization: 'Bearer ' + serviceKey } : {}),
        'content-type': 'application/json'
      },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify(args)
    });
    const raw = await response.text();
    let data = null;
    if (raw) {
      try { data = JSON.parse(raw); } catch { data = raw; }
    }
    if (!response.ok) {
      const message = data && typeof data === 'object'
        ? (data.message || data.details || data.hint || data.code || 'Supabase RPC failed')
        : 'Supabase RPC failed';
      const error = new Error(String(message).slice(0, 500));
      error.status = response.status;
      error.code = data && typeof data === 'object' ? data.code : undefined;
      throw error;
    }
    return data;
  }

  return Object.freeze({
    /** The files are kept beside another database than this one. */ filesElsewhere: isSecond(env),
    count: memory ? (table, query = 'select=*') => memory.read(tablesOf(table, query), 'count ' + table + '?' + query, () => count(table, query)) : count,
    select(table, query = 'select=*') {
      const most = Number(/(?:^|&)limit=(\d+)/.exec(query)?.[1]) || 0;
      return most > 1000 && !/(?:^|&)offset=/.test(query) ? many(table, query, most) : request(table, { query });
    },
    insert(table, rows, { returning = true } = {}) {
      return request(table, {
        method: 'POST',
        body: rows,
        prefer: returning ? 'return=representation' : 'return=minimal'
      });
    },
    // ignoreDuplicates: a row that's already there stays as it was (a first vote counts).
    upsert(table, rows, { onConflict, returning = true, ignoreDuplicates = false } = {}) {
      const query = onConflict ? 'on_conflict=' + encodeURIComponent(onConflict) : '';
      return request(table, {
        method: 'POST',
        query,
        body: rows,
        prefer: 'resolution=' + (ignoreDuplicates ? 'ignore-duplicates' : 'merge-duplicates') + ',' + (returning ? 'return=representation' : 'return=minimal')
      });
    },
    update(table, query, values, { returning = true } = {}) {
      return request(table, {
        method: 'PATCH',
        query,
        body: values,
        prefer: returning ? 'return=representation' : 'return=minimal'
      });
    },
    remove(table, query, { returning = true } = {}) {
      return request(table, {
        method: 'DELETE',
        query,
        prefer: returning ? 'return=representation' : 'return=minimal'
      });
    },
    rpc: memory ? (name, args = {}) => { const rows = memory.call(name, args, () => rpc(name, args)); return READS[name] ? noted('rpc', name, JSON.stringify(args), rows) : rows; } : rpc
  });
}


// Supabase Storage adapter. All uploads and object management stay server-side.
const STORAGE_BUCKET = 'luka-media';
function storagePath(key) {
  return String(key || '').split('/').map(part => encodeURIComponent(part)).join('/');
}
export function createSupabaseStorage(env) {
  const baseUrl = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '');
  if (!baseUrl || !/^https:\/\//i.test(baseUrl) || !serviceKey) throw new Error('Supabase Storage configuration is missing.');
  const headers = { apikey: serviceKey, ...(serviceKey.startsWith('eyJ') ? { authorization: 'Bearer ' + serviceKey } : {}) };
  async function request(path, options = {}) {
    const response = await fetch(baseUrl + '/storage/v1' + path, { ...options, headers: { ...headers, ...(options.headers || {}) } });
    if (!response.ok) {
      const raw = await response.text();
      let message = 'Supabase Storage request failed (' + response.status + ')';
      try { const parsed = JSON.parse(raw); message = parsed.message || parsed.error || parsed.statusCode || message; } catch {}
      const error = new Error(String(message).slice(0, 400)); error.status = response.status; throw error;
    }
    return response;
  }
  return Object.freeze({
    async upload(key, body, { contentType = 'application/octet-stream', upsert = true } = {}) {
      // Whatever sends it (the app, LuKa Studio, a link, YouTube): it has to be what it says it is.
      const wrong = key.startsWith('diagnostics/') ? '' : await wrongWithWhole(key, body);
      if (wrong) { const error = new Error('This file isn’t what it says it is, so it wasn’t used.'); error.badFile = wrong; throw error; }
      const response = await request('/object/' + roomOf(key) + '/' + storagePath(key), {
        method: 'POST', headers: { 'content-type': contentType, 'x-upsert': upsert ? 'true' : 'false', 'cache-control': 'max-age=31536000' }, body
      });
      return response.json();
    },
    async download(key, range = '', { play = false } = {}) {
      const from = (room) => fetch(baseUrl + '/storage/v1/object/' + room + '/' + storagePath(key), { headers: range ? { ...headers, range } : headers });
      // Playing a song (they're for everyone): the open road skips the look at who's asking, so the first bytes come sooner.
      if (play && String(key).startsWith('audio/') && !isClosed(key)) {
        const open = await fetch(baseUrl + '/storage/v1/object/public/' + STORAGE_BUCKET + '/' + storagePath(key), { headers: range ? { range } : {} }).catch(() => null);
        if (open?.ok) return open;
        await open?.body?.cancel().catch(() => {});
      }
      const first = await from(roomOf(key));
      if (!isClosed(key) || ![400, 404].includes(first.status)) return first;
      // Not moved into the closed room yet (see closeOld).
      const before = await from(STORAGE_BUCKET); if (before.ok) { await first.body?.cancel().catch(() => {}); return before; }
      await before.body?.cancel().catch(() => {}); return first;
    },
    async list(prefix = '', { limit = 100, offset = 0, room = roomOf(prefix) } = {}) {
      const response = await request('/object/list/' + room, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prefix, limit, offset, sortBy: { column: 'name', order: 'asc' } })
      });
      return response.json();
    },
    /** The same file under another name (made there, nothing is downloaded). */
    async copy(from, to) {
      const go = (room) => request('/object/copy', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bucketId: room, sourceKey: from, destinationKey: to, destinationBucket: roomOf(to) }) });
      const response = await go(roomOf(from)).catch((e) => { if (!isClosed(from)) throw e; return go(STORAGE_BUCKET); });
      return response.json();
    },
    /** The same file, moved (from the room its name belongs to, or the one said). */
    async move(from, to, room = roomOf(from)) {
      const response = await request('/object/move', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bucketId: room, sourceKey: from, destinationKey: to, destinationBucket: roomOf(to) }) });
      return response.json().catch(() => ({}));
    },
    /** Where a phone sends a file straight to, or takes one from (our workflow). */
    async putLink(key, over = false) {
      const out = await (await request('/object/upload/sign/' + roomOf(key) + '/' + storagePath(key), { method: 'POST', headers: { 'content-type': 'application/json', ...(over ? { 'x-upsert': 'true' } : {}) }, body: '{}' })).json();
      if (!out.url) throw new Error('Could not get an upload link.');
      return baseUrl + '/storage/v1' + (String(out.url).startsWith('/') ? '' : '/') + out.url;
    },
    async getLink(key, seconds = 7200) {
      const out = await (await request('/object/sign/' + roomOf(key) + '/' + storagePath(key), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expiresIn: seconds }) })).json();
      return baseUrl + '/storage/v1' + (String(out.signedURL || '').startsWith('/') ? '' : '/') + out.signedURL;
    },
    /** Deletes several files in one call. */
    async removeMany(keys) {
      const all = keys.map((k) => String(k || '')).filter(Boolean);
      const from = async (room, prefixes) => (prefixes.length ? (await request('/object/' + room, {
        method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prefixes })
      })).json().catch(() => []) : []);
      const inside = all.filter(isClosed); const gone = await from(CLOSED, [...inside, ...inside.map(smallOf).filter(Boolean)]);
      // One that wasn't in the closed room may still be where it was before (see closeOld).
      const left = new Set((Array.isArray(gone) ? gone : []).map((f) => f?.name));
      return [...(Array.isArray(gone) ? gone : []), ...[].concat(await from(STORAGE_BUCKET, all.filter((k) => !left.has(k))))];
    },
    async remove(key) {
      return this.removeMany([key]);
    }
  });
}
