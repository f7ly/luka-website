// Words with their times for the companies' songs, from LRCLIB (free and open). Only for the very same recording: the same name,
// as long to within two seconds. What someone wrote by hand is never replaced.
const FROM = 'https://lrclib.net/api/search?';
const AGAIN = 14 * 864e5;
const fold = (v) => String(v || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u065f\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const isTimed = (v) => (String(v || '').match(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/g) || []).length >= 3;
const arabic = (v) => (String(v).match(/[\u0621-\u064a]/g) || []).length;
/** "Singer - Song": the song's own name. */
const nameOf = (title) => { const parts = String(title || '').split(/\s+[-–—…|]+\s+/).map((x) => x.trim()).filter(Boolean); return { singer: parts.length > 1 ? parts[0] : '', song: parts.length > 1 ? parts[1] : parts[0] || '' }; };

/** Of what was found, the words of this recording; those in its own letters first. '' when it isn't there. */
export function wordsOf(found, { title, ms }) {
  const song = fold(nameOf(title).song); if (!song || !(ms > 0)) return '';
  const same = (Array.isArray(found) ? found : []).filter((x) => isTimed(x?.syncedLyrics) && Math.abs(Number(x.duration) * 1000 - ms) <= 2000 && fold(x.trackName) === song);
  const own = arabic(song) > 0; const score = (x) => (own ? Math.min(1, arabic(x.syncedLyrics)) * 1e6 : 0) - Math.abs(Number(x.duration) * 1000 - ms);
  return String(same.sort((a, b) => score(b) - score(a))[0]?.syncedLyrics || '').trim().slice(0, 12000);
}

/** A few songs at a time, every five minutes. */
export async function findWords(db, most = 3) {
  const pages = ((await db.select('app_artists', 'select=id&verified=eq.5&published=eq.1&limit=200')) || []).map((r) => Number(r.id)); if (!pages.length) return 0;
  const rows = (await db.select('app_tracks', 'select=id,title,duration_ms&artist_id=in.(' + pages.join(',') + ')&published=eq.1&media_url=neq.&lyrics=eq.&duration_ms=gt.0&or=(words_at.is.null,words_at.lt.' + encodeURIComponent(new Date(Date.now() - AGAIN).toISOString()) + ')&order=id.desc&limit=' + most)) || [];
  let got = 0;
  for (const row of rows) {
    const { singer, song } = nameOf(row.title); const seen = [];
    let heard = false;
    for (const ask of [{ q: (singer + ' ' + song).trim() }, { track_name: song }]) {
      const res = await fetch(FROM + new URLSearchParams(ask), { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15000) }).catch(() => null);
      const list = res?.ok ? await res.json().catch(() => null) : null; if (!Array.isArray(list)) { heard = false; break; }
      heard = true; seen.push(...list); if (wordsOf(seen, { title: row.title, ms: Number(row.duration_ms) })) break;
    }
    if (!heard) continue; // No answer: asked again next time.
    const lyrics = wordsOf(seen, { title: row.title, ms: Number(row.duration_ms) });
    await db.update('app_tracks', 'id=eq.' + Number(row.id) + '&lyrics=eq.', { words_at: new Date().toISOString(), ...(lyrics ? { lyrics } : {}) }, { returning: false });
    if (lyrics) got++;
  }
  return got;
}

/** A song nobody wrote the words of (app_private, words_hear = its number): listened to once, and what's heard is kept aside as a draft
 *  (words_heard). A person reads it before it's anyone's words: singing is heard wrong. */
export async function hearSong(env, db, files) {
  const keep = (key, value) => db.upsert('app_private', [{ key, value, updated_at: new Date().toISOString() }], { onConflict: 'key', returning: false });
  const id = Number((await db.select('app_private', 'select=value&key=eq.words_hear&limit=1'))?.[0]?.value) || 0; if (!id || !env.AI) return false;
  await keep('words_hear', ''); // Once, whatever comes of it.
  const row = (await db.select('app_tracks', 'select=id,media_url&id=eq.' + id + '&limit=1'))?.[0]; if (!String(row?.media_url || '').startsWith('/media/')) return false;
  const res = await files.download(row.media_url.slice('/media/'.length)); if (!res.ok || Number(res.headers.get('content-length')) > 14e6) { await keep('words_heard', JSON.stringify({ id, failed: 'file ' + res.status })); return false; }
  const bytes = new Uint8Array(await res.arrayBuffer()); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  const said = await env.AI.run('@cf/openai/whisper-large-v3-turbo', { audio: btoa(bin), task: 'transcribe', language: 'ar', vad_filter: false, condition_on_previous_text: false }).catch((e) => ({ failed: String(e?.message || e).slice(0, 300) }));
  await keep('words_heard', JSON.stringify(said.failed ? { id, failed: said.failed } : { id, lines: (said.segments || []).map((s) => ({ from: s.start, to: s.end, text: s.text, sure: s.avg_logprob, none: s.no_speech_prob, words: (s.words || []).map((w) => [w.start, w.word]) })) }));
  return !said.failed;
}
