import test from 'node:test'; import assert from 'node:assert/strict';
import worker from '../src/worker/index.js'; import { DOCS } from '../app/src/lib/legalText.ts';
const get = (path, headers = {}, method = 'GET') => worker.fetch(new Request('https://app.lukahere.com' + path, { method, headers }), {}, { waitUntil() {} });
const plain = (html) => html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

for (const name of ['terms', 'privacy']) for (const lang of ['en', 'ar']) test(`/${name} in ${lang}: every word of the app's page, whole and without scripts`, async () => {
  const r = await get(`/${name}?lang=${lang}`); const html = await r.text(); const said = plain(html);
  assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /^text\/html/); assert.doesNotMatch(html, /<script/i);
  assert.ok(html.includes(`lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"`));
  const d = DOCS[name][lang]; for (const w of [d.title, d.updated, ...d.parts.flat()]) assert.ok(said.includes(w), w);
  assert.ok(html.includes(`href="/${name}?lang=${lang === 'ar' ? 'en' : 'ar'}"`));
});
test('open to anyone: no way round to the app, signed in or not, and in the browser’s own language', async () => {
  for (const cookie of ['', 'luka_in=1']) { const r = await get('/terms/', { cookie, 'accept-language': 'ar-SA,ar;q=0.9' }); assert.equal(r.status, 200); assert.match(await r.text(), /شروط الاستخدام/); }
  assert.match(await (await get('/privacy', { 'accept-language': 'fr' })).text(), /<h1>Privacy Policy/);
  const h = await get('/privacy', {}, 'HEAD'); assert.equal(h.status, 200); assert.equal(await h.text(), '');
});
