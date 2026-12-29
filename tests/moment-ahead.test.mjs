// What's made in a chat's camera is on the phone before it's touched, and its video can start before all of it is there.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { newPhone, openApp } from './app-lib.mjs';
const no = (status) => Object.assign(new Error('no'), { status }); const film = { kind: 'video', url: 'https://x/a.mp4', poster: 'https://x/a.jpg', over: 'https://x/a.png' };

test('brought once, nothing opened by it; opened at once and told behind; gone after the last look', async () => {
  const phone = newPhone(); let opens = 0; phone.answer = async (p, o) => (o.method === 'POST' ? { ...film, last: ++opens > 1 } : { ...film, first: false });
  const app = await openApp(phone); app.as(7); const M = await app.lib('momentAhead');
  assert.equal(M.aheadOf(5), undefined);
  await M.bringAhead(1, [{ id: 5, media: { kind: 'video', url: '', once: true } }, { id: 6, media: { kind: 'photo', url: 'https://x/b.jpg' } }], 'T'); await M.bringAhead(1, [{ id: 5 }], 'T');
  assert.deepEqual(phone.asked.map((x) => [x.method || 'GET', x.path]), [['GET', '/api/app/s/more/chat/1/open/5']]);
  assert.deepEqual(phone.ahead, ['https://x/a.mp4']); assert.deepEqual(phone.pictures.sort(), ['https://x/a.jpg', 'https://x/a.png', 'https://x/b.jpg']);
  assert.equal(M.aheadOf(5).url, film.url); assert.equal(M.aheadOf(6).url, 'https://x/b.jpg');
  await M.openShot(1, 5, 'T'); M.shotClosed(5); assert.deepEqual(phone.asked.at(-1).body, { first: true }); assert.equal(M.aheadOf(5).first, true, 'the second look is as quick');
  await M.openShot(1, 5, 'T'); assert.deepEqual(phone.asked.at(-1).body, {}); assert.equal(phone.forgot, undefined, 'not while it plays'); M.shotClosed(5); assert.deepEqual(phone.forgot, ['https://x/a.mp4']); assert.equal(M.aheadOf(5), undefined);
  app.as(8); assert.equal(M.aheadOf(6), undefined, 'another account on this phone has none of it');
});
test('turned down is not asked for again, a drop is; one that is not here yet fails as before', async () => {
  const phone = newPhone(); let e = no(0); phone.answer = async () => { throw e; };
  const app = await openApp(phone); app.as(7); const M = await app.lib('momentAhead'); const bring = () => M.bringAhead(1, [{ id: 5 }], 'T');
  await bring(); e = no(410); await bring(); await bring(); assert.equal(phone.asked.length, 2);
  await assert.rejects(M.openShot(1, 5, 'T'));
});

const n32 = (v) => [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255]; const box = (kind, ...inside) => { const b = inside.flat(); return [...n32(b.length + 8), ...[...kind].map((c) => c.charCodeAt(0)), ...b]; };
const apply = (b, plan) => Buffer.concat(plan.parts.map((p) => (p instanceof Uint8Array ? Buffer.from(p) : b.subarray(p[0], p[1])))); const readOf = (b) => async (at, n) => b.subarray(at, at + n);
test('the index of a video goes to the front, and everything it points to is still what it was', async () => {
  const { planFront } = await (await openApp(newPhone())).lib('videoFront');
  for (const far of [false, true]) {
    const top = box('ftyp', [1, 2, 3, 4]); const data = box('mdat', [7, 8, 9, 10, 11]); const at = top.length + 8; const places = [at, at + 3];
    const table = far ? box('co64', n32(0), n32(2), ...places.map((p) => [...n32(0), ...n32(p)])) : box('stco', n32(0), n32(2), ...places.map(n32));
    const old = Buffer.from([...top, ...data, ...box('moov', box('trak', box('mdia', box('minf', box('stbl', table))))), ...box('free', [0])]);
    const plan = await planFront(readOf(old), old.length); const b = apply(old, plan); assert.equal(b.length, old.length);
    assert.equal(b.subarray(top.length + 4, top.length + 8).toString('latin1'), 'moov'); const i = b.indexOf(far ? 'co64' : 'stco') + 12;
    const got = [0, 1].map((k) => (far ? b.readUInt32BE(i + k * 8 + 4) : b.readUInt32BE(i + k * 4))); assert.deepEqual(got.map((p) => b[p]), [7, 10]);
    assert.equal(await planFront(readOf(b), b.length), null, 'in front already: nothing to do');
  }
  assert.equal(await planFront(readOf(Buffer.from('not a video at all, only words')), 30), null);
  const cut = Buffer.from([...box('ftyp', [1]), ...box('mdat', [7])]); assert.equal(await planFront(readOf(cut), cut.length), null);
});
const has = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
test('a real video reads the same after it, picture by picture', { skip: !has }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'front-')); const run = (...a) => execFileSync('ffmpeg', ['-v', 'error', ...a], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  try {
    const { planFront } = await (await openApp(newPhone())).lib('videoFront');
    for (const ext of ['mp4', 'mov']) {
      const a = join(dir, 'a.' + ext); const b = join(dir, 'b.' + ext); run('-f', 'lavfi', '-i', 'testsrc=s=160x280:r=30:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-c:v', 'mpeg4', '-c:a', 'aac', '-y', a);
      const old = readFileSync(a); const plan = await planFront(readOf(old), old.length); assert.ok(plan); const now = apply(old, plan); writeFileSync(b, now); assert.ok(now.indexOf('moov') < now.indexOf('mdat')); assert.ok(old.indexOf('moov') > old.indexOf('mdat'));
      const md5 = (f) => run('-i', f, '-map', '0', '-f', 'framemd5', '-'); assert.equal(md5(b), md5(a));
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('the first picture of a video is waited for: the player that was just made has no video in it yet', async () => {
  const phone = newPhone(); const app = await openApp(phone); let asked = 0; const was = globalThis.require;
  globalThis.require = (n) => (n === 'expo-video' ? { createVideoPlayer: () => ({ status: 'loading', generateThumbnailsAsync: async () => (++asked < 4 ? [] : [{}]), release() {} }) } : n === 'expo-image-manipulator' ? { SaveFormat: {}, ImageManipulator: { manipulate: () => ({ renderAsync: async () => ({ saveAsync: async () => ({ uri: 'file:///p.jpg' }) }) }) } } : was(n));
  try { assert.equal(await (await app.lib('videoStill')).stillOf('file:///a.mp4', 0), 'file:///p.jpg'); } finally { globalThis.require = was; }
});
test('a video’s row of pictures fills up though the player is late and one moment has none', async () => {
  const { framesOf } = await (await openApp(newPhone())).lib('videoStill'); let asked = 0; const row = [];
  const player = { generateThumbnailsAsync: async (times, o) => { assert.ok(o.maxWidth <= 200); if (++asked < 4) return []; if (times.some((t) => t > 10.4)) throw new Error('no picture there'); return times.map((t) => ({ t })); } };
  framesOf(player, 'file:///a.mp4', Array.from({ length: 12 }, (_, i) => i + 0.5), (i, x) => { row[i] = x; });
  for (let i = 0; i < 60 && row.length < 12; i++) await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(row.filter(Boolean).length, 12); assert.equal(row[3].t, 3.5); assert.equal(row[10].t, 10.2);
  assert.match(readFileSync(new URL('../app/src/components/StoryTrim.tsx', import.meta.url), 'utf8'), /framesOf\(player, uri, times/);
});
