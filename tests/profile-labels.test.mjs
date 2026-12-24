// The labels under a profile's name, the black mark, who may give Special Access, and what it changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { FAKE_URL } from './fake-supabase.mjs';
import { createSupabase } from '../src/worker/supabase-db.js';
import { handleAppAdmin, namePage, personSharePage } from '../src/worker/app-api.js';
import { contentIdApi } from '../src/worker/content-id.js';
import { ownersOf } from '../src/worker/labels.js';
import { restingUntil } from '../src/worker/judge.js';

const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
// The model finds `rule` in everything it's shown, words and pictures.
const finds = (s, rule, sure = 0.95) => {
  s.env.AI = { run: async (_, { questions }) => ({ answers: Object.fromEntries(Object.keys(questions).map((k) => [k, { noul: k.slice(2) === rule ? sure : 0 }])) }) };
  const inner = globalThis.fetch;
  globalThis.fetch = (input, init) => (String(input?.url || input).startsWith(FAKE_URL + '/storage/v1/object/public/') ? Promise.resolve(new Response(new Uint8Array(20), { headers: { 'content-type': 'image/jpeg' } })) : inner(input, init));
};
const give = (s, ...ids) => s.db.seed('app_special_access', ids.map((account_id) => ({ account_id, marks: {} })));
const page = async (s, id) => (await s.call('GET', '/api/app/w/profile/person/' + id)).data.author;
const url = new URL('https://app.lukahere.com/');

run('labels: Special Access instead of Artist, Artist, or none; a private account shows them too', async (s) => {
  for (const id of [1, 2, 3, 4]) await s.person(id, id === 1 ? { owner_account: true, verified: 1 } : id === 3 ? { verified: 3 } : {});
  s.db.seed('app_artists', [{ id: 20, account_id: 2, name: 'Singer', username: 'singer', listener_page: 0, published: 1, verified: 1, owner: 0 }, { id: 21, account_id: 1, name: 'mine', listener_page: 1, published: 1, verified: 0, owner: 0 }]);
  s.db.seed('app_wave_settings', [{ account_id: 3, private: true }]);
  give(s, 1, 3);
  assert.deepEqual((await page(s, 1)).labels, ['special']);
  assert.equal((await page(s, 1)).verified, true, 'its mark stays');
  assert.deepEqual((await page(s, 2)).labels, ['artist']);
  const shut = await page(s, 3);
  assert.deepEqual([shut.labels, shut.verified], [['special'], 'black']);
  assert.deepEqual((await page(s, 4)).labels, []);
  assert.deepEqual((await s.call('GET', '/api/app/people/1')).data.person.labels, ['special']);
  const ask = (n) => namePage(s.env, url, n, new Request(url)).then((r) => r.text());
  assert.match(await ask('p1'), /<bdi>@p1<\/bdi><i><\/i><b>Special Access<\/b>/);
  assert.match(await ask('p3'), /class="tick w"[\s\S]*<b>Special Access<\/b>/);
  assert.doesNotMatch(await ask('p4'), /<b>(Artist|Special Access)</);
  assert.match(await (await personSharePage(s.env, url, 3)).text(), /Special Access/);
});
run('a pink mark stays pink with the label', async (s) => {
  await s.person(17, { verified: 2 }); give(s, 17);
  const g = await page(s, 17);
  assert.deepEqual([g.labels, g.verified], [['special'], 'pink']);
});

run('only the owner gives it, in LuKa Studio; nobody gives it to themselves', async (s) => {
  const me = await s.person(5); const asked = [];
  s.db.rpcs.set('app_set_special_access', (a) => { asked.push(a); return a.p_on; });
  const studio = (role, method) => { const u = new URL('https://lukahere.com/api/admin/app/listeners/5/special'); return handleAppAdmin(new Request(u, { method }), s.env, u, role); };
  for (const role of ['admin', 'editor', 'support', undefined]) assert.equal((await studio(role, 'PUT')).status, 403);
  assert.equal(asked.length, 0);
  assert.equal((await studio('owner', 'PUT')).status, 200);
  assert.equal((await studio('owner', 'DELETE')).status, 200);
  assert.deepEqual(asked.map((a) => a.p_on), [true, false]);
  asked.length = 0;
  for (const [m, p] of [['PUT', '/api/app/listeners/5/special'], ['PATCH', '/api/app/me'], ['PUT', '/api/app/me'], ['PATCH', '/api/app/w/settings'], ['PUT', '/api/app/w/settings'], ['POST', '/api/app/w/settings']])
    await s.call(m, p, { token: me, body: { name: 'Person 5', special: true, special_access: true, labels: ['special'], owner_account: true, verified: 3 } });
  const row = s.db.rows('app_listeners').find((x) => x.id === 5);
  assert.deepEqual([asked.length, s.db.rows('app_special_access').length, row.verified, Boolean(row.owner_account)], [0, 0, 0, false]);
});
run('saving someone in LuKa Studio keeps the colour of their mark', async (s) => {
  await s.person(5, { verified: 3 }); await s.person(6, { verified: 2 }); await s.person(7);
  for (const id of [5, 6, 7]) { const u = new URL('https://lukahere.com/api/admin/app/listeners/' + id); await handleAppAdmin(new Request(u, { method: 'PATCH', body: JSON.stringify({ name: 'x', verified: 1 }) }), s.env, u, 'owner'); }
  assert.deepEqual([5, 6, 7].map((id) => s.db.rows('app_listeners').find((x) => x.id === id).verified), [3, 2, 1]);
});

// Everything that's looked at, posted once by an ordinary account and once with Special Access.
const everything = async (s, token, id) => {
  const post = (path, body) => s.call('POST', path, { token, body });
  const w = (await post('/api/app/w/waves', { video: `waves/${id}/a.jpg`, photos: [], caption: 'words', duration: 5 })).data.wave.id;
  await post('/api/app/w/stories', { media: `waves/${id}/s.jpg`, caption: 'words' });
  s.wave(id * 100, 99); s.db.seed('app_wave_reposts', [{ wave_id: id * 100, account_id: 99 }]);
  await post(`/api/app/w/waves/${id * 100}/comments`, { body: 'words' });
  await post(`/api/app/w/waves/${id * 100}/reposts/99/replies`, { body: 'words' });
  s.wave(id * 100 + 1, id, { check_rules: 'ok', poster_path: `waves/${id}/old.jpg` });
  const edit = await s.call('PATCH', `/api/app/w/waves/${id * 100 + 1}`, { token, body: { caption: 'new words' } });
  await s.call('PATCH', `/api/app/w/waves/${id * 100 + 1}`, { token, body: { poster: `waves/${id}/new.jpg` } });
  s.wave(id * 100 + 2, id, { kind: 'photo', video_path: `waves/${id}/b.jpg`, status: 'removed', removed_at: new Date().toISOString(), check_rules: null });
  await post(`/api/app/w/waves/${id * 100 + 2}/restore`);
  s.wave(id * 100 + 3, id, { status: 'checking' });
  await contentIdApi('/api/app/contentid/results', 'POST', null, null, { db: createSupabase(s.env), env: s.env, reply: (x) => x, body: async () => ({ items: [{ kind: 'wave', id: id * 100 + 3, file: 'ok', sound: 'own', frames: ['AAAA'] }] }) });
  const { profileLook } = await import('../src/worker/judge.js');
  const no = await profileLook(s.env, createSupabase(s.env), id, { words: 'a name', image: new Uint8Array(9).buffer });
  await s.settle();
  const st = (x) => s.db.rows('app_waves').find((r) => Number(r.id) === Number(x)).status;
  return { wave: st(w), story: s.db.rows('app_stories').find((r) => Number(r.account_id) === id).status,
    comment: s.db.rows('app_wave_comments').filter((r) => Number(r.account_id) === id).length, reply: s.db.rows('app_repost_replies').filter((r) => Number(r.account_id) === id).length,
    edit: edit.status, cover: st(id * 100 + 1), restored: st(id * 100 + 2), video: st(id * 100 + 3), profile: Boolean(no) };
};
const DOWN = { wave: 'blocked', story: 'removed', comment: 0, reply: 0, edit: 400, cover: 'review', restored: 'blocked', video: 'blocked', profile: true };
const UP = { wave: 'live', story: 'live', comment: 1, reply: 1, edit: 200, cover: 'live', restored: 'live', profile: false };
run('against the rules: taken down for an ordinary account, not with Special Access', async (s) => {
  const a = await s.person(10); const b = await s.person(11); await s.person(99); give(s, 11); finds(s, 'nudity');
  assert.deepEqual(await everything(s, a, 10), DOWN);
  const { video, ...rest } = await everything(s, b, 11);
  assert.deepEqual(rest, UP);
  assert.ok(['live', 'checking'].includes(video));
});
run('doubtful: held for an ordinary account, out with Special Access', async (s) => {
  const a = await s.person(10); const b = await s.person(11); await s.person(99); give(s, 11); finds(s, 'nudity', 0.7);
  const one = await everything(s, a, 10); const two = await everything(s, b, 11);
  assert.deepEqual([one.wave, one.story], ['review', 'review']); assert.deepEqual([two.wave, two.story], ['live', 'live']);
});
run('the one rule with no exception: down for everyone', async (s) => {
  const a = await s.person(10); const b = await s.person(11); await s.person(99); give(s, 11); finds(s, 'minors');
  for (const [token, id] of [[a, 10], [b, 11]]) assert.deepEqual(await everything(s, token, id), { ...DOWN, cover: 'blocked' }, 'account ' + id);
});
run('taken back: what is posted after it is checked again, what was out stays out', async (s) => {
  const b = await s.person(11); give(s, 11); finds(s, 'gore');
  const post = async (n) => (await s.call('POST', '/api/app/w/waves', { token: b, body: { video: `waves/11/p${n}.jpg`, photos: [], caption: 'x', duration: 5 } })).data.wave.id;
  const st = (x) => s.db.rows('app_waves').find((r) => Number(r.id) === Number(x)).status;
  const first = await post(1); s.db.rows('app_special_access').length = 0; const second = await post(2);
  assert.deepEqual([st(first), st(second)], ['live', 'blocked']);
});
run('three takedowns rest an ordinary account, and reports hide its comment; Special Access waits for a person', async (s) => {
  const viewer = await s.person(1); await s.person(10); await s.person(11); give(s, 11); s.wave(5, 1);
  for (const id of [10, 11]) {
    s.db.seed('app_safety_log', [1, 2, 3].map(() => ({ kind: 'wave', account_id: id, result: 'down', rules: 'person' })));
    s.db.seed('app_wave_comments', [{ id, wave_id: 5, account_id: id, body: 'c' + id, parent_id: null, likes: 0, dislikes: 0 }]);
    s.db.seed('app_comment_reports', [21, 22, 23].map((reporter_id) => ({ comment_id: id, reporter_id })));
  }
  const db = createSupabase(s.env);
  assert.ok(await restingUntil(db, 10)); assert.equal(await restingUntil(db, 11), 0);
  assert.deepEqual((await s.call('GET', '/api/app/w/waves/5/comments', { token: viewer })).data.comments.map((c) => c.id), [11]);
  assert.equal(s.db.rows('app_comment_reports').filter((r) => r.comment_id === 11).length, 3, 'still there for LuKa Studio');
});

run('an artist with Special Access shows Special Access alone, and Artist again once it is taken back', async (s) => {
  await s.person(6, { owner_account: true }); await s.person(4);
  s.db.seed('app_artists', [{ id: 2, account_id: 6, name: 'LuKa', username: 'Luka', listener_page: 0, published: 1, verified: 1, owner: 1 }, { id: 37, account_id: 4, name: 'Nawal', username: 'nawal', listener_page: 0, published: 1, verified: 1, owner: 1 }]);
  give(s, 6);
  const artist = async (id) => (await s.call('GET', '/api/app/w/profile/artist/' + id)).data.author;
  const mine = await artist(2);
  assert.deepEqual([mine.labels, mine.owner], [['special'], true]);
  assert.match(await (await namePage(s.env, url, 'Luka', new Request(url))).text(), /@Luka<\/bdi><i><\/i><b>Special Access<\/b><\/div>/);
  assert.deepEqual((await artist(37)).labels, ['artist']);
  await createSupabase(s.env).remove('app_special_access', 'account_id=eq.6', { returning: false });
  assert.deepEqual((await artist(2)).labels, ['artist']);
});
run('the owner is known by the account, not by the mark another page wears too', async (s) => {
  await s.person(1, { owner_account: true }); await s.person(6, { owner_account: true }); await s.person(4);
  s.db.seed('app_artists', [{ id: 37, account_id: 4, name: 'Nawal', username: 'nawal', listener_page: 0, published: 1, verified: 1, owner: 1 }]);
  assert.deepEqual(await ownersOf(createSupabase(s.env)), [1, 6]);
});

run('Official: the app’s own account alone, whatever else it has; in the app and on the web, and never something to give', async (s) => {
  for (const id of [18, 19, 20]) await s.person(id, { verified: id === 19 ? 4 : 1 }); const boss = await s.person(6, { owner_account: true }); give(s, 6, 19);
  s.db.seed('app_artist_labels', [{ account_id: 19, shown: true }]);
  for (const id of [18, 20]) assert.deepEqual((await page(s, id)).labels, []);
  const it = (await s.call('GET', '/api/app/w/profile/person/19', { token: boss })).data;
  assert.deepEqual([it.author.labels, it.author.verified], [['official'], 'official']);
  assert.deepEqual((await s.call('GET', '/api/app/people/19')).data.person.labels, ['official']);
  assert.match(await (await namePage(s.env, url, 'p19', new Request(url))).text(), /<bdi>@p19<\/bdi><i><\/i><b>Official<\/b>/);
  assert.match(await (await personSharePage(s.env, url, 19)).text(), /<b>Official<\/b>/);
  for (const html of [await (await namePage(s.env, url, 'p19', new Request(url))).text(), await (await personSharePage(s.env, url, 19)).text()]) assert.match(html, /brand\/official-dark\.svg/);
  assert.doesNotMatch(await (await namePage(s.env, url, 'p18', new Request(url))).text(), /official/i);
  assert.ok(!it.powers?.label && !it.powers?.verify);
  for (const verified of [0, 1]) { const u = new URL('https://lukahere.com/api/admin/app/listeners/19'); await handleAppAdmin(new Request(u, { method: 'PATCH', body: JSON.stringify({ name: 'x', verified }) }), s.env, u, 'owner'); }
  assert.equal(s.db.rows('app_listeners').find((x) => x.id === 19).verified, 4, 'kept whatever LuKa Studio sends');
  assert.equal((await s.call('POST', '/api/app/w/power', { token: boss, body: { account: 19, act: 'label' } })).status, 403);
  assert.equal((await s.call('POST', '/api/app/w/power', { token: boss, body: { account: 18, act: 'official' } })).status, 403);
});
