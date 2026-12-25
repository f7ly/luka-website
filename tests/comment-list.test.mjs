// The comments on the sheet: older pages stay while new ones come in, and what couldn't be done goes back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newPhone, openApp } from './app-lib.mjs';
const L = await (await openApp(newPhone())).lib('commentList');
const c = (id, ...r) => ({ id, replies: r.map((x) => ({ id: x })) }); const ids = (l) => l.map((x) => x.id);

test('older pages already read stay when the newest are read again; a new one comes first, a deleted one goes', () => {
  const on = L.older([c(9), c(8), c(7)], [c(7), c(5), c(4)]); assert.deepEqual(ids(on), [9, 8, 7, 5, 4]);
  assert.deepEqual(ids(L.freshen(on, [c(10), c(9), c(7)], 7)), [10, 9, 7, 5, 4]);
  assert.deepEqual(ids(L.freshen(on, [c(9), c(7)], 0)), [9, 7]);
});
test('a delete, a report or a block that could not be done goes back to its place, with its replies', () => {
  const was = [c(3, 31, 32), c(2, 21), c(1)]; const gone = (x) => x.id === 2 || x.id === 31;
  const on = was.filter((x) => !gone(x)).map((x) => ({ ...x, replies: x.replies.filter((r) => !gone(r)) }));
  assert.deepEqual(L.putBack(on, was, gone), was); assert.deepEqual(L.putBack(was, was, gone), was);
  assert.equal(L.already({ status: 404 }), true); assert.equal(L.already({ status: 500 }), false);
});
const page = (f) => readFileSync(new URL('../app/src/' + f, import.meta.url), 'utf8');
test('no screen says "gone" or "nothing here" for a dropped network, and each reads again by itself', () => {
  for (const f of ['app/wave.tsx', 'app/wave-tag.tsx', 'components/ActivityRows.tsx', 'app/messages.tsx', 'app/wave-comments-inbox.tsx', 'components/WaveComments.tsx']) assert.match(page(f), /<LoadFailed (light )?again=/, f);
  assert.match(page('app/wave.tsx'), /<WaveRest active=\{focused && Boolean\(waves\)\} \/>\n/);
});
