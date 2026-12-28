import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { songPicture } from '../src/worker/song-picture.js';
const code = readFileSync(new URL('../app/src/lib/lockScreen.ts', import.meta.url), 'utf8');
const { lockCover, keeper } = new Function(stripTypeScriptTypes(code).replace(/^import .*$/m, "const API_BASE = 'https://app.test';").replace(/export /g, '') + '\nreturn { lockCover, keeper };')();

test('the lock screen gets a cover without black bands', () => {
  const yt = 'https://i.ytimg.com/vi/_-Ri6QjtiYA/hqdefault.jpg';
  assert.equal(lockCover({ cover: yt, coverRatio: 1.78 }), 'https://app.test/media/song/_-Ri6QjtiYA.jpg'); assert.equal(lockCover({ cover: yt, coverRatio: null }), 'https://app.test/media/song/_-Ri6QjtiYA.jpg');
  assert.equal(lockCover({ cover: yt, coverRatio: 1.33 }), yt); assert.equal(lockCover({ cover: 'https://x.test/media/covers/a.jpg', coverRatio: 1 }), 'https://x.test/media/covers/a.jpg'); assert.equal(lockCover({ cover: '' }, 'face'), 'face'); assert.equal(lockCover({}), undefined);
});
test('the biggest picture there is, and nothing else is fetched', async () => {
  const real = globalThis.fetch; const asked = [];
  globalThis.fetch = async (u) => { asked.push(String(u)); return /maxres/.test(u) ? new Response('no', { status: 404 }) : new Response('pic', { headers: { 'content-type': 'image/jpeg' } }); };
  try {
    const r = await songPicture('/media/song/_-Ri6QjtiYA.jpg'); assert.equal(r.status, 200); assert.equal(await r.text(), 'pic'); assert.deepEqual(asked.map((u) => u.split('/').pop()), ['maxresdefault.jpg', 'hq720.jpg']);
    for (const p of ['/media/song/../x.jpg', '/media/song/short.jpg', '/media/covers/_-Ri6QjtiYA.jpg', '/media/song/_-Ri6QjtiYA.jpg/x']) assert.equal(await songPicture(p), null); assert.equal(asked.length, 2);
  } finally { globalThis.fetch = real; }
});
test('the song is put back on it after a video stops or goes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); let n = 0; const k = keeper(() => { n++; });
  k.again(); t.mock.timers.tick(3000); assert.equal(n, 3); k.again(); t.mock.timers.tick(100); k.again(); t.mock.timers.tick(3000); assert.equal(n, 7); k.again(); k.stop(); t.mock.timers.tick(3000); assert.equal(n, 7);
  const p = readFileSync(new URL('../app/src/lib/player.tsx', import.meta.url), 'utf8'); assert.match(p, /AppState\.addEventListener\('change', \(\) => holdLock\.current\?\.again\(\)\)/); assert.match(p, /interruptionMode: 'doNotMix' \}\)\.then\(\(\) => \{ if \(nowPlaying\.current && lockShown\.current\) live\.current\.showOnLockScreen\(/);
});
