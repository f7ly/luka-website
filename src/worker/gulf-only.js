// The website and the app are open in the six Gulf countries alone. Asked before anything else, of the country Cloudflare says a
// request came from. (What the worker asks of itself carries none, and passes.)
import { fromOurWorkflow } from './app-api.js';

export const GULF = new Set(['SA', 'KW', 'AE', 'QA', 'BH', 'OM']);
// Not someone coming in: the app's own updates (so every phone gets the page that says it's closed), Apple's check that links
// open the app, and pictures and files (their addresses come from the pages, which are closed).
const OPEN = /^\/(app-updates\/|api\/app\/updates\/|media\/|\.well-known\/apple-app-site-association$|apple-app-site-association$|robots\.txt$|sitemap\.xml$)/;
// What draws a link's card in a chat, and search engines: pages only, never the api or LuKa Studio.
const READERS = /facebookexternalhit|facebot|twitterbot|telegrambot|whatsapp|discordbot|slackbot|linkedinbot|snapchat|pinterest|googlebot|google-inspectiontool|bingbot|applebot/i;

const PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><meta name="theme-color" content="#000000"><title>LuKa</title><style>html,body{height:100%;margin:0;background:#000;color:#fff}body{display:grid;place-content:center;gap:10px;padding:28px;box-sizing:border-box;text-align:center;font-family:-apple-system,BlinkMacSystemFont,"SF Arabic","Segoe UI",Tahoma,sans-serif}h1{margin:0;font-size:25px;line-height:1.45}p{margin:0;color:#8d8f98;font-size:17px}</style></head><body><h1>غير متاح في بلدك</h1><p lang="en" dir="ltr">Not available in your country</p></body></html>`;

/** The answer for someone outside the Gulf, or null. */
export async function outsideGulf(request) {
  const country = String(request.cf?.country || '').toUpperCase(); if (!country || country === 'XX' || GULF.has(country)) return null;
  const path = new URL(request.url).pathname; const reading = ['GET', 'HEAD'].includes(request.method); if (OPEN.test(path)) return null;
  if (reading && !/^\/(api|admin)(\/|$)/.test(path) && READERS.test(request.headers.get('user-agent') || '')) return null;
  // Our own tools (reading channels, songs' files, covers) work from elsewhere, and prove whose they are.
  if (path.startsWith('/api/app/') && /^Bearer\s+eyJ[\w-]+\.[\w-]+\.[\w-]+$/i.test(request.headers.get('authorization') || '') && await fromOurWorkflow(request)) return null;
  const headers = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
  if (reading && !path.startsWith('/api/') && /text\/html/i.test(request.headers.get('accept') || '')) return new Response(request.method === 'HEAD' ? null : PAGE, { status: 451, headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } });
  return new Response(JSON.stringify({ error: 'Not available in your country.' }), { status: 451, headers: { ...headers, 'content-type': 'application/json; charset=utf-8' } });
}
