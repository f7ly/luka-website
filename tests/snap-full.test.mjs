// lukahere.com/snap saves the fullest copy there is, and joins full copies without a repeated moment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleTikTok, sign, unsign } from '../src/worker/tiktok-dl.js';
import { runOn, placeAll } from '../src/worker/media-merge.js';

const env = { DL_SECRET: 'test', SESSION_SECRET: 'test', ADMIN_SECRET: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test' };
const be = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255], word = (s) => [...s].map((c) => c.charCodeAt(0));
const box = (t, body) => [...be(body.length + 8), ...word(t), ...body];
/** A file as phones write it: what's in it comes first or last. */
function clip(w, h, seconds, bytes, last) {
  const mvhd = box('mvhd', [...be(0), ...be(0), ...be(0), ...be(1000), ...be(seconds * 1000), ...Array(80).fill(0)]);
  const avc = box('avc1', [...Array(24).fill(0), w >> 8, w & 255, h >> 8, h & 255, ...Array(50).fill(0), ...box('avcC', [1, 2, 3, 4])]);
  const moov = box('moov', [...mvhd, ...avc]), ftyp = box('ftyp', word('mp42')), b = new Uint8Array(bytes);
  b.set(ftyp); b.set(moov, last ? bytes - moov.length : ftyp.length); return b;
}
const jpeg = (w, h, bytes) => { const b = new Uint8Array(bytes); b.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255]); return b; };
async function info(files, tokens) {
  const old = globalThis.fetch, asked = [];
  globalThis.fetch = async (u, o = {}) => {
    asked.push(String(u)); const f = files[new URL(u).pathname]; if (!f) return new Response('', { status: 404 });
    const m = /bytes=(\d+)-(\d+)/.exec((o.headers || {}).range || ''); if (!m) return new Response(f);
    const to = Math.min(Number(m[2]), f.length - 1); return new Response(f.slice(Number(m[1]), to + 1), { status: 206, headers: { 'content-range': `bytes ${m[1]}-${to}/${f.length}` } });
  };
  try {
    const signed = await Promise.all(tokens.map((t) => sign(env, { r: 'https://www.snapchat.com/', n: 'snap', ...t })));
    const url = new URL('https://lukahere.com/api/dl/snap/info'), r = await handleTikTok(new Request(url, { method: 'POST', body: JSON.stringify({ tokens: signed }) }), env, url), j = await r.json();
    return { j, asked, to: await Promise.all(j.better.map(async (b) => b && (await unsign(env, b.token)).u)) };
  } finally { globalThis.fetch = old; }
}
const V = 'video/mp4', at = 'https://cf-st.sc-cdn.net/d/AAAAAAAAAAAAAAAAAAAAA', other = 'https://bolt-gcdn.sc-cdn.net/3/BBBBBBBBBBBBBBBBBBBBB';

test('a story video is saved as it was posted, wherever the file keeps its details', async () => {
  const { j, to } = await info({ '/3/BBBBBBBBBBBBBBBBBBBBB.1325.X': clip(720, 1280, 10, 3e5), '/3/BBBBBBBBBBBBBBBBBBBBB': clip(1080, 1920, 10, 3e6, true) }, [{ u: other + '.1325.X?mo=abc&uc=94', t: V }]);
  assert.equal(to[0], other + '?uc=94'); assert.equal(j.better[0].head.w, 1080); assert.equal(j.better[0].head.bytes, 3e6); assert.equal(j.heads[0].w, 720);
});
test('as many pixels with more detail counts; another clip, a locked file or a smaller one does not', async () => {
  const p = '/d/AAAAAAAAAAAAAAAAAAAAA', light = clip(720, 1280, 10, 3e5), one = [{ u: at + '.1325?uc=94', t: V }];
  assert.equal((await info({ [p + '.1325']: light, [p]: clip(720, 1280, 10, 1e6) }, one)).to[0], at + '?uc=94');
  assert.equal((await info({ [p + '.1325']: light, [p]: clip(1080, 1920, 25, 1e6) }, one)).to[0], null);
  assert.equal((await info({ [p + '.1325']: light, [p]: new Uint8Array(1e6).fill(7) }, one)).to[0], null);
  assert.equal((await info({ [p + '.1325']: light, [p]: clip(480, 852, 10, 1e6) }, one)).to[0], null);
});
test('without the posted file, the middle copy is used', async () => {
  const p = '/d/AAAAAAAAAAAAAAAAAAAAA', { to } = await info({ [p + '.1322.X']: clip(480, 852, 10, 3e5), [p + '.27.X']: clip(540, 960, 10, 5e5) }, [{ u: at + '.1322.X?uc=94', t: V }]);
  assert.equal(to[0], at + '.27.X?uc=94');
});
test('a picture is saved at its posted size', async () => {
  const p = '/d/AAAAAAAAAAAAAAAAAAAAA', one = [{ u: at + '.400.X?uc=94', t: 'image/jpeg' }];
  const { j, to } = await info({ [p + '.400.X']: jpeg(720, 1280, 70000), [p]: jpeg(1080, 1920, 90000) }, one);
  assert.equal(to[0], at + '?uc=94'); assert.equal(j.better[0].head.w, 1080);
  assert.equal((await info({ [p + '.400.X']: jpeg(720, 1280, 70000) }, one)).to[0], null);
});
test('eight videos stay inside what one request may ask for', async () => {
  const files = {}, tokens = []; for (let i = 0; i < 8; i++) { const id = 'C'.repeat(20) + i; files[`/d/${id}.1322`] = clip(480, 852, 10, 3e5); files[`/d/${id}`] = clip(480, 852, 99, 9e5, true); files[`/d/${id}.27`] = clip(540, 960, 10, 5e5); tokens.push({ u: `https://cf-st.sc-cdn.net/d/${id}.1322?uc=94`, t: V }); }
  const { asked, to } = await info(files, tokens); assert.ok(asked.length <= 45, String(asked.length)); assert.ok(to.every((u) => /\.27\?/.test(u)));
  assert.match(readFileSync('public/snap.html', 'utf8'), /i \+= 8\) lots\.push/);
});

const frame = (n) => new Uint8Array([n >> 8, n & 255, 9]);
/** Part of a long video: frames from..to, the first `hidden` of them hidden by its edit list; sound pieces likewise. */
const part = (from, to, hidden) => ({
  video: { hidden: hidden / 30, seconds: (to - from - hidden) / 30, samples: Array.from({ length: to - from }, (_, i) => ({ data: frame(from + i), cts: i * 1000, dts: i * 1000, dur: 1000, ts: 30000, key: i % 15 === 0 })) },
  audio: { hidden: 0, seconds: 0, samples: Array.from({ length: 10 }, (_, i) => ({ data: frame(i), cts: i * 1000, dts: i * 1000, dur: 1000, ts: ((to - from - hidden) ? 30000 / (to - from - hidden) * 10 : 1) })) }
});
test('joined full copies run on: no picture twice, none missing, in time', () => {
  const parts = [part(0, 300, 0), part(285, 600, 15), part(586, 700, 14)]; assert.equal(runOn(parts), true);
  const v = [], a = []; const { seconds } = placeAll(parts, (p, s, first, t) => v.push([(s.data[0] << 8) | s.data[1], t]), (p, s, first, t, long) => a.push([t, long]));
  assert.deepEqual(v.map((x) => x[0]), Array.from({ length: 700 }, (_, i) => i)); v.forEach(([n, t]) => assert.ok(Math.abs(t - n * 1e6 / 30) < 2, n + ' at ' + t));
  assert.ok(Math.abs(seconds - 700 / 30) < 1e-6); a.forEach(([t], i) => { if (i) assert.ok(t >= a[i - 1][0] + a[i - 1][1] - 2); });
});
test('parts that do not overlap are joined as before; a broken run is refused', () => {
  assert.equal(runOn([part(0, 300, 0), part(300, 600, 0)]), false);
  assert.throws(() => runOn([part(0, 300, 0), part(285, 600, 15), part(900, 1200, 15)]), (e) => e.code === 'mismatch');
});
test('the page joins the same way as the server, and keeps the light copies to fall back on', () => {
  const cut = (p, name) => { const s = readFileSync(p, 'utf8'), i = s.indexOf(`function ${name}(`), pad = s.slice(s.lastIndexOf('\n', i) + 1, i).match(/^ */)[0]; return s.slice(i, s.indexOf(`\n${pad}}\n`, i)).replace(/\s+/g, ' ').replace(/MergeProblem/g, 'Problem'); };
  for (const n of ['shown', 'runOn', 'placeAll']) assert.equal(cut('src/worker/media-merge.js', n), cut('public/js/snap-merge.js', n));
  assert.match(readFileSync('public/snap.html', 'utf8'), /en\.group = en\.light\.group/);
});
