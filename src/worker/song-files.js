// A song's sound file, from the artist's phone to playing in the app. It goes straight to storage (in pieces
// when it's heavy), so nothing passes through here and the phone knows exactly how far it has got. An mp3 or
// m4a in one piece plays as it is; anything else (wav, aiff, flac, a video's sound, a heavy file) is made into
// an m4a by our workflow (scripts/song-file.py). `file_state`: uploading → processing → ready, or failed.
import { checkStored, noteBadFile } from './file-check.js';
import { systemNote } from './system-notes.js';

const ONE = 48 * 1024 * 1024, PIECE = 40 * 1024 * 1024, MOST = 600 * 1024 * 1024;
const AS_IS = new Set(['mp3', 'm4a', 'aac']);
const KINDS = new Set([...AS_IS, 'wav', 'aif', 'aiff', 'flac', 'caf', 'ogg', 'opus', 'mp4', 'mov', 'm4v']);

const storage = (env) => {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '') + '/storage/v1'; const key = String(env.SUPABASE_SERVICE_ROLE_KEY || '');
  const headers = { apikey: key, ...(key.startsWith('eyJ') ? { authorization: 'Bearer ' + key } : {}), 'content-type': 'application/json' };
  const whole = (u) => base + (String(u || '').startsWith('/') ? '' : '/') + u;
  return {
    async put(path) { const r = await fetch(base + '/object/upload/sign/luka-media/' + path, { method: 'POST', headers: { ...headers, 'x-upsert': 'true' }, body: '{}' }); const o = await r.json().catch(() => ({})); if (!r.ok || !o.url) throw new Error('sign'); return whole(o.url); },
    async get(path) { const r = await fetch(base + '/object/sign/luka-media/' + path, { method: 'POST', headers, body: JSON.stringify({ expiresIn: 7200 }) }); const o = await r.json().catch(() => ({})); return whole(o.signedURL); },
    async size(path) { const r = await fetch(base + '/object/info/luka-media/' + path, { headers }).catch(() => null); const o = r?.ok ? await r.json().catch(() => ({})) : {}; const n = Number(o.size ?? o.metadata?.size) || 0; if (n) return n; const h = await fetch(base + '/object/public/luka-media/' + path, { method: 'HEAD' }).catch(() => null); return h?.ok ? Number(h.headers.get('content-length')) || 1 : 0; },
  };
};
const pieces = (t) => (Number(t.file_parts) > 1 ? Array.from({ length: Number(t.file_parts) }, (_, i) => t.raw_path + '.part' + i) : [t.raw_path]);
/** Where a sent file's finished sound goes. */
const outOf = (raw) => String(raw || '').replace(/\.[a-z0-9]+$/, '') + '-ready.m4a';
const drop = (env, paths, remover) => (paths.length ? remover(env).removeMany(paths).catch(() => {}) : null);

/** The artist's side: where to send it, "it's all there", and how it's going. */
export async function handleSongFile({ tid, aid, me = null, act, method, request, env, ctx, db, body, reply, fail, kick, remover, bump }) {
  const t = ((await db.select('app_tracks', 'select=id,media_url,published,file_state,file_note,raw_path,file_parts,file_at,publish_when_ready&id=eq.' + tid + '&artist_id=eq.' + aid + '&limit=1')) || [])[0];
  if (!t) return fail('Not found.', 404);
  if (!act && method === 'GET') return reply({ state: t.file_state || (t.media_url ? 'ready' : ''), note: t.file_note || '', published: Boolean(Number(t.published)) });
  if (!act && method === 'POST') {
    const data = await body(request);
    const ext = String(data.ext || '').toLowerCase().replace(/[^a-z0-9]/g, ''); const size = Math.round(Number(data.size) || 0);
    if (!KINDS.has(ext)) return fail('Send an audio file (mp3, m4a, wav).', 415);
    if (size < 1000) return fail('That file is empty.', 400);
    if (size > MOST) return fail('The file is too big (600 MB at most).', 413);
    const parts = size > ONE ? Math.ceil(size / PIECE) : 1;
    const raw = `audio/artist-${aid}-${tid}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const store = storage(env);
    let urls; try { urls = await Promise.all((parts > 1 ? Array.from({ length: parts }, (_, i) => raw + '.part' + i) : [raw]).map((p) => store.put(p))); } catch { return fail('Upload is not ready.', 502); }
    // One that was on its way before is given up.
    if (t.raw_path && t.file_state !== 'ready') ctx.waitUntil(Promise.resolve(drop(env, pieces(t), remover)));
    await db.update('app_tracks', 'id=eq.' + tid, { file_state: 'uploading', file_note: null, raw_path: raw, file_parts: parts, file_at: new Date().toISOString(), publish_when_ready: Boolean(data.publish) }, { returning: false });
    return reply({ parts: urls, piece: PIECE });
  }
  if (act === 'done' && method === 'POST') {
    if (t.file_state !== 'uploading' || !t.raw_path) return fail('Upload is not ready.', 409);
    const sizes = await Promise.all(pieces(t).map((p) => storage(env).size(p)));
    if (sizes.some((n) => !n)) return fail('Part of the file didn’t arrive. Try again.', 409);
    // Looked at from the inside before it's ever played or worked on.
    if ((await checkStored(env, pieces(t)[0], pieces(t).length === 1)).wrong) {
      await Promise.resolve(drop(env, pieces(t), remover));
      await db.update('app_tracks', 'id=eq.' + tid, { file_state: 'failed', file_note: 'broken', raw_path: null, file_parts: null }, { returning: false });
      await noteBadFile(db, { account: me });
      return fail('This file isn’t what it says it is, so it wasn’t used.', 415);
    }
    const data = await body(request); const publish = data.publish === undefined ? Boolean(t.publish_when_ready) : Boolean(data.publish);
    if (pieces(t).length === 1 && AS_IS.has(t.raw_path.split('.').pop())) {
      await db.update('app_tracks', 'id=eq.' + tid, { media_url: '/media/' + t.raw_path, audio_error: '', audio_fast: false, file_state: 'ready', file_note: null, raw_path: null, file_parts: null, ...(publish ? { published: 1 } : {}) }, { returning: false });
      ctx.waitUntil(bump(env));
      return reply({ state: 'ready', published: publish });
    }
    await db.update('app_tracks', 'id=eq.' + tid, { file_state: 'processing', file_at: new Date().toISOString(), publish_when_ready: publish }, { returning: false });
    ctx.waitUntil(kick(env, 'song-file.yml'));
    return reply({ state: 'processing' });
  }
  if (!act && method === 'DELETE') {
    if (t.raw_path && t.file_state !== 'ready') { ctx.waitUntil(Promise.resolve(drop(env, pieces(t), remover))); await db.update('app_tracks', 'id=eq.' + tid, { file_state: t.media_url ? 'ready' : null, file_note: null, raw_path: null, file_parts: null }, { returning: false }); }
    return reply({ ok: true });
  }
  return null;
}

/** The workflow's side: what's waiting, and what came of it. */
export async function songFilesApi(path, method, request, { env, ctx, db, body, reply, remover, bump }) {
  if (path === '/api/app/songfiles/pending' && method === 'GET') {
    const rows = (await db.select('app_tracks', 'select=id,artist_id,raw_path,file_parts&file_state=eq.processing&raw_path=not.is.null&order=file_at.asc&limit=4')) || [];
    const store = storage(env);
    return reply({ jobs: await Promise.all(rows.map(async (t) => { const out = outOf(t.raw_path); return { id: Number(t.id), parts: await Promise.all(pieces(t).map((p) => store.get(p))), out: { path: out, url: await store.put(out) } }; })) });
  }
  if (path === '/api/app/songfiles/done' && method === 'POST') {
    const data = await body(request); const id = Number(data.id);
    const t = ((await db.select('app_tracks', 'select=id,title,artist_id,artwork_url,media_url,raw_path,file_parts,file_state,publish_when_ready&id=eq.' + id + '&limit=1')) || [])[0];
    if (!t || t.file_state !== 'processing') return reply({ ok: true });
    // About a file that was swapped for another meanwhile: the new one is still waiting for its own turn.
    if (data.path && data.path !== outOf(t.raw_path)) { if (data.ok && new RegExp('^audio/artist-\\d+-' + id + '-[\\w-]+-ready\\.m4a$').test(data.path) && '/media/' + data.path !== t.media_url) ctx.waitUntil(Promise.resolve(drop(env, [data.path], remover))); return reply({ ok: true }); }
    const good = Boolean(data.ok) && /^audio\/artist-[\w-]+-ready\.m4a$/.test(String(data.path || ''));
    const note = good ? null : ['silent', 'nosound', 'broken', 'long'].includes(data.note) ? data.note : 'broken';
    await db.update('app_tracks', 'id=eq.' + id, good
      ? { media_url: '/media/' + data.path, audio_error: '', audio_fast: true, file_state: 'ready', file_note: null, raw_path: null, file_parts: null, ...(t.publish_when_ready ? { published: 1 } : {}) }
      : { file_state: 'failed', file_note: note }, { returning: false });
    ctx.waitUntil(Promise.resolve(drop(env, pieces(t), remover)));
    const artist = ((await db.select('app_artists', 'select=account_id&id=eq.' + Number(t.artist_id) + '&limit=1').catch(() => [])) || [])[0];
    const cover = String(t.artwork_url || '').replace(/^\/media\//, '') || null;
    if (artist?.account_id) await systemNote(db, artist.account_id, good ? 'songReady' : 'songFailed', { song: String(t.title || '').slice(0, 80), out: Boolean(t.publish_when_ready), note }, { link: good && t.publish_when_ready ? '/track/' + id : '/studio-track?id=' + id, cover: /^https?:/.test(cover || '') ? null : cover });
    if (good) ctx.waitUntil(bump(env));
    return reply({ ok: true });
  }
  return null;
}

/** Hourly: an upload nobody finished in a day is given up, and one waiting too long is started again. */
export async function tidySongFiles(env, db, kick, remover) {
  const day = encodeURIComponent(new Date(Date.now() - 864e5).toISOString());
  const left = (await db.select('app_tracks', 'select=id,media_url,raw_path,file_parts&file_state=eq.uploading&file_at=lt.' + day + '&limit=20')) || [];
  for (const t of left) { await drop(env, pieces(t), remover); await db.update('app_tracks', 'id=eq.' + Number(t.id), { file_state: t.media_url ? 'ready' : null, raw_path: null, file_parts: null }, { returning: false }); }
  const waiting = await db.select('app_tracks', 'select=id&file_state=eq.processing&limit=1');
  if (waiting?.length) await kick(env, 'song-file.yml');
}
