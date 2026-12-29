// lukahere.com/ig offers the fullest version Instagram shows a visitor, and the ordinary file when it shows none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleIg, mediaOf, topOf } from '../src/worker/ig-dl.js';
import { unsign } from '../src/worker/tiktok-dl.js';

const env = { DL_SECRET: 'test', SESSION_SECRET: 'test', ADMIN_SECRET: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test' }, CDN = 'https://scontent-abc1-1.cdninstagram.com/', CODE = 'DhbVyABCDEF';
const rep = (codecs, w, h, fps, kbps, name, host = CDN) => `<Representation codecs="${codecs}" mimeType="video/mp4" width="${w}" height="${h}" frameRate="${fps * 512}/512" bandwidth="${kbps * 1000}" FBContentLength="${kbps * 1000}"><BaseURL>${host}${name}?a=1&amp;b=2</BaseURL></Representation>`;
const mpd = (...video) => `<MPD mediaPresentationDuration="PT8.0S"><AdaptationSet contentType="video">${video.join('')}</AdaptationSet><AdaptationSet contentType="audio"><Representation codecs="mp4a.40.5" mimeType="audio/mp4" bandwidth="70000" FBContentLength="70000"><BaseURL>${CDN}sound</BaseURL></Representation></AdaptationSet></MPD>`;
const wide = mpd(rep('vp09.00.31.08', 720, 1280, 30, 900, 'v720'), rep('vp09.00.40.08', 1080, 1920, 30, 2500, 'v1080'), rep('vp09.00.41.08', 1080, 1920, 60, 2000, 'v1080fast'), rep('av01.0.09M.08', 1440, 2560, 60, 3000, 'av1'), rep('vp09.00.50.08', 2160, 3840, 60, 9000, 'elsewhere', 'https://example.com/'));
const plain = mpd(rep('avc1.64001f', 720, 1280, 30, 2400, 'h720'), rep('avc1.4d001e', 360, 640, 30, 400, 'h360'));
const post = (more) => ({ code: CODE, user: { username: 'someone', profile_pic_url: CDN + 'me.jpg' }, has_audio: true, image_versions2: { candidates: [{ url: CDN + 'pic.jpg' }] }, ...more });
const page = (media) => `<html><script type="application/json" data-x>{"a":1}</script><script type="application/json">${JSON.stringify({ deep: [{ related: { code: 'Other', video_versions: [] } }, { result: media }] }).replace(/</g, '\\u003C')}</script></html>`;
const embed = (media) => `<script>x={"contextJSON":${JSON.stringify(JSON.stringify({ gql_data: { shortcode_media: media } }))}}</script>`;
const be = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255], word = (s) => [...s].map((c) => c.charCodeAt(0)), box = (t, body) => [...be(body.length + 8), ...word(t), ...body];
const clip = (w, h, bytes) => { const b = new Uint8Array(bytes); b.set([...box('ftyp', word('mp42')), ...box('moov', [...box('mvhd', [...be(0), ...be(0), ...be(0), ...be(1000), ...be(8000), ...Array(80).fill(0)]), ...box('avc1', [...Array(24).fill(0), w >> 8, w & 255, h >> 8, h & 255, ...Array(50).fill(0), ...box('avcC', [1, 2, 3, 4])])])]); return b; };
async function ask({ web, safari, emb, old: oldPhone }) {
  const old = globalThis.fetch, asked = [];
  globalThis.fetch = async (u, o = {}) => {
    asked.push(String(u)); const { hostname, pathname } = new URL(u), ua = new Headers(o.headers).get('user-agent');
    if (hostname === 'www.instagram.com') { if (pathname.includes('/embed/')) return emb ? new Response(embed(emb)) : new Response('<html></html>'); const got = /Chrome/.test(ua) ? web : safari; return got ? new Response(page(got)) : new Response('', { status: 403 }); }
    return pathname === '/ordinary.mp4' ? new Response(clip(720, 1280, 400000)) : new Response('', { status: 404 });
  };
  try { const url = new URL('https://lukahere.com/api/dl/ig?url=' + encodeURIComponent(`https://www.instagram.com/reel/${CODE}/`) + (oldPhone ? '&old=1' : '')), j = await (await handleIg(new Request(url), env, url)).json(); return { j, asked, at: async (t) => new URL((await unsign(env, t)).u).pathname }; } finally { globalThis.fetch = old; }
}
const node = { is_video: true, video_url: CDN + 'ordinary.mp4', display_url: CDN + 'pic.jpg', owner: { username: 'someone' } };

test('the post itself is found, not one suggested beside it', () => {
  assert.equal(mediaOf(page(post({ video_dash_manifest: wide })), CODE).video_dash_manifest, wide); assert.equal(mediaOf(page(post({})), 'Nothing'), null); assert.equal(mediaOf('<script type="application/json">{"code":"' + CODE + '", broken', CODE), null);
});
test('the biggest picture wins, then the most frames; nothing from another place, nothing phones cannot play', () => {
  const t = topOf(wide); assert.equal(t.v.width, 1080); assert.equal(t.v.fps, 60); assert.match(t.v.url, /v1080fast\?a=1&b=2$/); assert.match(t.a.url, /sound$/); assert.equal(topOf(wide, /^avc/), null); assert.equal(topOf(''), null);
});
test('a reel comes with its fullest version and the fullest an iPhone keeps', async () => {
  const { j, at, asked } = await ask({ web: post({ video_dash_manifest: wide }), safari: post({ video_dash_manifest: plain }), emb: node, old: true }), it = j.items[0];
  assert.equal(await at(it.full.v), '/v1080fast'); assert.equal(await at(it.full.a), '/sound'); assert.equal(it.full.head.fps, 60);
  assert.equal(await at(it.easy.v), '/h720'); assert.equal(await at(it.token), '/ordinary.mp4'); assert.ok(asked.length <= 12);
  const usual = await ask({ web: post({ video_dash_manifest: wide }), safari: post({ video_dash_manifest: plain }), emb: node }); assert.ok(usual.j.items[0].full); assert.equal(usual.asked.filter((u) => u.endsWith(`/p/${CODE}/`)).length, 1, 'one look at the post is enough for everyone else');
});
test('when Instagram does not show the page, the ordinary file stays and nothing is retried', async () => {
  const { j, at, asked } = await ask({ emb: node }); assert.equal(await at(j.items[0].token), '/ordinary.mp4'); assert.equal(j.items[0].full, undefined); assert.equal(asked.filter((u) => u.endsWith(`/p/${CODE}/`)).length, 1);
});
test('a video whose embed has no file, or no embed at all, is taken from the page', async () => {
  const web = post({ video_dash_manifest: wide, video_versions: [{ url: CDN + 'ordinary.mp4' }] });
  for (const emb of [{ ...node, video_url: undefined }, null]) { const { j, at } = await ask({ web, emb }); assert.equal(j.missingVideo, 0); assert.equal(j.author, 'someone'); assert.equal(await at(j.items[0].token), '/ordinary.mp4'); assert.equal(await at(j.items[0].full.v), '/v1080fast'); }
});
test('the page saves through the fullest way first, and falls back to the ordinary file', () => {
  const s = readFileSync('public/ig.html', 'utf8'); assert.match(s, /for \(const way of \[it\.full, it\.easy\]\)/); assert.match(s, /const r = await fetch\(fileUrl\(it\.token\)\)/); assert.match(readFileSync('public/js/ig-file.js', 'utf8'), /out\.length !== v\.samples\.length/);
});
