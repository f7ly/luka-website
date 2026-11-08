// Supabase REST data layer for the LuKa Cloudflare Worker.
// Server-side only: SUPABASE_SERVICE_ROLE_KEY must remain a Worker Secret.
export function createSupabase(env) {
  const baseUrl = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '');

  if (!baseUrl || !/^https:\/\//i.test(baseUrl)) {
    throw new Error('SUPABASE_URL is missing or invalid.');
  }
  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured.');
  }

  async function request(table, {
    method = 'GET',
    query = '',
    body,
    prefer = '',
    headers = {}
  } = {}) {
    if (!/^[a-z_][a-z0-9_]*$/i.test(table)) throw new Error('Invalid Supabase table name.');
    const url = baseUrl + '/rest/v1/' + encodeURIComponent(table) + (query ? '?' + query : '');
    const response = await fetch(url, {
      method,
      headers: {
        apikey: serviceKey,
        ...(serviceKey.startsWith('eyJ') ? { authorization: 'Bearer ' + serviceKey } : {}),
        'content-type': 'application/json',
        ...(prefer ? { Prefer: prefer } : {}),
        ...headers
      },
      signal: AbortSignal.timeout(12000),
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });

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

  return Object.freeze({
    count,
    select(table, query = 'select=*') {
      return request(table, { query });
    },
    insert(table, rows, { returning = true } = {}) {
      return request(table, {
        method: 'POST',
        body: rows,
        prefer: returning ? 'return=representation' : 'return=minimal'
      });
    },
    upsert(table, rows, { onConflict, returning = true } = {}) {
      const query = onConflict ? 'on_conflict=' + encodeURIComponent(onConflict) : '';
      return request(table, {
        method: 'POST',
        query,
        body: rows,
        prefer: 'resolution=merge-duplicates,' + (returning ? 'return=representation' : 'return=minimal')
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
    async rpc(functionName, args = {}) {
      if (!/^[a-z_][a-z0-9_]*$/i.test(functionName)) throw new Error('Invalid Supabase function name.');
      const response = await fetch(baseUrl + '/rest/v1/rpc/' + encodeURIComponent(functionName), {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          ...(serviceKey.startsWith('eyJ') ? { authorization: 'Bearer ' + serviceKey } : {}),
          'content-type': 'application/json'
        },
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
      const response = await request('/object/' + STORAGE_BUCKET + '/' + storagePath(key), {
        method: 'POST', headers: { 'content-type': contentType, 'x-upsert': upsert ? 'true' : 'false', 'cache-control': 'max-age=31536000' }, body
      });
      return response.json();
    },
    async createSignedUploadUrl(key, { upsert = false } = {}) {
      const response = await request('/object/upload/sign/' + STORAGE_BUCKET + '/' + storagePath(key), {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(upsert ? { 'x-upsert': 'true' } : {}) },
        body: JSON.stringify({})
      });
      const data = await response.json();
      if (!data?.url) throw new Error('Supabase did not return a signed upload URL.');
      const signedPath = String(data.url);
      const storagePathname = signedPath.startsWith('/storage/v1/')
        ? signedPath
        : '/storage/v1' + (signedPath.startsWith('/') ? signedPath : '/' + signedPath);
      const signedUrl = /^https:\/\//i.test(signedPath) ? signedPath : new URL(storagePathname, baseUrl).toString();
      const token = new URL(signedUrl).searchParams.get('token');
      if (!token) throw new Error('Supabase did not return a signed upload token.');
      const storageHost = new URL(baseUrl);
      if (storageHost.hostname.endsWith('.supabase.co')) storageHost.hostname = storageHost.hostname.replace(/\.supabase\.co$/, '.storage.supabase.co');
      const tusEndpoint = storageHost.origin + '/storage/v1/upload/resumable';
      return { signedUrl, token, tusEndpoint };
    },
    async download(key) {
      return fetch(baseUrl + '/storage/v1/object/' + STORAGE_BUCKET + '/' + storagePath(key), { headers });
    },
    async list(prefix = '', { limit = 100, offset = 0 } = {}) {
      const response = await request('/object/list/' + STORAGE_BUCKET, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prefix, limit, offset, sortBy: { column: 'name', order: 'asc' } })
      });
      return response.json();
    },
    async remove(key) {
      const response = await request('/object/' + STORAGE_BUCKET, {
        method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: [String(key || '')] })
      });
      return response.json().catch(() => ({}));
    }
  });
}
