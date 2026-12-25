// Runs the Worker's app API against the in-memory Supabase: no network, nothing real is touched.
import { createFake, FAKE_URL } from './fake-supabase.mjs';
import { handleAppApi } from '../src/worker/app-api.js';
import { forgetRank } from '../src/worker/app-waves.js';
import { createSupabase } from '../src/worker/supabase-db.js';
import { settleWave } from '../src/worker/wave-gate.js';
import { OneTrip } from '../src/worker/one-trip.js';
import { forgetConfig } from '../src/worker/app-config.js';

// As in production, where calls run beside the database (ONE_TRIP=no: each read by itself).
const ONE_TRIP = process.env.ONE_TRIP !== 'no';

export function setup() {
  const db = createFake();
  forgetRank();
  forgetConfig();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.startsWith(FAKE_URL)) return db.handle(url, init);
    throw new Error('Tests may not reach the network: ' + url);
  };
  const env = { SUPABASE_URL: FAKE_URL, SUPABASE_SERVICE_ROLE_KEY: 'test-service-key' };
  let pending = [];
  const ctx = { waitUntil: (p) => { pending.push(Promise.resolve(p).catch(() => {})); } };
  const settle = async () => { while (pending.length) { const now = pending; pending = []; await Promise.all(now); } };

  async function call(method, path, { token, body, raw, cf, headers = {} } = {}) {
    const url = new URL('https://app.lukahere.com' + path);
    const request = new Request(url, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers },
      ...(raw ? { body: raw } : body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (cf) Object.defineProperty(request, 'cf', { value: cf });
    const response = await handleAppApi(request, ONE_TRIP ? { ...env, TRIP: new OneTrip() } : env, url, ctx);
    await settle();
    const text = await response.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: response.status, data };
  }

  // A signed-in listener: the same token hashing as the Worker (SHA-256, base64url).
  async function person(id, extra = {}) {
    db.seed('app_listeners', [{ id, name: 'Person ' + id, username: 'p' + id, email: `p${id}@luka.test`, avatar_url: '', verified: 0, ...extra }]);
    const token = 'token-' + id + '-' + Math.random().toString(36).slice(2);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
    const hash = Buffer.from(digest).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    db.seed('app_sessions', [{ token_hash: hash, listener_id: id, expires_at: new Date(Date.now() + 864e5).toISOString() }]);
    return token;
  }

  // Everything waiting at the gate is found sound and goes out (as the workflow and the clock would).
  async function passGate() {
    const env2 = createSupabase(env);
    for (const w of db.rows('app_waves').filter((x) => x.status === 'checking')) { Object.assign(w, { check_rules: 'ok', check_file: 'ok', content_checked_at: new Date().toISOString() }); await settleWave(env2, w.id); }
  }

  function wave(id, accountId, extra = {}) {
    db.seed('app_waves', [{ id, account_id: accountId, artist_id: null, kind: 'video', video_path: `waves/${accountId}/v${id}.mp4`, poster_path: '', caption: '', track_id: null,
      sound_start: 0, sound_volume: 1, video_volume: 1, duration: 10, width: 720, height: 1280, views: 0, completes: 0, watch_seconds: 0, likes: 0, comments: 0, saves: 0, shares: 0,
      allow_comments: true, status: 'live', visibility: 'everyone', tags: [], title: '', location: '', media: [], overlays: [], ai: false, allow_download: true, allow_reuse: true,
      removed_at: null, edits: {}, pinned_at: null, ...extra }]);
  }

  const done = () => { globalThis.fetch = realFetch; };
  return { db, env, passGate, call, person, wave, settle, done };
}
