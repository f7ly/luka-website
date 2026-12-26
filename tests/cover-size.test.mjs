import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { stripTypeScriptTypes } from 'node:module';
const source = readFileSync(new URL('../app/src/lib/coverSize.ts', import.meta.url), 'utf8').replace(/^import .*react.*$/m, 'const useSyncExternalStore = (_, get) => get();');
const { shapeOf, sizeIn, sawPicture, useCoverSize } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(source)));
test("every cover's size is worked out from its own shape, whole and inside its room", () => {
  for (const [ratio, room, want] of [[1.778, { width: 300, height: 150 }, [267, 150]], [1, { width: 300, height: 150 }, [150, 150]], [1.778, { width: 353, height: 330 }, [353, 199]], [1.333, { width: 353, height: 330 }, [353, 265]], [2.4, { width: 300, height: 150 }, [267, 150]], [0.7, { width: 300, height: 150 }, [150, 150]]]) {
    const s = useCoverSize({ coverRatio: ratio }, room); assert.deepEqual([s.width, s.height], want, String(ratio)); assert.ok(s.width <= room.width && s.height <= room.height);
  }
  assert.deepEqual(sizeIn(16 / 9, { width: 180, height: 128 }), { width: 180, height: 101 });
});
test('a picture nobody measured is measured when it is seen; a video without a shape is 16:9', () => {
  assert.equal(shapeOf({ cover: 'https://i.ytimg.com/vi/x/maxresdefault.jpg' }), 16 / 9);
  assert.equal(shapeOf({ cover: '/media/new.jpg' }), 1); sawPicture('/media/new.jpg', 1500, 1000); assert.equal(shapeOf({ cover: '/media/new.jpg' }), 1.5);
});
