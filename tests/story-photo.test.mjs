// A photo put on a story as a sticker: its shapes, its file (only your own, looked at, and gone with the story), and where the app has it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import { createSupabase } from '../src/worker/supabase-db.js';
import { cleanStories } from '../src/worker/app-waves.js';
import { dashes, heartPieces, moveCut, nextShape, photoIn, shapeBox } from '../app/src/lib/photoShape.ts';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
const at = (h) => new Date(Date.now() + h * 36e5).toISOString();
const photo = (path, more = {}) => ({ type: 'photo', path, ratio: 0.75, shape: 'heart', zoom: 1.4, dx: 0.1, dy: 0, turn: 12, x: 0.5, y: 0.4, scale: 1.2, ...more });

test('a photo on a story goes up from its own places, only from your own folder, and everyone sees it', async () => {
  const s = setup();
  try {
    const mine = await s.person(9, { name: 'maker', username: 'maker' }); const fan = await s.person(7, { name: 'fan', username: 'fan' });
    s.db.seed('app_people_follows', [{ follower_id: 7, followee_id: 9, created_at: at(-9) }]);
    const slots = (await s.call('POST', '/api/app/w/upload', { token: mine, body: { what: 'story', ext: 'jpg', photos: 40 } })).data;
    assert.equal(slots.photos.length, 6); assert.match(slots.photos[2].path, /^waves\/9\/[a-z0-9]+-s2\.jpg$/); assert.ok(slots.photos[2].url);
    assert.equal((await s.call('POST', '/api/app/w/upload', { token: mine, body: { what: 'story', ext: 'jpg' } })).data.photos, undefined);
    const good = slots.photos[0].path;
    const posted = await s.call('POST', '/api/app/w/stories', { token: mine, body: { media: 'waves/9/abc.jpg', stickers: [photo(good), photo('waves/7/abc-s0.jpg'), photo('waves/9/../7/abc-s0.jpg'), photo('waves/9/abc.jpg'), photo(good, { shape: 'star', zoom: 99, turn: 'x' })] } });
    assert.equal(posted.status, 200);
    const kept = s.db.rowsOf('app_stories')[0].stickers;
    assert.deepEqual(kept.map((k) => [k.path, k.shape, k.zoom, k.turn]), [[good, 'heart', 1.4, 12], [good, 'full', 6, 0]]);
    const seen = (await s.call('GET', '/api/app/w/stories', { token: fan })).data.groups.flatMap((g) => g.stories)[0].stickers[0];
    assert.ok(seen.photo.endsWith(good), 'shown from its address'); assert.deepEqual(seen.options, [], 'an app that takes it for a poll has a list to go through');
  } finally { s.done(); }
});

test("its file goes when the story's does", async () => {
  const s = setup();
  try {
    await s.person(9, { name: 'maker', username: 'maker' });
    s.db.seed('app_stories', [{ id: 1, account_id: 9, kind: 'photo', media_path: 'waves/9/a.jpg', poster_path: null, drawing_path: null, status: 'removed', stickers: [photo('waves/9/a-s0.jpg'), { type: 'place', place: 'x' }], expires_at: at(-60), created_at: at(-84) }]);
    const gone = []; await cleanStories(createSupabase(s.env), { removeMany: async (l) => { gone.push(...l); } });
    assert.deepEqual(gone.sort(), ['waves/9/a-s0.jpg', 'waves/9/a.jpg']);
  } finally { s.done(); }
});

test('a tap goes round the shapes, and the photo always fills the one it is in', () => {
  let shape = 'full'; const round = []; for (let i = 0; i < 4; i++) { shape = nextShape(shape); round.push(shape); } assert.deepEqual(round, ['circle', 'square', 'heart', 'full']);
  const full = shapeBox({ ratio: 9 / 16, shape: 'full' }); assert.ok(Math.abs(full.w / full.h - 9 / 16) < 0.001); assert.ok(full.w <= 242.01 && full.h <= 430.3);
  for (const ratio of [0.5, 1, 2]) for (const shape of ['full', 'circle', 'heart']) {
    const { w, h } = shapeBox({ ratio, shape }); let cut = { ratio, shape };
    for (const by of [{ x: 500, y: -300, scale: 1, turn: 0 }, { x: 0, y: 0, scale: 0.1, turn: 33 }, { x: -900, y: 900, scale: 2, turn: 100 }]) {
      cut = moveCut(cut, by, w, h); const p = photoIn(cut, w, h); const a = (p.turn * Math.PI) / 180;
      for (const [cx, cy] of [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]) {
        const x = (cx - p.x) * Math.cos(a) + (cy - p.y) * Math.sin(a), y = -(cx - p.x) * Math.sin(a) + (cy - p.y) * Math.cos(a);
        assert.ok(Math.abs(x) <= p.w / 2 + 0.5 && Math.abs(y) <= p.h / 2 + 0.5, `${shape} ${ratio}: a corner is left empty`);
      }
    }
  }
  const [l, r] = heartPieces(200); assert.equal(l.x, -r.x); assert.equal(l.y, r.y);
  for (const shape of ['full', 'circle', 'square', 'heart']) { const b = shapeBox({ ratio: 0.7, shape }); for (const d of dashes(shape, b.w, b.h)) assert.ok(Math.abs(d.x) <= b.w / 2 + 0.6 && Math.abs(d.y) <= b.h / 2 + 0.6, shape); }
});

test('Photo is where Music was among the stickers; the picture\'s + opens a story, and the viewers\' page has no camera', () => {
  const maker = read('components/StoryMaker.tsx'); const chips = maker.slice(maker.indexOf('const chips'), maker.indexOf('const offered'));
  assert.match(chips, /kind: 'photo'/); assert.doesNotMatch(chips, /kind: 'music'/);
  assert.match(read('app/story-create.tsx'), /key: 'music', label: t\('musicWord'\), icon/, 'music stays among the tools');
  assert.match(read('app/wave-profile.tsx'), /router\.push\('\/story-create'\)\} hitSlop=\{6\} accessibilityLabel=\{t\('addStory'\)\}/);
  assert.doesNotMatch(read('components/StoryActivity.tsx'), /w-camera/);
  // Kept with its draft, and carried on with after the app was closed.
  const local = read('lib/localData.ts'); assert.match(local, /drafts: eachPhoto\(x\.data\?\.drafts, here\)/); assert.match(local, /moved\.set\(s\.photo, await keepFile/);
  assert.match(read('lib/stories.ts'), /for \(const s of photosOn\(n\)\) s\.photo = here\(s\.photo\)/);
});
