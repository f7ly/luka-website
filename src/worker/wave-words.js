// What's said in a wave, written down with its times. The workflow that listens for songs sends the voice here
// (a small file), Workers AI writes it, and it's kept in short lines. Only talk: not singing to a song of the app.
import { judge, logLook } from './judge.js';

const MODEL = '@cf/openai/whisper-large-v3-turbo';
const LINE = 42, MOST = 400;
const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v) => Math.round(Math.max(0, Number(v) || 0) * 100) / 100;
// What the model writes over silence or music when nobody is talking.
const EMPTY = /^(ترجمة|اشترك|شكرا? (لكم )?(على|للمشاهدة)|نانسي|thanks? (you )?for watching|subtitles? by|please subscribe|\[?music\]?|♪)/i;

/** The model's answer as short lines: cut where someone would breathe, never longer than fits on two rows. */
export function linesOf(res) {
  const out = [];
  for (const s of res?.segments || []) {
    const said = text(s.text, 1000);
    if (!said || EMPTY.test(said) || Number(s.no_speech_prob) > 0.6 || Number(s.avg_logprob) < -1 || Number(s.compression_ratio) > 2.4) continue;
    const start = num(s.start), end = Math.max(num(s.end), start + 0.3);
    const words = (s.words || []).filter((w) => text(w.word, 60)).map((w) => ({ w: text(w.word, 60), f: num(w.start), t: num(w.end) }));
    // No times for each word: shared out by length.
    const list = words.length ? words : (() => { const parts = said.split(' '); const all = parts.reduce((n, p) => n + p.length + 1, 0); let at = 0; return parts.map((w) => { const f = start + ((end - start) * at) / all; at += w.length + 1; return { w, f: num(f), t: num(start + ((end - start) * at) / all) }; }); })();
    let line = null;
    for (const w of list) {
      if (line && (line.w.length + w.w.length + 1 > LINE || w.f - line.t > 0.9 || (/[.!?؟،]$/.test(line.w) && line.w.length > 16))) { out.push(line); line = null; }
      line = line ? { ...line, t: w.t, w: line.w + ' ' + w.w } : { ...w };
    }
    if (line) out.push(line);
  }
  // The same line over and over is the model stuck, not someone talking.
  const seen = new Map(); for (const l of out) seen.set(l.w, (seen.get(l.w) || 0) + 1);
  const real = out.filter((l) => seen.get(l.w) <= 4).slice(0, MOST);
  return real.reduce((n, l) => n + l.w.split(' ').length, 0) >= 3 ? real : [];
}
/** Lines sent back by its maker after changing them. */
export const cleanLines = (list) => (Array.isArray(list) ? list : []).slice(0, MOST).map((l) => ({ f: num(l?.f), t: num(l?.t), w: text(l?.w, 120) })).filter((l) => l.w && l.t > l.f);

const written = async (env, bytes, lang) => {
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return env.AI.run(MODEL, { audio: btoa(bin), task: 'transcribe', vad_filter: true, condition_on_previous_text: false, ...(lang ? { language: lang } : {}) }).catch((e) => { console.error('words: ' + (e?.message || e)); return null; });
};
export const LANGUAGES = ['ar', 'en', 'fr', 'es', 'tr', 'ur', 'hi', 'id', 'fa', 'de', 'pt', 'ko', 'ja'];
/** The voice of a video that isn't up yet: its lines go back to its maker, and nothing is kept. */
export async function hearDraft({ url, request, env, reply, fail, allowed }) {
  if (Number(request.headers.get('content-length')) > 3e6) return fail('This video is too long for that.');
  if (!(await allowed('hear', 15, 60, 0))) return fail('Slow down a little.', 429);
  const bytes = new Uint8Array(await request.arrayBuffer()); if (bytes.length > 3e6) return fail('This video is too long for that.');
  if (bytes.length < 800) return reply({ lines: [], lang: '' });
  const lang = String(url.searchParams.get('lang') || ''); const res = env.AI ? await written(env, bytes, LANGUAGES.includes(lang) ? lang : '') : null;
  if (!res) return fail('Couldn’t write what’s said right now. Try again in a bit.', 503);
  return reply({ lines: linesOf(res), lang: text(res.transcription_info?.language, 8) });
}
/** The voice of one wave, from the workflow. */
export async function hearWords({ id, request, env, db, reply, fail }) {
  const w = ((await db.select('app_waves', 'select=id,account_id,words&id=eq.' + id + '&limit=1')) || [])[0];
  if (!w) return fail('Not found.', 404);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!env.AI || w.words || bytes.length < 800 || bytes.length > 3e6) return reply({ lines: (w.words || []).length });
  const res = await written(env, bytes, '');
  if (!res) return reply({ lines: 0, failed: true });
  const lines = linesOf(res); const change = { words: lines, words_lang: text(res.transcription_info?.language, 8) || null };
  // Said out loud against the rules: written words can be heard wrong, so a person looks before anything goes.
  if (lines.length) {
    const seen = await judge(env, [], lines.map((l) => l.w).join(' '), db, w.account_id);
    if (seen.done && seen.hits.length) { change.check_rules = 'maybe:' + seen.hits.join(','); await logLook(db, { kind: 'wave', ref: id, account: w.account_id, seen, result: 'held' }); }
  }
  await db.update('app_waves', 'id=eq.' + id, change, { returning: false });
  return reply({ lines: lines.length });
}
