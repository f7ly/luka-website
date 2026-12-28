// The app opens on Waves, and a back button with nothing behind it goes to the part of the app its page belongs to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const S = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(read('app/src/lib/start.ts'))));

test('no address is Waves; any other is left alone', () => {
  for (const x of ['', '/', 'luka://', 'luka:///', 'https://app.lukahere.com', 'https://app.lukahere.com/', 'https://app.lukahere.com/?a=1']) assert.ok(S.isBare(x), x);
  for (const x of ['luka://track/5', 'luka:///wave?id=3', 'https://app.lukahere.com/@luka', 'https://app.lukahere.com/f/9', '/settings', 'luka://welcome?x=1']) assert.ok(!S.isBare(x), x);
});

test('new code brings the app back to the tab it was on, with the page over it', () => {
  assert.equal(S.baseOf(null), '/waves');
  assert.equal(S.baseOf({ path: '/', base: '/' }), '/'); assert.equal(S.baseOf({ path: '/search', base: '/search' }), '/search');
  assert.equal(S.baseOf({ path: '/artist', base: '/waves' }), '/waves'); assert.equal(S.baseOf({ path: '/artist', base: '/' }), '/');
  // Left by the code before this one, which didn't say which tab.
  assert.equal(S.baseOf({ path: '/waves' }), '/waves'); assert.equal(S.baseOf({ path: '/' }), '/'); assert.equal(S.baseOf({ path: '/artist' }), '/');
});

test("the music's pages go back to the music, the others to Waves", () => {
  for (const x of ['/artist', '/player', '/playlist/4', '/list/2', '/blend', '/blends', '/top', '/radio', '/studio', '/studio-track', '/uploads', '/jam', '/join/ab', '/gift', '/library']) assert.equal(S.behind(x), '/', x);
  for (const x of ['/wave', '/wave-profile', '/wave-settings', '/settings', '/story', '/messages', '/chat', '/legal', '/support', '/people-list', '/@luka', '/g/abc', '/account-about', '/find-people']) assert.equal(S.behind(x), '/waves', x);
});

test('no page goes back on its own terms, or into the app by the music', () => {
  const walk = (d) => readdirSync(new URL('../' + d, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));
  for (const f of [...walk('app/src/app'), ...walk('app/src/components')]) { const s = read(f); assert.ok(!/router\.back\(\) : router\.replace\('\/(waves)?'/.test(s), f); if (!/_layout|jam\/\[code\]/.test(f)) assert.ok(!/router\.replace\('\/'\)/.test(s), f); }
});

test('another account picked in Waves stays on that account’s profile, never thrown to For You', async () => {
  const goBack = read('app/src/lib/goBack.ts').replace(/^import .*$/gm, ''); const did = [];
  globalThis.__nav = { router: { canDismiss: () => true, dismissAll: () => did.push('dismiss'), replace: (x) => did.push(x), canGoBack: () => false }, freshWaves: () => did.push('feed'), goWaves: (x) => did.push(x), HOME: '/waves', behind: () => '/waves', routeNow: () => '' };
  const G = await import('data:text/javascript,' + encodeURIComponent('const { router, freshWaves, goWaves, HOME, behind, routeNow } = globalThis.__nav;' + stripTypeScriptTypes(goBack)));
  G.goMine(); assert.deepEqual(did, ['feed', 'profile', 'dismiss', '/waves']);
  const slide = read('app/src/components/AccountSlide.tsx'); assert.match(slide, /goMine\(\)/); assert.doesNotMatch(slide, /goHome/);
  assert.match(read('app/src/app/who.tsx'), /else if \(mine\) goMine\(\); else goHome\(\);/);
});
