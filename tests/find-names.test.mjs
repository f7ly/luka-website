// Search in Waves: the one whose name was typed comes first, however it's written.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { openApp } from './app-lib.mjs';
import { byName, nameFits, saysIt, tagFits } from '../src/worker/find-names.js';

const PAGES = [['لـوكا | LuKa', 'Luka'], ['Rashed AlMajid | راشد الماجد', 'RashedAlmajid'], ['راشد الفارس | Rashed AlFares', 'RashedAlFares'], ['Mohammed Al Zailai', 'MohammedAlZailai'], ['Naif Al Badr', 'NaifAlBadr'], ['Ismail Mubarak | اسماعيل مبارك', 'ismailmubarak'], ['بصماوي fM', 'basmawi.fm']];
const list = [...PAGES, ['Da', 'Da'], ['den', 'den'], ['G', 'G'], ['LuKa', 'ksmk']].map(([name, username], id) => ({ id, name, username }));
const find = (q) => byName(q, list).map((p) => p.username);

test('names: the one typed, and first', () => {
  assert.deepEqual(find('da'), ['Da']); assert.deepEqual(find('@DA'), ['Da']); assert.deepEqual(find('g'), ['G']);
  assert.equal(find('luka')[0], 'Luka'); assert.equal(find('لوكا')[0], 'Luka'); assert.equal(find('إسماعيل')[0], 'ismailmubarak');
  assert.deepEqual(find('راشد'), ['RashedAlFares', 'RashedAlmajid'].sort((a, b) => find('راشد').indexOf(a) - find('راشد').indexOf(b)));
  for (const q of ['راشد ماجد', 'الماجد راشد', 'rashed al majid', 'rashedalmajid', 'راشد المجد']) assert.equal(find(q)[0], 'RashedAlmajid', q);
  assert.equal(find('نايف البدر')[0], 'NaifAlBadr'); assert.equal(find('محمد الزيلعي')[0], 'MohammedAlZailai'); assert.equal(find('basmawi.fm')[0], 'basmawi.fm');
  assert.deepEqual(find('zzzz'), []); assert.deepEqual(find('_%'), []); assert.equal(nameFits('', 'x', 'x'), 0);
  assert.ok(tagFits('جدة', 'جده') > tagFits('جدة', 'جده_الان') && tagFits('جدة', 'جده_الان') > 0); assert.equal(tagFits('da', 'monday'), 0);
  assert.equal(saysIt('da', 'Monday'), false); assert.equal(saysIt('da', 'day one'), true);
});
test('the phone puts them the same way', async () => {
  const { byName: here } = await (await openApp()).lib('searchIndex'); const first = (q) => here(q, list)[0]?.username;
  assert.deepEqual(here('da', list).map((p) => p.username), ['Da']);
  for (const [q, who] of [['لوكا', 'Luka'], ['راشد ماجد', 'RashedAlmajid'], ['إسماعيل', 'ismailmubarak']]) assert.equal(first(q), who, q);
});
test('sounds: the song\'s own name first, short words only where one begins', async () => {
  const { findSounds } = await (await openApp()).lib('searchIndex'); const songs = [['ليلة شوق', 'راشد'], ['شوق', 'اسماعيل'], ['Bein Edayya', 'Majid Almohandis']].map(([title, who], id) => ({ id, title, who })); const ids = (q) => findSounds(q, songs, (x) => x.who).map((x) => x.id);
  assert.deepEqual(ids('شوق'), [1, 0]); assert.deepEqual(ids('da'), []); assert.deepEqual(ids('إسماعيل'), [1]); assert.deepEqual(ids(''), []);
});
test('search: a short name isn\'t lost behind artists, # and @ ask for one kind', async () => {
  const s = await setup();
  try {
    s.db.seed('app_artists', PAGES.map(([name, username], i) => ({ id: 20 + i, name, username, published: 1, listener_page: 0, verified: 1, owner: 0, account_id: null })));
    const me = await s.person(1, { name: 'Me', username: 'me' }); await s.person(5, { name: 'Da', username: 'Da', verified: 2 });
    const at = new Date().toISOString(); s.db.seed('app_waves', [{ id: 1, account_id: 5, caption: 'Monday #day', tags: ['day'], status: 'live', visibility: 'everyone', created_at: at, views: 1 }]);
    const ask = async (q) => (await s.call('GET', '/api/app/w/search?q=' + encodeURIComponent(q), { token: me })).data;
    const da = await ask('da'); assert.deepEqual(da.people.map((p) => p.username), ['Da']); assert.equal(da.tags[0]?.tag, 'day');
    assert.equal((await ask('لوكا')).people[0].username, 'Luka');
    const tag = await ask('#day'); assert.deepEqual(tag.people, []); assert.equal(tag.tags.length, 1);
    const at1 = await ask('@da'); assert.equal(at1.people[0].id, 5); assert.deepEqual([at1.tags, at1.waves], [[], []]);
    assert.deepEqual(await ask('@'), { people: [], tags: [], waves: [] });
    assert.deepEqual((await s.call('GET', '/api/app/people?q=da')).data.people.map((p) => p.username), ['Da']);
  } finally { s.done(); }
});
