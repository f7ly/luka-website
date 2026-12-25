// Messages: replies, media, reactions, taking one back, pinned and muted chats.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const FILE = (who, ext) => `dm/${who}/0f8fad5b-d9cb-469f-a165-70867728950e.${ext}`;

run('replies, photos and voice notes; only your own files and this chat’s messages', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3);
  const say = (token, to, body) => s.call('POST', '/api/app/s/messages/' + to, { token, body });
  const first = (await say(a, 2, { body: 'hello' })).data.id;
  const other = (await say(c, 2, { body: 'secret' })).data.id;
  await say(b, 1, { body: 'hi', reply_to: first }); await say(b, 1, { body: 'peek', reply_to: other });
  await say(a, 2, { media: { kind: 'photo', path: FILE(1, 'jpg'), w: 800, h: 600 } });
  assert.equal((await say(a, 2, { media: { kind: 'photo', path: FILE(2, 'jpg') } })).status, 400);
  assert.equal((await say(a, 2, { media: { kind: 'photo', path: 'waves/1/x.jpg' } })).status, 400);
  await say(a, 2, { media: { kind: 'voice', path: FILE(1, 'm4a'), seconds: 4.2 } });
  const chat = (await s.call('GET', '/api/app/s/messages/1', { token: b })).data.messages;
  assert.equal(chat[1].replyTo.body, 'hello'); assert.equal(chat[2].replyTo, null, 'another chat’s message is not shown');
  assert.match(chat[3].media.url, /\/media\/dm\/1\//); assert.equal(chat[4].media.seconds, 4.2);
  assert.equal((await s.call('GET', '/api/app/s/inbox', { token: b })).data.threads.find((t) => t.person.id === 1).media, 'voice');
});

run('reactions: people in the chat only, one each, changed or taken back', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3);
  s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
  const id = (await s.call('POST', '/api/app/s/messages/2', { token: a, body: { body: 'x' } })).data.id;
  const react = (token, emoji) => s.call('POST', `/api/app/s/message/${id}/react`, { token, body: { emoji } });
  assert.equal((await react(c, '❤️')).status, 404); assert.equal((await react(b, 'lol')).status, 400);
  await react(b, '❤️'); await react(b, '😂'); await react(a, '👍🏽');
  const see = async () => (await s.call('GET', '/api/app/s/messages/1', { token: b })).data.messages[0].reactions;
  assert.deepEqual((await see()).sort((x, y) => Number(y.mine) - Number(x.mine)), [{ emoji: '😂', mine: true }, { emoji: '👍🏽', mine: false }]);
  await s.call('DELETE', `/api/app/s/message/${id}/react`, { token: b }); assert.equal((await see()).length, 1);
  assert.equal(s.db.rows('app_alerts').filter((x) => x.listener_id === 1 && /Reacted/.test(x.body)).length, 1);
});

run('a message taken back is gone for both; only its writer can', async (s) => {
  const a = await s.person(1); const b = await s.person(2);
  const id = (await s.call('POST', '/api/app/s/messages/2', { token: a, body: { body: 'oops' } })).data.id;
  await s.call('POST', '/api/app/s/messages/1', { token: b, body: { body: 'what?', reply_to: id } });
  assert.equal((await s.call('DELETE', '/api/app/s/message/' + id, { token: b })).status, 403);
  assert.equal((await s.call('DELETE', '/api/app/s/message/' + id, { token: a })).status, 200);
  const chat = (await s.call('GET', '/api/app/s/messages/1', { token: b })).data.messages;
  assert.equal(chat.length, 1); assert.deepEqual([chat[0].replyTo.gone, chat[0].replyTo.body], [true, '']);
  assert.equal(s.db.rows('app_messages').find((m) => m.id === id).body, '', 'the words are not kept');
});

run('pinned chats come first and a muted one stays quiet', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3);
  s.db.seed('app_people_follows', [{ follower_id: 1, followee_id: 2 }, { follower_id: 1, followee_id: 3 }]);
  await s.call('POST', '/api/app/s/messages/1', { token: b, body: { body: 'one' } }); await s.call('POST', '/api/app/s/messages/1', { token: c, body: { body: 'two' } });
  await s.call('POST', '/api/app/s/messages/2/pin', { token: a }); await s.call('POST', '/api/app/s/messages/2/mute', { token: a });
  const t = (await s.call('GET', '/api/app/s/inbox', { token: a })).data.threads;
  assert.deepEqual(t.map((x) => [x.person.id, x.pinned, x.muted]), [[2, true, true], [3, false, false]]);
  const before = s.db.rows('app_alerts').length;
  await s.call('POST', '/api/app/s/messages/1', { token: b, body: { body: 'quiet' } }); assert.equal(s.db.rows('app_alerts').length, before);
  await s.call('DELETE', '/api/app/s/messages/2/mute', { token: a }); await s.call('POST', '/api/app/s/messages/1', { token: b, body: { body: 'loud' } }); assert.equal(s.db.rows('app_alerts').length, before + 1);
});

run('the banner’s glance: who wrote and a picture of what they sent, only to the one it was sent to', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3);
  await s.call('POST', '/api/app/s/messages/2', { token: a, body: { media: { kind: 'photo', path: FILE(1, 'jpg'), w: 800, h: 600 } } });
  const see = async (token, q) => (await s.call('GET', '/api/app/s/glance?' + q, { token })).data;
  const got = await see(b, 'chat=1');
  assert.equal(got.person.id, 1); assert.match(got.thumb, /\/media\/dm\/1\//);
  assert.equal((await see(c, 'chat=1')).thumb, '');
  await s.call('POST', '/api/app/s/messages/2', { token: a, body: { body: 'hello' } });
  assert.equal((await see(b, 'chat=1')).thumb, '', 'only the newest message');
  const g = (await s.call('POST', '/api/app/s/groups', { token: a, body: { people: [2], name: 'x' } })).data.id;
  assert.equal((await see(c, 'group=' + g)).person, null);
});

run('a message changed, deleted for one side; forwarded media is only from a chat you’re in', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3);
  const say = async (token, to, body) => (await s.call('POST', '/api/app/s/messages/' + to, { token, body })).data.id;
  const one = await say(a, 2, { body: 'helo' }); const two = await say(b, 1, { body: 'hi' });
  const chat = async (token, other) => (await s.call('GET', '/api/app/s/messages/' + other, { token })).data;
  assert.equal((await s.call('PATCH', '/api/app/s/message/' + one, { token: b, body: { body: 'x' } })).status, 403);
  assert.equal((await s.call('PATCH', '/api/app/s/message/' + one, { token: c, body: { body: 'x' } })).status, 404);
  assert.equal((await s.call('PATCH', '/api/app/s/message/' + one, { token: a, body: { body: 'hello' } })).status, 200);
  let m = (await chat(b, 1)).messages[0]; assert.deepEqual([m.body, m.edited], ['hello', true]);
  assert.equal(s.db.rows('app_messages')[0].first_body, 'helo');
  s.db.rows('app_messages')[0].created_at = new Date(Date.now() - 2 * 36e5).toISOString();
  assert.equal((await s.call('PATCH', '/api/app/s/message/' + one, { token: a, body: { body: 'late' } })).status, 403);
  await s.call('POST', `/api/app/s/message/${two}/hide`, { token: a });
  assert.equal((await chat(a, 2)).messages.length, 1); assert.equal((await chat(b, 1)).messages.length, 2, 'the other side keeps it');
  assert.equal((await s.call('GET', '/api/app/s/inbox', { token: a })).data.threads[0].body, 'hello', 'the line before it');
  const pic = await say(a, 2, { media: { kind: 'photo', path: FILE(1, 'jpg'), w: 8, h: 6 } });
  assert.equal((await s.call('POST', '/api/app/s/messages/1', { token: c, body: { forward: pic } })).status, 404, 'not from a chat of others');
});

run('active: between people who write to each other, and only when both show it; marked unread until opened', async (s) => {
  const a = await s.person(1); const b = await s.person(2);
  await s.call('POST', '/api/app/s/messages/2', { token: a, body: { body: 'hi' } });
  s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
  await s.call('POST', '/api/app/s/here', { token: a }); await s.call('POST', '/api/app/s/here', { token: b });
  const row = async (token) => (await s.call('GET', '/api/app/s/inbox', { token })).data.threads[0];
  assert.equal((await row(b)).active.now, true); assert.equal((await row(a)).active, undefined, 'they haven’t written back');
  await s.call('GET', '/api/app/s/messages/1', { token: b }); assert.equal((await row(a)).seen, true);
  await s.call('POST', '/api/app/s/messages/1/unread', { token: b }); assert.equal((await row(b)).flagged, true);
  await s.call('GET', '/api/app/s/messages/1', { token: b }); assert.equal((await row(b)).flagged, false);
  await s.call('PATCH', '/api/app/w/settings', { token: a, body: { show_active: false } });
  assert.equal((await row(b)).active, undefined);
});
