// The app's themes: every word stays readable in each one, the phone's own dark and light stay as they were, and each
// account keeps its own theme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { openApp } from './app-lib.mjs';
import { setup } from './helpers.mjs';

const { lib } = await openApp();
const T = await lib('themes'); const { dark, light } = await lib('theme'); const { translate } = await lib('i18n');
const all = T.THEMES.map((s) => [s.id, T.paletteOf(s.id)]);

test('twelve colours and twelve seasons, half with light words and half with dark ones, each with a name in both languages', () => {
  assert.equal(T.COLOURS.length, 12); assert.equal(T.COLOURS.filter((x) => x.dark).length, 6);
  assert.equal(T.SEASONS.length, 12); assert.equal(T.SEASONS.filter((x) => x.dark).length, 6);
  for (const s of T.SEASONS) assert.ok(existsSync(new URL(`../app/assets/themes/${s.id}.webp`, import.meta.url)), s.id);
  assert.equal(new Set(T.THEMES.map((x) => x.id)).size, T.THEMES.length);
  for (const s of T.THEMES) for (const l of ['ar', 'en']) assert.ok(translate(l, 'theme_' + s.id) && translate(l, 'theme_' + s.id) !== 'theme_' + s.id, s.id);
});
test('every word is readable on every ground of every theme', () => {
  const low = [];
  for (const [id, p] of all) {
    if (p.art) p.drawn = T.mix(p.bg, p.artColor, T.ART); // the strongest the drawing gets
    const say = (what, ink, ground, least) => { const c = T.contrast(ink, ground); if (c < least) low.push(`${id} ${what} ${c.toFixed(2)}`); };
    for (const g of ['bg', 'surface', 'raised', ...(p.art ? ['drawn'] : [])]) {
      for (const k of ['text']) say(k + '/' + g, p[k], p[g], 7);
      for (const k of ['muted', 'danger', 'red', 'brandInk', 'blueInk']) say(k + '/' + g, p[k], p[g], 4.5);
      say('faint/' + g, p.faint, p[g], 4.5);
      // Colours that mean something of their own, as pages write them.
      for (const c of ['#30a14e', '#e5484d', '#1ed760', '#ff5a5f', '#20d56b', '#4da3e6', '#3d8bff', '#f08c2e', '#3b82f6']) say(c + '/' + g, T.ink(p, c), p[g], 4.5);
    }
    for (const [ink, ground] of [['#ffffff', 'brand'], ['accentText', 'accent'], ['solidText', 'solid'], ['mineText', 'mine'], ['#ffffff', 'blue']]) say(ink + ' on ' + ground, p[ink] || ink, p[ground], 4.5);
    say('over a video', p.brandOver, '#000000', 4.5);
  }
  assert.deepEqual(low, []);
});
test('the player keeps black or white, with the theme on its buttons', () => {
  for (const [id, p] of all) { const s = T.still(p); const base = p.dark ? dark : light; assert.equal(s.bg, base.bg, id); assert.equal(s.text, base.text); assert.equal(s.accent, p.accent); assert.ok(T.contrast(s.brandInk, s.bg) >= 4.5); }
  assert.equal(T.still(dark), dark);
});
test('dark and light are what they always were, and their colours are left alone', () => {
  assert.deepEqual([dark.bg, dark.surface, dark.raised, dark.text, dark.accent, dark.accentText, dark.danger, dark.brand, dark.brandInk, dark.red], ['#000000', '#0d0e10', '#1a1c20', '#ffffff', '#ffffff', '#0b0b0c', '#ff6b6b', '#fe2c55', '#fe2c55', '#fe2c55']);
  assert.deepEqual([light.bg, light.surface, light.raised, light.text, light.accent, light.accentText, light.danger, light.brand, light.brandInk, light.red], ['#f6f6f7', '#ffffff', '#ececef', '#111111', '#111111', '#ffffff', '#d64545', '#fe2c55', '#fe2c55', '#fe2c55']);
  assert.equal(T.ink(dark, '#30a14e'), '#30a14e'); assert.equal(T.ground(light, '#1', '#2'), '#2'); assert.equal(T.paletteOf('system'), null); assert.equal(T.paletteOf('gone'), null);
});

test('each account has its own theme, kept with it', async () => {
  const s = setup();
  try {
    const one = await s.person(1); const two = await s.person(2);
    const mine = async (token) => (await s.call('GET', '/api/app/me', { token })).data.listener.theme ?? null;
    const put = (token, body) => s.call('PUT', '/api/app/me/theme', { token, body });
    assert.equal(await mine(one), null);
    assert.equal((await put(one, { theme: { id: 'mint', extra: 'x'.repeat(5000) } })).status, 200);
    assert.deepEqual(await mine(one), { id: 'mint' }); assert.equal(await mine(two), null);
    for (const bad of [{}, { theme: 'mint' }, { theme: { id: '' } }, { theme: { id: '<b>' } }, { theme: { id: 'a'.repeat(60) } }]) assert.equal((await put(one, bad)).status, 400);
    assert.deepEqual(await mine(one), { id: 'mint' });
    assert.equal((await put(undefined, { theme: { id: 'mint' } })).status, 401);
  } finally { s.done(); }
});
