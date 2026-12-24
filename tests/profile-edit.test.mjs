import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

test('the background can be a photo, a GIF or nothing, never a video, only from your own files; links are whole ones', async () => {
  const s = setup();
  try {
    const a = await s.person(1); const set = (body) => s.call('PATCH', '/api/app/w/settings', { token: a, body });
    const back = async () => { const { data } = await s.call('GET', '/api/app/w/profile/person/1', { token: a }); return [data.background, data.backgroundVideo]; };
    assert.equal((await set({ background: 'waves/1/abc-cover.jpg' })).status, 200); assert.match((await back())[0], /abc-cover\.jpg$/);
    assert.equal((await set({ background: 'waves/1/abc-cover.jpg', background_video: 'waves/1/abc.mp4' })).status, 400);
    assert.equal((await set({ background: 'waves/1/abc.mp4' })).status, 400);
    assert.equal((await set({ background: 'waves/2/abc.jpg' })).status, 400);
    assert.equal((await set({ background: 'waves/1/new-cover.jpg' })).status, 200); assert.equal((await back())[1], '');
    assert.equal((await set({ background: '' })).status, 200); assert.deepEqual(await back(), ['', '']);
    assert.equal((await set({ links: ['https://bad'] })).status, 400);
    assert.deepEqual((await set({ links: ['https://lukahere.com/hd', 'https://lukahere.com/hd'] })).data.settings.links, ['https://lukahere.com/hd']);
  } finally { s.done(); }
});

test('profile views show only people who still have it on, and nobody blocked', async () => {
  const s = setup();
  try {
    const a = await s.person(1); await s.person(2); await s.person(3); await s.person(4);
    s.db.seed('app_wave_settings', [1, 2, 4].map((id) => ({ account_id: id, viewer_history: true })));
    const at = new Date().toISOString();
    s.db.seed('app_profile_views', [2, 3, 4].map((id) => ({ owner_id: 1, viewer_id: id, viewed_at: at })));
    s.db.seed('app_message_blocks', [{ blocker_id: 4, blocked_id: 1 }]);
    const { data } = await s.call('GET', '/api/app/w/viewers', { token: a });
    assert.deepEqual(data.people.map((p) => p.id), [2]);
  } finally { s.done(); }
});

test('the Inbox badge says what the new things are', async () => {
  const s = setup();
  try {
    const a = await s.person(1); const at = new Date().toISOString();
    s.db.seed('app_alerts', [['LuKa Waves', 'Sara ❤️ liked your wave'], ['New comment on your wave', 'Sara: hi'], ['LuKa Waves', 'Sara 👤 started following you']].map(([title, body], i) => ({ id: i + 1, listener_id: 1, title, body, link: '/wave?id=1', created_at: at })));
    const { data } = await s.call('GET', '/api/app/w/badge', { token: a });
    assert.equal(data.activity, 3); assert.deepEqual(data.kinds, { likes: 1, comments: 1, followers: 1 });
  } finally { s.done(); }
});

test('visits count even while viewer history is off; names only of people who had theirs on when they came', async () => {
  const s = setup();
  try {
    const a = await s.person(1); const b = await s.person(2); const c = await s.person(3);
    const visit = async (t) => { await s.call('GET', '/api/app/w/profile/person/1', { token: t }); await new Promise((ok) => setTimeout(ok, 40)); };
    const views = async () => (await s.call('GET', '/api/app/w/viewers', { token: a })).data;
    const turn = (t, on) => s.call('PATCH', '/api/app/w/settings', { token: t, body: { viewer_history: on } });
    await turn(b, true); await visit(b); await visit(c); await visit(c);
    let v = await views(); assert.equal(v.off, true); assert.equal(v.count, 2); assert.deepEqual(v.people, []);
    await turn(a, true); v = await views(); assert.equal(v.count, 2); assert.deepEqual(v.people.map((p) => p.id), [2], 'who came before it was on shows');
    await turn(c, true); assert.deepEqual((await views()).people.map((p) => p.id), [2], 'a quiet visit is not named later');
    await visit(c); assert.deepEqual((await views()).people.map((p) => p.id).sort(), [2, 3]);
  } finally { s.done(); }
});

test('an account can wear a cover that is part of the site; nobody can pick one through the app', async () => {
  const s = setup();
  try {
    const a = await s.person(1);
    s.db.seed('app_wave_settings', [{ account_id: 1, background_path: '/assets/brand/cover.png' }]);
    const { data } = await s.call('GET', '/api/app/w/profile/person/1', { token: a });
    assert.match(data.background, /^https:\/\/[^/]+\/assets\/brand\/cover\.png$/);
    assert.equal((await s.call('PATCH', '/api/app/w/settings', { token: a, body: { background: '/assets/brand/cover.png' } })).status, 400);
  } finally { s.done(); }
});

test('an account whose picture and cover are files of the site can change everything on its profile', async () => {
  const s = setup();
  try {
    const me = await s.person(19, { name: 'LuKaWaves', username: 'LuKaWaves', verified: 1, avatar_url: 'https://app.lukahere.com/assets/brand/logo-moving.gif', bio: 'one' });
    s.db.seed('app_wave_settings', [{ account_id: 19, background_path: '/assets/brand/cover.png', links: ['https://lukahere.com'] }]);
    const go = async (method, path, body) => { const r = await s.call(method, path, { token: me, body }); assert.equal(r.status, 200, path + ' ' + JSON.stringify(r.data)); return r.data; };
    const look = () => go('GET', '/api/app/w/profile/person/19');
    assert.match((await look()).author.avatar, /assets\/brand\/logo-moving\.gif$/);
    await go('PATCH', '/api/app/me', { name: 'LuKa Waves' }); await go('PATCH', '/api/app/me', { username: 'Lukawaves' });
    await go('PATCH', '/api/app/s/profile', { bio: 'two' }); await go('PATCH', '/api/app/w/settings', { links: ['https://lukahere.com/hd'] });
    const slot = await go('POST', '/api/app/w/upload', { ext: 'jpg', what: 'background' });
    await go('PATCH', '/api/app/w/settings', { background: slot.poster.path });
    const pic = await s.call('POST', '/api/app/me/avatar', { token: me, raw: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), headers: { 'content-type': 'image/jpeg' } });
    assert.equal(pic.status, 200, JSON.stringify(pic.data));
    const { author, links, background } = await look();
    assert.deepEqual([author.name, author.username, author.bio, links], ['LuKa Waves', 'Lukawaves', 'two', ['https://lukahere.com/hd']]);
    assert.ok(background.includes(slot.poster.path)); assert.match(author.avatar, /listeners\/19-/);
    await go('PATCH', '/api/app/me', { avatar: '' }); assert.equal((await look()).author.avatar, '');
  } finally { s.done(); }
});

test('Photos opens only once the menu it was picked from is gone', async () => {
  const { afterGone } = await import('../app/src/lib/afterGone.ts');
  const seen = []; const iphone = afterGone(30);
  iphone.then(() => seen.push('photos')); iphone.closing(false); assert.deepEqual(seen, [], 'the menu is still closing');
  seen.push('gone'); iphone.gone(); await new Promise((ok) => setTimeout(ok, 50)); assert.deepEqual(seen, ['gone', 'photos'], 'once');
  // Never told that it's gone: not lost.
  iphone.then(() => seen.push('again')); iphone.closing(false); await new Promise((ok) => setTimeout(ok, 50)); assert.equal(seen.at(-1), 'again');
  const web = afterGone(); web.then(() => seen.push('web')); web.closing(true); assert.equal(seen.at(-1), 'web');
});
