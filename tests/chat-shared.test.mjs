// A chat's own page (what was shared in it, its words searched) and stickers in chats.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const at = (n) => new Date(Date.now() - n * 6e4).toISOString();

run('photos, songs, waves and links of this chat only, without what was taken back or hidden', async (s) => {
  const me = await s.person(1); await s.person(2); const third = await s.person(3);
  const m = (id, from, to, x) => ({ id, from_id: from, to_id: to, body: '', track_id: null, media: null, gone_at: null, created_at: at(100 - id), ...x });
  s.db.seed('app_messages', [m(1, 1, 2, { media: { kind: 'photo', path: 'dm/1/a.jpg' } }), m(2, 2, 1, { media: { kind: 'photo', path: 'dm/2/b.jpg' } }), m(3, 2, 1, { track_id: 9 }), m(4, 1, 2, { body: 'https://app.lukahere.com/wave?id=5' }), m(5, 2, 1, { body: 'شوف https://x.com/a' }),
    m(6, 2, 1, { body: 'سافرنا جدة' }), m(7, 1, 3, { body: 'جدة لحالي' }), m(8, 2, 1, { media: { kind: 'photo', path: 'dm/2/c.jpg' }, gone_at: at(1) })]);
  s.db.seed('app_message_hidden', [{ message_id: 1, account_id: 1 }]);
  const get = async (q, token = me) => (await s.call('GET', '/api/app/s/shared/chat/2?' + q, { token })).data.items.map((x) => x.id);
  assert.deepEqual(await get('kind=photos'), [2]); assert.deepEqual(await get('kind=songs'), [3]); assert.deepEqual(await get('kind=waves'), [4]); assert.deepEqual(await get('kind=links'), [5]);
  assert.deepEqual(await get('q=' + encodeURIComponent('جدة')), [6]); assert.deepEqual(await get('q=' + encodeURIComponent('جدة'), third), []);
});

run('a group’s is only for the people in it', async (s) => {
  const me = await s.person(1); const out = await s.person(4);
  s.db.seed('app_groups', [{ id: 3, name: 'g', owner_id: 1 }]); s.db.seed('app_group_members', [{ group_id: 3, account_id: 1, muted: false, read_at: at(0) }]);
  s.db.seed('app_group_messages', [{ id: 1, group_id: 3, from_id: 1, body: 'هلا والله', note: null, gone_at: null, created_at: at(3) }]);
  assert.equal((await s.call('GET', '/api/app/s/shared/group/3?q=' + encodeURIComponent('هلا'), { token: me })).data.items.length, 1);
  assert.equal((await s.call('GET', '/api/app/s/shared/group/3?q=' + encodeURIComponent('هلا'), { token: out })).status, 404);
});

run('stickers: only one you saved can be sent; the other side can keep it', async (s) => {
  const me = await s.person(1); const you = await s.person(2); const path = 'waves/1/cabc.png';
  const send = (token, to) => s.call('POST', '/api/app/s/messages/' + to, { token, body: { body: '', media: { kind: 'sticker', path } } });
  assert.equal((await send(me, 2)).status, 400);
  s.db.seed('app_comment_stickers', [{ id: 1, account_id: 1, path, width: 200, height: 100 }]);
  assert.equal((await send(me, 2)).status, 200);
  const got = (await s.call('GET', '/api/app/s/messages/1', { token: you })).data.messages[0].media; assert.equal(got.kind, 'sticker'); assert.equal(got.path, path);
  assert.equal((await s.call('POST', '/api/app/w/stickers', { token: you, body: { path, width: 200, height: 100 } })).status, 200); assert.equal((await send(you, 1)).status, 200);
});
