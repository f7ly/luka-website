// The website and the app are open in the six Gulf countries alone; our own tools, updates, files and link cards still work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import worker from '../src/worker/index.js';
import { outsideGulf } from '../src/worker/gulf-only.js';

const from = (country, url, init = {}) => { const r = new Request(url, init); if (country) Object.defineProperty(r, 'cf', { value: { country } }); return r; };
const PAGES = ['https://lukahere.com/', 'https://lukahere.com/admin', 'https://lukahere.com/dl', 'https://app.lukahere.com/', 'https://app.lukahere.com/f/1'];
test('closed outside the Gulf: pages, the api and signing in', async () => {
  const s = setup();
  try {
    for (const c of ['IQ', 'LY', 'SY', 'LB', 'JO', 'PS', 'YE', 'EG', 'US', 'GB', 'T1']) {
      for (const u of PAGES) { const r = await worker.fetch(from(c, u, { headers: { accept: 'text/html' } }), s.env, { waitUntil() {} }); assert.equal(r.status, 451, c + u); assert.match(await r.text(), /غير متاح في بلدك/); assert.match(r.headers.get('cache-control'), /no-store/); }
      for (const [m, u, h] of [['GET', 'https://app.lukahere.com/api/app/catalog'], ['POST', 'https://app.lukahere.com/api/app/code'], ['GET', 'https://lukahere.com/api/app/ping'], ['GET', 'https://app.lukahere.com/api/app/me', { authorization: 'Bearer someone' }], ['GET', 'https://lukahere.com/api/admin/session'], ['GET', 'https://app.lukahere.com/api/app/catalog', { 'user-agent': 'Googlebot' }], ['GET', 'https://lukahere.com/admin', { 'user-agent': 'Googlebot' }], ['GET', 'https://lukahere.com/api/app/audio/cookies', { authorization: 'Bearer eyJhbGciOiJSUzI1NiJ9.eyJpc3MiOiJ4In0.AAAA' }]]) { const r = await worker.fetch(from(c, u, { method: m, headers: h || {} }), s.env, { waitUntil() {} }); assert.equal(r.status, 451, c + u); assert.equal((await r.json()).error, 'Not available in your country.'); }
    }
  } finally { s.done(); }
});
test('open in the six, and where the country is not known', async () => {
  for (const c of ['SA', 'KW', 'AE', 'QA', 'BH', 'OM', 'XX', '']) for (const u of PAGES) assert.equal(await outsideGulf(from(c, u)), null, c);
  const s = setup(); try { for (const c of ['SA', 'OM']) assert.equal((await worker.fetch(from(c, 'https://app.lukahere.com/api/app/ping'), s.env, { waitUntil() {} })).status, 200); } finally { s.done(); }
});
test('updates, files, Apple’s check and link cards come from anywhere', async () => {
  for (const u of ['https://app.lukahere.com/api/app/updates/manifest', 'https://app.lukahere.com/app-updates/x.js', 'https://lukahere.com/media/a.jpg', 'https://app.lukahere.com/.well-known/apple-app-site-association']) assert.equal(await outsideGulf(from('US', u)), null, u);
  assert.equal(await outsideGulf(from('US', 'https://app.lukahere.com/f/1', { headers: { 'user-agent': 'TelegramBot (like TwitterBot)' } })), null);
});
