// Words said in another language, in yours. Asked only when somebody taps, and each answer is kept a month beside the
// servers, so the same words are never worked out twice.
const MODEL = '@cf/meta/m2m100-1.2b';
const SCRIPTS = [[/[\u0600-\u06ff]/g, 'ar'], [/[\uac00-\ud7af]/g, 'ko'], [/[\u4e00-\u9fff]/g, 'zh'], [/[\u3040-\u30ff\u4e00-\u9fff]/g, 'ja'], [/[\u0400-\u04ff]/g, 'ru'], [/[\u0900-\u097f]/g, 'hi'], [/[\u0370-\u03ff]/g, 'el'], [/[\u0590-\u05ff]/g, 'he'], [/[\u0e00-\u0e7f]/g, 'th'], [/[a-z\u00c0-\u024f]/gi, 'latin']];
const COMMON = {
  en: 'the is are and you this that for my me i to of it was with what how love so not your in on be have', fr: 'le la les des est et je tu vous nous pas une un que qui dans pour avec sur mon c\'est très', es: 'el los las es y yo que una un para con por muy no me mi está como esta pero del',
  tr: 've bir bu için çok ben sen değil ne var mı ile daha gibi güzel', de: 'der die das und ist ich du nicht ein eine mit für auf sehr wir', pt: 'o os as é e eu você não uma um para com muito que do da está', it: 'il lo gli è e io non una un per con che di molto sono della', id: 'yang dan di ini itu aku kamu tidak untuk dengan saya ada bagus', tl: 'ang ng mga sa ako ikaw hindi ko mo na ito ay po',
};
/** The language of a few words: by its letters, then (for Latin ones) by its small common words. */
export function languageOf(words) {
  const s = String(words || ''); let best = '', most = 0;
  for (const [re, code] of SCRIPTS) { const n = (s.match(re) || []).length; if (n > most) { best = code; most = n; } }
  if (best !== 'latin') return best;
  const said = s.toLowerCase().split(/[^a-z\u00c0-\u024f']+/); let lang = 'en', top = 0;
  for (const [code, list] of Object.entries(COMMON)) { const set = new Set(list.split(' ')); const n = said.filter((w) => set.has(w)).length; if (n > top) { lang = code; top = n; } }
  return lang;
}
export async function handleTranslate({ path, method, request, env, ctx, me, reply, fail, text, body, allowed }) {
  if (path !== '/api/app/w/translate' || method !== 'POST') return null;
  if (!me) return fail('Sign in first.', 401);
  const data = await body(request); const words = text(data.text, 1000); const to = data.to === 'ar' ? 'ar' : 'en';
  if (!words) return fail('Nothing to translate.');
  const from = languageOf(words); if (!from || from === to) return reply({ text: words, from, same: true });
  const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(to + '|' + words)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const key = 'https://translate.luka/' + sum; const store = globalThis.caches?.default;
  const had = store ? await store.match(key).then((r) => (r ? r.json() : null)).catch(() => null) : null; if (had?.text) return reply(had);
  if (!(await allowed('translate', 150, 1440))) return fail('That’s a lot of translations today. Try again tomorrow.', 429);
  // Line by line: it keeps the shape, and long texts come out whole.
  const lines = words.split('\n'); const out = env.AI ? await Promise.all(lines.slice(0, 20).map((l) => (l.trim() ? env.AI.run(MODEL, { text: l, source_lang: from, target_lang: to }).then((r) => String(r?.translated_text || '')).catch(() => '') : ''))) : [];
  const said = out.join('\n').trim(); if (!said) return fail('Couldn’t translate this right now.', 503);
  const answer = { text: said.slice(0, 3000), from };
  // (With a line that didn't come, it's not kept: the next one to ask may get it whole.)
  if (store && lines.slice(0, 20).every((l, i) => !l.trim() || out[i].trim())) ctx?.waitUntil?.(store.put(key, new Response(JSON.stringify(answer), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=2592000' } })).catch(() => {}));
  return reply(answer);
}
