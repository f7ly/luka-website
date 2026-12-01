// Endpoints for the LuKa iPhone app (/api/app/*). Kept apart from the website's routes.
// Listener accounts, likes, playlists and notification tokens live in the app_* tables.
import { createSupabase } from './supabase-db.js';

const SESSION_DAYS = 90;
const encoder = new TextEncoder();

const reply = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  }
});
const fail = (message, status = 400) => reply({ error: message }, status);
const text = (value, max) => String(value ?? '').trim().slice(0, max);

const toBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromBase64 = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

async function hashPassword(password, salt = crypto.getRandomValues(new Uint8Array(16)), rounds = 100000) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256);
  return `pbkdf2$${rounds}$${toBase64(salt)}$${toBase64(bits)}`;
}

async function passwordMatches(password, stored) {
  const [kind, rounds, salt, expected] = String(stored || '').split('$');
  if (kind !== 'pbkdf2' || !salt || !expected) return false;
  const fresh = (await hashPassword(password, fromBase64(salt), Number(rounds))).split('$')[3];
  if (fresh.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < fresh.length; i++) diff |= fresh.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return toBase64(digest).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function startSession(db, listenerId) {
  const token = toBase64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await db.insert('app_sessions', { token_hash: await sha256(token), listener_id: listenerId, expires_at: expires });
  return token;
}

async function listenerFrom(request, db) {
  const header = request.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token || token.length > 200) return null;
  const rows = await db.select('app_sessions', 'select=listener_id,expires_at&token_hash=eq.' + encodeURIComponent(await sha256(token)) + '&limit=1');
  const session = rows?.[0];
  if (!session || new Date(session.expires_at).getTime() < Date.now()) return null;
  const people = await db.select('app_listeners', 'select=id,email,name&id=eq.' + Number(session.listener_id) + '&limit=1');
  return people?.[0] || null;
}

const publicListener = (listener) => ({ id: listener.id, email: listener.email, name: listener.name });
const validEmail = (value) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(value);

async function body(request) {
  try { return await request.json(); } catch { return {}; }
}

/** Answers /api/app/* requests, or returns null when the path is not one of them. */
export async function handleAppApi(request, env, url) {
  const path = url.pathname;
  if (!path.startsWith('/api/app/')) return null;
  const method = request.method;
  const db = createSupabase(env);

  try {
    // Sign up and sign in.
    if (path === '/api/app/signup' && method === 'POST') {
      const data = await body(request);
      const email = text(data.email, 254).toLowerCase();
      const name = text(data.name, 60);
      const password = String(data.password || '');
      if (!validEmail(email)) return fail('Enter a valid email.');
      if (password.length < 8) return fail('Use at least 8 characters for the password.');
      const taken = await db.select('app_listeners', 'select=id&email=eq.' + encodeURIComponent(email) + '&limit=1');
      if (taken?.length) return fail('This email already has an account.', 409);
      const created = await db.insert('app_listeners', { email, name: name || email.split('@')[0], password_hash: await hashPassword(password) });
      const listener = created[0];
      return reply({ token: await startSession(db, listener.id), listener: publicListener(listener) });
    }
    if (path === '/api/app/login' && method === 'POST') {
      const data = await body(request);
      const email = text(data.email, 254).toLowerCase();
      const rows = await db.select('app_listeners', 'select=id,email,name,password_hash&email=eq.' + encodeURIComponent(email) + '&limit=1');
      const listener = rows?.[0];
      if (!listener || !(await passwordMatches(String(data.password || ''), listener.password_hash))) return fail('Wrong email or password.', 401);
      return reply({ token: await startSession(db, listener.id), listener: publicListener(listener) });
    }

    // Sign in with a 6-digit code sent by email (Supabase Auth sends the email).
    if (path === '/api/app/code' && method === 'POST') {
      const email = text((await body(request)).email, 254).toLowerCase();
      if (!validEmail(email)) return fail('Enter a valid email.');
      const sent = await supabaseAuth(env, '/otp', { email, create_user: true });
      if (!sent.ok) return fail('We could not send the code. Try again in a minute.', 502);
      return reply({ ok: true });
    }
    if (path === '/api/app/code/verify' && method === 'POST') {
      const data = await body(request);
      const email = text(data.email, 254).toLowerCase();
      const code = text(data.code, 10).replace(/\D/g, '');
      if (!validEmail(email) || code.length < 6) return fail('Enter the code from the email.');
      const checked = await supabaseAuth(env, '/verify', { type: 'email', email, token: code });
      if (!checked.ok) return fail('That code is wrong or has expired.', 401);
      const found = await db.select('app_listeners', 'select=id,email,name&email=eq.' + encodeURIComponent(email) + '&limit=1');
      let listener = found?.[0];
      if (!listener) {
        const created = await db.insert('app_listeners', { email, name: text(data.name, 60) || email.split('@')[0], password_hash: 'code$' });
        listener = created[0];
      }
      return reply({ token: await startSession(db, listener.id), listener: publicListener(listener) });
    }

    // Sign in with Apple: the app sends Apple's signed token; we check it against Apple's keys.
    if (path === '/api/app/apple' && method === 'POST') {
      const data = await body(request);
      const claims = await verifyAppleToken(String(data.identityToken || ''), env);
      if (!claims) return fail('Apple sign-in could not be confirmed.', 401);
      const email = text(claims.email || `${claims.sub}@apple.lukahere`, 254).toLowerCase();
      const found = await db.select('app_listeners', 'select=id,email,name&email=eq.' + encodeURIComponent(email) + '&limit=1');
      let listener = found?.[0];
      if (!listener) {
        const name = text(data.name, 60) || 'LuKa listener';
        const created = await db.insert('app_listeners', { email, name, password_hash: 'apple$' + claims.sub });
        listener = created[0];
      }
      return reply({ token: await startSession(db, listener.id), listener: publicListener(listener) });
    }

    // Notification tokens can be saved before signing in.
    if (path === '/api/app/push-token' && method === 'POST') {
      const data = await body(request);
      const token = text(data.token, 200);
      if (!/^ExponentPushToken\[[\w-]+\]$/.test(token)) return fail('Invalid token.');
      const listener = await listenerFrom(request, db);
      await db.upsert('app_push_tokens', [{ token, listener_id: listener?.id ?? null, platform: text(data.platform, 10) || 'ios', updated_at: new Date().toISOString() }], { onConflict: 'token', returning: false });
      return reply({ ok: true });
    }

    const listener = await listenerFrom(request, db);
    if (!listener) return fail('Sign in first.', 401);
    const me = Number(listener.id);

    if (path === '/api/app/me' && method === 'GET') return reply({ listener: publicListener(listener) });
    if (path === '/api/app/me' && method === 'PATCH') {
      const name = text((await body(request)).name, 60);
      if (!name) return fail('Write a name.');
      await db.update('app_listeners', 'id=eq.' + me, { name }, { returning: false });
      return reply({ listener: { ...publicListener(listener), name } });
    }
    if (path === '/api/app/logout' && method === 'POST') {
      const header = request.headers.get('authorization') || '';
      await db.remove('app_sessions', 'token_hash=eq.' + encodeURIComponent(await sha256(header.slice(7).trim())), { returning: false });
      return reply({ ok: true });
    }
    if (path === '/api/app/account' && method === 'DELETE') {
      await db.remove('app_listeners', 'id=eq.' + me, { returning: false });
      return reply({ ok: true });
    }

    // Liked songs.
    if (path === '/api/app/likes' && method === 'GET') {
      const rows = await db.select('app_likes', 'select=item_id,created_at&listener_id=eq.' + me + '&order=created_at.desc');
      return reply({ likes: (rows || []).map((row) => row.item_id) });
    }
    const likeMatch = path.match(/^\/api\/app\/likes\/(\d+)$/);
    if (likeMatch && method === 'PUT') {
      await db.upsert('app_likes', [{ listener_id: me, item_id: Number(likeMatch[1]) }], { onConflict: 'listener_id,item_id', returning: false });
      return reply({ ok: true });
    }
    if (likeMatch && method === 'DELETE') {
      await db.remove('app_likes', 'listener_id=eq.' + me + '&item_id=eq.' + Number(likeMatch[1]), { returning: false });
      return reply({ ok: true });
    }

    // Playlists.
    if (path === '/api/app/playlists' && method === 'GET') {
      const lists = await db.select('app_playlists', 'select=id,name,created_at&listener_id=eq.' + me + '&order=created_at.desc');
      const ids = (lists || []).map((list) => list.id);
      const items = ids.length ? await db.select('app_playlist_items', 'select=playlist_id,item_id,position&playlist_id=in.(' + ids.join(',') + ')&order=position.asc') : [];
      return reply({ playlists: (lists || []).map((list) => ({ ...list, items: (items || []).filter((row) => row.playlist_id === list.id).map((row) => row.item_id) })) });
    }
    if (path === '/api/app/playlists' && method === 'POST') {
      const name = text((await body(request)).name, 60);
      if (!name) return fail('Give the playlist a name.');
      const created = await db.insert('app_playlists', { listener_id: me, name });
      return reply({ playlist: { ...created[0], items: [] } });
    }
    const listMatch = path.match(/^\/api\/app\/playlists\/(\d+)(?:\/items(?:\/(\d+))?)?$/);
    if (listMatch) {
      const listId = Number(listMatch[1]);
      const owned = await db.select('app_playlists', 'select=id&id=eq.' + listId + '&listener_id=eq.' + me + '&limit=1');
      if (!owned?.length) return fail('Playlist not found.', 404);
      const itemsPath = path.includes('/items');
      if (!itemsPath && method === 'PATCH') {
        const name = text((await body(request)).name, 60);
        if (!name) return fail('Give the playlist a name.');
        await db.update('app_playlists', 'id=eq.' + listId, { name }, { returning: false });
        return reply({ ok: true });
      }
      if (!itemsPath && method === 'DELETE') {
        await db.remove('app_playlists', 'id=eq.' + listId, { returning: false });
        return reply({ ok: true });
      }
      if (itemsPath && !listMatch[2] && method === 'POST') {
        const itemId = Number((await body(request)).item_id);
        if (!itemId) return fail('Pick a song.');
        const last = await db.select('app_playlist_items', 'select=position&playlist_id=eq.' + listId + '&order=position.desc&limit=1');
        await db.upsert('app_playlist_items', [{ playlist_id: listId, item_id: itemId, position: (last?.[0]?.position ?? -1) + 1 }], { onConflict: 'playlist_id,item_id', returning: false });
        return reply({ ok: true });
      }
      if (itemsPath && listMatch[2] && method === 'DELETE') {
        await db.remove('app_playlist_items', 'playlist_id=eq.' + listId + '&item_id=eq.' + Number(listMatch[2]), { returning: false });
        return reply({ ok: true });
      }
    }

    return fail('Not found.', 404);
  } catch (error) {
    console.error('App API failed:', error && error.stack ? error.stack : error);
    // Before the app tables exist, say so plainly instead of a vague failure.
    if (error && (error.code === '42P01' || error.code === 'PGRST205')) return fail('The app is not set up on the server yet.', 503);
    return fail('Something went wrong. Try again.', 500);
  }
}

async function supabaseAuth(env, route, payload) {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '');
  try {
    return await fetch(base + '/auth/v1' + route, {
      method: 'POST',
      headers: { apikey: key, ...(key.startsWith('eyJ') ? { authorization: 'Bearer ' + key } : {}), 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return { ok: false };
  }
}

const APPLE_AUDIENCES = ['com.lukahere.app', 'host.exp.Exponent'];
let appleKeys = null;

async function verifyAppleToken(token, env) {
  try {
    const [head, payload, signature] = token.split('.');
    if (!head || !payload || !signature) return null;
    const decode = (part) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - part.length % 4) % 4)), (c) => c.charCodeAt(0))));
    const header = decode(head);
    const claims = decode(payload);
    if (!appleKeys) appleKeys = (await (await fetch('https://appleid.apple.com/auth/keys')).json()).keys || [];
    const jwk = appleKeys.find((key) => key.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const sig = Uint8Array.from(atob(signature.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - signature.length % 4) % 4)), (c) => c.charCodeAt(0));
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, encoder.encode(head + '.' + payload));
    const audiences = [...APPLE_AUDIENCES, ...String(env.APPLE_BUNDLE_IDS || '').split(',').map((x) => x.trim()).filter(Boolean)];
    if (!ok || claims.iss !== 'https://appleid.apple.com' || !audiences.includes(claims.aud) || claims.exp * 1000 < Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

/** /api/admin/app/*: listeners and alerts for the App page in LuKa Studio. Called after the admin check. */
export async function handleAppAdmin(request, env, url, role) {
  const path = url.pathname;
  if (!path.startsWith('/api/admin/app/')) return null;
  const json = (data, status = 200) => reply(data, status);
  const db = createSupabase(env);
  const manager = ['owner', 'admin'].includes(role);
  try {
    if (path === '/api/admin/app/listeners' && request.method === 'GET') {
      const [listeners, tokens, likes, lists] = await Promise.all([
        db.select('app_listeners', 'select=id,email,name,created_at&order=created_at.desc&limit=500'),
        db.select('app_push_tokens', 'select=token'),
        db.select('app_likes', 'select=item_id'),
        db.select('app_playlists', 'select=id'),
      ]);
      const counts = {};
      for (const row of likes || []) counts[row.item_id] = (counts[row.item_id] || 0) + 1;
      return json({ listeners: listeners || [], devices: (tokens || []).length, likes: counts, playlists: (lists || []).length });
    }
    const listenerMatch = path.match(/^\/api\/admin\/app\/listeners\/(\d+)$/);
    if (listenerMatch && request.method === 'DELETE') {
      if (!manager) return json({ error: 'Only the owner or an admin can do this.' }, 403);
      await db.remove('app_listeners', 'id=eq.' + Number(listenerMatch[1]), { returning: false });
      return json({ ok: true });
    }
    if (path === '/api/admin/app/notify' && request.method === 'POST') {
      if (!manager) return json({ error: 'Only the owner or an admin can do this.' }, 403);
      const data = await body(request);
      const message = text(data.body, 180);
      if (!message) return json({ error: 'Write the message.' }, 400);
      const sent = await sendAlert(env, { title: text(data.title, 60) || 'LuKa', body: message, data: data.itemId ? { itemId: Number(data.itemId) } : {} });
      return json({ ok: true, sent });
    }
    return json({ error: 'Not found.' }, 404);
  } catch (error) {
    console.error('App admin failed:', error && error.stack ? error.stack : error);
    if (error && (error.code === '42P01' || error.code === 'PGRST205')) return json({ error: 'The app tables are not set up yet. Run the app SQL file in Supabase.', setup: false }, 503);
    return json({ error: 'Something went wrong. Try again.' }, 500);
  }
}

async function sendAlert(env, { title, body: message, data }) {
  const db = createSupabase(env);
  const rows = await db.select('app_push_tokens', 'select=token');
  const tokens = (rows || []).map((row) => row.token);
  for (let i = 0; i < tokens.length; i += 100) {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(tokens.slice(i, i + 100).map((to) => ({ to, title, body: message, sound: 'default', data }))),
    });
  }
  return tokens.length;
}

/** Tells every app install that a new song is out. Never throws. */
export async function announceRelease(env, item) {
  try {
    await sendAlert(env, { title: 'LuKa', body: 'نزل جديد: ' + String(item.title || '').slice(0, 80), data: { itemId: item.id } });
  } catch (error) {
    console.error('Release announcement failed:', error && error.stack ? error.stack : error);
  }
}
