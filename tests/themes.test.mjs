// The app's themes: every word stays readable in each one, the phone's own dark and light stay as they were, and each
// account keeps its own theme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { openApp } from './app-lib.mjs';
import { setup } from './helpers.mjs';

const { lib } = await openApp();
const T = await lib('themes'); const { dark, light } = await lib('theme'); const { translate } = await lib('i18n');
// Each as it comes, and with every main colour and a drawing it doesn't come with.
const all = T.THEMES.flatMap((s) => [s.id, ...T.MAINS.flatMap((color) => ['none', s.id === 'sea' ? 'moon' : 'sea', T.ownArt(s.id)].map((art) => T.wornAs({ id: s.id, color, art }))), T.wornAs({ id: s.id, art: s.id === 'sea' ? 'moon' : 'sea' })]).map((worn) => [worn, T.paletteOf(worn)]);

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
test('dark and light are black and white, their buttons too, and their colours are left alone', () => {
  assert.deepEqual([dark.bg, dark.surface, dark.raised, dark.text, dark.accent, dark.accentText, dark.danger, dark.brand, dark.brandInk, dark.red], ['#000000', '#17181c', '#1d1f24', '#ffffff', '#ffffff', '#000000', '#ffffff', '#ffffff', '#ffffff', '#ffffff']);
  assert.deepEqual([light.bg, light.surface, light.raised, light.text, light.accent, light.accentText, light.danger, light.brand, light.brandInk, light.red], ['#ffffff', '#f5f6f8', '#eff0f3', '#000000', '#000000', '#ffffff', '#000000', '#000000', '#000000', '#000000']);
  assert.equal(T.ink(dark, '#30a14e'), '#30a14e'); assert.equal(T.ground(light, '#1', '#2'), '#2'); assert.equal(T.paletteOf('system'), null); assert.equal(T.paletteOf('gone'), null);
  // What's written on a button is never its own colour, on the pages and on what is always dark.
  assert.deepEqual([dark.brandText, dark.over, dark.overText, light.brandText, light.over, light.overText], ['#000000', '#ffffff', '#000000', '#ffffff', '#ffffff', '#000000']);
});

test('a theme of your own is written as one word and read back; what isn\'t there is left out', () => {
  const back = (m) => T.takenApart(T.wornAs(m));
  assert.deepEqual(back({ id: 'mint', color: '#c42a50', art: 'sea', show: true }), { id: 'mint', color: '#c42a50', art: 'sea' });
  assert.deepEqual(back({ id: 'sea', art: 'none' }), { id: 'sea', art: 'none' }); assert.equal(T.wornAs({ id: 'sea', art: 'sea' }), 'sea'); assert.equal(T.wornAs({ id: 'mint', art: 'none' }), 'mint');
  assert.equal(T.wornAs({ id: 'mint', color: 'red', art: 'gone' }), 'mint'); assert.equal(T.wornAs({ id: 'dark', color: '#c42a50' }), 'dark'); assert.equal(T.wornAs({ id: 'gone' }), ''); assert.equal(T.wornAs(null), '');
  assert.equal(T.isTheme('sea~~none'), true); for (const x of ['', null, 'gone', 'sea~zz~', 'sea~~gone']) assert.equal(T.isTheme(x), false, String(x));
  assert.equal(T.paletteOf('sea~~none').art, ''); assert.equal(T.paletteOf('sea~~none').page, T.paletteOf('sea').bg); assert.equal(T.paletteOf('mint~~sea').art, 'sea');
});

test('a friend sees the theme on the profile only when its owner lets them; nobody else does', async () => {
  const s = setup();
  try {
    s.db.rpcs.set('app_friend_ids', ({ p_me }) => (p_me === 1 ? [{ id: 2 }] : p_me === 2 ? [{ id: 1 }] : [])); s.db.rpcs.set('app_follow_counts', () => null);
    const one = await s.person(1); const two = await s.person(2); const three = await s.person(3);
    const put = async (theme) => (await s.call('PUT', '/api/app/me/theme', { token: one, body: { theme } })).data.theme;
    const seen = async (token) => { const r = await s.call('GET', '/api/app/w/profile/person/1', { token }); assert.equal(r.status, 200); return r.data.theme; };
    await put({ id: 'sea', color: '#c42a50' }); assert.equal(await seen(two), undefined);
    assert.deepEqual(await put({ id: 'sea', color: '#c42a50', art: 'moon', show: true }), { id: 'sea', color: '#c42a50', art: 'moon', show: true });
    assert.deepEqual(await seen(two), { id: 'sea', color: '#c42a50', art: 'moon' });
    assert.equal(await seen(three), undefined); assert.equal(await seen(undefined), undefined); assert.equal(await seen(one), undefined);
    // Said by a version that doesn't know of it: it stays on.
    assert.deepEqual(await put({ id: 'mint', color: 'url(x)', art: '<b>' }), { id: 'mint', show: true });
    await put({ id: 'mint', show: false }); assert.equal(await seen(two), undefined);
  } finally { s.done(); }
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

test('no red of the app\'s own is left: only a like that\'s on, and what people pick themselves (words, backgrounds, looks), has it', () => {
  // The colours to write or paint with, the rainbow button, a look, a story's colours, a group's name.
  const picked = /COLOURS|_COLORS|BACKS|TONES|STORY_GRADIENT|'#ff3b30', '#ffcc00'|key: 'sunset'|key: 'vivid'/;
  const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(dir + '/' + f.name) : /\.tsx?$/.test(f.name) && f.name !== 'themes.ts' ? [dir + '/' + f.name] : []));
  const red = ([r, g, b]) => r > 200 && g < 110 && b < 110 && r - Math.max(g, b) > 100; const left = []; const liked = [];
  for (const f of files('app/src')) readFileSync(f, 'utf8').split('\n').forEach((line, n) => {
    if (line === "export const LIKED = '#FF3347';" && f === 'app/src/lib/theme.ts') return;
    if (line === "export const UNREAD_ELSEWHERE = '#FF3347';" && f === 'app/src/lib/theme.ts') return;
    // The approved drawing of asking to be verified: what was wrong, beside the reason.
    if (line === "export const WRONG = '#ff5a52';" && f === 'app/src/components/VerifyParts.tsx') return;
    if (/^import .*\bLIKED\b.*lib\/theme'/.test(line)) liked.push(f.split('/').pop());
    if (picked.test(line)) return;
    if (/style: 'destructive'|destructiveButtonIndex/.test(line)) left.push(f + ':' + (n + 1));
    for (const m of line.matchAll(/#([0-9a-f]{6})\b|rgba\((\d+), ?(\d+), ?(\d+)/gi)) if (red(m[1] ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : [m[2], m[3], m[4]].map(Number))) left.push(f + ':' + (n + 1) + ' ' + m[0]);
  });
  assert.deepEqual(left, []);
  assert.deepEqual(files('app/src').filter((f) => /\bWRONG\b/.test(readFileSync(f, 'utf8'))).filter((f) => !/(VerifyParts|\/verify|IdCheck|IdCamera)\.tsx$/.test(f)), []);
  // The dot of messages waiting in another account: by your name, and in the list of accounts.
  assert.deepEqual(files('app/src').filter((f) => /\bUNREAD_ELSEWHERE\b/.test(readFileSync(f, 'utf8'))).map((f) => f.split('/').pop()).sort(), ['SwitchAccount.tsx', 'theme.ts', 'wave-profile.tsx']);
  // A wave's like, the heart of a double tap, a comment's like and the playing song's: nowhere else.
  assert.deepEqual([...new Set(liked)].sort(), ['WaveActions.tsx', 'WaveComments.tsx', 'WaveFeed.tsx', 'player.tsx', 'wave-comments-inbox.tsx', 'wave-detail.tsx']);
});
