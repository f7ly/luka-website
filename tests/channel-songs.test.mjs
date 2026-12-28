// Songs read from an artist's channel: under their own names and days; and the artists close to one are only those who are here.
import test from 'node:test'; import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process'; import { setup } from './helpers.mjs';

const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k' }; const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const head = enc({ alg: 'RS256', kid: 'k' }) + '.' + enc({ iss: 'https://token.actions.githubusercontent.com', aud: 'lukahere.com', repository: 'f7ly/luka-website', ref: 'refs/heads/main', event_name: 'schedule', exp: Date.now() / 1000 + 600 });
const flow = head + '.' + Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(head))).toString('base64url');
const vid = (n) => String(n).padStart(11, 'v');

test('asked which songs are new, nothing is added; the ones here without a day get theirs, once', async () => {
  const s = setup(); const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u.url || u).endsWith('/.well-known/jwks') ? Response.json({ keys: [jwk] }) : real(u, o));
  try {
    s.db.seed('app_artists', [{ id: 3, name: 'A', published: 1, auto_publish: 1 }]);
    s.db.seed('app_tracks', [{ id: 1, artist_id: 3, youtube_id: vid(1), title: 'one', released_at: null }, { id: 2, artist_id: 3, youtube_id: vid(2), title: 'two', released_at: '2020-01-01T00:00:00Z' }]);
    const videos = [1, 2, 9].map((n) => ({ id: vid(n), title: 'song ' + n, published: '2024-05-0' + n + 'T00:00:00Z' }));
    const send = (more) => s.call('POST', '/api/app/channels', { token: flow, body: { artist_id: 3, videos, ...more } });
    assert.deepEqual((await send({ ask: true })).data, { fresh: [vid(9)] }); assert.equal(s.db.rows('app_tracks').length, 2);
    assert.equal(s.db.rows('app_tracks')[0].released_at, null);
    assert.equal((await send()).data.added, 1);
    const day = (n) => String(s.db.rows('app_tracks').find((t) => t.youtube_id === vid(n)).released_at).slice(0, 10);
    assert.deepEqual([day(1), day(2), day(9)], ['2024-05-01', '2020-01-01', '2024-05-09']);
  } finally { globalThis.fetch = real; }
});

test('a new song comes in under the name its maker wrote; without an answer the list’s name stays', () => {
  const py = `
import importlib.util, json
spec = importlib.util.spec_from_file_location('r', 'scripts/read-channels.py'); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
v = [{'id': i, 'title': 'Translated ' + i, 'published': None, 'release': False} for i in 'abc']
asked = []
def ask(i):
    asked.append(i); return {'a': 'اسمها'}.get(i, '')
print(json.dumps([[x['title'] for x in m.named(v, ['a', 'b'], ask)], sorted(asked)]))`;
  assert.deepEqual(JSON.parse(execFileSync('python3', ['-c', py], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })), [['اسمها', 'Translated b', 'Translated c'], ['a', 'b']]);
});

test('the artists close to one leave out who isn’t here any more', async () => {
  const s = setup(); await s.person(5, { locked: 'ban' });
  s.db.seed('app_artists', [{ id: 1, published: 1 }, { id: 2, published: 0 }, { id: 3, published: 1 }, { id: 4, published: 1, account_id: 5 }].map((a) => ({ name: 'A' + a.id, account_id: null, ...a })));
  s.db.seed('app_follows', [1, 2, 3, 4].map((artist_id) => ({ listener_id: 9, artist_id })));
  assert.deepEqual((await s.call('GET', '/api/app/artists/1/related')).data.artists, [3]);
});
