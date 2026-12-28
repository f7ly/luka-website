import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { cleanPicture, lookForStickers, picturesOf } from '../src/worker/wave-stickers.js';
const at = (p) => new URL('../' + p, import.meta.url); const read = (p) => readFileSync(at(p), 'utf8');

test('only our own stickers and pictures from the GIF library are kept on a wave', () => {
  assert.deepEqual(cleanPicture({ u: 's/1f525', w: 9, h: 2, x: 1 }), { pic: { u: 's/1f525', w: 1, h: 1 } });
  assert.deepEqual(cleanPicture({ u: 'https://static.klipy.com/a/b.webp', w: 320, h: 200 }), { pic: { u: 'https://static.klipy.com/a/b.webp', w: 320, h: 200 } });
  for (const p of [null, {}, 'x', { u: 's/../../x', w: 1, h: 1 }, { u: 's/' + 'a'.repeat(99) }, { u: 'http://static.klipy.com/a.webp', w: 1, h: 1 }, { u: 'https://klipy.com.bad.example/a.webp', w: 1, h: 1 }, { u: 'https://badklipy.com/a.webp', w: 1, h: 1 },
    { u: 'https://a@static.klipy.com/a.webp', w: 1, h: 1 }, { u: 'javascript:alert(1)', w: 1, h: 1 }, { u: 'https://static.klipy.com/a.webp', w: 0, h: 1 }, { u: 'https://static.klipy.com/a.webp', w: 'x', h: 1 }, { u: 'https://static.klipy.com/a.webp', w: 4000, h: 1 }]) assert.deepEqual(cleanPicture(p), {}, JSON.stringify(p));
  assert.equal(read('src/worker/app-waves.js').split('...cleanPicture(').length, 3, 'waves and stories');
});
test('without its key nothing is asked for and there are no GIFs; with it, only pictures come back', async () => {
  const was = globalThis.fetch; const asked = []; const f = (n) => ({ webp: { url: `https://static.klipy.com/${n}.webp`, width: 200, height: 100 } });
  globalThis.fetch = async (u) => { asked.push(String(u)); return Response.json({ data: { has_next: true, data: [{ type: 'gif', file: { md: f('m'), sm: f('s') } }, { type: 'ad', content: '<b>' }, { type: 'gif', file: { md: { webp: { url: 'https://else.example/x.webp', width: 1, height: 1 } } } }, null] } }); };
  try {
    assert.deepEqual(await lookForStickers({}, new URL('https://x/?q=a')), { on: false, items: [], next: 0 }); assert.equal(asked.length, 0);
    const r = await lookForStickers({ KLIPY_KEY: 'k/1' }, new URL('https://x/?q=%20Cat&kind=gifs&page=2')); assert.deepEqual(r, { on: true, next: 3, items: [{ u: 'https://static.klipy.com/m.webp', w: 200, h: 100, s: 'https://static.klipy.com/s.webp' }] });
    assert.match(asked[0], /\/k%2F1\/gifs\/search\?page=2&.*content_filter=high.*q=cat$/);
    globalThis.fetch = async () => { throw new Error('down'); }; assert.equal((await lookForStickers({ KLIPY_KEY: 'k' }, new URL('https://x/'))).failed, true);
  } finally { globalThis.fetch = was; }
  assert.deepEqual(picturesOf(null), []);
});
test('every moving sticker is there, small, and has its emoji', () => {
  const files = readdirSync(at('public/assets/stickers')).filter((x) => x.endsWith('.webp')); const list = /ALL = '([^']+)'/.exec(read('app/src/lib/movingStickers.ts'))[1].split(' ').map((x) => x.split(':'));
  assert.ok(list.length > 100); assert.equal(new Set(list.map((x) => x[1])).size, list.length); assert.deepEqual(list.map((x) => x[1] + '.webp').sort(), files.sort());
  for (const [e, u] of list) { assert.ok(e && existsSync(at(`public/assets/stickers/${u}.webp`))); assert.ok(statSync(at(`public/assets/stickers/${u}.webp`)).size < 260000, u); }
  assert.match(read('public/assets/stickers/LICENSES.txt'), /CC BY 4\.0/); assert.match(read('src/worker/index.js'), /\(brand\|voice\|stickers\)/);
});
test('the sheet draws only the rows near the screen', () => {
  const s = read('app/src/components/StickersSheet.tsx'); assert.match(s, /<FlatList/); assert.doesNotMatch(s, /<ScrollView/); assert.match(s, /windowSize=\{5\}/);
  // It leaves by a timer: a close that's stopped half way never keeps it over the picture.
  assert.match(read('app/src/components/EditorSheets.tsx'), /leaving\.current = setTimeout\(\(\) => setThere\(false\), 230\)/);
});
