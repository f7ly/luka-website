// Messages asked for by one account never land in another used on the same phone; a song's numbers are that song's; and a wave
// that couldn't be read for want of a network is asked for again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPhone, openApp, until } from './app-lib.mjs';

const person = (id) => ({ id, name: 'P' + id, username: 'p' + id, avatar: '', verified: false });
const later = () => { let go; const wait = new Promise((ok) => { go = ok; }); return { wait, go }; };

test('the first account’s messages, answered late, stay out of the second’s', async () => {
  const phone = newPhone(); const slow = later(); const chat = later();
  phone.answer = async (path, o) => {
    if (path === '/api/app/s/inbox') { if (o?.token === 'one') { await slow.wait; return { threads: [{ person: person(7), body: 'x' }], requests: 3 }; } return { threads: [{ person: person(8), body: 'y' }], requests: 0 }; }
    if (path === '/api/app/s/messages/7') { await chat.wait; return { person: person(7), messages: [{ id: 1, body: 'x' }] }; }
    return {};
  };
  const social = await (await openApp(phone)).lib('social');
  social.syncUnread('one'); social.warmChat(7); social.syncUnread('two');
  await until(() => social.inboxNow()?.length);
  assert.equal(social.inboxNow()[0].person.id, 8);
  slow.go(); chat.go(); await new Promise((ok) => setTimeout(ok, 40));
  assert.deepEqual(social.inboxNow().map((x) => x.person.id), [8]); assert.equal(social.useAsking(), 0); assert.equal(social.chatNow(7), undefined);
});
test('a wave in a chat: gone is remembered, a lost connection isn’t, and each account asks for itself', async () => {
  const { waveKept, readWave } = await (await openApp(newPhone())).lib('chatWaves'); let asked = 0;
  const lost = async () => { asked++; throw new Error('Network request failed'); }; const gone = async () => { asked++; throw Object.assign(new Error('gone'), { status: 404 }); };
  await readWave(5, 'one', lost); assert.equal(waveKept(5, 'one'), undefined);
  await readWave(5, 'one', async () => { asked++; return { wave: { id: 5 } }; }); assert.equal(waveKept(5, 'one').id, 5);
  await readWave(5, 'one', lost); assert.equal(asked, 2, 'known already'); assert.equal(waveKept(5, 'two'), undefined);
  await readWave(6, 'one', gone); assert.equal(waveKept(6, 'one'), null);
});
