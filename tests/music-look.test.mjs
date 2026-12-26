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

test('the library, the search and the lists keep everything that was in them', () => {
  const library = read('app/(tabs)/library.tsx');
  for (const x of ["id: 'liked'", "shelf('later')", "'/uploads'", "'/blends'", "'/insights'", "'/listening'", "'/following'", "shelf('history')", 'recentlyPlayed', "'/new-playlist'", 'startUpload', "import: '1'", 'SideMenu', 'isDownloaded', 'fromRelease']) assert.ok(library.includes(x), x);
  assert.ok(read('app/wave-profile.tsx').includes("key: 'saved'"), 'saved waves are on their own profile');
  const search = read('app/(tabs)/search.tsx');
  for (const x of ["'/top'", "kind: 'frequency'", "kind: 'release'", "'/radio'", "'/wave-search'", "'/exclusives'", 'MOODS', "kind: 'artists'", 'climbing']) assert.ok(search.includes(x), x);
  const find = read('app/find.tsx');
  for (const x of ['trendingSongs', 'clearRecentSearches', 'suggestions', 'playlists/search', 'people?q=', 'toggleFollow']) assert.ok(find.includes(x), x);
  const top = read('components/ListHeader.tsx');
  for (const x of ['smartMix', 'downloadSongs', 'removeDownloads', 'shuffle: true']) assert.ok(top.includes(x), x);
  const menu = read('lib/playlistMenu.tsx');
  for (const x of ['renamePlaylist', 'setCollab', 'deletePlaylist', 'collabLeave']) assert.ok(menu.includes(x), x);
});

test('the player keeps everything it could do: what has no button of its own is behind the dots', () => {
  const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
  const player = read('app/player.tsx'); const mini = read('components/MiniPlayer.tsx'); const menu = read('components/TrackMenu.tsx');
  for (const x of ['chooseSleep', "'/jam'", 'AirPlayButton', 'player.close()', 'setShuffle', 'cycleRepeat', 'toggleLike', 'shareTrack', 'removeFromQueue', 'moveToNext', '<Reactions', '<SongWords', '<Comments', '<ArtistSheet', 'CanvasView', 'blackPlayer', 'moreFromMe', 'fromOthers']) assert.ok(player.includes(x), x);
  assert.match(menu, /downloadSongs\(/); assert.doesNotMatch(player, /<Wave\b|<Band\b/);
  for (const x of ['opposite(', 'player.toggle', 'player.next', 'player.previous', 'player.close', "'/player'"]) assert.ok(mini.includes(x), x);
});
