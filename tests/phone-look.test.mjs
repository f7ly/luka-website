// The app wears the phone's light/dark by itself, whenever it changes; a look someone picked stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './app-lib.mjs';

/** React Native's Appearance on an iPhone: a change while the app is away is dropped, and it goes on giving the old answer. */
function iphone(look) {
  const p = { real: look, own: null, said: look, away: false, told: [], heard: new Set() };
  const shown = () => p.own || p.real;
  const tell = (was) => { if (shown() === was || p.away) return; const now = shown(); setTimeout(() => { if (p.said === now) return; p.said = now; p.heard.forEach((f) => f({ colorScheme: now })); }, 5); };
  return Object.assign(p, {
    turn(to) { const was = shown(); p.real = to; tell(was); },
    getColorScheme: () => p.said,
    setColorScheme(to) { p.told.push(to); const was = shown(); p.own = to === 'auto' ? null : to; tell(was); },
    addChangeListener(f) { p.heard.add(f); return { remove: () => p.heard.delete(f) }; },
  });
}
const wait = (ms = 260) => new Promise((r) => setTimeout(r, ms));
async function open(look) { const { lib } = await openApp(); const { followPhone } = await lib('phoneLook'); const p = iphone(look); const seen = []; return { p, seen, f: followPhone(p, (x) => seen.push(x)) }; }

test('it changes with the phone while the app is open', async () => {
  const { p, seen, f } = await open('light');
  p.turn('dark'); await wait(30); p.turn('light'); await wait(30);
  assert.deepEqual(seen, ['dark', 'light']); assert.equal(f.look(), 'light');
});
test('it changed while the app was away: right again on coming back, and no blink when it did not', async () => {
  const { p, seen, f } = await open('light');
  p.away = true; p.turn('dark'); await wait(30); p.away = false;
  assert.equal(p.getColorScheme(), 'light', 'the phone still gives the old answer');
  f.back(); await wait(); assert.deepEqual(seen, ['dark']); assert.equal(p.own, null, 'nothing left held');
  p.away = true; p.away = false; f.back(); await wait(); assert.deepEqual(seen, ['dark']);
});
test('someone who picked dark stays dark, and the keyboard and menus with them', async () => {
  const { p, seen, f } = await open('light');
  f.pick('dark'); await wait(30); assert.equal(p.own, 'dark');
  p.turn('dark'); p.turn('light'); p.away = true; p.turn('dark'); p.away = false; f.back(); await wait();
  assert.deepEqual(seen, []); assert.equal(p.own, 'dark');
  f.pick('system'); await wait(); assert.equal(p.own, null); assert.equal(f.look(), 'dark'); assert.deepEqual(seen, ['dark']);
});
