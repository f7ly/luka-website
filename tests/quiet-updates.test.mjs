import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
let run = 0;
async function phone() {
  const p = { state: 'active', reloads: 0, up: false, kv: new Map() };
  globalThis.__up = p;
  const code = stripTypeScriptTypes(read('lib/app-updates.ts')).replace(/^import .*$/gm, '');
  const head = `const P = globalThis.__up; const __DEV__ = false; const require = (n) => (n === './stories' ? { anyStoryUp: () => P.up } : n === './waveUpload' ? { anyUploading: () => false } : {});
    const Updates = { isEnabled: true, checkForUpdateAsync: async () => ({ isAvailable: true }), fetchUpdateAsync: async () => ({ isNew: true }), reloadAsync: async () => { P.reloads += 1; } };
    const AppState = { get currentState() { return P.state; }, addEventListener: (_n, f) => { P.change = f; return { remove() {} }; } }; const Keyboard = { addListener: () => ({ remove() {} }) }; const Platform = { OS: 'ios' };
    const onLive = () => () => {}; const baseOf = () => '/waves'; const HOME = '/waves'; const TABS = ['/waves'];
    const Storage = { setItem: async (k, v) => { P.kv.set(k, v); }, removeItem: async (k) => { P.kv.delete(k); } }; const readNow = (k) => P.kv.get(k) ?? null;\n`;
  const lib = await import('data:text/javascript,' + encodeURIComponent(head + code + '\n//' + ++run));
  p.go = async (state) => { p.state = state; p.change(state); await p.wait(0); };
  p.wait = async (ms) => { for (let left = ms; left >= 0; left -= 100) { mock.timers.tick(Math.min(100, Math.max(left, 0))); for (let i = 0; i < 20; i++) await Promise.resolve(); if (!left) break; } };
  const stop = lib.watchForUpdates(); await p.wait(0); lib.openingDone();
  return { p, lib, stop };
}
test.beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
test.afterEach(() => mock.timers.reset());

test('new code never comes in while the app is on screen, however long, nor when a story has just gone up', async () => {
  const { p, lib, stop } = await phone(); lib.noteRoute('/waves', {});
  await p.wait(200000); assert.equal(p.reloads, 0);
  p.up = true; await p.wait(5000); p.up = false; await p.wait(60000); assert.equal(p.reloads, 0);
  await p.go('inactive'); await p.wait(20000); assert.equal(p.reloads, 0, 'the phone\'s own panel over the app is not leaving it'); stop();
});
test('it comes in a moment after the app is left', async () => {
  const { p, stop } = await phone();
  await p.go('background'); await p.wait(500); assert.equal(p.reloads, 0); await p.wait(500); assert.equal(p.reloads, 1); stop();
});
test('gone for a second and back: not then; something going up, or a story open: it waits', async () => {
  const { p, lib, stop } = await phone();
  await p.go('background'); await p.wait(400); await p.go('active'); await p.wait(5000); assert.equal(p.reloads, 0);
  p.up = true; await p.go('background'); await p.wait(9000); assert.equal(p.reloads, 0);
  p.up = false; lib.noteRoute('/story', {}); await p.wait(9000); assert.equal(p.reloads, 0);
  lib.noteRoute('/waves', {}); await p.wait(9000); assert.equal(p.reloads, 1); stop();
});
test('a clock that goes off late (the phone had stopped the app) is you coming back: not then', async () => {
  const { p, stop } = await phone();
  await p.go('background'); const real = Date.now; mock.method(Date, 'now', () => real() + 60000); await p.wait(850); assert.equal(p.reloads, 0);
  await p.go('active'); await p.wait(9000); assert.equal(p.reloads, 0); stop(); mock.restoreAll();
});
test('your own profile turns the ring while a story goes up, and the story page has no share arrow', () => {
  const page = read('app/wave-profile.tsx'); assert.match(page, /spinning=\{goingUp\}/); assert.match(page, /own \? \[own\] : asOf/);
  assert.match(read('components/StoryTray.tsx'), /\{spinning \? <Turning size=\{BOX\} \/> : null\}/);
  assert.doesNotMatch(read('app/story.tsx'), /'w-share', t\('shareOnWord'\)/);
});
test('after new code: back on the page you were on, but a story (nothing of it is kept) gives the tab under it', async () => {
  const { p, lib, stop } = await phone(); stop();
  p.kv.set('luka.update.backTo', JSON.stringify({ path: '/story', params: { key: 'p7' }, base: '/waves' }));
  const back = lib.screenBeforeUpdate(); assert.equal(back.path, '/waves'); assert.deepEqual(back.params, {});
  const two = await phone(); two.stop(); two.p.kv.set('luka.update.backTo', JSON.stringify({ path: '/wave-profile', params: { id: '7' }, base: '/waves' }));
  assert.equal(two.lib.screenBeforeUpdate().path, '/wave-profile');
  const page = read('app/story.tsx'); assert.match(page, /if \(!story\) close\(\);/); assert.doesNotMatch(page, /<Press onPress=\{close\}><T/);
});
