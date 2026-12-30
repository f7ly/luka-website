// Limiting someone quietly, and words in another language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { languageOf } from '../src/worker/translate.js';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
run('restrict: their comments stay between you two, and nothing rings', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3); s.wave(5, 1);
  await s.call('PUT', '/api/app/w/restrict/2', { token: a }); assert.equal((await s.call('GET', '/api/app/w/restrict/2', { token: a })).data.on, true);
  assert.deepEqual((await s.call('GET', '/api/app/w/restrict', { token: a })).data.people.map((p) => p.id), [2]);
  await s.call('POST', '/api/app/w/waves/5/comments', { token: b, body: { body: 'rude' } }); await s.call('POST', '/api/app/w/waves/5/comments', { token: c, body: { body: 'nice' } }); await s.settle?.();
  const seen = async (t) => (await s.call('GET', '/api/app/w/waves/5/comments', { token: t })).data.comments.map((x) => x.body).sort();
  assert.deepEqual(await seen(a), ['nice', 'rude']); assert.deepEqual(await seen(b), ['nice', 'rude']); assert.deepEqual(await seen(c), ['nice']);
  await s.call('POST', '/api/app/s/messages/1', { token: b, body: { body: 'hey' } }); await s.settle?.();
  assert.deepEqual(s.db.rows('app_alerts').filter((x) => x.listener_id === 1).map((x) => /rude|hey/.test(x.body)), [false]);
  await s.call('GET', '/api/app/s/messages/2', { token: a }); assert.equal((await s.call('GET', '/api/app/s/messages/1', { token: b })).data.seenAt, null);
  await s.call('DELETE', '/api/app/w/restrict/2', { token: a }); assert.deepEqual(await seen(c), ['nice', 'rude']);
});
run('translate: the language is found, and only another one is asked for', async (s) => {
  assert.deepEqual(['وش هالأغنية', 'I love this song so much', 'je suis très content avec toi', 'これは好き', 'very bu çok güzel', '😂😂'].map(languageOf), ['ar', 'en', 'fr', 'ja', 'tr', '']);
  const a = await s.person(1); const asked = []; s.env.AI = { run: async (m, x) => { asked.push(x); return { translated_text: 'أحب هالأغنية' }; } };
  const go = (text, to) => s.call('POST', '/api/app/w/translate', { token: a, body: { text, to } });
  assert.equal((await go('I love this song', 'ar')).data.text, 'أحب هالأغنية'); assert.deepEqual(asked, [{ text: 'I love this song', source_lang: 'en', target_lang: 'ar' }]);
  assert.equal((await go('I love this song', 'en')).data.same, true); assert.equal(asked.length, 1);
});

run('the "…" of a profile: your story hidden from them, and shown again; both said with the restriction', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const said = async () => (await s.call('GET', '/api/app/w/restrict/2', { token: a })).data; const tray = async () => (await s.call('GET', '/api/app/w/stories', { token: b })).data.groups.length;
  s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
  await s.call('POST', '/api/app/w/stories', { token: a, body: { media: 'waves/1/aa.jpg' } }); assert.equal(await tray(), 1); assert.deepEqual(await said(), { on: false, storyHidden: false });
  await s.call('POST', '/api/app/w/stories/hidden/2', { token: a }); assert.equal(await tray(), 0); assert.deepEqual(await said(), { on: false, storyHidden: true });
  assert.equal((await s.call('GET', '/api/app/w/restrict/1', { token: b })).data.storyHidden, false, 'they aren’t told');
  await s.call('DELETE', '/api/app/w/stories/hidden/2', { token: a }); assert.equal(await tray(), 1); assert.equal((await said()).storyHidden, false);
});

test('the language: Japanese written mostly in Chinese letters is Japanese, and one little face does not make Arabic or English Japanese', () => {
  assert.equal(languageOf('東京大学の学生'), 'ja'); assert.equal(languageOf('この曲が大好き'), 'ja'); assert.equal(languageOf('我喜欢这首歌'), 'zh');
  assert.equal(languageOf('الأغنية حلوة مرة ツ'), 'ar'); assert.equal(languageOf('what a lovely song ツ'), 'en');
});

run('translate: an answer with a line missing is not kept, so the whole of it can come next time', async (s) => {
  const before = globalThis.caches; const kept = new Map();
  globalThis.caches = { default: { match: async (k) => kept.get(String(k))?.clone(), put: async (k, r) => void kept.set(String(k), r), delete: async () => {} } };
  try {
    const a = await s.person(1); let down = true; s.env.AI = { run: async (m, x) => { if (down && x.text === 'two songs') throw new Error('busy'); return { translated_text: '<' + x.text + '>' }; } };
    const go = async () => { const r = await s.call('POST', '/api/app/w/translate', { token: a, body: { text: 'one song\ntwo songs', to: 'ar' } }); await new Promise((d) => setTimeout(d, 5)); return r.data.text; };
    assert.equal(await go(), '<one song>'); down = false; assert.equal(await go(), '<one song>\n<two songs>');
    down = true; assert.equal(await go(), '<one song>\n<two songs>', 'a whole one is kept');
  } finally { globalThis.caches = before; }
});
