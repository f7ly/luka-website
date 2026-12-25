// What's said in a wave: short lines with their times, nothing made up, looked at like everything else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { createSupabase } from '../src/worker/supabase-db.js';
import { hearDraft, hearWords, linesOf } from '../src/worker/wave-words.js';
const seg = (start, end, said, extra = {}) => ({ start, end, text: said, avg_logprob: -0.2, no_speech_prob: 0.05, compression_ratio: 1.3, ...extra });

test('cut into lines that fit, in order, with sensible times', () => {
  const l = linesOf({ segments: [seg(0, 6, 'هلا والله اليوم رايحين البحر مع الشباب والجو خيال ما شاء الله تبارك الله'), seg(8, 9, 'يلا مشينا')] });
  assert.ok(l.length >= 3); assert.ok(l.every((x) => x.w.length <= 42 && x.t > x.f)); assert.ok(l.every((x, i) => !i || x.f >= l[i - 1].f)); assert.equal(l.at(-1).w, 'يلا مشينا');
});
test('silence, music, thanks-for-watching and a stuck model leave nothing', () => {
  assert.deepEqual(linesOf({ segments: [seg(0, 5, 'ترجمة نانسي قنقر'), seg(5, 9, 'أي كلام طويل هنا', { no_speech_prob: 0.9 })] }), []);
  assert.deepEqual(linesOf({ segments: Array.from({ length: 12 }, (_, i) => seg(i, i + 1, 'يا ليل يا ليل')) }), []);
  assert.deepEqual(linesOf(null), []);
});
test('kept once; words against the rules wait for a person; only its maker changes them', async () => {
  const s = setup();
  try {
    const me = await s.person(1); const other = await s.person(2); s.wave(5, 1, { words: null }); s.wave(6, 1, { words: null });
    let bad = 0; const env = { ...s.env, AI: { run: async (m, q) => (m.includes('whisper') ? { transcription_info: { language: 'ar' }, segments: [seg(0, 3, 'هلا والله وش الأخبار')] } : { answers: Object.fromEntries(Object.keys(q.questions).map((k) => [k, { noul: bad, score: bad, value: bad, probability: bad }])) }) } };
    const hear = (id) => hearWords({ id, env, db: createSupabase(s.env), request: { arrayBuffer: async () => new Uint8Array(2000).buffer }, reply: (x) => x, fail: (x) => ({ error: x }) });
    assert.equal((await hear(5)).lines, 1);
    const w = (await s.call('GET', '/api/app/w/waves/5', { token: other })).data.wave; assert.equal(w.words[0].w, 'هلا والله وش الأخبار'); assert.equal(w.wordsShow, false);
    assert.equal((await s.call('PATCH', '/api/app/w/waves/5', { token: other, body: { wordsShow: true } })).status, 403);
    await s.call('PATCH', '/api/app/w/waves/5', { token: me, body: { wordsShow: true, words: [{ f: 0, t: 2, w: ' هلا  ' }, { f: 3, t: 1, w: 'x' }] } });
    const row = s.db.rows('app_waves').find((x) => x.id === 5); assert.deepEqual(row.words, [{ f: 0, t: 2, w: 'هلا' }]); assert.equal(row.words_show, true);
  } finally { s.done(); }
});
test('a video not posted yet: its lines come back and nothing is kept; posted with them, everyone sees them', async () => {
  const s = setup();
  try {
    const me = await s.person(1); s.env.AI = { run: async (m, q) => (m.includes('whisper') ? { transcription_info: { language: q.language || 'ar' }, segments: [seg(0, 3, 'هلا والله وش الأخبار')] } : { answers: Object.fromEntries(Object.keys(q.questions).map((k) => [k, { value: 0, score: 0, probability: 0 }])) }) };
    const fake = (n) => ({ headers: { get: () => String(n) }, arrayBuffer: async () => new Uint8Array(n).buffer }); let ok = true;
    const hear = (n, lang = '') => hearDraft({ url: new URL('https://x.test/?lang=' + lang), request: fake(n), env: s.env, reply: (x) => x, fail: (x) => ({ error: x }), allowed: async () => ok });
    const got = await hear(2000, 'en'); assert.equal(got.lines[0].w, 'هلا والله وش الأخبار'); assert.equal(got.lang, 'en'); assert.equal((await hear(2000, 'zz')).lang, 'ar');
    assert.deepEqual((await hear(10)).lines, []); assert.ok((await hear(4e6)).error); ok = false; assert.ok((await hear(2000)).error);
    const r = await s.call('POST', '/api/app/w/waves', { token: me, body: { video: 'waves/1/abc.mp4', poster: 'waves/1/abc-cover.jpg', words: [{ f: 0, t: 2, w: ' هلا ' }, { f: 5, t: 1, w: 'x' }] } });
    assert.equal(r.status, 200, JSON.stringify(r.data)); const row = s.db.rows('app_waves')[0]; assert.deepEqual(row.words, [{ f: 0, t: 2, w: 'هلا' }]); assert.equal(row.words_show, true);
    await s.call('POST', '/api/app/w/waves', { token: me, body: { video: 'waves/1/abd.mp4', poster: 'waves/1/abd-cover.jpg', words: [] } }); assert.ok(!s.db.rows('app_waves')[1]?.words);
  } finally { s.done(); }
});
