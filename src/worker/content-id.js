// Content ID, like TikTok's: finds the song in a video's own sound. The listening runs on GitHub
// (scripts/content-id.py); this gives it what to listen to and keeps what it heard.

import { hearWords } from './wave-words.js';
import { systemNote } from './system-notes.js';
import { judge, logLook, storyLooked } from './judge.js';
import { settleWave, verdict } from './wave-gate.js';

const KINDS = {
  wave: { table: 'app_waves', col: 'video_path', live: '&status=in.(live,scheduled,checking)' },
  story: { table: 'app_stories', col: 'media_path', live: '&status=eq.live' },
};
const PRINT = /^[A-Za-z0-9+/=]{40,40000}$/;

/** Where a wave's own sound goes, if it turns out to have one. */
async function placeFor(env, video) {
  const out = String(video).replace(/\.[a-z0-9]+$/, '') + '-sound.m4a';
  try {
    const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '') + '/storage/v1'; const key = String(env.SUPABASE_SERVICE_ROLE_KEY || '');
    const r = await fetch(base + '/object/upload/sign/luka-media/' + out, { method: 'POST', headers: { apikey: key, ...(key.startsWith('eyJ') ? { authorization: 'Bearer ' + key } : {}), 'content-type': 'application/json', 'x-upsert': 'true' }, body: '{}' });
    const o = await r.json(); return r.ok ? { own: { path: out, url: base + (String(o.url || '').startsWith('/') ? '' : '/') + o.url } } : {};
  } catch { return {}; }
}

/** Videos nobody has listened to yet, posted in the last hour (in case the start was missed). */
export async function soundsWaiting(db) {
  const since = encodeURIComponent(new Date(Date.now() - 3600e3).toISOString());
  const found = await Promise.all(Object.values(KINDS).map((k) => db.select(k.table, 'select=id&kind=eq.video&content_checked_at=is.null&big_parts=is.null&created_at=gt.' + since + k.live + '&limit=1').catch(() => [])));
  return found.some((r) => r?.length);
}

export async function contentIdApi(path, method, request, url, { db, env, body, reply, mediaUrl }) {
  if (path === '/api/app/contentid/pending' && method === 'GET') {
    // Songs are fetched once each, a few at a time (the most played first): storage traffic is limited.
    const more = Math.max(0, Math.min(400, Number(url.searchParams.get('more') ?? 12) || 0));
    const songs = (await db.rpc('app_heard_songs', { p_more: more }).catch(() => null)) || {};
    const file = (p) => url.origin + '/media/' + String(p).split('/').map(encodeURIComponent).join('/');
    const videos = []; const again = [];
    for (const [kind, k] of Object.entries(KINDS)) {
      const rows = (await db.select(k.table, 'select=id,' + k.col + (kind === 'story' ? ',layout,track_id,video_muted' : ',track_id,sound_wave_id,video_volume,words') + '&kind=eq.video&content_checked_at=is.null&big_parts=is.null' + k.live + '&order=id.desc&limit=30').catch(() => [])) || [];
      for (const r of rows) if (r[k.col]) videos.push({ kind, id: Number(r.id), url: file(r[k.col]), ...(kind === 'wave' && !r.words && Number(r.video_volume ?? 1) > 0.05 ? { talk: true } : {}), ...(kind === 'story' && (r.track_id || r.video_muted) ? { look: true } : {}), ...(kind === 'wave' && !r.track_id && !r.sound_wave_id ? await placeFor(env, r[k.col]) : {}), ...(r.layout?.trim ? { from: Number(r.layout.trim.from) || 0, to: Number(r.layout.trim.to) || 0 } : {}) });
      // Nothing was found before, and there are new songs since: looked up again from the print kept.
      if (songs.newest) {
        const old = (await db.select(k.table, 'select=id,sound_print&kind=eq.video&matched_track_id=is.null&matched_wave_id=is.null&sound_print=not.is.null&content_checked_at=lt.' + encodeURIComponent(songs.newest) + k.live + '&order=id.desc&limit=100').catch(() => [])) || [];
        for (const r of old) again.push({ kind, id: Number(r.id), print: r.sound_print });
      }
    }
    // Original sounds others may use: a new video can have one of those in it too.
    const originals = videos.length || again.length ? (await db.select('app_waves', 'select=id,sound_print&own_sound_path=not.is.null&sound_print=not.is.null&status=eq.live&or=(visibility.is.null,visibility.eq.everyone)&allow_reuse=not.is.false&order=id.desc&limit=1000').catch(() => [])) || [] : [];
    return reply({
      originals: originals.map((r) => ({ id: Number(r.id), print: r.sound_print })),
      songs: (songs.songs || []).map((x) => ({ id: Number(x.id), url: mediaUrl(env, url, x.media_url) })),
      printed: (songs.printed || []).map(Number), left: Number(songs.left) || 0, videos, again,
    });
  }
  if (path === '/api/app/contentid/prints' && method === 'GET') {
    const ids = String(url.searchParams.get('ids') || '').split(',').map(Number).filter(Boolean).slice(0, 300);
    const rows = ids.length ? (await db.select('app_track_prints', 'select=track_id,print,seconds&track_id=in.(' + ids.join(',') + ')').catch(() => [])) || [] : [];
    return reply({ prints: rows.map((r) => ({ id: Number(r.track_id), print: r.print, seconds: Number(r.seconds) || 0 })) });
  }
  if (path === '/api/app/contentid/prints' && method === 'POST') {
    const items = ((await body(request)).items || []).slice(0, 200).filter((x) => Number(x.id) && typeof x.print === 'string' && x.print.length < 200000);
    if (items.length) await db.upsert('app_track_prints', items.map((x) => ({ track_id: Number(x.id), print: x.print, seconds: Number(x.seconds) || 0, made_at: new Date().toISOString() })), { onConflict: 'track_id', returning: false });
    return reply({ ok: true, saved: items.length });
  }
  if (path === '/api/app/contentid/words' && method === 'POST') return hearWords({ id: Number(url.searchParams.get('id')) || 0, request, env, db, reply, fail: (m, s) => reply({ error: m }, s) });
  if (path === '/api/app/contentid/results' && method === 'POST') {
    const items = ((await body(request)).items || []).slice(0, 300);
    let linked = 0;
    for (const it of items) {
      const id = Number(it.id); const k = KINDS[it.kind];
      if (!id || !k) continue;
      const row = (await db.select(k.table, 'select=id,account_id,track_id,matched_track_id,poster_path' + (it.kind === 'wave' ? ',visibility,caption,check_rules' : ',caption') + '&id=eq.' + id + '&limit=1').catch(() => []))?.[0];
      if (!row) continue;
      const change = { content_checked_at: new Date().toISOString() };
      if (typeof it.print === 'string' && PRINT.test(it.print)) change.sound_print = it.print;
      const wanted = Number(it.trackId) || null;
      if (it.kind === 'wave') {
        if (['ok', 'bad'].includes(it.file)) change.check_file = it.file;
        if (['none', 'own', 'song', 'original'].includes(it.sound)) change.check_sound = it.sound;
        // Not a song of the app: one of its own from now on.
        if (!Number(it.waveId) && it.own && /^waves\/\d+\/[a-z0-9-]+-sound\.m4a$/.test(String(it.own))) change.own_sound_path = String(it.own);
      }
      // Another wave's original sound.
      if (Number(it.waveId) && !(it.kind === 'wave' && Number(it.waveId) === id)) change.matched_wave_id = Number(it.waveId);
      if (it.how && /^[a-z0-9.x-]{1,20}$/.test(String(it.how))) change.match_how = String(it.how);
      const track = wanted ? (await db.select('app_tracks', 'select=id,title,artist_id&published=eq.1&id=eq.' + wanted + '&limit=1').catch(() => []))?.[0] : null;
      // Already using that song as its sound: nothing to link.
      const fresh = track && Number(row.track_id) !== wanted;
      if (fresh) Object.assign(change, { matched_track_id: wanted, match_offset: Number(it.offset) || 0, match_score: Number(it.score) || 0 });
      // Pictures from inside the video, against the rules.
      const frames = it.kind ? (Array.isArray(it.frames) ? it.frames : []).filter((f) => typeof f === 'string' && f.length < 400000 && /^[A-Za-z0-9+/=]+$/.test(f)).slice(0, 12) : [];
      if (it.kind === 'wave' && frames.length && (!row.check_rules || row.check_rules === 'cover' || row.check_rules.startsWith('maybe:'))) {
        const seen = await judge(env, frames.map((f) => 'data:image/jpeg;base64,' + f), row.caption, db, row.account_id);
        if (seen.done) change.check_rules = verdict(seen, 'ok');
        if (change.check_rules === 'ok') change.check_rules = String((await db.select('app_waves', 'select=check_rules&id=eq.' + id + '&limit=1').catch(() => []))?.[0]?.check_rules || '').startsWith('maybe:') ? undefined : 'ok';
        await logLook(db, { kind: 'wave', ref: id, account: row.account_id, seen, result: !seen.done ? 'failed' : seen.hits.length ? 'down' : seen.maybe.length ? 'held' : 'ok' });
      } else if (frames.length && it.kind === 'story') {
        const seen = await judge(env, frames.map((f) => 'data:image/jpeg;base64,' + f), row.caption, db, row.account_id);
        await storyLooked(db, { id, account: row.account_id, poster: row.poster_path, seen });
      }
      await db.update(k.table, 'id=eq.' + id, change, { returning: false }).catch(() => {});
      if (it.kind === 'wave') await settleWave(db, id, env).catch(() => {});
      if (!fresh || Number(row.matched_track_id) === wanted) continue;
      linked++;
      const song = String(track.title || '').split('|')[0].trim().slice(0, 80);
      await systemNote(db, row.account_id, 'soundLinked', { song, trackId: wanted, story: it.kind !== 'wave' }, { link: it.kind === 'wave' ? '/wave?id=' + id : '/sound?id=' + wanted, cover: row.poster_path || null });
      // The song's artist is told about waves everyone can see (never about a story, or a private wave).
      if (it.kind !== 'wave' || (row.visibility && row.visibility !== 'everyone')) continue;
      const artist = (await db.select('app_artists', 'select=account_id&id=eq.' + Number(track.artist_id) + '&limit=1').catch(() => []))?.[0];
      if (artist?.account_id && Number(artist.account_id) !== Number(row.account_id)) {
        await systemNote(db, artist.account_id, 'soundFound', { song, waveId: id }, { link: '/wave?id=' + id, cover: row.poster_path || null });
      }
    }
    return reply({ ok: true, linked });
  }
  return null;
}
