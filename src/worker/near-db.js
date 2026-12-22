// The app's data calls run beside the database. The database is in Sydney; run near the listener (the
// Gulf), each of a page's 10 to 20 questions to it crosses the world and the page takes 3 seconds and
// more. Run in a Durable Object placed in Oceania, the trip is made once: the phone's request goes
// there, asks everything next door in a few milliseconds each, and one answer comes back.
import { handleAppApi } from './app-api.js';

// Two of them (each can serve hundreds of calls a second; more would only use up the free allowance
// that Live shares). Each account always uses the same one.
const ROOMS = 2;
// Accounts, Waves, stories, messages, people, likes and follows. Files, the catalog and app updates
// stay near the listener (they're kept at the edge).
const NEAR = /^\/api\/app\/(w\/|s\/|x\/|people(\/|$|\?)|follows(\/|$)|likes(\/|$)|playlists(\/|$)|alerts$|me$|history|gifts)/;
export const runsNearDb = (path) => NEAR.test(path) && !/upload|\/live/.test(path);

const roomOf = (request) => {
  const who = request.headers.get('authorization') || request.headers.get('x-luka-device') || '';
  let h = 7; for (let i = 0; i < who.length; i++) h = (h * 31 + who.charCodeAt(i)) >>> 0;
  return 'near-' + (h % ROOMS);
};

/** Runs an app call beside the database; here as before when that isn't possible. */
export async function nearDb(request, env, url, ctx) {
  if (!env.NEAR_DB || !runsNearDb(url.pathname)) return handleAppApi(request, env, url, ctx);
  // The body can be read once: it's kept, in case the call has to run here after all.
  const body = ['GET', 'HEAD'].includes(request.method) ? null : await request.arrayBuffer();
  const make = () => new Request(url.toString(), { method: request.method, headers: request.headers, ...(body?.byteLength ? { body } : {}), ...(request.cf ? { cf: request.cf } : {}) });
  try {
    const answer = await env.NEAR_DB.get(env.NEAR_DB.idFromName(roomOf(request)), { locationHint: 'oc' }).fetch(make());
    return new Response(answer.body, answer);
  } catch (problem) {
    console.error('Near the database failed, running here: ' + (problem?.message || problem));
    // Something sent that may have been done already isn't done twice.
    if (body && !problem?.overloaded && !/exceed|limit|overload|too many/i.test(String(problem?.message || ''))) {
      return new Response(JSON.stringify({ error: 'Try again.' }), { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
    }
    return handleAppApi(make(), env, url, ctx);
  }
}

export class NearDb {
  constructor(state, env) { this.state = state; this.env = env; }

  async fetch(request) {
    const began = Date.now();
    const url = new URL(request.url);
    const answer = await handleAppApi(request, this.env, url, { waitUntil: (job) => this.state.waitUntil(job) });
    if (!answer) return new Response(JSON.stringify({ error: 'Not found.' }), { status: 404, headers: { 'content-type': 'application/json; charset=utf-8' } });
    const headers = new Headers(answer.headers);
    headers.set('server-timing', 'near;dur=' + (Date.now() - began));
    return new Response(answer.body, { status: answer.status, headers });
  }
}
