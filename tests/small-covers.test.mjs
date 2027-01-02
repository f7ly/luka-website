// A cover kept here has a small copy beside it, so a list of songs fills in at once.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { stripTypeScriptTypes } from 'node:module'; import { setup } from './helpers.mjs';
const source = readFileSync(new URL('../app/src/lib/coverSize.ts', import.meta.url), 'utf8').replace(/^import .*react.*$/m, 'const useSyncExternalStore = (_, get) => get();');
const { smallCover, noSmall } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(source)));
const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k' }; const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const head = enc({ alg: 'RS256', kid: 'k' }) + '.' + enc({ iss: 'https://token.actions.githubusercontent.com', aud: 'lukahere.com', repository: 'f7ly/luka-website', ref: 'refs/heads/main', event_name: 'schedule', exp: Date.now() / 1000 + 600 });
const flow = head + '.' + Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(head))).toString('base64url');
const jpeg = (n, size) => { const b = new Uint8Array(size).fill(n); b.set([255, 216, 255, 224]); b.set([255, 217], size - 2); return b; };

test('the small copy is kept first, under the name the app looks for; older covers get theirs', async () => {
  const s = setup(); const real = globalThis.fetch; const kept = [];
  globalThis.fetch = async (u, o) => {
    const at = String(u.url || u); if (at.endsWith('/.well-known/jwks')) return Response.json({ keys: [jwk] });
    if (at.includes('/storage/v1/object/luka-media/') && o?.method === 'POST') kept.push([at.split('/luka-media/')[1], new Uint8Array(await new Response(o.body).arrayBuffer())]);
    return real(u, o);
  };
  try {
    const old = '/media/covers/track-2-0123abcd.jpg';
    s.db.seed('app_tracks', [{ id: 1, title: 'a', published: 1, artwork_url: 'https://i.ytimg.com/vi/x/hqdefault.jpg' }, { id: 2, title: 'b', published: 1, artwork_url: old }, { id: 3, title: 'c', published: 1, artwork_url: '/media/covers/track-3-a-0123abcd.png' }]);
    const send = (path, raw, token = flow) => s.call('POST', path, { token, raw, headers: { 'content-type': 'image/jpeg' } });
    const small = jpeg(1, 40), whole = jpeg(2, 400);
    const r = await send('/api/app/covers/fit/1?ratio=1.5&small=40', Buffer.concat([small, whole])); assert.equal(r.status, 200);
    assert.deepEqual(kept.map(([, b]) => b.length), [40, 400]); assert.deepEqual(kept[1][1], whole);
    assert.equal(smallCover('https://x.test' + r.data.url), 'https://x.test/media/' + kept[0][0]); assert.equal(s.db.rows('app_tracks')[0].artwork_url, '/media/' + kept[1][0]);
    for (const n of ['-1', '1.5', '440']) assert.equal((await send('/api/app/covers/fit/1?ratio=1.5&small=' + n, Buffer.concat([small, whole]))).status, 400, n);

    const list = (await s.call('GET', '/api/app/covers/small', { token: flow })).data.tracks;
    assert.deepEqual(list.map((x) => x.id).sort(), [1, 2]); for (const x of list) assert.equal(smallCover(x.cover), x.small);
    kept.length = 0; assert.equal((await send('/api/app/covers/small/2', small)).status, 200); assert.deepEqual(kept.map(([k]) => k), ['covers/small/track-2-0123abcd.jpg']); assert.equal(s.db.rows('app_tracks')[1].artwork_url, old);
    assert.equal((await send('/api/app/covers/small/3', small)).status, 404); assert.equal((await send('/api/app/covers/small/2', small, 'no')).status, 403); assert.equal((await s.call('GET', '/api/app/covers/small', {})).status, 403);
  } finally { s.done(); }
});
test('a cover whose small copy is missing is shown as it is', () => {
  const u = 'https://x.test/media/covers/track-9-0123abcd.jpg'; assert.notEqual(smallCover(u), u); noSmall(u); assert.equal(smallCover(u), u);
  assert.equal(smallCover('https://i.ytimg.com/vi/abc/hqdefault.jpg'), 'https://i.ytimg.com/vi/abc/mqdefault.jpg'); assert.equal(smallCover('https://x.test/media/covers/track-3-a-0123abcd.png'), 'https://x.test/media/covers/track-3-a-0123abcd.png'); assert.equal(smallCover(undefined), undefined);
});
