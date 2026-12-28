// The app's data calls run beside the database. The database is in Sydney; run near the listener (the
// Gulf), each of a page's 10 to 20 questions to it crosses the world and the page takes 3 seconds and
// more. Run in a Durable Object placed in Oceania, the trip is made once: the phone's request goes
// there, asks everything next door in a few milliseconds each, and one answer comes back.
import { handleAppApi } from './app-api.js';
import { OneTrip } from './one-trip.js';
import { Ahead } from './ahead.js';
import { askThere, copyOn } from './second-db.js';
import { createSupabase } from './supabase-db.js';
import { forgetNear, Memory } from './memory.js';
import { keepDue, keepOn } from './keep.js';
import { isMoving, nearOf } from './db-home.js';

// One of them, so every write passes the memory it may have made old (it can serve hundreds of calls a second).
// Accounts, Waves, stories, messages, people, likes, follows, the catalog, mixes, charts, jams and posts.
// Files and app updates stay near the listener (they're kept at the edge).
const NEAR = /^\/api\/app\/(w\/|s\/|x\/|people(\/|$)|follows(\/|$)|likes(\/|$)|playlists(\/|$)|alerts$|version$|me(\/(security|theme))?$|history|gifts|batch$|catalog$|for-you$|jam(\/|$)|posts(\/|$)|charts(\/|$)|device\/accounts$|artist(\/|$)|tracks\/\d+\/(reaction|reactions)$|plays$|username\/check$|support(\/\d+(\/(reply|typing))?)?$|verify(\/(of\/\d+|withdraw|remind))?$|artists\/\d+\/(related|audience)$|tracks\/\d+\/alike$|w\/upload$|w\/comment-upload$)/;
// Files themselves stay near the listener; asking where to send one is only words.
// (Asking for the mark is sent with a photo: that goes from here.)
export const runsNearDb = (path, method = 'GET') => NEAR.test(path) && !(path === '/api/app/verify' && method !== 'GET') && (/^\/api\/app\/w\/(comment-)?upload$/.test(path) || !/upload|\/live|\/(avatar|cover|file|image|audio|canvas)$/.test(path));

/** The control panel's pages, and answering a ticket. (Its other changes may take long or carry files: those go from here.) */
export const panelNear = (path, method = 'GET') => /^\/api\/app\/panel(\/|$)/.test(path) && (method === 'GET' ? !/\/photo\//.test(path) : method === 'PUT' && /\/x\/tickets\/\d+(\/typing)?$/.test(path));
// It's made of the dashboard's own routes, so it's handed over by index.js.
let panel = null;
export const usePanel = (answer) => { panel = answer; };

const roomOf = (env, path) => {
  // One keeps the catalog ready for everyone.
  if (path === '/api/app/catalog') return nearOf(env).catalog;
  return nearOf(env).one;
};

/** One call answered here; the questions it asked last time go out together first (see ahead.js). */
async function answered(request, env, url, ctx) {
  const key = env.AHEAD && env.MEMORY ? await env.AHEAD.key(request, url).catch(() => null) : null;
  if (!key) return handleAppApi(request, env, url, ctx);
  await env.AHEAD.ask(key, createSupabase(env)).catch(() => 0);
  const asked = [];
  const answer = await handleAppApi(request, { ...env, ASKED: asked }, url, ctx);
  if (answer?.status === 200) env.AHEAD.learn(key, asked);
  return answer;
}

// Pages that each ask for several things ask for all of them in one trip: { paths: [...] } gives
// { answers: [{ status, data }] } in the same order. Only reading, and only what runs here anyway.
const BATCH_MAX = 24;
async function batch(request, env, url, ctx) {
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  if (request.method !== 'POST') return json({ error: 'Not found.' }, 404);
  const asked = await request.json().catch(() => null);
  const paths = Array.isArray(asked?.paths) ? asked.paths.slice(0, BATCH_MAX) : [];
  // The marks of the answers the phone has already (see same.js), in the same order.
  const have = Array.isArray(asked?.have) ? asked.have : [];
  // The same question asked by several of them (who is signed in, who they follow) goes to the database once.
  const shared = { ...env, READS: new Map() };
  const answers = await Promise.all(paths.map(async (path, i) => {
    const at = typeof path === 'string' && path.startsWith('/api/app/') && path.length < 4000 ? new URL(path, url.origin) : null;
    if (!at || at.origin !== url.origin || at.pathname === '/api/app/batch' || !runsNearDb(at.pathname)) return { status: 404, data: { error: 'Not found.' } };
    try {
      const headers = new Headers(request.headers); headers.delete('content-type'); headers.delete('content-length');
      if (typeof have[i] === 'string' && /^[a-f0-9]{1,40}$/.test(have[i])) headers.set('x-have', have[i]);
      const answer = await answered(new Request(at.toString(), { headers, ...(request.cf ? { cf: request.cf } : {}) }), shared, at, ctx);
      const mark = answer?.headers.get('x-mark');
      if (answer?.headers.get('x-same')) return { status: 200, same: true, mark };
      return { status: answer?.status || 404, ...(mark ? { mark } : {}), data: answer ? await answer.json().catch(() => null) : null };
    } catch { return { status: 500, data: { error: 'Try again.' } }; }
  }));
  return json({ answers });
}
const run = (request, env, url, ctx) => (url.pathname === '/api/app/batch' ? batch : panel && /^\/api\/app\/panel(\/|$)/.test(url.pathname) ? panel : answered)(request, env, url, ctx);

/** Runs an app call beside the database; here as before when that isn't possible. */
export async function nearDb(request, env, url, ctx) {
  if (!env.NEAR_DB || !(runsNearDb(url.pathname, request.method) || panelNear(url.pathname, request.method))) {
    const answer = await run(request, env, url, ctx);
    // Written from here (a sign-in, a new picture): what's kept beside the database goes before the phone asks again.
    if (env.NEAR_DB && !['GET', 'HEAD'].includes(request.method) && !/^\/api\/app\/(metrics|errors)$/.test(url.pathname)) { const gone = forgetNear(env); if (/upload/.test(url.pathname)) ctx?.waitUntil?.(gone); else await gone; }
    return answer;
  }
  // The body can be read once: it's kept, in case the call has to run here after all.
  const body = ['GET', 'HEAD'].includes(request.method) ? null : await request.arrayBuffer();
  const make = () => new Request(url.toString(), { method: request.method, headers: request.headers, ...(body?.byteLength ? { body } : {}), ...(request.cf ? { cf: request.cf } : {}) });
  try {
    const answer = await env.NEAR_DB.get(env.NEAR_DB.idFromName(roomOf(env, url.pathname)), { locationHint: nearOf(env).hint }).fetch(make());
    return new Response(answer.body, answer);
  } catch (problem) {
    console.error('Near the database failed, running here: ' + (problem?.message || problem));
    // Something sent that may have been done already isn't done twice.
    if (body && !problem?.overloaded && !/exceed|limit|overload|too many/i.test(String(problem?.message || ''))) {
      return new Response(JSON.stringify({ error: 'Try again.' }), { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
    }
    const answer = await run(make(), env, url, ctx);
    if (body) ctx?.waitUntil?.(forgetNear(env));
    return answer;
  }
}

export class NearDb {
  /** While the database moves: page after page, until the plan is through. */
  async alarm() {
    if (isMoving(this.env)) { if (await copyOn(this.env)) await this.state.storage.setAlarm(Date.now() + 50); return; }
    // A copy of the rows, a file at a time (keep.js). One that fails is tried again by itself, and from there at the next call.
    if (await keepOn(this.env, this.state.storage)) await this.state.storage.setAlarm(Date.now() + 50);
  }
  constructor(state, env) { this.state = state; this.env = env; this.memory = new Memory(); this.ahead = new Ahead(state.storage); }

  async fetch(request) {
    const began = Date.now();
    const url = new URL(request.url);
    if (url.pathname === '/time') return new Response('', { status: (await askThere(this.env, url.searchParams.get('which'))) ? 200 : 502 });
    if (url.pathname === '/copy') { if (!(await this.state.storage.getAlarm())) await this.state.storage.setAlarm(Date.now() + 10); return new Response('ok'); }
    if (url.pathname === '/keep') { if (!(await this.state.storage.getAlarm()) && (await keepDue(this.state.storage))) await this.state.storage.setAlarm(Date.now() + 10); return new Response('ok'); }
    if (url.pathname === '/forget') { this.memory.forget(); return new Response('ok'); }
    const answer = await run(request, { ...this.env, TRIP: new OneTrip(), ...(url.pathname === '/api/app/catalog' ? {} : { MEMORY: this.memory, AHEAD: this.ahead }) }, url, { waitUntil: (job) => this.state.waitUntil(job) });
    if (!answer) return new Response(JSON.stringify({ error: 'Not found.' }), { status: 404, headers: { 'content-type': 'application/json; charset=utf-8' } });
    const headers = new Headers(answer.headers);
    headers.set('server-timing', 'near;dur=' + (Date.now() - began));
    return new Response(answer.body, { status: answer.status, headers });
  }
}
