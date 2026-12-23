// What's said in a wave: short lines with their times, nothing made up, looked at like everything else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { createSupabase } from '../src/worker/supabase-db.js';
import { hearWords, linesOf } from '../src/worker/wave-words.js';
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
