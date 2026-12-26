// The music's look: its two sides are always readable, its waves join themselves at any width, and nothing of the first page was lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
const url = (code) => 'data:text/javascript,' + encodeURIComponent(code).replaceAll("'", '%27');
const theme = url(stripTypeScriptTypes(read('lib/theme.ts')).replace(/import \{ Platform \} from 'react-native';/, "const Platform = { OS: 'ios' };"));
const T = await import(url(stripTypeScriptTypes(read('lib/themes.ts')).replace("'./theme'", `'${theme}'`)));
const { dark, light } = await import(theme);

test('above the waves is the other colour, and all that is written there can be read', () => {
  assert.equal(T.opposite(dark).bg, '#ffffff'); assert.equal(T.opposite(light).bg, '#000000');
  for (const c of [dark, light, ...T.THEMES.map((x) => T.paletteOf(x.id))]) {
    const o = T.opposite(c); const name = c.theme || (c.dark ? 'dark' : 'light');
    assert.ok(T.contrast(o.text, o.bg) >= 4.5, name + ' words'); assert.ok(T.contrast(o.muted, o.bg) >= 4.4, name + ' quiet words'); assert.ok(T.contrast(o.solidText, o.solid) >= 4.5, name + ' button');
    assert.ok(T.contrast(o.bg, c.bg) >= 1.8, name + ' the two sides ' + T.contrast(o.bg, c.bg)); assert.equal(o.bg, o.page);
  }
});

test('the first page keeps every part it had', () => {
  const home = read('app/(tabs)/index.tsx');
  for (const x of ['useDaySong', 'OfflineRow', 'config.notice', "on('recent')", "on('artist')", 'charts/top', 'mixes', 'HomeRows', 'PostCard', 'Moods', "case 'today'", "case 'frequency'", "case 'audio'", "case 'exclusives'", 'SideMenu', 'warmTrack']) assert.ok(home.includes(x), x);
  for (const x of ['StoryTray', 'startUpload']) assert.ok(!home.includes(x), x);
});
