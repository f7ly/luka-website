// Content ID, like TikTok's: finds the song in a video's own sound. The listening runs on GitHub
// (scripts/content-id.py); this gives it what to listen to and keeps what it heard.

import { fileLink } from './closed-files.js';
import { createSupabaseStorage } from './supabase-db.js';
import { hearWords } from './wave-words.js';
import { systemNote } from './system-notes.js';
import { judge, logLook, storyLooked } from './judge.js';
import { settleWave, verdict } from './wave-gate.js';
import { heardIn, rightsMode } from './rights.js';

const KINDS = {
  wave: { table: 'app_waves', col: 'video_path', live: '&status=in.(live,scheduled,checking)' },
  story: { table: 'app_stories', col: 'media_path', live: '&status=eq.live' },
};
const PRINT = /^[A-Za-z0-9+/=]{40,40000}$/;

/** What the listening keeps between runs is locked with this. */
async function lockOf(db) {
  const had = ((await db.select('app_private', 'select=value&key=eq.sound_lock&limit=1').catch(() => [])) || [])[0]?.value; if (had) return had;
  const made = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await db.upsert('app_private', [{ key: 'sound_lock', value: made, updated_at: new Date().toISOString() }], { onConflict: 'key', ignoreDuplicates: true, returning: false });
  return ((await db.select('app_private', 'select=value&key=eq.sound_lock&limit=1')) || [])[0]?.value || '';
}

/** Where a wave's own sound goes, if it turns out to have one. */
async function placeFor(env, video) {
  const out = String(video).replace(/\.[a-z0-9]+$/, '') + '-sound.m4a';
  try { return { own: { path: out, url: await createSupabaseStorage(env).putLink(out, true) } }; } catch { return {}; }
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
    const [songs, points, mode, lock] = await Promise.all([db.rpc('app_heard_songs', { p_more: more }).catch(() => null).then((r) => r || {}), db.rpc('app_peaks_todo', { p_more: Math.min(more, 40) }).catch(() => null), rightsMode(db), lockOf(db).catch(() => '')]);
    // Songs asked for by number go before their turn.
    const asked = String(url.searchParams.get('songs') || '').split(',').map(Number).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 20);
    if (asked.length) {
      const now = new Date().toISOString();
      const first = ((await db.select('app_tracks', 'select=id,media_url,early_until&published=eq.1&private=eq.0&id=in.(' + asked.join(',') + ')').catch(() => [])) || []).filter((t) => String(t.media_url).startsWith('/media/audio/') && (!t.early_until || new Date(t.early_until).toISOString() < now));
      const add = (list, done) => { const have = new Set([...(list || []), ...(done || []).map((id) => ({ id }))].map((x) => Number(x.id))); return [...first.filter((t) => !have.has(Number(t.id))), ...(list || [])]; };
      songs.songs = add(songs.songs, songs.printed); if (points) points.songs = add(points.songs, points.made);
    }
    const file = (p) => url.origin + fileLink(p);
    const videos = []; const again = [];
    for (const [kind, k] of Object.entries(KINDS)) {
      const rows = (await db.select(k.table, 'select=id,' + k.col + (kind === 'story' ? ',layout,track_id,video_muted' : ',track_id,sound_wave_id,video_volume,words') + '&kind=eq.video&content_checked_at=is.null&big_parts=is.null' + k.live + '&order=id.desc&limit=30').catch(() => [])) || [];
      for (const r of rows) if (r[k.col]) videos.push({ kind, id: Number(r.id), url: file(r[k.col]), ...(kind === 'wave' && !r.words && Number(r.video_volume ?? 1) > 0.05 ? { talk: true } : {}), ...(kind === 'story' && (r.track_id || r.video_muted) ? { look: true } : {}), ...(kind === 'wave' && !r.track_id && !r.sound_wave_id ? await placeFor(env, r[k.col]) : {}), ...(r.layout?.trim ? { from: Number(r.layout.trim.from) || 0, to: Number(r.layout.trim.to) || 0 } : {}) });
      // No song was found before (nothing, or only another wave's sound), and there are new songs since: looked up again from the print kept.
      if (songs.newest) {
        const old = (await db.select(k.table, 'select=id,sound_print,' + k.col + '&kind=eq.video&matched_track_id=is.null&sound_print=not.is.null&content_checked_at=lt.' + encodeURIComponent(songs.newest) + k.live + '&order=id.desc&limit=100').catch(() => [])) || [];
        for (const r of old) again.push({ kind, id: Number(r.id), print: r.sound_print, url: file(r[k.col]) });
      }
    }
    // Original sounds others may use: a new video can have one of those in it too.
    const originals = videos.length || again.length ? (await db.select('app_waves', 'select=id,sound_print&own_sound_path=not.is.null&sound_print=not.is.null&status=eq.live&or=(visibility.is.null,visibility.eq.everyone)&allow_reuse=not.is.false&order=id.desc&limit=1000').catch(() => [])) || [] : [];
    return reply({
      originals: originals.map((r) => ({ id: Number(r.id), print: r.sound_print })),
      songs: (songs.songs || []).map((x) => ({ id: Number(x.id), url: mediaUrl(env, url, x.media_url) })),
      printed: (songs.printed || []).map(Number), left: Number(songs.left) || 0, videos, again,
      mode, lock, peaks: (points?.songs || []).map((x) => ({ id: Number(x.id), file: x.media_url, url: mediaUrl(env, url, x.media_url) })), peaked: points?.made || [], peaksLeft: Number(points?.left) || 0,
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
  // The points of each song (see scripts/song_peaks.py): the server's and the listening's only.
  if (path === '/api/app/contentid/peaks' && method === 'GET') {
    const ids = String(url.searchParams.get('ids') || '').split(',').map(Number).filter(Boolean).slice(0, 200);
    const rows = ids.length ? (await db.select('app_track_peaks', 'select=track_id,peaks,tune,file&track_id=in.(' + ids.join(',') + ')').catch(() => [])) || [] : [];
    return reply({ peaks: rows.map((r) => ({ id: Number(r.track_id), peaks: r.peaks, tune: r.tune || '', file: r.file })) });
  }
  if (path === '/api/app/contentid/peaks' && method === 'POST') {
    const items = ((await body(request)).items || []).slice(0, 100).filter((x) => Number(x.id) && typeof x.peaks === 'string' && x.peaks.length < 400000 && /^[A-Za-z0-9+/=]*$/.test(x.peaks));
    if (items.length) await db.upsert('app_track_peaks', items.map((x) => ({ track_id: Number(x.id), peaks: x.peaks, version: 1, tune: typeof x.tune === 'string' && x.tune.length < 100000 && /^[A-Za-z0-9+/=]*$/.test(x.tune) ? x.tune : '', file: String(x.file || '').slice(0, 300), seconds: Number(x.seconds) || 0, made_at: new Date().toISOString() })), { onConflict: 'track_id', returning: false });
    return reply({ ok: true, saved: items.length });
  }
  // What the points and the tune say, told after the post is out so it never waits for them.
  if (path === '/api/app/contentid/heard' && method === 'POST') {
    const mode = await rightsMode(db); let kept = 0;
    for (const it of ((await body(request)).items || []).slice(0, 100)) if (KINDS[it.kind] && it.heard && await heardIn(db, { kind: it.kind, id: Number(it.id), heard: it.heard, mode })) kept++;
    return reply({ ok: true, kept });
  }
  if (path === '/api/app/contentid/words' && method === 'POST') return hearWords({ id: Number(url.searchParams.get('id')) || 0, request, env, db, reply, fail: (m, s) => reply({ error: m }, s) });
  if (path === '/api/app/contentid/results' && method === 'POST') {
    const items = ((await body(request)).items || []).slice(0, 300);
    let linked = 0; const mode = await rightsMode(db);
    for (const it of items) {
      const id = Number(it.id); const k = KINDS[it.kind];
      if (!id || !k) continue;
      const row = (await db.select(k.table, 'select=id,account_id,track_id,matched_track_id,poster_path' + (it.kind === 'wave' ? ',visibility,caption,check_rules' : ',caption') + '&id=eq.' + id + '&limit=1').catch(() => []))?.[0];
      if (!row) continue;
      const change = { content_checked_at: new Date().toISOString() };
      if (typeof it.print === 'string' && PRINT.test(it.print)) change.sound_print = it.print;
      // Turned on, the new listening is the one that links.
      // The wave it was heard in has a song of the app in it: that song, so one sound never goes by two names.
      const inWave = !Number(it.trackId) && Number(it.waveId) ? Number((await db.select('app_waves', 'select=matched_track_id&id=eq.' + Number(it.waveId) + '&limit=1').catch(() => []))?.[0]?.matched_track_id) : 0;
      const wanted = mode === 'on' ? null : Number(it.trackId) || inWave || null;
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
      if (fresh) Object.assign(change, { matched_track_id: wanted, match_offset: Number(it.offset) || 0, match_score: Number(it.score) || 0, matched_wave_id: null }); // the song itself, not the wave it was heard in before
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
      if (it.heard) await heardIn(db, { kind: it.kind, id, heard: it.heard, mode }).catch(() => {});
      if (it.kind === 'wave') await settleWave(db, id, env).catch(() => {});
      // Everything tied to this wave's sound goes to the song with it.
      if (fresh && it.kind === 'wave') await Promise.all(Object.values(KINDS).map((x) => db.update(x.table, 'matched_wave_id=eq.' + id + '&matched_track_id=is.null&track_id=is.null', { matched_track_id: wanted, match_offset: 0, match_score: change.match_score, matched_wave_id: null }, { returning: false }).catch(() => {})));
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
