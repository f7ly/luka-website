import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { stripTypeScriptTypes } from 'node:module';
const source = readFileSync(new URL('../app/src/lib/coverSize.ts', import.meta.url), 'utf8').replace(/^import .*react.*$/m, 'const useSyncExternalStore = (_, get) => get();');
const { shapeOf, sizeIn, sawPicture, useCoverSize } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(source)));
test("every cover's size is worked out from its own shape, whole and inside its room", () => {
  for (const [ratio, room, want] of [[1.778, { width: 300, height: 150 }, [267, 150]], [1, { width: 300, height: 150 }, [150, 150]], [1.778, { width: 353, height: 330 }, [353, 199]], [1.333, { width: 353, height: 330 }, [353, 265]], [2.4, { width: 300, height: 150 }, [300, 125]], [0.75, { width: 300, height: 150 }, [113, 150]], [1.778, { width: 103, height: 58 }, [103, 58]], [1.02, { width: 103, height: 58 }, [58, 58]], [1.778, { width: 78, height: 44 }, [78, 44]]]) {
    const s = useCoverSize({ coverRatio: ratio }, room); assert.deepEqual([s.width, s.height], want, String(ratio)); assert.ok(s.width <= room.width && s.height <= room.height);
  }
  assert.deepEqual(sizeIn(16 / 9, { width: 180, height: 128 }), { width: 180, height: 101 });
});
test('a picture nobody measured is measured when it is seen; a video without a shape is 16:9', () => {
  assert.equal(shapeOf({ cover: 'https://i.ytimg.com/vi/x/maxresdefault.jpg' }), 16 / 9);
  assert.equal(shapeOf({ cover: '/media/new.jpg' }), 1); sawPicture('/media/new.jpg', 1500, 1000); assert.equal(shapeOf({ cover: '/media/new.jpg' }), 1.5);
});
test('no list or player draws a song\'s cover cut into a square', () => {
  for (const p of ['components/MusicParts.tsx', 'components/TrackRow.tsx', 'components/MiniPlayer.tsx', 'components/PlaylistArt.tsx', 'components/ListHeader.tsx', 'app/player.tsx', 'app/top.tsx', 'app/find.tsx', 'app/uploads.tsx', 'app/playlist/[id].tsx', 'app/(tabs)/library.tsx', 'app/(tabs)/index.tsx']) assert.doesNotMatch(readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8'), /<Cover [^>]*\bsquare\b[^>]*uri=\{(track|item|x|s|first)\.cover\}(?![^>]*width=)/, p);
});
