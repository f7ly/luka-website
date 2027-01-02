// Finding songs the way people write them (app/src/lib/searchIndex.ts), and the better known ones first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './app-lib.mjs';
const PAGES = [['راشد الماجد', 'RashedAlmajid'], ['عبدالمجيد عبدالله', 'Abdulmajeedabdullah'], ['شيرين', 'Sherine'], ['أنغام', 'Angham'], ['محمد عبده', 'MohammedAbdo'], ['عايض', 'Ayed'], ['عيضة المنهالي', 'EidaAlMenhali'], ['Rotana', 'Rotana'], ['بهاء سلطان', 'BahaaSultan'], ['DJ', 'dj']].map(([name, username], i) => ({ id: i + 1, name, username, verified: true }));
const SONGS = [[1, 'ولهان', 250], [1, 'بكره', 400], [2, 'يا طيب القلب', 300], [2, 'تتنفسك دنياي', 260], [3, 'مشاعر', 210], [4, 'على فكرة', 420], [4, 'سيدي وصالك', 250], [5, 'الأماكن', 220], [6, 'إجرح', 300], [7, 'أحلام طيفه', 500], [8, 'نوال - أبيك', 350], [8, 'أصيل أبو بكر - الخبر', 350], [9, 'قوم أقف', 300], [10, 'angham - mali khatir', 0], [10, 'اغاني عراقيه | ضاعت الدنيا', 0], [10, 'حبيبي', 0], [7, 'مهما جرى', 300]]
  .map(([artistId, title, order], i) => ({ id: i + 1, artistId, title, order, createdAt: '2020-01-01', kind: 'frequency' }));
const by = new Map(PAGES.map((a) => [a.id, a]));
const lib = async () => { const { findArtists, findSongs } = await (await openApp()).lib('searchIndex'); return (q) => { const p = findArtists(q, PAGES); const f = p[0]; return { who: f?.sure ? f.a.name : '', titles: findSongs(q, SONGS, (x) => by.get(x.artistId), { top: f?.sure ? { id: f.a.id, very: f.very, full: f.full } : null }).map((x) => x.title) }; }; };

test('a name however it is written: in one word or two, in either alphabet, by ear, with its family name', async () => {
  const ask = await lib();
  for (const [q, who] of [['عبد المجيد عبد الله', 'عبدالمجيد عبدالله'], ['محمد عبدو', 'محمد عبده'], ['mohamed abdu', 'محمد عبده'], ['rashid almajid', 'راشد الماجد'], ['rashedalmajid', 'راشد الماجد'], ['شيرين عبدالوهاب', 'شيرين'], ['عايض يوسف', 'عايض'], ['ayedh', 'عايض'], ['عيظه', 'عيضة المنهالي'], ['bahaa', 'بهاء سلطان'], ['اغاني راشد الماجد', 'راشد الماجد']]) {
    const r = ask(q); assert.equal(r.who, who, q); const id = PAGES.find((a) => a.name === who).id; assert.ok(SONGS.filter((x) => x.artistId === id).some((x) => x.title === r.titles[0]), q + ': ' + r.titles[0]);
  }
  assert.equal(ask('angham').titles[0], 'سيدي وصالك', "a singer's own songs before others with the name in the title, the better known first");
});
test('a song: with its singer, with a word too many, a letter held down, a letter by ear', async () => {
  const ask = await lib();
  for (const [q, title] of [['راشد الماجد بكره', 'بكره'], ['اغنية على فكرة انغام', 'على فكرة'], ['ياطيب القلب وينك', 'يا طيب القلب'], ['طيب القلب', 'يا طيب القلب'], ['حبيييبي', 'حبيبي'], ['مهما جرا', 'مهما جرى'], ['سيدى وصالك', 'سيدي وصالك'], ['nawal', 'نوال - أبيك'], ['اصيل ابوبكر', 'أصيل أبو بكر - الخبر'], ['اغاني عراقيه', 'اغاني عراقيه | ضاعت الدنيا']]) assert.equal(ask(q).titles[0], title, q);
});
test('nothing made up: words that are nowhere find nothing', async () => {
  const ask = await lib();
  for (const q of ['المعازيم', 'zzzz', '', '؟؟', 'يمين']) assert.deepEqual(ask(q), { who: '', titles: [] }, q);
});
