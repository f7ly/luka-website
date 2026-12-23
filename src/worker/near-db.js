// The app's data calls run beside the database. The database is in Sydney; run near the listener (the
// Gulf), each of a page's 10 to 20 questions to it crosses the world and the page takes 3 seconds and
// more. Run in a Durable Object placed in Oceania, the trip is made once: the phone's request goes
// there, asks everything next door in a few milliseconds each, and one answer comes back.
import { handleAppApi } from './app-api.js';
import { OneTrip } from './one-trip.js';

// Two of them (each can serve hundreds of calls a second; more would only use up the free allowance
// that Live shares). Each account always uses the same one.
const ROOMS = 2;
// Accounts, Waves, stories, messages, people, likes, follows, the catalog, mixes, charts, jams and posts.
// Files and app updates stay near the listener (they're kept at the edge).
const NEAR = /^\/api\/app\/(w\/|s\/|x\/|people(\/|$)|follows(\/|$)|likes(\/|$)|playlists(\/|$)|alerts$|me$|history|gifts|batch$|catalog$|for-you$|jam(\/|$)|posts(\/|$)|charts(\/|$)|device\/accounts$)/;
export const runsNearDb = (path) => NEAR.test(path) && !/upload|\/live/.test(path);

const roomOf = (request, path) => {
  // One keeps the catalog ready for everyone.
  if (path === '/api/app/catalog') return 'near-catalog';
  const who = request.headers.get('authorization') || request.headers.get('x-luka-device') || '';
  let h = 7; for (let i = 0; i < who.length; i++) h = (h * 31 + who.charCodeAt(i)) >>> 0;
  return 'near-' + (h % ROOMS);
};

// Pages that each ask for several things ask for all of them in one trip: { paths: [...] } gives
// { answers: [{ status, data }] } in the same order. Only reading, and only what runs here anyway.
const BATCH_MAX = 24;
async function batch(request, env, url, ctx) {
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  if (request.method !== 'POST') return json({ error: 'Not found.' }, 404);
  const asked = await request.json().catch(() => null);
  const paths = Array.isArray(asked?.paths) ? asked.paths.slice(0, BATCH_MAX) : [];
  // The same question asked by several of them (who is signed in, who they follow) goes to the database once.
  const shared = { ...env, READS: new Map() };
  const answers = await Promise.all(paths.map(async (path) => {
    const at = typeof path === 'string' && path.startsWith('/api/app/') && path.length < 4000 ? new URL(path, url.origin) : null;
    if (!at || at.origin !== url.origin || at.pathname === '/api/app/batch' || !runsNearDb(at.pathname)) return { status: 404, data: { error: 'Not found.' } };
    try {
      const headers = new Headers(request.headers); headers.delete('content-type'); headers.delete('content-length');
      const answer = await handleAppApi(new Request(at.toString(), { headers, ...(request.cf ? { cf: request.cf } : {}) }), shared, at, ctx);
      return { status: answer?.status || 404, data: answer ? await answer.json().catch(() => null) : null };
    } catch { return { status: 500, data: { error: 'Try again.' } }; }
  }));
  return json({ answers });
}
const run = (request, env, url, ctx) => (url.pathname === '/api/app/batch' ? batch : handleAppApi)(request, env, url, ctx);

/** Runs an app call beside the database; here as before when that isn't possible. */
export async function nearDb(request, env, url, ctx) {
  if (!env.NEAR_DB || !runsNearDb(url.pathname)) return run(request, env, url, ctx);
  // The body can be read once: it's kept, in case the call has to run here after all.
  const body = ['GET', 'HEAD'].includes(request.method) ? null : await request.arrayBuffer();
  const make = () => new Request(url.toString(), { method: request.method, headers: request.headers, ...(body?.byteLength ? { body } : {}), ...(request.cf ? { cf: request.cf } : {}) });
  try {
    const answer = await env.NEAR_DB.get(env.NEAR_DB.idFromName(roomOf(request, url.pathname)), { locationHint: 'oc' }).fetch(make());
    return new Response(answer.body, answer);
  } catch (problem) {
    console.error('Near the database failed, running here: ' + (problem?.message || problem));
    // Something sent that may have been done already isn't done twice.
    if (body && !problem?.overloaded && !/exceed|limit|overload|too many/i.test(String(problem?.message || ''))) {
      return new Response(JSON.stringify({ error: 'Try again.' }), { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
    }
    return run(make(), env, url, ctx);
  }
}

export class NearDb {
  constructor(state, env) { this.state = state; this.env = env; }

  async fetch(request) {
    const began = Date.now();
    const url = new URL(request.url);
    const answer = await run(request, { ...this.env, TRIP: new OneTrip() }, url, { waitUntil: (job) => this.state.waitUntil(job) });
    if (!answer) return new Response(JSON.stringify({ error: 'Not found.' }), { status: 404, headers: { 'content-type': 'application/json; charset=utf-8' } });
    const headers = new Headers(answer.headers);
    headers.set('server-timing', 'near;dur=' + (Date.now() - began));
    return new Response(answer.body, { status: answer.status, headers });
  }
}
