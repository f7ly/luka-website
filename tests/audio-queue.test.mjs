// Songs waiting for their sound: every one goes to exactly one puller, and songs taken down don't hold up the rest.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { setup } from './helpers.mjs';
const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k' }; const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const head = enc({ alg: 'RS256', kid: 'k' }) + '.' + enc({ iss: 'https://token.actions.githubusercontent.com', aud: 'lukahere.com', repository: 'f7ly/luka-website', ref: 'refs/heads/main', event_name: 'schedule', exp: Date.now() / 1000 + 600 });
const token = head + '.' + Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(head))).toString('base64url');

test('no song is pulled twice when a puller starts late, and hidden songs are left out', async () => {
  const s = setup(); const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u.url || u).endsWith('/.well-known/jwks') ? Response.json({ keys: [jwk] }) : real(u, o));
  try {
    const song = (id, artist_id, published) => ({ id, artist_id, published, youtube_id: 'v' + id, title: 't' + id, media_url: '', audio_tries: 0 });
    s.db.seed('app_artists', [{ id: 501, name: 'A', audio_ok: 1, auto_publish: 1, sort_order: 0, published: 1 }, { id: 502, name: 'B', audio_ok: 1, auto_publish: 0, sort_order: 1, published: 1 }]);
    s.db.seed('app_tracks', [...Array.from({ length: 30 }, (_, i) => song(9000 + i, 501, 1)), ...Array.from({ length: 9 }, (_, i) => song(9100 + i, 501, 0)), song(9200, 502, 0)]);
    const ask = async (slot) => (await s.call('GET', '/api/app/audio/pending?slots=5&slot=' + slot, { token })).data.tracks.map((t) => t.id);
    const got = [];
    for (let slot = 0; slot < 5; slot++) {
      const mine = await ask(slot); got.push(...mine);
      s.db.rows('app_tracks').find((t) => t.id === mine[0]).media_url = '/media/x.m4a'; // done before the next one asks
    }
    const ours = got.filter((id) => id >= 9000).sort((a, b) => a - b);
    assert.deepEqual(ours, [...Array.from({ length: 30 }, (_, i) => 9000 + i), 9200]);
  } finally { globalThis.fetch = real; s.done(); }
});
test('with very many artists the last one’s songs are listed too, without a question for each', async () => {
  const s = setup(); const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u.url || u).endsWith('/.well-known/jwks') ? Response.json({ keys: [jwk] }) : real(u, o));
  try {
    const ids = Array.from({ length: 90 }, (_, i) => 600 + i);
    s.db.seed('app_artists', ids.map((id) => ({ id, name: 'A' + id, audio_ok: 1, auto_publish: 1, sort_order: id, published: 1 })));
    s.db.seed('app_tracks', ids.map((id) => ({ id: 9000 + id, artist_id: id, published: 1, youtube_id: 'v' + id, title: 't', media_url: '', audio_tries: 0 })));
    const before = s.db.calls.length; const r = await s.call('GET', '/api/app/audio/pending', { token });
    assert.deepEqual(r.data.tracks.map((t) => t.id).filter((id) => id >= 9600), ids.map((id) => 9000 + id)); assert.ok(s.db.calls.length - before < 15, String(s.db.calls.length - before));
  } finally { globalThis.fetch = real; s.done(); }
});
test('a hanging install gives up instead of holding the queue', () => {
  const y = readFileSync(new URL('../.github/workflows/pull-audio.yml', import.meta.url), 'utf8');
  assert.match(y.slice(y.indexOf('- name: Tools'), y.indexOf('- uses: actions/checkout')), /timeout-minutes: [1-9]\n/);
});
