// Change region: one list of cities in the app and on the server, in order, found however they're written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './app-lib.mjs';
import { setup } from './helpers.mjs';
import { SAUDI_CITIES } from '../src/worker/saudi-cities.js';
import { cityPicked, fromCity } from '../src/worker/wave-reposts.js';
const { lib } = await openApp();

test('the app and the server know the same cities, each once', async () => {
  const app = await lib('saudiCities'); assert.deepEqual(app.SAUDI_CITIES, SAUDI_CITIES);
  assert.equal(new Set(SAUDI_CITIES.map((c) => c[1])).size, SAUDI_CITIES.length); assert.ok(app.KNOWN_CITIES.every((n) => cityPicked(n)));
});
test('in order under their letters, and found by any spelling', async () => {
  const { citiesByLetter, findCities } = await lib('cityList');
  const ar = citiesByLetter('ar'); const under = (n) => ar.find((g) => g.cities.some((c) => c[0] === n)).letter;
  assert.equal(under('Riyadh'), 'ر'); assert.equal(under('Abha'), 'ا'); assert.equal(ar.reduce((n, g) => n + g.cities.length, 0), SAUDI_CITIES.length);
  assert.equal(new Set(ar.map((g) => g.letter)).size, ar.length); assert.deepEqual(citiesByLetter('en').map((g) => g.letter), [...new Set(citiesByLetter('en').map((g) => g.letter))].sort());
  assert.equal(findCities('جده')[0][0], 'Jeddah'); assert.equal(findCities('رياض')[0][0], 'Riyadh'); assert.equal(findCities('makk')[0][0], 'Mecca'); assert.deepEqual(findCities('zzz'), []);
});
test('a small city whose name is a common word counts only as a place or a tag', () => {
  assert.ok(!decodeURIComponent(fromCity(cityPicked('Al Wajh'))).includes('caption.ilike.*الوجه*')); assert.ok(decodeURIComponent(fromCity(cityPicked('Al Wajh'))).includes('location.ilike.*الوجه*'));
  assert.ok(decodeURIComponent(fromCity(cityPicked('Jeddah'))).includes('caption.ilike.*جدة*')); assert.equal(cityPicked('Atlantis'), null);
});
test('the city picked is the one answered, whatever the connection says', async () => {
  const s = setup(); try { const me = await s.person(5);
    const r = await s.call('GET', '/api/app/w/feed?tab=city&city=Tabuk', { token: me }); assert.equal(r.status, 200); assert.deepEqual(r.data.city, { en: 'Tabuk', ar: 'تبوك' });
    assert.equal((await s.call('GET', '/api/app/w/feed?tab=city&city=Nowhere', { token: me })).data.city, null);
    assert.equal((await s.call('GET', '/api/app/w/feed?tab=community&city=Tabuk', { token: me })).data.city, null);
  } finally { s.done(); }
});
