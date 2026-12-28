import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newPhone, openApp } from './app-lib.mjs';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');

test('your drafts are the first tile of your posts, there from the start, and no button above', () => {
  const s = read('app/wave-profile.tsx');
  assert.match(s, /first=\{k === 'waves' \? draftTile : undefined\}/); assert.match(s, /draftTile = data\?\.mine && waiting\.drafts/); assert.match(s, /shown\.length \|\| \(k === 'waves' && draftTile\)/);
  assert.match(s, /const d = draftsNow\(\)/); assert.match(s, /<DraftCover draft=\{last\}/); assert.doesNotMatch(s, /<Small [^\n]*t\('drafts'\)/);
});
test('the room drafts take: their own files, each counted once', async () => {
  const p = newPhone(); const A = 'file:///cache/a.mp4'; const B = 'file:///cache/b.jpg'; for (const [f, n] of [[A, 3000], [B, 500]]) { p.files.add(f); p.sizes[f] = n; }
  const app = await openApp(p); app.as(6); const D = await app.lib('waveDraft');
  await D.saveDraft({ id: 'x', media: [{ uri: A, type: 'video', width: 1, height: 1, duration: 3 }, { uri: B, type: 'photo', width: 1, height: 1, duration: 0 }], overlays: [], cover: null, savedAt: '' }, 6);
  const list = await D.listDrafts(); for (const m of list[0].media) p.sizes[m.uri] = m.type === 'video' ? 3000 : 500;
  assert.equal(await D.draftsSize([...list, ...list]), 3500); assert.equal(await D.draftsSize([]), 0);
});
