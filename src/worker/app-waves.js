// LuKa Waves (/api/app/w/*): short vertical videos like TikTok. Anyone with an account posts
// (as themselves, or as their artist page when they use the app as the artist). A wave keeps its
// video and, apart from it, the trdd it plays (which one, from which second, how loud): the song is
// never burnt into the video, so every wave that uses a trdd counts for it and leads to it.
//
// For You ranks recent waves by how people watched them (finished, liked, saved, shared,
// commented) against how often they were shown, a little for being new, more for people you
// follow, and leaves out what you watched in the last days or marked "not interested".

import { fileLink } from './closed-files.js';
import { makeSmall } from './small-pictures.js';
import { createSupabaseStorage } from './supabase-db.js';
import { followedAmong, followersAmong, followersOf } from './ties.js';
import { badge } from './badge.js';
import { stitchesOf, stitchIn } from './stitch.js';
import { cleanPicture, lookForStickers } from './wave-stickers.js';
import { linkCard } from './link-card.js';
import { WAVE_FACE, waveFace } from './faces.js';
import { handleWaveIdentity, waveNames } from './wave-identity.js';
import { dropPictures, gifStop } from './old-pictures.js';
import { likeName, mentionsOf } from './names.js';
import { byName, plain, saysIt, tagFits } from './find-names.js';
import { blockersOf, lockedOnes, nobody, pausedOnes, sure } from './blocks.js';
import { bannedOnes, handlePower, powersFor } from './powers.js';
import { less, theirLikes, theirsIn, theirsOn } from './out-of-sight.js';
import { fullFor, handleFull } from './full-access.js';
import { withHeld } from './full-waves.js';
import { joinsIn, meanwhile, MOST_FILES } from './join-files.js';
import { handleSystemNotes, systemNote, systemNow } from './system-notes.js';
import { settleWave, verdict } from './wave-gate.js';
import { judge, logLook, noteStrike, restingUntil, storyLooked } from './judge.js';
import { originalsFor, soundsByWave, soundToUse } from './original-sounds.js';
import { filteredBy } from './comment-filter.js';
import { whoSees } from './wave-seen-by.js';
import { findWaves } from './vectors.js';
import { cityOf, cityPicked, fromCity, handleReposts, withNudge } from './wave-reposts.js';
import { cleanSteps, highlightSet, noteReshares, storyFor, storySticker, storyViewers } from './story-activity.js';
import { handleStoryComment, handleStorySaid, storyWords } from './story-comments.js';
import { chainSticker, joinChain, openChain } from './story-chains.js';
import { bestTimes } from './best-times.js';
import { handlePartners, invitePartners, partnersOf, sharedWaves } from './wave-partners.js';
import { consumeRateLimit } from './rate-limit.js';
import { openSongs, songFor } from './song-gate.js';
import { carried, dressed, extraEdits, FILTER_KEYS, handleWavesMore, TEXT_MOVES } from './waves-more.js';
import { putTogether, qualityOf, tasteSay } from './waves-rank.js';
import { switchOn } from './app-config.js';
import { shutLive, tellLive } from './live-notes.js';
import { handleNotes } from './wave-notes.js';
import { handleAffiliates } from './affiliates.js';
import { handleAbout } from './account-about.js';
import { handleArtistMusic, soundFirst } from './artist-music.js';
import { handleAppeals } from './wave-appeals.js';
import { handleSoundDispute } from './rights.js';
import { handleMuted } from './muted.js';
import { handleRestricts, isRestricted, restrictedBy } from './restricts.js';
import { bellOn, handleBells } from './bells.js';
import { handleTranslate } from './translate.js';
import { profileLook } from './judge.js';
import { isOfficial, labelsOf, specialOnes } from './labels.js';
import { noticeOf, noticesOf, takersOf } from './requests.js';

// A heavy video goes up in at most this many pieces (40 MB each).
const BIG_PARTS = 16;
async function kickWorkflowFile(env, file) {
  if (!env.GITHUB_DISPATCH_TOKEN) return;
  await fetch('https://api.github.com/repos/' + (env.GITHUB_REPO || 'f7ly/luka-website') + '/actions/workflows/' + file + '/dispatches', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env.GITHUB_DISPATCH_TOKEN, accept: 'application/vnd.github+json', 'user-agent': 'luka-studio', 'content-type': 'application/json' },
    body: JSON.stringify({ ref: 'main' }),
  }).catch(() => {});
}

// Content ID's check: each run takes every video waiting (anything missed is started within 5 minutes).
let contentIdKicked = 0;
async function kickContentId(env, wait = false) {
  if (!env.GITHUB_DISPATCH_TOKEN || Date.now() - contentIdKicked < 20e3) return;
  contentIdKicked = Date.now();
  await fetch('https://api.github.com/repos/' + (env.GITHUB_REPO || 'f7ly/luka-website') + '/actions/workflows/content-id.yml/dispatches', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env.GITHUB_DISPATCH_TOKEN, accept: 'application/vnd.github+json', 'user-agent': 'luka-studio', 'content-type': 'application/json' },
    body: JSON.stringify({ ref: 'main', inputs: { more: '0', ...(wait ? { wait: 'yes' } : {}) } }),
  }).catch(() => {});
}

const reply = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});
const fail = (message, status = 400) => reply({ error: message }, status);
const text = (value, max) => String(value ?? '').trim().slice(0, max);
async function body(request) { try { return (await request.json()) ?? {}; } catch { return {}; } }
const nums = (list, key) => [...new Set((list || []).map((r) => Number(r[key])).filter(Boolean))];
const num = (v, lo, hi, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

const WAVE_COLUMNS = 'id,stitch,alt,kind,account_id,artist_id,matched_track_id,video_path,poster_path,caption,track_id,sound_start,sound_volume,video_volume,duration,width,height,views,completes,watch_seconds,likes,comments,saves,shares,allow_comments,status,visibility,tags,title,location,media,overlays,ai,allow_download,allow_reuse,removed_at,edits,pinned_at,reply_comment_id,poll,people,people_asked,words,words_show,created_at';
const MAX_SECONDS = 60;
const PAGE = 8;
/** What's picked in the app itself (switches, text size, language, crossfade, quiet hours), so it's there on another phone too. */
const appPrefs = (p) => {
  const out = {}; if (p.flags && typeof p.flags === 'object') out.flags = Object.fromEntries(Object.entries(p.flags).filter(([k, v]) => /^[a-zA-Z]{2,30}$/.test(k) && typeof v === 'boolean').slice(0, 60));
  if (p.lang === 'ar' || p.lang === 'en') out.lang = p.lang;
  if (Number(p.size) >= 1 && Number(p.size) <= 1.3) out.size = Number(p.size);
  if (Number(p.fade) >= 0 && Number(p.fade) <= 12) out.fade = Number(p.fade);
  const hour = (h) => Number.isInteger(h) && h >= 0 && h < 24; out.quiet = p.quiet && hour(p.quiet.from) && hour(p.quiet.to) && p.quiet.from !== p.quiet.to ? { from: p.quiet.from, to: p.quiet.to } : null;
  return out;
};
/** The end of an uploaded file's name: only who is given its address finds it. */
const unguessable = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (n) => 'abcdefghijklmnopqrstuvwxyz234567'[n % 32]).join('');

// ---------- For You candidates, ranked ahead of time (every hour) ----------
// Ranking every wave for every request does not grow with the app: once an hour the best waves of the
// last 120 days are picked (how people watched them overall, and how they did in the last day, so a
// rising wave comes up fast), and the newest ones are kept aside so new makers are always seen. Each
// For You page then ranks only these few hundred for the viewer.
// For You in three versions, each giving more weight to something else: v1 is balanced, v2 goes by how
// long people watch and by your own taste, v3 brings more new waves and new makers. Each person stays
// on one version, every watch is kept with it, and once there are enough watches the version people
// watch longest goes to most of them (the others keep a share, so a change is always noticed).
export const FEED_VERSIONS = {
  v1: { quality: 1, watch: 1, fresh: 1, taste: 1, close: 1, mix: 1 },
  v2: { quality: 0.8, watch: 2.2, fresh: 0.7, taste: 1.5, close: 1, mix: 0.7 },
  v3: { quality: 0.8, watch: 1, fresh: 1.7, taste: 0.9, close: 0.7, mix: 1.8 },
};
const FEED_BEST = 'wave_feed_best';
const ENOUGH_VIEWS = 300;
let bestMemo = { at: 0, value: null };
async function bestFeed(db) {
  if (Date.now() - bestMemo.at < 10 * 60e3) return bestMemo.value;
  const v = ((await db.select('settings', 'select=value&key=eq.' + FEED_BEST + '&limit=1').catch(() => [])) || [])[0]?.value || null;
  bestMemo = { at: Date.now(), value: FEED_VERSIONS[v] ? v : null };
  return bestMemo.value;
}
const feedVersion = (who, best) => {
  let h = 7; for (const ch of String(who)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const names = Object.keys(FEED_VERSIONS);
  if (best && h % 10 < 7) return best;
  return names[(h >>> 4) % names.length];
};
/** Compares the versions over the last two weeks (hourly, with the ranking). */
export async function chooseFeed(db) {
  const rows = (await db.rpc('app_wave_algo_stats', { p_days: 14 }).catch(() => [])) || [];
  if (Object.keys(FEED_VERSIONS).some((k) => Number(rows.find((r) => r.algo === k)?.views || 0) < ENOUGH_VIEWS)) return null;
  const best = rows.filter((r) => FEED_VERSIONS[r.algo]).map((r) => [r.algo, Number(r.watched) + Number(r.finished) * 0.5]).sort((a, b) => b[1] - a[1])[0][0];
  await db.upsert('settings', [{ key: FEED_BEST, value: best }], { onConflict: 'key', returning: false });
  return best;
}
const RANK_KEY = 'wave_rank';
let rankMemo = { at: 0, value: null };

export async function rankWaves(db) {
  const since = new Date(Date.now() - 120 * 864e5).toISOString();
  const [rows, day] = await Promise.all([
    db.select('app_waves', 'select=id,views,completes,watch_seconds,likes,comments,saves,shares,duration,created_at&status=eq.live&or=(visibility.is.null,visibility.neq.me)&created_at=gte.' + since + '&order=created_at.desc&limit=5000').then((r) => r || []),
    db.rpc('app_wave_recent_stats', { p_hours: 24 }).then((r) => r || []).catch(() => []),
  ]);
  const lastDay = new Map(day.map((r) => [Number(r.wave_id), r]));
  const now = Date.now();
  const round = (n) => Math.round(n * 1000) / 1000;
  const scored = rows.map((w) => {
    const id = Number(w.id);
    const shown = Number(w.views) || 0;
    const good = (Number(w.completes) || 0) * 3 + (Number(w.likes) || 0) * 4 + (Number(w.saves) || 0) * 5 + (Number(w.shares) || 0) * 6 + (Number(w.comments) || 0) * 3;
    const quality = (good + 2) / (shown + 6);
    const watch = shown ? Math.min(1, (Number(w.watch_seconds) || 0) / shown / Math.max(3, Number(w.duration) || 15)) : 0.5;
    const d = lastDay.get(id);
    const rising = d ? Math.min(1.5, Math.log1p(Number(d.views) || 0) * 0.25 + ((Number(d.finished) || 0) / Math.max(1, Number(d.views) || 0)) * 0.6) : 0;
    const days = (now - Date.parse(w.created_at)) / 864e5;
    return [id, round(quality * 2 + watch * 0.8 + rising + 0.8 / (1 + days / 10)), round(rising)];
  }).sort((a, b) => b[1] - a[1]);
  const value = { at: new Date().toISOString(), top: scored.slice(0, 500), fresh: rows.slice(0, 150).map((w) => Number(w.id)) };
  await db.upsert('settings', [{ key: RANK_KEY, value: JSON.stringify(value) }], { onConflict: 'key', returning: false });
  rankMemo = { at: Date.now(), value };
  await chooseFeed(db).catch(() => {});
  return value;
}

/** Waves deleted more than 30 days ago, and ones against the rules nobody deleted in a week, leave for
 *  good with their files (unless another wave or story uses their sound). Hourly, a few at a time. */
export async function cleanWaves(db, storage) {
  const month = encodeURIComponent(new Date(Date.now() - 31 * 864e5).toISOString()), week = encodeURIComponent(new Date(Date.now() - 7 * 864e5).toISOString());
  const off = await bannedOnes(db).catch(() => null); if (!off) return 0;
  const rows = (await db.select('app_waves', 'select=id,video_path,poster_path,media,own_sound_path,edits&or=(and(status.eq.removed,removed_at.lt.' + month + '),and(status.eq.blocked,created_at.lt.' + week + '))' + (off.size ? '&account_id=not.in.(' + [...off].join(',') + ')' : '') + '&order=id.asc&limit=500').catch(() => [])) || [];
  if (!rows.length) return 0;
  const ids = rows.map((r) => Number(r.id)).join(',');
  const [a, b] = await Promise.all([
    db.select('app_waves', 'select=sound_wave_id,matched_wave_id&or=(sound_wave_id.in.(' + ids + '),matched_wave_id.in.(' + ids + '))&limit=1000'),
    db.select('app_stories', 'select=matched_wave_id&matched_wave_id=in.(' + ids + ')&limit=1000'),
  ]);
  const used = new Set([...nums(a, 'sound_wave_id'), ...nums(a, 'matched_wave_id'), ...nums(b, 'matched_wave_id')]);
  // One being appealed stays until somebody has looked.
  for (const a of (await db.select('app_wave_appeals', 'select=wave_id&state=eq.waiting&wave_id=in.(' + ids + ')')) || []) used.add(Number(a.wave_id));
  // (Ones that must stay don't use up the turn of the ones after them.)
  const go = rows.filter((r) => !used.has(Number(r.id))).slice(0, 60);
  if (!go.length) return 0;
  const files = [...new Set(go.flatMap((r) => [r.video_path, r.poster_path, r.own_sound_path, r.edits?.voice?.path, ...(Array.isArray(r.media) ? r.media : [])]).filter((p) => typeof p === 'string' && /^waves\//.test(p)))];
  if (files.length) await storage.removeMany(files);
  await db.remove('app_waves', 'id=in.(' + go.map((r) => Number(r.id)).join(',') + ')', { returning: false });
  return go.length;
}

/** The photos put on a story as stickers. */
const photosOf = (s) => (Array.isArray(s?.stickers) ? s.stickers : []).filter((k) => k?.type === 'photo' && k.path).map((k) => k.path);
/** Stories are kept for their maker after their 24 hours (the archive) for 30 days, and for good once
 *  they're in a highlight; after that (and taken down ones, a day later) files and rows go. Hourly. */
export async function cleanStories(db, storage) {
  const removed = new Date(Date.now() - 864e5).toISOString();
  const archived = new Date(Date.now() - 31 * 864e5).toISOString();
  const off = await bannedOnes(db).catch(() => null); if (!off) return 0; // Nothing of theirs is deleted meanwhile.
  const page = async (from) => (await db.select('app_stories', 'select=id,account_id,media_path,poster_path,drawing_path,stickers&or=(expires_at.lt.' + encodeURIComponent(archived) + ',and(status.eq.removed,expires_at.lt.' + encodeURIComponent(removed) + '))' + (off.size ? '&account_id=not.in.(' + [...off].join(',') + ')' : '') + '&order=id.asc&limit=300&offset=' + from).catch(() => [])) || [];
  // Those in a highlight stay, and don't use up the turn of the ones after them. If it can't be told which are, nothing goes.
  let rows = [];
  for (let from = 0; !rows.length && from < 6000; from += 300) {
    const old = await page(from); if (!old.length) return 0;
    const kept = new Set(((await db.select('app_story_highlight_items', 'select=story_id&story_id=in.(' + old.map((r) => Number(r.id)).join(',') + ')')) || []).map((r) => Number(r.story_id)));
    rows = old.filter((r) => !kept.has(Number(r.id))); if (old.length < 300) break;
  }
  if (!rows.length) return 0;
  const files = [...new Set(rows.flatMap((r) => [r.media_path, r.poster_path, r.drawing_path, ...photosOf(r)]).filter(Boolean))];
  if (files.length) await storage.removeMany(files).catch(() => {});
  await db.remove('app_stories', 'id=in.(' + rows.map((r) => Number(r.id)).join(',') + ')', { returning: false }).catch(() => {});
  return rows.length;
}

/** Scheduled waves whose time has come go live (every 5 minutes); each maker is told. */
export async function publishScheduled(db, env = null) {
  const now = new Date().toISOString();
  // (A banned account's wait until it's let back in.)
  const off = await bannedOnes(db).catch(() => new Set());
  const due = ((await db.select('app_waves', 'select=id,account_id,poster_path&status=eq.scheduled&big_parts=is.null&publish_at=lte.' + encodeURIComponent(now) + '&limit=200').catch(() => [])) || []).filter((w) => !off.has(Number(w.account_id)));
  for (const w of due) {
    await db.update('app_waves', 'id=eq.' + Number(w.id) + '&status=eq.scheduled', { status: 'checking', publish_at: null, created_at: new Date().toISOString(), tell_out: true }, { returning: false }).catch(() => {});
    // (Its maker is told it's posted by the gate, once it really is out: wave-gate.js.)
    await settleWave(db, Number(w.id), env).catch(() => null);
  }
  return due.length;
}

/** Forgets the ranking held in memory (tests start each case from nothing). */
export const forgetRank = () => { rankMemo = { at: 0, value: null }; bestMemo = { at: 0, value: null }; };

async function readRank(db) {
  if (rankMemo.value && Date.now() - rankMemo.at < 5 * 60e3) return rankMemo.value;
  try {
    const value = JSON.parse(((await db.select('settings', 'select=value&key=eq.' + RANK_KEY + '&limit=1')) || [])[0]?.value || 'null');
    // Older than a few hours (the hourly run stopped): not used, so For You never goes stale.
    if (value?.top && Date.now() - Date.parse(value.at) < 6 * 36e5) { rankMemo = { at: Date.now(), value }; return value; }
  } catch { /* none yet */ }
  return null;
}

/** Lets people in who asked to follow a private account. */
export async function acceptFollows(db, owner, asked) {
  const people = asked.filter((r) => !r.artist_id).map((r) => ({ follower_id: Number(r.requester_id), followee_id: owner }));
  const fans = asked.filter((r) => r.artist_id).map((r) => ({ listener_id: Number(r.requester_id), artist_id: Number(r.artist_id) }));
  if (people.length) await db.upsert('app_people_follows', people, { onConflict: 'follower_id,followee_id', returning: false });
  if (fans.length) await db.upsert('app_follows', fans, { onConflict: 'listener_id,artist_id', returning: false });
}

/** Comments read at once: all of them up to this many, else this many threads a page. */
const COMMENTS_FEW = 500; const COMMENTS_PAGE = 150;

/** The theme someone wears, for a friend looking at their profile: only when they let friends see it. */
async function themeFor(db, me, owner) {
  const t = (await db.select('app_listeners', 'select=theme&id=eq.' + owner + '&limit=1').catch(() => null))?.[0]?.theme;
  if (!t?.show || !nums(await db.rpc('app_friend_ids', { p_me: me }).catch(() => []), 'id').includes(owner)) return null;
  return { id: t.id, ...(t.color ? { color: t.color } : {}), ...(t.art ? { art: t.art } : {}) };
}

export async function handleWaves(request, env, url, ctx, { db, listenerFrom, mediaUrl: media, handleTaken, wipe = async () => {}, music = {}, bump: bumpSongs = async () => {} }) {
  const path = url.pathname;
  if (!path.startsWith('/api/app/w/')) return null;
  const method = request.method;
  const mediaUrl = (v) => media(env, url, v);
  const viewer = request.headers.get('authorization') ? await listenerFrom(request, db).catch(() => null) : null;
  const me = viewer ? Number(viewer.id) : 0;
  const device = text(request.headers.get('x-luka-device'), 80);
  // Through LuKa's own address: Cloudflare keeps each file near the viewer (storage itself is far away).
  const publicFile = (p) => (p ? url.origin + fileLink(p) : '');
  // Automatic check of pictures and words posted for everyone, like big apps do (see judge.js).
  const lookAt = async (paths, words, about) => {
    let seen = { done: false, hits: [], maybe: [], scores: {} };
    try {
      const images = [];
      for (const p of paths.filter(Boolean).slice(0, 12)) {
        if (p.startsWith('data:image/jpeg;base64,')) { images.push(p); continue; }
        const r = await createSupabaseStorage(env).download(p);
        if (!r.ok) continue;
        const bytes = new Uint8Array(await r.arrayBuffer());
        if (!bytes.length || bytes.length > 5e6) continue;
        let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        images.push('data:' + (r.headers.get('content-type') || 'image/jpeg').split(';')[0] + ';base64,' + btoa(bin));
      }
      // A picture that couldn't be read isn't a picture that's fine.
      if (images.length || !paths.filter(Boolean).length) seen = await judge(env, images, words, db, me);
    } catch { /* not looked at */ }
    if (about) await logLook(db, { ...about, account: me, seen, result: !seen.done ? 'failed' : seen.hits.length ? 'down' : seen.maybe.length && about.kind !== 'comment' ? 'held' : 'ok' });
    return seen;
  };
  // At the gate: a wave's cover (or photos) and words, looked at now; a video's own pictures and sound by the workflow.
  const atGate = async (w) => {
    const photo = w.kind === 'photo';
    const seen = await lookAt(photo ? [w.video_path, ...(w.media || [])] : [w.poster_path || w.video_path].filter((p) => /\.(jpe?g|png|webp|heic)$/.test(p)), [w.caption, w.alt, ...(w.overlays || []).map((o) => o.text), ...(w.words || []).map((l) => l.w), w.title, w.poll?.question, ...(w.poll?.options || [])].filter(Boolean).join(' '), { kind: 'wave', ref: Number(w.id) });
    // (A video's own pictures may have been looked at first: 'fine so far' never replaces what was found.)
    const said = verdict(seen, photo ? 'ok' : 'cover');
    if (seen.done) await db.update('app_waves', 'id=eq.' + Number(w.id) + (said === 'cover' ? '&check_rules=is.null' : ''), { check_rules: said }, { returning: false });
    await settleWave(db, Number(w.id), env);
  };
  // Words changed after posting are held to the same rules before they're kept: { stop } what to answer when they break
  // them, { maybe } what's doubtful about them.
  const lookAtWords = async (words, ref) => {
    const said = words.filter(Boolean).join(' '); if (!said) return {};
    const seen = await judge(env, [], said, db, me);
    await logLook(db, { kind: 'edit', ref, account: me, seen, result: !seen.done ? 'failed' : seen.hits.length ? 'refused' : seen.maybe.length ? 'held' : 'ok' });
    return seen.hits.length ? { stop: fail('Some words here break the community rules.', 400) } : seen.maybe.length ? { maybe: 'maybe:' + seen.maybe.join(',') } : {};
  };
  const mediaOf = (c) => (c && c.media_kind && c.media_path ? { kind: c.media_kind, path: c.media_path, url: publicFile(c.media_path), width: Number(c.media_w) || 0, height: Number(c.media_h) || 0, seconds: Number(c.media_seconds) || 0 } : null);

  // (A read that fails here fails the page: the phone then keeps what it had, instead of a nameless person.)
  // Who posted: the artist page when posted as the artist, otherwise the person.
  const authors = async (rows) => {
    const people = nums(rows, 'account_id');
    const pages = nums(rows, 'artist_id');
    const [listeners, artists, mine, myArtists] = await Promise.all([
      people.length ? db.select('app_listeners', 'select=id,name,username,avatar_url,verified&id=in.(' + people.join(',') + ')').then((r) => r || []) : [],
      pages.length ? db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner' + WAVE_FACE + '&id=in.(' + pages.join(',') + ')').then((r) => (r || []).map(waveFace)) : [],
      me && people.length ? db.select('app_people_follows', 'select=followee_id&follower_id=eq.' + me + '&followee_id=in.(' + people.join(',') + ')').then((r) => r || []).catch(() => []) : [],
      me && pages.length ? db.select('app_follows', 'select=artist_id&listener_id=eq.' + me + '&artist_id=in.(' + pages.join(',') + ')').then((r) => r || []).catch(() => []) : [],
    ]);
    const follows = new Set(nums(mine, 'followee_id'));
    const followsArtist = new Set(nums(myArtists, 'artist_id'));
    const L = new Map(listeners.map((p) => [Number(p.id), p]));
    const A = new Map(artists.map((a) => [Number(a.id), a]));
    return (w) => {
      const a = w.artist_id ? A.get(Number(w.artist_id)) : null;
      if (a) return { id: Number(w.account_id), artistId: Number(a.id), name: a.name, username: a.username || '', avatar: mediaUrl(a.avatar_url || ''), verified: badge(a), owner: Boolean(Number(a.owner)), following: followsArtist.has(Number(a.id)) };
      const p = L.get(Number(w.account_id)) || {};
      return { id: Number(w.account_id), name: p.name || '', username: p.username || '', avatar: mediaUrl(p.avatar_url || ''), verified: badge(p), following: follows.has(Number(w.account_id)) };
    };
  };
  // What the viewer did on these waves (liked, saved).
  const marks = async (ids) => {
    if (!me || !ids.length) return { liked: new Set(), saved: new Set(), reposted: new Set() };
    const [l, s, r] = await Promise.all([
      db.select('app_wave_likes', 'select=wave_id&account_id=eq.' + me + '&wave_id=in.(' + ids.join(',') + ')').catch(() => []),
      db.select('app_wave_saves', 'select=wave_id&account_id=eq.' + me + '&wave_id=in.(' + ids.join(',') + ')').catch(() => []),
      db.select('app_wave_reposts', 'select=wave_id&account_id=eq.' + me + '&wave_id=in.(' + ids.join(',') + ')').catch(() => []),
    ]);
    return { liked: new Set(nums(l, 'wave_id')), saved: new Set(nums(s, 'wave_id')), reposted: new Set(nums(r, 'wave_id')) };
  };
  const storyOwner = (s) => (s.artist_id ? 'a' + Number(s.artist_id) : 'p' + Number(s.account_id));
  // Which of these makers have a story up for everyone that you may watch: 'new' or 'seen'.
  const storyRings = async (list) => {
    const people = nums(list, 'account_id'); const out = new Map();
    if (!me || !people.length) return out;
    const up = (await db.select('app_stories', 'select=id,account_id,artist_id&status=eq.live&audience=eq.everyone&expires_at=gt.' + encodeURIComponent(new Date().toISOString()) + '&account_id=in.(' + people.join(',') + ')&limit=500').catch(() => [])) || [];
    if (!up.length) return out;
    const owners = nums(up, 'account_id');
    const [blocked, hidden, conf, f, seen] = await Promise.all([blockedWith(), sure(() => db.select('app_story_hidden', 'select=owner_id&viewer_id=eq.' + me + '&owner_id=in.(' + owners.join(',') + ')')).then((r) => new Set(nums(r, 'owner_id'))), settingsOf(owners), myFollows(),
      db.select('app_story_views', 'select=story_id&account_id=eq.' + me + '&story_id=in.(' + nums(up, 'id').join(',') + ')').then((r) => new Set(nums(r, 'story_id'))).catch(() => new Set())]);
    for (const s of up) {
      const o = Number(s.account_id); if (blocked.has(o) || hidden.has(o) || (o !== me && conf(o).private && !letIn(f, o, s.artist_id))) continue;
      const key = storyOwner(s); if (out.get(key) !== 'new') out.set(key, o === me || seen.has(Number(s.id)) ? 'seen' : 'new');
    }
    return out;
  };
  const shape = async (rows) => {
    const list = (rows || []).filter(Boolean);
    const [stitched, who, did, conf, answers, extra, together, rings, originals, theirs] = await Promise.all([stitchesOf(list, { db, me, authors, settingsOf, blockedWith, publicFile }), authors(list), marks(list.map((w) => Number(w.id))), settingsOf(list.map((w) => w.account_id)), answeredComments(list), dressed(list, { db, me, faces, nums, blockedWith }), partnersOf(db, list.map((w) => Number(w.id)), me, { faces, blockedWith }), storyRings(list), originalsFor(db, list, { me, authors, publicFile, nums, settingsOf }), blockedWith().then((off) => theirsIn(db, off, list.map((w) => w.id)))]);
    const noLikes = (w) => conf(w.account_id).hide_likes && Number(w.account_id) !== me;
    return list.map((w) => ({
      id: Number(w.id),
      kind: w.kind === 'photo' ? 'photo' : 'video',
      video: publicFile(w.video_path),
      poster: publicFile(w.poster_path),
      caption: w.caption || '', ...(w.alt ? { alt: w.alt } : {}),
      trackId: w.track_id ? Number(w.track_id) : null,
      // Found by Content ID: the song heard in the wave's own sound (shown, not played on top).
      matchedTrackId: !w.track_id && w.matched_track_id ? Number(w.matched_track_id) : null,
      ...(!w.track_id && !w.matched_track_id && originals.has(Number(w.id)) ? { original: originals.get(Number(w.id)) } : {}),
      soundStart: Number(w.sound_start) || 0,
      soundVolume: Number(w.sound_volume ?? 1),
      videoVolume: Number(w.video_volume ?? 1),
      duration: Number(w.duration) || 0,
      width: Number(w.width) || 0,
      height: Number(w.height) || 0,
      views: Number(w.views) || 0,
      // Their setting: how many liked it is only for them.
      ...(noLikes(w) ? { likes: 0, likesHidden: true } : { likes: less(w.likes, theirs(w.id).likes) }),
      comments: less(w.comments, theirs(w.id).comments),
      saves: less(w.saves, theirs(w.id).saves),
      shares: Number(w.shares) || 0,
      allowComments: w.allow_comments !== false,
      visibility: w.visibility || 'everyone',
      tags: w.tags || [],
      ...(w.words?.length ? { words: w.words, wordsShow: Boolean(w.words_show) } : {}),
      title: w.title || '', location: w.location || '', ai: Boolean(w.ai), allowReuse: w.allow_reuse !== false, pinned: Boolean(w.pinned_at),
      photos: w.kind === 'photo' ? [publicFile(w.video_path), ...(w.media || []).map(publicFile)] : [],
      overlays: Array.isArray(w.overlays) ? w.overlays : [],
      edits: w.edits && typeof w.edits === 'object' ? (w.edits.voice?.path ? { ...w.edits, voice: { url: publicFile(w.edits.voice.path), from: w.edits.voice.from || 0, seconds: w.edits.voice.seconds || 0, volume: w.edits.voice.volume ?? 1 , ...(w.edits.voice.effect ? { effect: w.edits.voice.effect } : {}) } } : w.edits) : {},
      at: w.created_at,
      // With a story up: a ring around them (coloured while there's something new).
      author: { ...who(w), ...(rings.has(storyOwner(w)) ? { story: rings.get(storyOwner(w)) } : {}), ...(conf(w.account_id).background_path ? { behind: conf(w.account_id).background_path.startsWith('/') ? url.origin + conf(w.account_id).background_path : publicFile(conf(w.account_id).background_path) } : {}) },
      liked: did.liked.has(Number(w.id)),
      saved: did.saved.has(Number(w.id)),
      reposted: did.reposted.has(Number(w.id)), ...(less(w.reposts, theirs(w.id).reposts) ? { reposts: less(w.reposts, theirs(w.id).reposts) } : {}),
      // A private account's waves aren't passed on.
      ...(conf(w.account_id).private && Number(w.account_id) !== me ? { noRepost: true } : {}),
      mine: Boolean(me && Number(w.account_id) === me),
      // Only its maker sees it yet (being checked), or any more (against the rules).
      ...(me && Number(w.account_id) === me && ['checking', 'processing', 'blocked', 'review'].includes(w.status) ? { state: w.status === 'processing' ? 'checking' : w.status } : {}),
      // Hidden or banned: only the app's own account finds it.
      ...(isOfficial(me) && Number(w.account_id) !== me && ['hidden', 'removed'].includes(w.status) ? { state: w.status === 'hidden' ? 'hidden' : 'banned' } : {}),
      allowDownload: conf(w.account_id).downloads !== false && w.allow_download !== false,
      replyTo: answers.get(Number(w.reply_comment_id)) || null,
      // The poll on it, who's tagged, and the playlist it's in (only when it has them).
      ...extra(w),
      ...stitched(w),
      // Made with others: who shares it, or whether you're asked to.
      ...together(Number(w.id), Number(w.account_id)),
    }));
  };
  // The comment a wave answers (Reply with a wave): who wrote it and what it says, shown on the wave.
  const answeredComments = async (list) => {
    const ids = nums(list, 'reply_comment_id');
    if (!ids.length) return new Map();
    const rows = (await db.select('app_wave_comments', 'select=id,wave_id,account_id,body&hidden=not.is.true&id=in.(' + ids.join(',') + ')').catch(() => [])) || [];
    const [face, shut] = await Promise.all([faces(rows.map((c) => c.account_id)), blockedWith()]);
    return new Map(rows.filter((c) => !shut.has(Number(c.account_id))).map((c) => { const p = face(c.account_id); return [Number(c.id), { id: Number(c.id), waveId: Number(c.wave_id), name: p?.name || '', avatar: p?.avatar || '', text: String(c.body || '').slice(0, 150) }]; }));
  };
  // Who of the people you follow reposted or liked these waves, up to three faces each, and your own note with a repost:
  // one question to the database, beside shape() instead of after it.
  const lineOf = async (ids) => {
    if (!me || !ids.length) return new Map();
    const face = ({ avatar, ...p }) => ({ id: Number(p.id), ...(p.artistId ? { artistId: Number(p.artistId) } : {}), name: p.name || '', avatar: mediaUrl(avatar || ''), ...(p.note ? { note: p.note } : {}) });
    const rows = (await db.rpc('app_repost_line', { p_me: me, p_ids: ids }).catch(() => [])) || [];
    return new Map(rows.map((r) => [Number(r.wave_id), { ...(r.reposted?.length ? { repostedBy: r.reposted.map(face), repostedCount: Number(r.n) } : {}), ...(r.liked?.length ? { likedBy: r.liked.map(face) } : {}), ...(r.note ? { myNote: r.note } : {}) }]));
  };
  const dress = async (rows) => {
    const [waves, line] = await Promise.all([shape(rows), lineOf((rows || []).filter(Boolean).map((w) => Number(w.id)))]);
    return waves.map((w) => (line.has(w.id) ? { ...w, ...line.get(w.id) } : w));
  };
  const live = 'status=eq.live';
  // Anywhere anyone could come across a wave (For You, Explore, search, hashtags, sounds, places): the database itself says
  // which ones are for everyone, from accounts that aren't private, so the rest never leave it, not even your own.
  const shownToAll = 'status=eq.live&explore=is.true';
  // Privacy, like TikTok: each account's settings, who the viewer follows, and whether a wave may be
  // shown to them (everyone / followers / only me, and private accounts for their followers only).
  const DEFAULTS = { private: false, comments: 'everyone', mentions: 'everyone', messages: 'everyone', duets: 'everyone', story_replies: 'everyone', story_archive: true, story_reshare: true, story_send_on: true, downloads: true, show_liked: false, show_likes: true, filter_words: [], filter_spam: true, show_following: true, viewer_history: false, read_status: true, show_active: true, safe_mode: true, group_adds: 'everyone', hide_unwanted: true, two_step: false, feed_words: [], suggest_me: true, hide_likes: false, tags: 'everyone', tag_approval: false, app_prefs: {} };
  const settingsOf = async (ids) => {
    const list = [...new Set(ids.map(Number).filter(Boolean))];
    const rows = list.length ? ((await sure(() => db.select('app_wave_settings', 'select=*&account_id=in.(' + list.join(',') + ')'))) || []) : [];
    const m = new Map(rows.map((r) => [Number(r.account_id), { ...DEFAULTS, ...r }]));
    return (id) => m.get(Number(id)) || DEFAULTS;
  };
  let followsCache = null;
  const myFollows = () => (followsCache ||= (async () => {
    if (!me) return { people: new Set(), artists: new Set() };
    const [p, a] = await Promise.all([
      db.select('app_people_follows', 'select=followee_id&follower_id=eq.' + me).catch(() => []),
      db.select('app_follows', 'select=artist_id&listener_id=eq.' + me).catch(() => []),
    ]);
    return { people: new Set(nums(p, 'followee_id')), artists: new Set(nums(a, 'artist_id')) };
  })());
  // Whether you follow this account, as itself or as the artist page it runs.
  const letIn = (f, account, artist) => f.people.has(Number(account)) || Boolean(artist && f.artists.has(Number(artist)));
  // Blocking works both ways, like TikTok: neither sees the other's waves, comments or profile, and
  // neither can comment on, mention or follow the other.
  let blocksCache = null;
  const blockedWith = () => (blocksCache ||= (async () => {
    const [off, rows] = await Promise.all([pausedOnes(db, me), me ? sure(() => db.select('app_message_blocks', 'select=blocker_id,blocked_id&or=(blocker_id.eq.' + me + ',blocked_id.eq.' + me + ')')).then((r) => r || []) : []]);
    // (The app's own account: only who it blocked itself.)
    return new Set([...off, ...rows.filter((r) => !isOfficial(me) || Number(r.blocker_id) === me).map((r) => (Number(r.blocker_id) === me ? Number(r.blocked_id) : Number(r.blocker_id)))]);
  })());
  // Almost every page needs who you follow and who's blocked: asked along with its first question, not after it.
  if (me && method === 'GET') { myFollows(); blockedWith().catch(() => {}); }
  // A wave you're allowed to see (live, its privacy lets you, no block between you): the row, or null.
  // Reported already by the same person: it counts once. True when it's a new one.
  const reported = (table, row) => db.insert(table, row, { returning: false }).then(() => true, (problem) => { if (problem?.code === '23505') return false; throw problem; });
  const canSee = async (id) => {
    const w = ((await sure(() => db.select('app_waves', 'select=id,account_id,artist_id,visibility,status,removed_at,allow_comments&id=eq.' + Number(id) + '&limit=1'))) || [])[0];
    if (!w) return null;
    if (Number(w.account_id) === me && me) return w.status === 'removed' ? null : w;
    if (!(await withHeld(db, me, 'wave', [w])).length) return null;
    return (await visible([w])).length ? w : null;
  };
  const mayUnban = async (id) => (await powersFor(db, me, id))?.ban === 'unban';
  // Limits on how often one person (or phone) does something: true when it's still allowed.
  const allowed = async (kind, limit, minutes, target = null) => {
    const who = me ? 'a' + me : device ? 'd' + device : '';
    if (!who) return false;
    const since = new Date(Date.now() - minutes * 60e3).toISOString();
    const q = 'select=id&who=eq.' + encodeURIComponent(who) + '&kind=eq.' + kind + (target != null ? '&target=eq.' + Number(target) : '') + '&created_at=gt.' + since + '&limit=' + limit;
    const rows = (await db.select('app_action_marks', q).catch(() => [])) || [];
    if (rows.length >= limit) return false;
    ctx.waitUntil(db.insert('app_action_marks', { who, kind, target }, { returning: false }).catch(() => {}));
    return true;
  };
  const visible = async (rows) => {
    const list = (rows || []).filter(Boolean);
    if (!list.length) return list;
    const [conf, f, blocked, friendsOf] = await Promise.all([settingsOf(list.map((w) => w.account_id)), myFollows(), blockedWith(),
      list.some((w) => w.visibility === 'friends') && me ? db.select('app_close_friends', 'select=owner_id&friend_id=eq.' + me).then((r) => new Set(nums(r, 'owner_id'))).catch(() => new Set()) : new Set()]);
    return list.filter((w) => {
      if (blocked.has(Number(w.account_id))) return false;
      if (w.visibility === 'friends' && !(me && Number(w.account_id) === me) && !friendsOf.has(Number(w.account_id))) return false;
      if (me && Number(w.account_id) === me) return true;
      const follows = letIn(f, w.account_id, w.artist_id);
      if (w.visibility === 'me') return false;
      if (w.visibility === 'followers' && !follows && !isOfficial(me)) return false;
      if (conf(w.account_id).private && !follows && !isOfficial(me)) return false;
      return true;
    });
  };
  // An account that runs an artist page shows as that artist everywhere in Waves (comments, activity).
  const faces = async (ids) => {
    const list = [...new Set(ids.map(Number).filter(Boolean))];
    if (!list.length) return () => null;
    const [rows, runs] = await Promise.all([
      db.select('app_listeners', 'select=id,name,username,avatar_url,verified&id=in.(' + list.join(',') + ')').then((r) => r || []),
      db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner,account_id' + WAVE_FACE + '&listener_page=eq.0&account_id=in.(' + list.join(',') + ')').then((r) => (r || []).map(waveFace)),
    ]);
    const L = new Map(rows.map((p) => [Number(p.id), p])); const A = new Map(runs.map((a) => [Number(a.account_id), a]));
    return (id) => {
      const a = A.get(Number(id)); const p = L.get(Number(id)) || {};
      return a ? { id: Number(id), artistId: Number(a.id), name: a.name, username: a.username || '', avatar: mediaUrl(a.avatar_url || ''), verified: badge(a), owner: Boolean(Number(a.owner)) }
        : { id: Number(id), name: p.name || '', username: p.username || '', avatar: mediaUrl(p.avatar_url || ''), verified: badge(p) };
    };
  };
  const tagsOf = (caption) => [...new Set([...String(caption || '').matchAll(/#([\p{L}\p{N}_]{1,40})/gu)].map((m) => m[1].toLowerCase()))].slice(0, 20);
  const tellTagged = (to, id, ask) => db.insert('app_alerts', { title: 'You were tagged', body: ((viewer.name || 'Someone') + (ask ? ' wants to tag you in a wave' : ' tagged you in a wave')).slice(0, 140), listener_id: to, link: '/wave?id=' + id }, { returning: false }).catch(() => {});
  // Of these people, the ones who take mentions from you (their setting; never across a block).
  const mayMention = async (ids) => {
    const list = [...new Set(ids.map(Number))].filter((x) => x && x !== me); if (!list.length) return [];
    const [conf, blocked, fol] = await Promise.all([settingsOf(list), blockedWith(), followedAmong(db, me, list).catch(() => new Set())]);
    // ("Followers": the ones who follow them, so I have to be one.)
    return list.filter((to) => !blocked.has(to) && conf(to).mentions !== 'none' && (conf(to).mentions !== 'followers' || fol.has(to)));
  };
  // Tell people they were mentioned, when their settings allow it.
  const mentionAlert = async (textValue, what, link, wave = null, among = null) => {
    const names = mentionsOf(textValue);
    if (!names.length) return;
    const ppl = (await db.select('app_listeners', 'select=id,username&or=(' + names.map((n) => 'username.ilike.' + likeName(n)).join(',') + ')').catch(() => [])) || [];
    // An artist is called by their page's name: whoever runs it is told.
    const pages = (await db.select('app_artists', 'select=account_id&listener_page=eq.0&account_id=not.is.null&or=(' + names.flatMap((n) => ['username.ilike.' + likeName(n), 'wave_username.ilike.' + likeName(n)]).join(',') + ')').catch(() => [])) || [];
    for (const a of pages) if (!ppl.some((p) => Number(p.id) === Number(a.account_id))) ppl.push({ id: Number(a.account_id) });
    const able = await mayMention(ppl.map((p) => p.id)); const may = among && able.length ? await among(able) : able; const sees = wave ? await whoSees(db, wave, may) : null;
    for (const to of may) {
      // (Its own maker always sees it.)
      if (sees && !sees.has(to) && to !== Number(wave.account_id)) continue;
      await db.insert('app_alerts', { title: 'You were mentioned', body: ((viewer?.name || 'Someone') + ' ' + what).slice(0, 140), listener_id: to, link: link || null }, { returning: false }).catch(() => {});
    }
  };
  // (The database now counts by itself from the rows: likes, comments, saves, shares, views. See real_counts.)
  const bump = (wave, field, delta) => db.rpc('app_wave_bump', { p_wave: wave, p_field: field, p_delta: delta }).catch(() => {});

  const power = await handlePower({ path, method, request, db, me, viewer, reply, fail, body, ctx, shut: (id) => shutLive(env, id), bump: bumpSongs });
  if (power) return power;
  const full = await handleFull({ path, method, request, env, ctx, db, me, reply, fail, body, text, mediaUrl, publicFile, handleTaken, shut: (id) => shutLive(env, id), bump: bumpSongs, wipe, music, tagsOf });
  if (full) return full;
  const partner = await handlePartners({ path, method, db, me, viewer, reply, fail, ctx });
  if (partner) return partner;
  // Playlists, polls, tagged people, followed hashtags and trending words.
  const more = await handleWavesMore({ letIn, path, method, url, request, ctx, db, me, viewer, reply, fail, text, body, nums, live, WAVE_COLUMNS, shape, visible, canSee, blockedWith, settingsOf, myFollows, faces, publicFile, num });
  if (more) return more;

  // ---------- Watching (open to everyone) ----------

  { const answer = await handleRestricts({ path, method, db, me, reply, fail, faces, blockedWith }) || await handleMuted({ path, method, db, me, reply, fail, faces, mediaUrl, blockedWith }) || await handleBells({ path, method, db, me, reply, fail }) || await handleTranslate({ path, method, request, env, ctx, me, reply, fail, text, body, allowed }); if (answer) return answer; }
  // Paused: hidden from everyone and signed out everywhere, until it's signed in to again.
  if (path === '/api/app/w/pause' && method === 'POST') {
    if (!me) return fail('Sign in first.', 401);
    await db.upsert('app_paused', [{ account_id: me, paused_at: new Date().toISOString() }], { onConflict: 'account_id', returning: false });
    await db.remove('app_sessions', 'listener_id=eq.' + me, { returning: false });
    return reply({ ok: true });
  }
  // Moving stickers and GIFs for a wave.
  if (path === '/api/app/w/moving' && method === 'GET') return me ? reply(await lookForStickers(env, url, ctx)) : reply({ error: 'Sign in first.' }, 401);
  // Places to pick from: your city (from the connection, never your exact spot), then the ones waves are posted from.
  if (path === '/api/app/w/places' && method === 'GET') {
    const q = text(url.searchParams.get('q'), 40).toLowerCase(); const cf = request.cf || {}; const count = new Map();
    // Only from waves you could open yourself: a private account's places are never given away.
    const rows = await visible((await db.select('app_waves', 'select=location,account_id,artist_id,visibility&' + shownToAll + '&visibility=eq.everyone&location=neq.&order=created_at.desc&limit=600').catch(() => [])) || []);
    for (const r of rows) { const l = String(r.location || '').trim(); if (l && (!q || l.toLowerCase().includes(q))) count.set(l, (count.get(l) || 0) + 1); }
    const here = [cf.city, cf.region].map((x) => String(x || '').trim()).filter((x, i, l) => x && l.indexOf(x) === i && (!q || x.toLowerCase().includes(q)));
    return reply({ here, places: [...count].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })).filter((p) => !here.includes(p.name)).slice(0, 15) });
  }
  if (path === '/api/app/w/link' && method === 'GET') return linkCard({ url, me, reply, fail, ctx, allowed });
  { const answer = await handleAppeals({ path, method, request, db, me, reply, fail, text, body, allowed, publicFile }) || await handleSoundDispute({ path, method, request, db, me, reply, fail, text, body, allowed, publicFile, picture: mediaUrl ? (v) => mediaUrl(v) : (v) => v }); if (answer) return answer; }
  { const answer = await handleNotes({ path, method, request, env, db, me, reply, fail, text, body, faces, blockedWith, settingsOf, myFollows, allowed }); if (answer) return answer; }
  { const answer = await handleReposts({ path, method, request, db, me, reply, fail, body, text, mediaUrl, blockedWith, canSee, allowed, faces, lookAt, ctx, name: viewer?.name || viewer?.username || 'Someone' }); if (answer) return answer; }
  if (path === '/api/app/w/feed' && method === 'GET') {
    // The city's own tab carries its name.
    const picked = url.searchParams.get('tab') === 'city' ? cityPicked(url.searchParams.get('city')) : null;
    const place = picked || cityOf(request); const city = place ? { en: place.en, ar: place.ar } : null;
    const other = url.searchParams.get('tab');
    if (other === 'city' || other === 'community') {
      let before = text(url.searchParams.get('before'), 40); const got = []; let more = true;
      // City: waves that say they're from there. Community: the ones people talk about most this month.
      const said = place ? fromCity(place) : '';
      if (other === 'city' && !said) return reply({ waves: [], city });
      if (other === 'community') {
        if (before) return reply({ waves: [], city });
        const rows = (await sure(() => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&created_at=gte.' + new Date(Date.now() - 45 * 864e5).toISOString() + '&order=comments.desc,shares.desc,likes.desc,created_at.desc&limit=80'))) || [];
        return reply({ waves: await dress((await visible(rows)).slice(0, 40)), city });
      }
      for (let i = 0; i < 4 && got.length < PAGE && more; i++) {
        const rows = (await sure(() => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&or=(' + said + ')' + (before ? '&created_at=lt.' + encodeURIComponent(before) : '') + '&order=created_at.desc&limit=' + PAGE * 2))) || [];
        more = rows.length === PAGE * 2; if (rows.length) before = rows[rows.length - 1].created_at;
        got.push(...(await visible(rows)));
      }
      return reply({ waves: await dress(got.slice(0, PAGE)), city });
    }
    const tab = ['following', 'friends'].includes(url.searchParams.get('tab')) ? url.searchParams.get('tab') : 'foryou';
    const skip = new Set(String(url.searchParams.get('skip') || '').split(',').map(Number).filter(Boolean).slice(0, 300));
    if (tab !== 'foryou') {
      if (!me) return reply({ waves: [], signIn: true });
      const f = await myFollows();
      // Friends (never yours): you follow each other, whichever of your pages it's by, or you're on their Close friends list. All of theirs that you may see.
      const friends = tab === 'friends' ? nums(await db.rpc('app_friend_ids', { p_me: me }).catch(() => []), 'id') : [];
      const pids = tab === 'friends' ? friends : [...f.people]; const aids = tab === 'friends' ? [] : [...f.artists];
      if (!pids.length && !aids.length) return reply({ waves: [] });
      const shared = await sharedWaves(db, pids, 150);
      const or = [pids.length ? 'account_id.in.(' + pids.slice(0, 500).join(',') + ')' : '', aids.length ? 'artist_id.in.(' + aids.slice(0, 500).join(',') + ')' : '', shared.length ? 'id.in.(' + shared.join(',') + ')' : ''].filter(Boolean).join(',');
      // Pages by time. Ones you may not see are left out, so it reads on until a page is full (or there's no more).
      let before = text(url.searchParams.get('before'), 40); const got = []; let more = true;
      for (let i = 0; i < 5 && got.length < PAGE && more; i++) {
        const rows = (await sure(() => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&or=(' + or + ')' + (before ? '&created_at=lt.' + encodeURIComponent(before) : '') + '&order=created_at.desc&limit=' + PAGE * 2))) || [];
        more = rows.length === PAGE * 2;
        if (rows.length) before = rows[rows.length - 1].created_at;
        got.push(...(await visible(rows)).filter((w) => tab !== 'friends' || Number(w.account_id) !== me));
      }
      const page = got.slice(0, PAGE);
      return reply({ waves: await withNudge(db, await dress(page), me), city });
    }
    // For You: what people did with each wave (finished, liked, saved, shared, commented against how
    // often it was shown), what you like (the trdds you like and play, the people whose waves you
    // liked or watched to the end, the ones you follow), a little for being new, room for brand-new
    // waves, and less of people you keep scrolling past.
    const since = new Date(Date.now() - 45 * 864e5).toISOString();
    const recent = new Date(Date.now() - 3 * 864e5).toISOString();
    // "Refresh your For You feed" (Content preferences): what you did before it no longer counts.
    const [prefs, rank, best] = await Promise.all([me ? settingsOf([me]).then((c) => c(me)) : DEFAULTS, readRank(db), bestFeed(db), myFollows(), blockedWith()]);
    const resetAt = Date.parse(prefs.feed_reset_at || '') || 0;
    const month = new Date(Math.max(Date.now() - 30 * 864e5, resetAt)).toISOString();
    const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString();
    const viewerQ = me ? 'account_id=eq.' + me : device ? 'device=eq.' + encodeURIComponent(device) : '';
    // The candidates: the waves ranked ahead of time when there is a fresh ranking (the best of the last
    // months and the newest), else the newest 500.
    if (!rank) ctx?.waitUntil?.(rankWaves(db).catch(() => {}));
    const rankIds = rank ? [...new Set([...rank.top.map((x) => Number(x[0])), ...rank.fresh])] : [];
    const rising = new Map(rank ? rank.top.map((x) => [Number(x[0]), Number(x[2]) || 0]) : []);
    const byIds = async (ids) => {
      const parts = [];
      for (let i = 0; i < ids.length; i += 250) parts.push(ids.slice(i, i + 250));
      return (await Promise.all(parts.map((part) => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&id=in.(' + part.join(',') + ')').then((r) => r || []).catch(() => [])))).flat();
    };
    const [candidates, seen, nope, follows, artistFollows, likedTracks, played, likedWaves, history] = await Promise.all([
      // With a ranking, the waves posted since it ran come too (the newest 60), so a new wave shows at once.
      rank
        ? Promise.all([byIds(rankIds), sure(() => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&order=created_at.desc&limit=60')).then((r) => r || [])])
          .then(([ranked, newest]) => { const have = new Set(ranked.map((w) => Number(w.id))); return [...ranked, ...newest.filter((w) => !have.has(Number(w.id)))]; })
        : sure(() => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&created_at=gte.' + since + '&order=created_at.desc&limit=500')).then((r) => r || []),
      viewerQ ? db.select('app_wave_views', 'select=wave_id&' + viewerQ + '&created_at=gte.' + recent + '&limit=1500').then((r) => r || []).catch(() => []) : [],
      me ? db.select('app_wave_not_interested', 'select=wave_id&account_id=eq.' + me).then((r) => r || []).catch(() => []) : [],
      me ? db.select('app_people_follows', 'select=followee_id&follower_id=eq.' + me).then((r) => r || []).catch(() => []) : [],
      me ? db.select('app_follows', 'select=artist_id&listener_id=eq.' + me).then((r) => r || []).catch(() => []) : [],
      me ? db.select('app_likes', 'select=item_id&listener_id=eq.' + me + '&limit=2000').then((r) => r || []).catch(() => []) : [],
      me ? db.select('app_listener_plays', 'select=track_id,artist_id,plays&listener_id=eq.' + me + '&order=plays.desc&limit=300').then((r) => r || []).catch(() => []) : [],
      me ? db.select('app_wave_likes', 'select=wave_id&account_id=eq.' + me + (resetAt ? '&created_at=gte.' + new Date(resetAt).toISOString() : '') + '&order=created_at.desc&limit=300').then((r) => r || []).catch(() => []) : [],
      viewerQ ? db.select('app_wave_views', 'select=wave_id,seconds,done&' + viewerQ + '&created_at=gte.' + month + '&order=created_at.desc&limit=1500').then((r) => r || []).catch(() => []) : [],
    ]);
    const watched = new Set(nums(seen, 'wave_id'));
    const hidden = new Set(nums(nope, 'wave_id'));
    const fp = new Set(nums(follows, 'followee_id')); const fa = new Set(nums(artistFollows, 'artist_id'));
    // Also the last month of the people and artists you follow, whatever their ranking.
    let pool = candidates; let nearby = [];
    if (rank && (fp.size || fa.size)) {
      const or = [fp.size ? 'account_id.in.(' + [...fp].slice(0, 200).join(',') + ')' : '', fa.size ? 'artist_id.in.(' + [...fa].slice(0, 200).join(',') + ')' : ''].filter(Boolean).join(',');
      nearby = db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&or=(' + or + ')&created_at=gte.' + monthAgo + '&order=created_at.desc&limit=120').then((r) => r || []).catch(() => []);
    }
    // Waves liked by the same people as the ones you liked or finished, and what people with a taste close to
    // yours liked these days (both worked out every hour): lifted, and brought in when they weren't candidates.
    const loved = [...new Set([...nums(likedWaves, 'wave_id').slice(0, 25), ...history.filter((h) => h.done).slice(0, 25).map((h) => Number(h.wave_id))])];
    const [close, again, tasteRows, nearRows, twins, tagRows, lessRows, searchRows] = await Promise.all([
      nearby,
      // Waves the people you follow reposted this week come too, with who reposted them.
      fp.size ? db.select('app_wave_reposts', 'select=wave_id&account_id=in.(' + [...fp].slice(0, 300).join(',') + ')&created_at=gte.' + new Date(Date.now() - 7 * 864e5).toISOString() + '&order=created_at.desc&limit=100').then((r) => r || []).catch(() => []) : [],
      me ? db.select('app_taste', 'select=kind,key,score&account_id=eq.' + me + '&limit=240').then((r) => r || []).catch(() => []) : [],
      loved.length ? db.select('app_wave_near', 'select=near_id,score&wave_id=in.(' + loved.join(',') + ')&order=score.desc&limit=300').then((r) => r || []).catch(() => []) : [],
      me ? db.select('app_taste_near', 'select=near_id,score&account_id=eq.' + me + '&order=score.desc&limit=20').then((r) => r || []).catch(() => []) : [],
      me ? db.select('app_tag_follows', 'select=tag&account_id=eq.' + me + '&limit=200').then((r) => r || []).catch(() => []) : [],
      me ? db.select('app_wave_less', 'select=kind,key&account_id=eq.' + me + '&limit=300').then((r) => r || []).catch(() => []) : [],
      me ? db.select('app_wave_searches', 'select=term,times,last_at&account_id=eq.' + me + '&last_at=gte.' + new Date(Math.max(Date.now() - 14 * 864e5, resetAt)).toISOString() + '&order=last_at.desc&limit=20').then((r) => r || []).catch(() => []) : [],
    ]);
    const add = (rows) => { const have = new Set(pool.map((w) => Number(w.id))); pool = [...pool, ...rows.filter((w) => !have.has(Number(w.id)))]; };
    add(close);
    const reposted = new Map();
    for (const r of again) reposted.set(Number(r.wave_id), (reposted.get(Number(r.wave_id)) || 0) + 1);
    // Hashtags you follow: their newest waves are candidates too, and count for more.
    const myTags = new Set(tagRows.map((r) => String(r.tag)));
    const lift = new Map();
    for (const r of nearRows) lift.set(Number(r.near_id), (lift.get(Number(r.near_id)) || 0) + Number(r.score));
    const near = new Map(twins.map((r) => [Number(r.near_id), Number(r.score)]));
    const held = new Set(pool.map((w) => Number(w.id))); const missed = [...reposted.keys()].filter((x) => !held.has(x));
    const [shared, tagged, theirs] = await Promise.all([
      missed.length ? byIds(missed) : [],
      myTags.size ? db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&tags=ov.{' + encodeURIComponent([...myTags].map((x) => '"' + x + '"').join(',')) + '}&created_at=gte.' + monthAgo + '&order=created_at.desc&limit=80').then((r) => r || []).catch(() => []) : [],
      near.size ? db.select('app_wave_likes', 'select=account_id,wave_id&account_id=in.(' + [...near.keys()].join(',') + ')&created_at=gte.' + monthAgo + '&order=created_at.desc&limit=300').then((r) => r || []).catch(() => []) : [],
    ]);
    add(shared); add(tagged);
    for (const r of theirs) lift.set(Number(r.wave_id), (lift.get(Number(r.wave_id)) || 0) + (near.get(Number(r.account_id)) || 0) * 0.5);
    if (lift.size) {
      const have = new Set(pool.map((w) => Number(w.id)));
      const missing = [...lift].filter(([x]) => !have.has(x)).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([x]) => x);
      if (missing.length) pool = [...pool, ...(await byIds(missing))];
    }
    const longTaste = tasteSay(tasteRows);
    const tracksILike = new Set([...nums(likedTracks, 'item_id'), ...nums(played, 'track_id')]);
    const artistsIPlay = new Set(nums(played, 'artist_id'));
    const byId = new Map(pool.map((w) => [Number(w.id), w]));
    // People: liked or finished their waves → more of them; skipped fast again and again → less.
    const keyOf = (w) => (w.artist_id ? 'a' + w.artist_id : 'p' + w.account_id);
    const warmth = {};
    for (const l of nums(likedWaves, 'wave_id')) { const w = byId.get(l); if (w) warmth[keyOf(w)] = (warmth[keyOf(w)] || 0) + 1; }
    for (const h of history) {
      const w = byId.get(Number(h.wave_id)); if (!w) continue;
      const k = keyOf(w);
      if (h.done) warmth[k] = (warmth[k] || 0) + 0.5;
      else if (Number(h.seconds) < 2) warmth[k] = (warmth[k] || 0) - 0.4;
    }
    // The trdds' artists, so a wave on a song by an artist you play counts too.
    const trackIds = [...new Set(pool.map((w) => Number(w.track_id)).filter(Boolean))];
    const [songs, seeable] = await Promise.all([trackIds.length ? db.select('app_tracks', 'select=id,artist_id&id=in.(' + trackIds.join(',') + ')').then((r) => r || []).catch(() => []) : [], visible(pool)]);
    const trackArtist = new Map(songs.map((t) => [Number(t.id), Number(t.artist_id) || 0]));
    const hiddenAuthors = new Set(pool.filter((w) => hidden.has(Number(w.id))).map(keyOf));
    // Hashtags: the ones on waves you liked or finished, so more of those topics come up.
    const tagWarm = {};
    const warmTags = (w, by) => { for (const tg of w?.tags || []) tagWarm[tg] = (tagWarm[tg] || 0) + by; };
    for (const l of nums(likedWaves, 'wave_id')) warmTags(byId.get(l), 1);
    for (const h of history) if (h.done) warmTags(byId.get(Number(h.wave_id)), 0.5);
    // This session, sent by the app with each page: who and what you just finished, liked or skipped,
    // so For You turns at once (the record above only catches up as the views come in).
    const pairs = (name, max) => String(url.searchParams.get(name) || '').split(',').slice(0, max).map((x) => { const i = x.lastIndexOf(':'); return [x.slice(0, i), Number(x.slice(i + 1))]; }).filter(([k, v]) => k && Number.isFinite(v));
    const nowPeople = Object.fromEntries(pairs('people', 40).filter(([k]) => /^[ap]\d+$/.test(k)).map(([k, v]) => [k, Math.max(-4, Math.min(6, v))]));
    const nowSounds = Object.fromEntries(pairs('sounds', 30).filter(([k]) => /^\d+$/.test(k)).map(([k, v]) => [k, Math.max(-3, Math.min(5, v))]));
    const nowTags = Object.fromEntries(pairs('tags', 30).map(([k, v]) => [k.toLowerCase().slice(0, 40), Math.max(-3, Math.min(5, v))]));
    // What you searched for lately: waves about it, more the fresher the search.
    const looked = searchRows.map((r) => [String(r.term), Math.pow(0.5, (Date.now() - Date.parse(r.last_at)) / 864e5 / 4) * Math.min(1.5, 0.8 + Number(r.times) * 0.2)]);
    const searchedFor = (w) => { if (!looked.length) return null; const said = ((w.title || '') + ' ' + (w.caption || '') + ' ' + (w.location || '') + ' ' + (w.tags || []).join(' ')).toLowerCase(); let best = null; for (const [term, v] of looked) if ((!best || v > best[1]) && said.includes(term)) best = [term, v]; return best; };
    const lessOf = { person: new Set(), sound: new Set(), tag: new Set() };
    for (const r of lessRows) lessOf[r.kind]?.add(String(r.key));
    const lessPlease = (w) => lessOf.person.has(keyOf(w)) || (w.track_id && lessOf.sound.has(String(w.track_id))) || (w.tags || []).some((x) => lessOf.tag.has(String(x).toLowerCase()));
    const version = feedVersion(me ? 'a' + me : device || 'x', best);
    const tune = FEED_VERSIONS[version];
    const now = Date.now();
    const score = (w) => {
      const shown = Number(w.views) || 0;
      const quality = qualityOf(w);
      const avgWatch = shown ? (Number(w.watch_seconds) || 0) / shown / Math.max(3, Number(w.duration) || 15) : 0.5;
      const hours = (now - Date.parse(w.created_at)) / 36e5;
      const fresh = 1 / (1 + hours / 36);
      const newcomer = shown < 30 ? 0.6 : 0;
      const k = keyOf(w);
      const close = (w.artist_id && fa.has(Number(w.artist_id))) || (!w.artist_id && fp.has(Number(w.account_id))) ? 0.8 : 0;
      const taste = (w.track_id && tracksILike.has(Number(w.track_id)) ? 0.6 : 0) + (w.track_id && artistsIPlay.has(trackArtist.get(Number(w.track_id)) || -1) ? 0.4 : 0) + (w.artist_id && artistsIPlay.has(Number(w.artist_id)) ? 0.3 : 0);
      const person = Math.max(-1, Math.min(1.2, (warmth[k] || 0) * 0.3));
      const less = hiddenAuthors.has(k) ? -0.8 : 0;
      const tags = w.tags || [];
      const topic = Math.min(0.9, tags.reduce((n, tg) => n + (tagWarm[tg] || 0), 0) * 0.15);
      const followedTag = tags.some((x) => myTags.has(x)) ? 0.8 : 0;
      const session = Math.max(-1.5, Math.min(1.8, (nowPeople[k] || 0) * 0.45))
        + (w.track_id ? Math.max(-0.8, Math.min(1, (nowSounds[String(w.track_id)] || 0) * 0.35)) : 0)
        + Math.max(-0.8, Math.min(1.2, tags.reduce((n, tg) => n + (nowTags[tg] || 0), 0) * 0.25));
      const up = Math.min(1.2, (rising.get(Number(w.id)) || 0) * 0.8);
      return Math.min(0.9, (reposted.get(Number(w.id)) || 0) * 0.45) + quality * 2 * tune.quality + Math.min(1, avgWatch) * 0.8 * tune.watch + (fresh + newcomer) * tune.fresh
        + followedTag + Math.min(0.9, (searchedFor(w)?.[1] || 0) * 0.7) + close * tune.close + (taste + person + topic + session + longTaste(w, k)) * tune.taste + Math.min(1.3, lift.get(Number(w.id)) || 0) + less + up + Math.random() * 0.3 * tune.mix;
    };
    // Words you asked not to see (Content preferences): in the description, the title or a hashtag.
    const words = (prefs.feed_words || []).map((x) => String(x).toLowerCase().replace(/^#/, '')).filter(Boolean);
    const unwanted = (w) => { if (!words.length || Number(w.account_id) === me) return false; const said = ((w.title || '') + ' ' + (w.caption || '')).toLowerCase(); return words.some((x) => said.includes(x)); };
    const allowed = seeable.filter((w) => !hidden.has(Number(w.id)) && !unwanted(w) && !lessPlease(w));
    let open = allowed.filter((w) => !skip.has(Number(w.id)));
    // A refresh skips what's on screen; when nothing else is left, the best ones come round again.
    if (!open.length) open = allowed;
    let list = open.filter((w) => (me ? Number(w.account_id) !== me : true));
    // Nobody else has posted yet: your own waves rather than an empty feed.
    if (!list.length) list = open;
    const fresh = list.filter((w) => !watched.has(Number(w.id)));
    // Everything watched already: show the best ones again rather than an empty feed.
    if (fresh.length) list = fresh;
    // Mixed: makers, sounds and topics take turns, and a new wave gets its chance (see waves-rank.js).
    const out = putTogether(list.map((w) => [score(w), w]), PAGE, keyOf);
    // Why each one came up, for "Why this wave?": the strongest reasons, in the app's own words.
    const why = (w) => {
      const k = keyOf(w); const tags = w.tags || []; const r = [];
      if ((w.artist_id && fa.has(Number(w.artist_id))) || (!w.artist_id && fp.has(Number(w.account_id)))) r.push('follow');
      const tag = tags.find((x) => myTags.has(x)); if (tag) r.push('tag:' + tag);
      if (reposted.has(Number(w.id))) r.push('reposted');
      if ((warmth[k] || 0) >= 1 || (nowPeople[k] || 0) > 1) r.push('person');
      if (w.track_id && (tracksILike.has(Number(w.track_id)) || (nowSounds[String(w.track_id)] || 0) > 1)) r.push('sound');
      const topic = tags.find((x) => (tagWarm[x] || 0) >= 1 || (nowTags[x] || 0) > 1); if (topic && topic !== tag) r.push('topic:' + topic);
      const asked = searchedFor(w); if (asked && asked[1] > 0.3) r.push('searched:' + asked[0]);
      if ((lift.get(Number(w.id)) || 0) > 0.15) r.push('alike');
      if ((rising.get(Number(w.id)) || 0) > 0.5) r.push('rising');
      if (!r.length) r.push((Number(w.views) || 0) < 40 ? 'new' : 'popular');
      return r.slice(0, 3);
    };
    const reasons = new Map(out.map((w) => [Number(w.id), why(w)]));
    return reply({ waves: (await withNudge(db, await dress(out), me)).map((w) => ({ ...w, why: reasons.get(w.id) })), version, city });
  }

  const oneX = path.match(/^\/api\/app\/w\/waves\/(\d+)$/);
  if (oneX && method === 'GET') {
    const rows = (await sure(() => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&id=eq.' + Number(oneX[1]) + '&limit=1'))) || [];
    const w = rows[0];
    if (!w || (Number(w.account_id) !== me && !(await withHeld(db, me, 'wave', [w])).length) || !(await visible([w])).length) return fail('This wave is gone.', 404);
    return reply({ wave: (await dress([w]))[0] });
  }

  if (path === '/api/app/w/identity' && method === 'GET') return me ? waveNames({ url, db, me, reply, handleTaken }) : fail('Sign in first.', 401);
  if (path === '/api/app/w/identity' && method === 'PATCH') return handleWaveIdentity({ request, env, ctx, db, me, body, reply, fail, text, lookAt, mediaUrl, handleTaken });
  // A Waves profile, like TikTok's: picture, name, @username, Following / Followers / Likes, bio,
  // their waves, and (on your own) the waves you liked.
  // @username → that profile (from a mention in a caption or comment).
  const userX = path.match(/^\/api\/app\/w\/profile\/user\/([A-Za-z0-9._]{1,30})$/);
  if (userX && method === 'GET') {
    const name = userX[1];
    const a = ((await sure(() => db.select('app_artists', 'select=id,account_id&listener_page=eq.0' + (isOfficial(me) ? '' : '&published=eq.1') + '&or=(wave_username.ilike.' + likeName(name) + ',and(wave_username.is.null,username.ilike.' + likeName(name) + '))&limit=1'))) || [])[0];
    const p = a ? null : ((await sure(() => db.select('app_listeners', 'select=id&username=ilike.' + likeName(name) + '&limit=1'))) || [])[0];
    if (!a && !p) return fail('Not found.', 404);
    const owner = a ? Number(a.account_id) : Number(p.id); if (owner && (await blockersOf(db, me, [owner])).size && !(await mayUnban(owner))) return fail('Not found.', 404);
    return reply({ kind: a ? 'artist' : 'person', id: Number((a || p).id) });
  }
  const profX = path.match(/^\/api\/app\/w\/profile\/(person|artist)\/(\d+)$/);
  if (profX && method === 'GET') {
    const id = Number(profX[2]);
    let author; let accountId = 0; let artistId = 0; let rights = null;
    if (profX[1] === 'artist') {
      const a = waveFace((await Promise.all([sure(() => db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner,bio,account_id,listener_page,published' + WAVE_FACE + '&id=eq.' + id + '&limit=1')).then((r) => r?.[0]), blockedWith()]))[0]);
      if (!a || (Number(a.published) === 0 && !isOfficial(me) && !(me && Number(a.account_id) === me))) return fail('Not found.', 404);
      artistId = id; accountId = Number(a.account_id) || 0;
      if (accountId !== me) { rights = powersFor(db, me, accountId); rights.catch(() => {}); }
      author = { id: accountId, artistId: id, name: a.name, username: a.username || '', avatar: mediaUrl(a.avatar_url || ''), verified: badge(a), owner: Boolean(Number(a.owner)), bio: a.bio || '', labels: await labelsOf(db, accountId, !Number(a.listener_page)) };
    } else {
      // An account that runs an artist page has one profile: the artist's.
      if (id !== me) { rights = powersFor(db, me, id); rights.catch(() => {}); }
      const [page, p, labels] = await Promise.all([sure(() => db.select('app_artists', 'select=id&account_id=eq.' + id + '&listener_page=eq.0' + (id === me || isOfficial(me) ? '' : '&published=eq.1') + '&limit=1')).then((r) => r?.[0]),
        sure(() => db.select('app_listeners', 'select=id,name,username,avatar_url,verified,bio&id=eq.' + id + '&limit=1')).then((r) => r?.[0]), labelsOf(db, id), blockedWith()]);
      if (page) { url.pathname = '/api/app/w/profile/artist/' + Number(page.id); return handleWaves(new Request(url.toString(), request), env, url, ctx, { db, listenerFrom, mediaUrl: media, handleTaken }); }
      if (!p) return fail('Not found.', 404);
      accountId = id;
      author = { id, name: p.name || '', username: p.username || '', avatar: mediaUrl(p.avatar_url || ''), verified: badge(p), bio: p.bio || '', labels };
    }
    const mine = Boolean(me && accountId === me);
    const powers = mine ? null : await rights;
    const all = !mine && isOfficial(me); const full = all ? await fullFor(db, me, accountId) : null;
    // Banned: found only by who may lift it, with the name and picture and nothing else.
    if (powers?.ban === 'unban') return reply({ author: { ...author, bio: '', following: false }, mine: false, powers, banned: true, stats: { following: 0, followers: 0, likes: 0, posts: 0 }, waves: [], privateWaves: [], reposts: [], saved: [], liked: [], showLiked: false, locked: true, private: false, background: '', links: [] });
    // Blocked either way: only the name and picture, and whether you can unblock (like TikTok).
    if (!mine && accountId && (await blockedWith()).has(accountId)) {
      const youBlocked = ((await db.select('app_message_blocks', 'select=blocker_id&blocker_id=eq.' + me + '&blocked_id=eq.' + accountId + '&limit=1').catch(() => [])) || []).length > 0;
      // They blocked you: there's nobody here (only you can undo a block of yours).
      const shut = (await blockersOf(db, me, [accountId])).size > 0 && !youBlocked;
      return reply({ author: shut ? { ...nobody(accountId, author.username), following: false } : { ...author, bio: '', following: false }, mine: false, stats: { following: 0, followers: 0, likes: 0, posts: 0 }, waves: [], privateWaves: [], reposts: [], saved: [], liked: [], showLiked: false, locked: true, private: false, background: '', links: [], blocked: true, youBlocked });
    }
    const filter = artistId ? 'artist_id=eq.' + artistId : 'account_id=eq.' + accountId + '&artist_id=is.null';
    // Counted from what's really there (each follower once, nobody who's gone, never yourself), the same as the lists show.
    const everything = [accountId ? sharedWaves(db, [accountId]) : [], settingsOf([accountId]), myFollows(),
      me && !mine && accountId ? db.select('app_follow_requests', 'select=owner_id&requester_id=eq.' + me + '&owner_id=eq.' + accountId + '&limit=1').then((r) => (r || []).length > 0).catch(() => false) : false,
      me && !mine && accountId ? followersAmong(db, me, [accountId]).then((r) => r.has(accountId)).catch(() => false) : false,
      accountId ? db.select('app_wave_reposts', 'select=wave_id&account_id=eq.' + accountId + '&order=created_at.desc&limit=200').then((r) => r || []).catch(() => []) : [],
      mine ? db.select('app_wave_saves', 'select=wave_id&account_id=eq.' + me + '&order=created_at.desc&limit=200').then((r) => r || []).catch(() => []) : [],
      me && !mine && accountId ? themeFor(db, me, accountId) : null,
      accountId ? db.select('app_listeners', 'select=created_at&id=eq.' + accountId + '&limit=1').then((r) => r?.[0]?.created_at || null).catch(() => null) : null,
      me && !mine && accountId ? bellOn(db, me, accountId) : false];
    const [rows, real, iFollow, liked, joined, confs, , asked, theyFollow, reposted, saves, theme, joinedAt, bell] = await Promise.all([
      sure(() => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + filter + (mine ? '&status=neq.removed' : '&' + live) + '&order=pinned_at.desc.nullslast,created_at.desc&limit=200')).then((r) => r || []),
      db.rpc('app_follow_counts', { p_account: accountId || 0, p_artist: artistId || 0 }).then((x) => (Array.isArray(x) ? x[0] : x) || null).catch(() => null),
      me && !mine ? (artistId
        ? db.select('app_follows', 'select=artist_id&listener_id=eq.' + me + '&artist_id=eq.' + artistId).then((r) => (r || []).length > 0).catch(() => false)
        : db.select('app_people_follows', 'select=followee_id&follower_id=eq.' + me + '&followee_id=eq.' + accountId).then((r) => (r || []).length > 0).catch(() => false)) : Promise.resolve(false),
      accountId ? db.select('app_wave_likes', 'select=wave_id&account_id=eq.' + accountId + '&order=created_at.desc&limit=200').then((r) => r || []).catch(() => []) : Promise.resolve([]),
      ...everything,
    ]);
    const own = [...rows];
    // Waves they share with someone else sit among their own, by time (pinned ones stay first).
    if (joined.length) {
      const have = new Set(rows.map((w) => Number(w.id)));
      const more = ((await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&visibility=eq.everyone&id=in.(' + joined.join(',') + ')').catch(() => [])) || []).filter((w) => !have.has(Number(w.id)));
      rows.push(...more.map((w) => ({ ...w, pinned_at: null })));
      rows.sort((a, b) => String(b.pinned_at || '').localeCompare(String(a.pinned_at || '')) || String(b.created_at).localeCompare(String(a.created_at)));
    }
    // What's hidden or banned stays among the rest for the app's own account.
    if (all) {
      const off = (await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + filter + '&or=(status.eq.hidden,and(status.eq.removed,removed_at.is.null))&visibility=in.(everyone,followers)&order=created_at.desc&limit=200').catch(() => [])) || [];
      const held = await withHeld(db, me, 'wave', off);
      if (held.length) { rows.push(...held.map((w) => ({ ...w, pinned_at: null }))); rows.sort((a, b) => String(b.pinned_at || '').localeCompare(String(a.pinned_at || '')) || String(b.created_at).localeCompare(String(a.created_at))); }
    }
    const conf = confs(accountId);
    const requested = !iFollow && asked; const followsMe = theyFollow;
    const locked = !mine && conf.private && !iFollow && !all;
    const byIds = async (list) => {
      const ids = nums(list, 'wave_id'); if (!ids.length) return [];
      const got = (await sure(() => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&id=in.(' + ids.join(',') + ')'))) || [];
      const o = new Map(ids.map((x, i) => [x, i]));
      return dress(await visible(got.sort((a, b) => o.get(Number(a.id)) - o.get(Number(b.id)))));
    };
    // Past the first 200 of a list: only that part, for whoever may see it.
    const part = url.searchParams.get('part');
    if (part) {
      const from = Math.floor(num(url.searchParams.get('from'), 0, 100000, 0));
      const window = '&limit=200&offset=' + from;
      const done = (rows, waves) => reply({ waves, next: rows.length === 200 ? from + 200 : 0 });
      if (locked && !mine) return done([], []);
      if (part === 'waves') {
        // (The first answer already has every shared one.)
        const got = (await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + filter + '&' + live + (mine ? '&visibility=neq.me' : '') + '&order=pinned_at.desc.nullslast,created_at.desc,id.desc' + window).catch(() => [])) || [];
        return done(got, await dress(await visible(got)));
      }
      if (part === 'private' && mine) {
        const got = (await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + filter + '&status=in.(live,hidden)&or=(visibility.eq.me,status.eq.hidden)&order=pinned_at.desc.nullslast,created_at.desc,id.desc' + window).catch(() => [])) || [];
        return done(got, await shape(got));
      }
      const source = { reposts: ['app_wave_reposts', true], saved: ['app_wave_saves', mine], liked: ['app_wave_likes', mine || (conf.show_liked && !locked)] }[part];
      if (!source?.[1] || !accountId) return done([], []);
      const got = (await db.select(source[0], 'select=wave_id&account_id=eq.' + accountId + '&order=created_at.desc' + window).catch(() => [])) || [];
      return done(got, await byIds(got));
    }
    // Every visit counts, whether or not you turned viewer history on. Its name is kept for you only when the visitor had
    // theirs on at the time; the others are just part of the number.
    if (me && !mine && accountId) {
      const at = new Date().toISOString();
      ctx.waitUntil(settingsOf([me]).then((c) => (c(me).viewer_history
        ? db.upsert('app_profile_views', [{ owner_id: accountId, viewer_id: me, viewed_at: at, named: true }], { onConflict: 'owner_id,viewer_id', returning: false })
        : db.upsert('app_profile_views', [{ owner_id: accountId, viewer_id: me, viewed_at: at, named: false }], { onConflict: 'owner_id,viewer_id', returning: false, ignoreDuplicates: true })
          // Been here before: one with a name keeps its own time, so a quiet visit never shows.
          .then(() => db.update('app_profile_views', 'owner_id=eq.' + accountId + '&viewer_id=eq.' + me + '&named=is.false', { viewed_at: at }, { returning: false })))).catch(() => {}));
    }
    const fewer = await theirLikes(db, await blockedWith(), accountId, artistId);
    const showLiked = mine || (conf.show_liked && !locked);
    const reposts = locked ? [] : reposted;
    const likes = rows.filter((w) => w.status === 'live' && Number(w.account_id) === accountId).reduce((sum, w) => sum + (Number(w.likes) || 0), 0);
    // Where each list goes on from. Yours holds both kinds of your waves in one read, so each says how many of it came.
    const whole = own.length < 200; const quiet = (w) => w.visibility === 'me' || w.status === 'hidden';
    const next = locked ? {} : { waves: whole ? 0 : mine ? own.filter((w) => w.status === 'live' && w.visibility !== 'me').length : 200, private: whole || !mine ? 0 : own.filter((w) => quiet(w) && ['live', 'hidden'].includes(w.status)).length,
      reposts: reposts.length < 200 ? 0 : 200, saved: saves.length < 200 ? 0 : 200, liked: !showLiked || liked.length < 200 ? 0 : 200 };
    // The rows side by side, not one behind the other.
    const [waves, privateWaves, again, saved, likedWaves, tagged] = await Promise.all([
      locked ? [] : visible(rows.filter((w) => (w.visibility !== 'me' && w.status === 'live') || (mine ? ['checking', 'processing', 'blocked', 'review'].includes(w.status) : w.status !== 'live'))).then(dress),
      mine ? shape(rows.filter((w) => w.visibility === 'me' || w.status === 'hidden').filter((w) => ['live', 'hidden'].includes(w.status))) : [],
      byIds(reposts), mine ? byIds(saves) : [], showLiked ? byIds(liked) : [],
      // Is there anything under Tagged for whoever is looking? Its tab shows only then.
      locked || !accountId ? false : db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&people=cs.{' + accountId + '}&order=created_at.desc&limit=90').then((x) => visible(x || [])).then((x) => x.length > 0).catch(() => false),
    ]);
    // Posts: as many as whoever is looking finds under them. A locked page says the number only.
    const posts = whole && !locked ? waves.filter((w) => !w.state).length
      : ((await db.select('app_waves', 'select=id&' + filter + '&' + live + '&visibility=in.(' + (mine ? 'everyone,followers,friends' : 'everyone,followers') + ')&limit=10000').catch(() => [])) || []).length;
    return reply({
      // Private, and you don't follow them: only who it is, the picture and the numbers.
      author: { ...author, ...(locked ? { bio: '' } : {}), following: Boolean(iFollow) }, mine, requested, followsMe, ...(powers ? { powers } : {}), ...(full ? { full } : {}),
      stats: { following: Number(real?.following) || 0, followers: Number(real?.followers) || 0, likes: less(Math.max(likes, Number(real?.likes) || 0), fewer), posts },
      waves, privateWaves, reposts: again, saved, liked: likedWaves, tagged, showLiked, locked, next, private: Boolean(conf.private),
      // The bell: for those you follow and for public accounts.
      ...(me && !mine && accountId && (iFollow || !conf.private) ? { bell } : {}),
      ...(theme && !locked ? { theme } : {}), ...(joinedAt && !locked ? { joinedAt } : {}), background: conf.background_path && !locked ? (conf.background_path.startsWith('/') ? url.origin + conf.background_path : publicFile(conf.background_path)) : '', backgroundVideo: conf.background_path && conf.background_video && !locked ? publicFile(conf.background_video) : '', links: locked ? [] : conf.links || [],
    });
  }

  { const answer = await handleAffiliates({ path, method, db, reply, faces }); if (answer) return answer; }
  { const answer = await handleAbout({ path, method, db, me, reply, fail, faces, blockedWith }); if (answer) return answer; }
  { const answer = await handleArtistMusic({ db, me, path, method, request, reply, fail, body, tools: { WAVE_COLUMNS, shownToAll, visible, dress, blockedWith, settingsOf, myFollows } }); if (answer) return answer; }

  // Someone's waves (their profile), an artist page's, or the waves using a trdd (its sound page).
  const listX = path.match(/^\/api\/app\/w\/(person|artist|sound|original)\/(\d+)$/);
  if (listX && method === 'GET') {
    const id = Number(listX[2]);
    const filter = listX[1] === 'person' ? 'account_id=eq.' + id + '&artist_id=is.null' : listX[1] === 'artist' ? 'artist_id=eq.' + id : listX[1] === 'original' ? 'or=(id.eq.' + id + ',sound_wave_id.eq.' + id + ',matched_wave_id.eq.' + id + ')' : 'or=(track_id.eq.' + id + ',matched_track_id.eq.' + id + ')';
    const mine = listX[1] === 'person' && id === me;
    const sound = listX[1] === 'sound';
    const [rows, count, top, long] = await Promise.all([
      sure(() => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + filter + (mine ? '&status=neq.removed' : '&' + (['sound', 'original'].includes(listX[1]) ? shownToAll : live)) + (['sound', 'original'].includes(listX[1]) ? '&order=created_at.desc' : '&order=pinned_at.desc.nullslast,created_at.desc') + '&limit=120')).then((r) => r || []),
      ['sound', 'original'].includes(listX[1]) ? db.select('app_waves', 'select=id&' + filter + '&' + shownToAll + '&limit=10000').then((r) => (r || []).length).catch(() => 0) : Promise.resolve(0),
      sound ? soundFirst(db, me, id) : null,
      sound ? db.select('app_tracks', 'select=duration_ms&id=eq.' + id + '&published=eq.1&limit=1').catch(() => []) : null,
    ]);
    // The wave the artist put first comes first, however old it is.
    if (top?.first) {
      const at = rows.findIndex((w) => Number(w.id) === top.first);
      const first = at >= 0 ? rows.splice(at, 1) : (await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + filter + '&' + live + '&visibility=eq.everyone&id=eq.' + top.first + '&limit=1').catch(() => [])) || [];
      rows.unshift(...first);
    }
    const seenRows = await visible(rows);
    return reply({ waves: await dress(seenRows), count: count || seenRows.length, ...(top ? { mine: top.mine, featured: seenRows.some((w) => Number(w.id) === top.first) ? top.first : 0 } : {}), ...(sound ? { seconds: Math.round((Number(long?.[0]?.duration_ms) || 0) / 1000) } : {}) });
  }

  // Sounds to pick from: Hot (most used in waves lately), Saved, Recent (what you used), and how
  // many waves each trdd has.
  if (path === '/api/app/w/sounds' && method === 'GET') {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const [recentWaves, saved, mineUsed] = await Promise.all([
      db.select('app_waves', 'select=track_id,created_at&' + shownToAll + '&track_id=not.is.null&created_at=gte.' + since + '&limit=5000').then((r) => r || []).catch(() => []),
      me ? db.select('app_sound_saves', 'select=track_id&account_id=eq.' + me + '&order=created_at.desc&limit=200').then((r) => r || []).catch(() => []) : [],
      me ? db.select('app_waves', 'select=track_id,created_at&account_id=eq.' + me + '&track_id=not.is.null&order=created_at.desc&limit=100').then((r) => r || []).catch(() => []) : [],
    ]);
    // Saved ones that are a wave's own sound: only while the wave can be seen.
    const from = nums(saved, 'track_id').filter((id) => id < 0).map((id) => -id);
    const there = from.length ? (await visible((await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&id=in.(' + from.join(',') + ')').catch(() => [])) || [])).map((w) => Number(w.id)) : [];
    const originals = there.length ? [...(await soundsByWave(db, there, { me, authors, publicFile, settingsOf })).values()] : [];
    const heard = new Set(originals.map((o) => -o.waveId));
    const counts = {};
    const week = Date.now() - 7 * 864e5;
    for (const r of recentWaves) counts[Number(r.track_id)] = (counts[Number(r.track_id)] || 0) + (Date.parse(r.created_at) > week ? 2 : 1);
    const hot = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([id]) => Number(id));
    const ids = [...new Set([...hot, ...nums(saved, 'track_id').filter((id) => id > 0), ...nums(mineUsed, 'track_id')])];
    const all = ids.length ? ((await db.select('app_waves', 'select=track_id&' + shownToAll + '&track_id=in.(' + ids.join(',') + ')&limit=20000').catch(() => [])) || []) : [];
    const totals = {};
    for (const r of all) totals[Number(r.track_id)] = (totals[Number(r.track_id)] || 0) + 1;
    return reply({ hot, saved: nums(saved, 'track_id').filter((id) => id > 0 || heard.has(id)), ...(originals.length ? { originals } : {}), recent: nums(mineUsed, 'track_id'), counts: totals });
  }
  // How long some songs are, where it's known.
  if (path === '/api/app/w/lengths' && method === 'GET') {
    const ids = [...new Set(String(url.searchParams.get('ids') || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100);
    const rows = ids.length ? (await db.select('app_tracks', 'select=id,duration_ms&published=eq.1&private=eq.0&duration_ms=gt.0&id=in.(' + ids.join(',') + ')').catch(() => [])) || [] : [];
    return reply({ lengths: Object.fromEntries(rows.map((r) => [Number(r.id), Math.round(Number(r.duration_ms) / 1000)])) });
  }

  // A watch: counted once per showing; how long and whether it was watched to the end feed For You.
  const viewX = path.match(/^\/api\/app\/w\/waves\/(\d+)\/view$/);
  if (viewX && method === 'POST') {
    const id = Number(viewX[1]);
    const data = await body(request);
    const seconds = num(data.seconds, 0, MAX_SECONDS * 3);
    const done = Boolean(data.done);
    if (!me && !device) return reply({ ok: true });
    // One count per person and wave in 15 seconds (a script can't pile them up), and only waves they can see.
    // Watching again counts, up to a point: from one account, and from one place.
    if (!(await canSee(id)) || !(await allowed('view', 1, 0.25, id)) || (me && await consumeRateLimit(request, 'view-' + id + '-' + me, 30, 86400)) || (await consumeRateLimit(request, 'view-' + id, 300, 86400))) return reply({ ok: true });
    ctx.waitUntil(Promise.all([
      db.insert('app_wave_views', { wave_id: id, account_id: me || null, device: device || null, seconds, done, ...(FEED_VERSIONS[data.feed] ? { algo: data.feed } : {}) }, { returning: false }).catch(() => {}),
      bump(id, 'views', 1),
      seconds ? bump(id, 'watch_seconds', seconds) : null,
      done ? bump(id, 'completes', 1) : null,
    ]));
    return reply({ ok: true });
  }
  const shareX = path.match(/^\/api\/app\/w\/waves\/(\d+)\/share$/);
  if (shareX && method === 'POST') {
    // Counted once per person and wave in ten minutes, and only on waves they can see.
    const id = Number(shareX[1]);
    if (await canSee(id) && await allowed('share', 1, 10, id)) ctx.waitUntil(Promise.all([bump(id, 'shares', 1), db.insert('app_wave_shares', { wave_id: id, account_id: me || null, device: device || null }, { returning: false }).catch(() => {})]));
    return reply({ ok: true });
  }

  const commentsX = path.match(/^\/api\/app\/w\/waves\/(\d+)\/comments$/);
  // Comments like TikTok: newest first with replies under each, likes on comments, and a mark when
  // the wave's creator liked one.
  if (commentsX && method === 'GET') {
    const id = Number(commentsX[1]);
    // Only for a wave you can see; comments by people blocked either way stay out.
    const seen = await canSee(id);
    if (!seen) return fail('This wave is gone.', 404);
    const blocked = await blockedWith(); const wave = seen; const owner = Number(wave.account_id) || 0;
    const some = (q) => db.select('app_wave_comments', 'select=id,account_id,body,parent_id,likes,dislikes,created_at,pinned_at,media_kind,media_path,media_w,media_h,media_seconds,hidden&wave_id=eq.' + id + q).then((r) => r || []);
    // All of them together when they're few; else a page at a time, each comment with every reply under it.
    // ?before: older than that one. ?with: the one a notification is about, and what's around it.
    const before = Number(url.searchParams.get('before')) || 0; const about = Number(url.searchParams.get('with')) || 0;
    let more = 0;
    const read = async () => {
      if (!before && !about) { const few = await some('&order=id.desc&limit=' + COMMENTS_FEW); if (few.length < COMMENTS_FEW) return few; }
      let tops;
      if (about) { const c = (await some('&id=eq.' + about + '&limit=1'))[0]; tops = !c ? [] : c.parent_id ? await some('&id=eq.' + Number(c.parent_id) + '&limit=1') : [c]; }
      else {
        tops = await some('&parent_id=is.null' + (before ? '&id=lt.' + before : '') + '&order=id.desc&limit=' + COMMENTS_PAGE);
        if (tops.length === COMMENTS_PAGE) more = Number(tops[tops.length - 1].id);
        // The pinned one is always on the first page, and only there.
        if (before) tops = tops.filter((c) => !c.pinned_at); else if (more) tops.push(...(await some('&pinned_at=not.is.null&id=lt.' + more + '&limit=1')));
      }
      if (!tops.length) return tops;
      const under = [];
      for (let at = 0; at < 5000; at += 1000) { const r = await some('&parent_id=in.(' + nums(tops, 'id').join(',') + ')&order=id.desc&limit=1000&offset=' + at); under.push(...r); if (r.length < 1000) break; }
      return [...tops, ...under].sort((a, b) => Number(b.id) - Number(a.id));
    };
    // Someone the wave's maker limited: seen by the two of them only.
    const [all, limited, confs] = await Promise.all([read(), owner ? restrictedBy(db, owner) : new Set(), settingsOf([owner])]);
    // (What's under a comment of someone who isn't there goes with it.)
    const under = new Set(nums(all.filter((c) => blocked.has(Number(c.account_id))), 'id'));
    const rows = all.filter((c) => { const by = Number(c.account_id); return !under.has(Number(c.parent_id)) && (!c.hidden || isOfficial(me)) && !blocked.has(by) && (!limited.has(by) || by === me || owner === me); });
    const ids = nums(rows, 'id');
    const [ppl, mineLikes, ownerLikes, mineDislikes, maker, reports, theirs] = await Promise.all([
      faces(nums(rows, 'account_id')),
      me && ids.length ? db.select('app_wave_comment_likes', 'select=comment_id&account_id=eq.' + me + '&comment_id=in.(' + ids.join(',') + ')').then((r) => r || []).catch(() => []) : [],
      owner && ids.length ? db.select('app_wave_comment_likes', 'select=comment_id&account_id=eq.' + owner + '&comment_id=in.(' + ids.join(',') + ')').then((r) => r || []).catch(() => []) : [],
      me && ids.length ? db.select('app_wave_comment_dislikes', 'select=comment_id&account_id=eq.' + me + '&comment_id=in.(' + ids.join(',') + ')').then((r) => r || []).catch(() => []) : [],
      wave ? authors([wave]).then((who) => who(wave)).catch(() => null) : null,
      ids.length ? db.select('app_comment_reports', 'select=comment_id,reporter_id&comment_id=in.(' + ids.join(',') + ')').then((r) => r || []).catch(() => []) : [],
      theirsOn(db, blocked, ids),
    ]);
    // Reported comments: gone for whoever reported them, and for everyone after three reports (the writer still sees theirs).
    const reportCount = {}; const iReported = new Set();
    for (const r of reports) { (reportCount[r.comment_id] ||= new Set()).add(Number(r.reporter_id)); if (Number(r.reporter_id) === me) iReported.add(Number(r.comment_id)); }
    // (Special Access: that waits for a person in LuKa Studio.)
    const many = rows.filter((c) => (reportCount[c.id]?.size || 0) >= 3); const kept = await specialOnes(db, many.map((c) => c.account_id));
    const disliked = new Set(nums(mineDislikes, 'comment_id'));
    const face = ppl;
    const liked = new Set(nums(mineLikes, 'comment_id'));
    const creatorLiked = new Set(nums(ownerLikes, 'comment_id'));
    const one = (c) => { return { id: Number(c.id), body: c.body, at: c.created_at, ...(c.hidden ? { hidden: true } : {}), media: mediaOf(c), pinned: Boolean(c.pinned_at), mine: Number(c.account_id) === me, creator: Number(c.account_id) === owner, likes: less(c.likes, theirs(c.id)), liked: liked.has(Number(c.id)), creatorLiked: creatorLiked.has(Number(c.id)), disliked: disliked.has(Number(c.id)), parentId: c.parent_id ? Number(c.parent_id) : null, person: face(c.account_id) || { id: Number(c.account_id), name: '', username: '', avatar: '', verified: false } }; };
    // The wave maker's filtered words: those comments show only to the person who wrote them.
    const ownerConf = confs(owner);
    const unwanted = filteredBy(ownerConf);
    const okRows = rows.filter((c) => Number(c.account_id) === me || !(unwanted(c.body) || iReported.has(Number(c.id)) || ((reportCount[c.id]?.size || 0) >= 3 && !kept.has(Number(c.account_id)))));
    const top = okRows.filter((c) => !c.parent_id).map(one);
    const replies = {};
    for (const c of okRows.filter((x) => x.parent_id).reverse()) (replies[Number(c.parent_id)] = replies[Number(c.parent_id)] || []).push(one(c));
    // Most liked first, then newest, like TikTok.
    // Disliked a lot: lower down (the count stays private).
    const dis = new Map(rows.map((c) => [Number(c.id), Number(c.dislikes) || 0]));
    // The one the maker pinned stays on top.
    top.sort((x, y) => (Number(y.pinned) - Number(x.pinned)) || (y.likes - (dis.get(y.id) || 0) * 2) - (x.likes - (dis.get(x.id) || 0) * 2) || y.at.localeCompare(x.at));
    return reply({ comments: top.map((c) => ({ ...c, replies: replies[c.id] || [] })), total: rows.filter((c) => !c.hidden).length, more, creator: maker ? { name: maker.name, avatar: maker.avatar } : null });
  }

  // A hashtag's page: its waves, most watched first, and how many.
  const tagX = path.match(/^\/api\/app\/w\/tag\/([^/]+)$/);
  if (tagX && method === 'GET') {
    let named = tagX[1]; try { named = decodeURIComponent(named); } catch { /* as it was written */ }
    const tag = named.replace(/^#/, '').toLowerCase().slice(0, 40);
    const rows = (await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&tags=cs.' + encodeURIComponent('{"' + tag.replace(/"/g, '') + '"}') + '&order=views.desc&limit=150').catch(() => [])) || [];
    const ok = await visible(rows);
    return reply({ tag, count: ok.length, waves: await dress(ok) });
  }
  // Search in Waves: people (and artist pages), hashtags and waves. Sounds come from the app's trdds.
  if (path === '/api/app/w/search' && method === 'GET') {
    const typed = text(url.searchParams.get('q'), 60); const q = typed.replace(/^[#@]/, '').trim(); const only = /^[#@]/.test(typed) ? typed[0] : ''; // @: people only; #: no people
    if (!plain(q)) return reply({ people: [], tags: [], waves: [] });
    const like = encodeURIComponent('*' + q.replace(/[*,()%"\\]/g, '').replace(/_/g, '\\_') + '*');
    // Filters: the order, and how long ago it was posted (days).
    const order = { likes: 'likes.desc', new: 'created_at.desc' }[url.searchParams.get('sort')] || 'views.desc';
    const days = num(url.searchParams.get('days'), 0, 400, 0);
    // The rest of the waves, a page at a time (the first answer has everything else).
    const page = Math.floor(num(url.searchParams.get('page'), 0, 50, 0)); const each = 60;
    const recent = days ? '&created_at=gte.' + new Date(Date.now() - days * 864e5).toISOString() : '';
    const wavesFound = () => only === '@' ? Promise.resolve([]) : db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&or=(caption.ilike.' + like + ',title.ilike.' + like + ',location.ilike.' + like + ')' + recent + '&order=' + order + ',id.desc&limit=' + each + '&offset=' + page * each).then((r) => r || []).catch(() => []);
    const said = (w) => saysIt(q, [w.title, w.caption, w.location].join(' '));
    if (page) { const rows = await wavesFound(); return reply({ people: [], tags: [], waves: await dress(await visible(rows.filter(said))), more: rows.length === each }); }
    // Everyone's name is weighed (written loosely, either alphabet), and anyone with those very letters in it.
    const PAGE = 'select=id,account_id,name,username,avatar_url,verified,owner' + WAVE_FACE + '&published=eq.1&listener_page=eq.0'; const some = (l) => [...new Map(l.flat().map((r) => [Number(r.id), r])).values()];
    const quiet = (p) => p.then((r) => r || []).catch(() => []); const none = only === '#';
    const [ppl, arts, rows1, tagged] = await Promise.all([
      none ? [] : Promise.all([quiet(db.select('app_listeners', 'select=id,name,username,verified&order=verified.desc,id.asc&limit=3000')), quiet(db.select('app_listeners', 'select=id,name,username,verified&or=(name.ilike.' + like + ',username.ilike.' + like + ')&limit=60'))]).then((l) => byName(q, some(l)).slice(0, 40)),
      none ? [] : Promise.all([quiet(db.select('app_artists', PAGE + '&order=verified.desc,id.asc&limit=3000')), quiet(db.select('app_artists', PAGE + '&or=(name.ilike.' + like + ',username.ilike.' + like + ',wave_name.ilike.' + like + ',wave_username.ilike.' + like + ')&limit=60'))]).then((l) => byName(q, some(l).map(waveFace)).slice(0, 40)),
      wavesFound(),
      only === '@' ? [] : db.select('app_waves', 'select=tags&' + shownToAll + '&created_at=gte.' + new Date(Date.now() - 90 * 864e5).toISOString() + '&order=id.desc&limit=3000').then((r) => r || []).catch(() => []),
    ]);
    const waves = rows1.filter(said);
    // Spelled a little differently, or about the same thing in other words: after the exact ones.
    const have = new Set(waves.map((w) => Number(w.id))); const goesOn = rows1.length === each;
    const more = (only === '@' || plain(q).length < 3 ? [] : await findWaves(env, db, q)).filter((x) => !have.has(x)).slice(0, 40);
    if (more.length) {
      const rows = (await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + recent + '&id=in.(' + more.join(',') + ')').catch(() => [])) || [];
      waves.push(...rows.sort((a, b) => more.indexOf(Number(a.id)) - more.indexOf(Number(b.id))));
    }
    const face = await faces(nums(ppl, 'id'));
    const people = byName(q, [...arts.map((a) => ({ id: Number(a.account_id) || 0, artistId: Number(a.id), name: a.name, username: a.username || '', avatar: mediaUrl(a.avatar_url || ''), verified: badge(a), owner: Boolean(Number(a.owner)) })),
      ...nums(ppl, 'id').map(face).filter((p) => p && !arts.some((a) => Number(a.account_id) === p.id))]);
    const counts = {};
    for (const r of tagged) for (const tg of r.tags || []) if (tagFits(q, tg)) counts[tg] = (counts[tg] || 0) + 1;
    const tags = Object.entries(counts).sort((a, b) => tagFits(q, b[0]) - tagFits(q, a[0]) || b[1] - a[1]).slice(0, 15).map(([tag, count]) => ({ tag, count }));
    const blockedPeople = await blockedWith();
    // Someone banned is still found by who may lift it.
    const lifts = new Set(me ? (await Promise.all(people.filter((p) => blockedPeople.has(Number(p.id))).slice(0, 4).map(async (p) => ((await mayUnban(p.id)) ? Number(p.id) : 0)))).filter(Boolean) : []);
    const iFollow = await myFollows();
    const known = (p) => (p.artistId ? iFollow.artists.has(Number(p.artistId)) : iFollow.people.has(Number(p.id)));
    return reply({ people: people.filter((p) => !blockedPeople.has(Number(p.id)) || lifts.has(Number(p.id))).slice(0, 25).map((p) => ({ ...p, following: known(p), me: Boolean(me && Number(p.id) === me) })), tags, waves: await dress(await visible(waves)), more: goesOn });
  }
  // Discover: trending hashtags this week (with a few of their waves) and the top waves.
  if (path === '/api/app/w/discover' && method === 'GET') {
    const week = new Date(Date.now() - 7 * 864e5).toISOString();
    const rows = (await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&created_at=gte.' + week + '&order=views.desc&limit=300').catch(() => [])) || [];
    const ok = await visible(rows);
    const counts = {};
    for (const w of ok) for (const tg of w.tags || []) counts[tg] = (counts[tg] || 0) + 1 + (Number(w.views) || 0) / 100;
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([tag]) => tag);
    const groups = await Promise.all(top.map(async (tag) => ({ tag, count: ok.filter((w) => (w.tags || []).includes(tag)).length, waves: await shape(ok.filter((w) => (w.tags || []).includes(tag)).slice(0, 6)) })));
    return reply({ tags: groups, top: await shape(ok.slice(0, 12)) });
  }

  // Explore: popular waves in a grid, a page at a time (all of them, or one hashtag's), like TikTok's.
  if (path === '/api/app/w/explore' && method === 'GET') {
    const page = Math.floor(num(url.searchParams.get('page'), 0, 40, 0));
    const tag = text(url.searchParams.get('tag'), 40).replace(/^#/, '').toLowerCase();
    const size = 24;
    let rows;
    const rank = tag ? null : await readRank(db);
    if (rank?.top?.length) {
      const ids = rank.top.slice(page * size, (page + 1) * size).map((x) => Number(x[0]));
      const got = ids.length ? ((await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&id=in.(' + ids.join(',') + ')').catch(() => [])) || []) : [];
      const at = new Map(ids.map((x, i) => [x, i]));
      rows = got.sort((a, b) => at.get(Number(a.id)) - at.get(Number(b.id)));
      return reply({ waves: await dress(await visible(rows)), more: rank.top.length > (page + 1) * size });
    }
    rows = (await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + (tag ? '&tags=cs.' + encodeURIComponent('{"' + tag.replace(/"/g, '') + '"}') : '') + '&order=views.desc,id.desc&limit=' + size + '&offset=' + page * size).catch(() => [])) || [];
    return reply({ waves: await dress(await visible(rows)), more: rows.length === size });
  }

  // ---------- Signed in ----------
  if (!me) return fail('Sign in first.', 401);

  // Follow requests, for private accounts: who asked, and letting them in or not.
  if (path === '/api/app/w/follow-requests' && method === 'GET') {
    const off = await blockedWith(); const rows = ((await db.select('app_follow_requests', 'select=requester_id,created_at&owner_id=eq.' + me + '&order=created_at.desc&limit=300').catch(() => [])) || []).filter((r) => !off.has(Number(r.requester_id)));
    const face = await faces(nums(rows, 'requester_id'));
    return reply({ people: rows.map((r) => { const p = face(r.requester_id); return p ? { ...p, at: r.created_at } : null; }).filter(Boolean) });
  }
  // Several at once (Manage): the ones picked are let in, or not.
  if (path === '/api/app/w/follow-requests' && method === 'POST') {
    const data = await body(request);
    const ids = [...new Set((Array.isArray(data.ids) ? data.ids : []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, 300);
    const asked = ids.length ? (await db.select('app_follow_requests', 'select=requester_id,artist_id&owner_id=eq.' + me + '&requester_id=in.(' + ids.join(',') + ')')) || [] : [];
    if (!asked.length) return reply({ ok: true, done: [] });
    const who = nums(asked, 'requester_id');
    if (data.accept) {
      await acceptFollows(db, me, asked);
      ctx.waitUntil(db.insert('app_alerts', who.map((id) => ({ title: 'LuKa Waves', body: ((viewer.name || viewer.username || 'Someone') + ' 👤 accepted your follow request').slice(0, 140), listener_id: id, link: '/wave-profile?kind=person&id=' + me })), { returning: false }).catch(() => {}));
    }
    await db.remove('app_follow_requests', 'owner_id=eq.' + me + '&requester_id=in.(' + who.join(',') + ')', { returning: false });
    return reply({ ok: true, done: who });
  }
  const askX = path.match(/^\/api\/app\/w\/follow-requests\/(\d+)$/);
  if (askX && (method === 'POST' || method === 'DELETE')) {
    const who = Number(askX[1]);
    const asked = ((await db.select('app_follow_requests', 'select=requester_id,artist_id&requester_id=eq.' + who + '&owner_id=eq.' + me + '&limit=1').catch(() => [])) || [])[0];
    if (!asked) return reply({ ok: true });
    if (method === 'POST') {
      await acceptFollows(db, me, [asked]);
      ctx.waitUntil(db.insert('app_alerts', { title: 'LuKa Waves', body: ((viewer.name || viewer.username || 'Someone') + ' 👤 accepted your follow request').slice(0, 140), listener_id: who, link: '/wave-profile?kind=person&id=' + me }, { returning: false }).catch(() => {}));
    }
    await db.remove('app_follow_requests', 'requester_id=eq.' + who + '&owner_id=eq.' + me, { returning: false });
    return reply({ ok: true });
  }
  // Taking someone off your followers (they aren't told), like TikTok's Remove follower.
  const dropX = path.match(/^\/api\/app\/w\/followers\/(\d+)$/);
  if (dropX && method === 'DELETE') {
    const who = Number(dropX[1]);
    const page = ((await db.select('app_artists', 'select=id&account_id=eq.' + me + '&listener_page=eq.0').catch(() => [])) || []).map((r) => Number(r.id));
    await db.remove('app_people_follows', 'follower_id=eq.' + who + '&followee_id=eq.' + me, { returning: false });
    if (page.length) await db.remove('app_follows', 'listener_id=eq.' + who + '&artist_id=in.(' + page.join(',') + ')', { returning: false });
    return reply({ ok: true });
  }
  // People to follow: those who follow you, those your people follow, then the most followed makers.
  if (path === '/api/app/w/suggested' && method === 'GET') {
    const f = await myFollows();
    const [mine, circle, makers, blocked, twins] = await Promise.all([
      followersOf(db, me, 200).catch(() => []),
      f.people.size ? db.select('app_people_follows', 'select=followee_id,follower_id&follower_id=in.(' + [...f.people].slice(0, 200).join(',') + ')&limit=3000').then((r) => r || []).catch(() => []) : [],
      db.select('app_waves', 'select=account_id,artist_id,views,likes&' + shownToAll + '&order=views.desc&limit=300').then((r) => r || []).catch(() => []),
      blockedWith(),
      db.select('app_taste_near', 'select=near_id,score&account_id=eq.' + me + '&order=score.desc&limit=30').then((r) => r || []).catch(() => []),
    ]);
    const why = new Map(); const points = new Map();
    const add = (id, n, reason) => { const k = Number(id); if (!k || k === me || f.people.has(k) || blocked.has(k)) return; points.set(k, (points.get(k) || 0) + n); if (!why.has(k)) why.set(k, reason); };
    for (const x of mine) add(x, 5, 'followsYou');
    const mutual = {}; const through = {}; for (const r of circle) { const k = Number(r.followee_id); mutual[k] = (mutual[k] || 0) + 1; through[k] ||= Number(r.follower_id); }
    for (const [k, n] of Object.entries(mutual)) add(k, Math.min(4, n), 'mutual:' + n);
    for (const r of twins) add(r.near_id, Number(r.score) * 3, 'taste');
    for (const w of makers) add(w.account_id, 0.3 + Math.log1p(Number(w.views) || 0) * 0.1, 'popular');
    const ids = [...points].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k]) => k);
    const [face, conf, asked] = await Promise.all([faces([...ids, ...ids.map((k) => through[k]).filter(Boolean)]), settingsOf(ids), ids.length ? db.select('app_follow_requests', 'select=owner_id&requester_id=eq.' + me + '&owner_id=in.(' + ids.join(',') + ')').then((r) => new Set(nums(r, 'owner_id'))).catch(() => new Set()) : new Set()]);
    const people = ids.map((id) => { const p = face(id); return p && conf(id).suggest_me !== false && !(p.artistId && f.artists.has(p.artistId)) && (p.name || p.username) ? { ...p, reason: why.get(id), ...(String(why.get(id)).startsWith('mutual:') && !blocked.has(through[id]) && face(through[id])?.name ? { by: face(through[id]).name } : {}), requested: asked.has(id) } : null; }).filter(Boolean).slice(0, 30);
    return reply({ people });
  }
  const systemPage = await handleSystemNotes({ path, method, url, db, me, reply, fail, mediaUrl: publicFile });
  if (systemPage) return systemPage;
  // The dot on the bell: activity since you last looked, and follow requests waiting.
  if (path === '/api/app/w/badge' && method === 'GET') {
    const conf = (await settingsOf([me]))(me);
    const since = conf.activity_seen_at || new Date(Date.now() - 3 * 864e5).toISOString();
    const [system, fresh, requests] = await Promise.all([
      systemNow(db, me),
      db.select('app_alerts', 'select=title,body&listener_id=eq.' + me + '&link=like.' + encodeURIComponent('/wave*') + '&created_at=gt.' + encodeURIComponent(since) + '&order=created_at.desc&limit=1000').then((r) => r || []).catch(() => []),
      db.count('app_follow_requests', 'select=requester_id&owner_id=eq.' + me).catch(() => 0),
    ]);
    // What they are, for the bubble over the Inbox.
    const of = (test) => fresh.filter(test).length;
    const kinds = { likes: of((x) => /❤️ liked your/.test(x.body)), comments: of((x) => /^New (comment|reply)/.test(x.title)), followers: of((x) => /👤 started following you$/.test(x.body)) };
    return reply({ activity: fresh.length, kinds, requests: Number(requests) || 0, system });
  }
  if (path === '/api/app/w/activity/seen' && method === 'POST') {
    await db.upsert('app_wave_settings', [{ account_id: me, activity_seen_at: new Date().toISOString() }], { onConflict: 'account_id', returning: false });
    return reply({ ok: true });
  }
  // How your waves are doing (7, 28 or 60 days), and one wave by itself, like TikTok's analytics.
  if (path === '/api/app/w/insights' && method === 'GET') {
    const days = [7, 28, 60].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 7;
    const data = (await db.rpc('app_waves_overview', { p_owner: me, p_days: days }).catch(() => null)) || {};
    const ids = (data.top || []).map((x) => Number(x.id));
    const rows = ids.length ? ((await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&account_id=eq.' + me + '&id=in.(' + ids.join(',') + ')').catch(() => [])) || []) : [];
    const views = new Map((data.top || []).map((x) => [Number(x.id), Number(x.views)]));
    const top = (await shape(rows)).map((w) => ({ ...w, views: views.get(w.id) || 0 })).sort((a, b) => b.views - a.views);
    return reply({ ...data, range: days, top });
  }
  // The hours your people are here, to post at.
  if (path === '/api/app/w/best-times' && method === 'GET') return reply(await bestTimes(db, me));
  const statX = path.match(/^\/api\/app\/w\/waves\/(\d+)\/insights$/);
  if (statX && method === 'GET') {
    const id = Number(statX[1]);
    const w = ((await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&id=eq.' + id + '&account_id=eq.' + me + '&status=neq.removed&limit=1').catch(() => [])) || [])[0];
    if (!w) return fail('Only you can see this.', 403);
    const data = (await db.rpc('app_wave_insights', { p_wave: id, p_owner: me }).catch(() => null)) || {};
    // Who watched it: people who follow you back, when both of you keep viewer history on.
    let viewers = [];
    if ((await settingsOf([me]))(me).viewer_history) {
      const seen = (await db.select('app_wave_views', 'select=account_id,created_at&wave_id=eq.' + id + '&account_id=not.is.null&account_id=neq.' + me + '&order=created_at.desc&limit=500').catch(() => [])) || [];
      const ids = nums(seen, 'account_id').slice(0, 100);
      const [conf, face, blocked] = await Promise.all([settingsOf(ids), faces(ids), blockedWith()]);
      viewers = ids.filter((x) => conf(x).viewer_history && !blocked.has(x)).map(face).filter(Boolean);
    }
    return reply({ ...data, wave: (await shape([w]))[0], viewers });
  }
  // Collections: saved waves sorted into folders of yours, like TikTok's Favorites.
  if (path === '/api/app/w/collections' && method === 'GET') {
    const lists = (await sure(() => db.select('app_wave_collections', 'select=id,name,is_public,created_at&account_id=eq.' + me + '&order=created_at.desc&limit=100'))) || [];
    const ids = nums(lists, 'id');
    const items = ids.length ? ((await sure(() => db.select('app_wave_collection_items', 'select=collection_id,wave_id,added_at&collection_id=in.(' + ids.join(',') + ')&order=added_at.desc&limit=5000'))) || []) : [];
    const first = [...new Set(lists.flatMap((l) => items.filter((x) => Number(x.collection_id) === Number(l.id)).slice(0, 4).map((x) => Number(x.wave_id))))];
    const covers = new Map((first.length ? ((await db.select('app_waves', 'select=id,kind,poster_path,video_path&' + live + '&id=in.(' + first.join(',') + ')').catch(() => [])) || []) : []).map((w) => [Number(w.id), publicFile(w.poster_path || (w.kind === 'photo' ? w.video_path : ''))]));
    const wave = Number(url.searchParams.get('wave')) || 0;
    return reply({ collections: lists.map((l) => { const own = items.filter((x) => Number(x.collection_id) === Number(l.id)); return { id: Number(l.id), name: l.name, public: Boolean(l.is_public), count: own.length, covers: own.slice(0, 4).map((x) => covers.get(Number(x.wave_id)) || '').filter(Boolean), has: wave ? own.some((x) => Number(x.wave_id) === wave) : false }; }) });
  }
  const keepIn = async (collection, waveId) => {
    if (!(await canSee(waveId))) return false;
    await db.upsert('app_wave_collection_items', [{ collection_id: collection, wave_id: waveId }], { onConflict: 'collection_id,wave_id', returning: false });
    // In a collection means saved.
    const had = ((await db.select('app_wave_saves', 'select=wave_id&account_id=eq.' + me + '&wave_id=eq.' + waveId).catch(() => [])) || []).length > 0;
    if (!had) { await db.upsert('app_wave_saves', [{ account_id: me, wave_id: waveId }], { onConflict: 'account_id,wave_id', returning: false }); ctx.waitUntil(bump(waveId, 'saves', 1)); }
    return true;
  };
  if (path === '/api/app/w/collections' && method === 'POST') {
    const data = await body(request);
    const name = text(data.name, 30);
    if (!name) return fail('Give it a name.');
    if ((await db.count('app_wave_collections', 'select=id&account_id=eq.' + me).catch(() => 0)) >= 100) return fail('You have a lot of collections. Remove one first.');
    const rows = await db.insert('app_wave_collections', { account_id: me, name, is_public: Boolean(data.public) });
    const c = Array.isArray(rows) ? rows[0] : rows;
    for (const w of (Array.isArray(data.waves) ? data.waves : []).map(Number).filter(Boolean).slice(0, 100)) await keepIn(Number(c.id), w);
    return reply({ collection: { id: Number(c.id), name, public: Boolean(data.public), count: 0, covers: [], has: true } });
  }
  const colX = path.match(/^\/api\/app\/w\/collections\/(\d+)(?:\/items\/(\d+))?$/);
  if (colX) {
    const id = Number(colX[1]); const waveId = Number(colX[2]) || 0;
    const c = ((await sure(() => db.select('app_wave_collections', 'select=id,account_id,name,is_public&id=eq.' + id + '&limit=1'))) || [])[0];
    const own = c && Number(c.account_id) === me;
    if (!c || (!own && (!c.is_public || (await blockedWith()).has(Number(c.account_id)) || (await lockedOnes(db, me, [c.account_id])).size))) return fail('This collection is gone.', 404);
    if (method === 'GET' && !waveId) {
      const ids = ((await sure(() => db.select('app_wave_collection_items', 'select=wave_id&collection_id=eq.' + id + '&order=added_at.desc&limit=300'))) || []).map((r) => Number(r.wave_id));
      const got = ids.length ? ((await sure(() => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&id=in.(' + ids.join(',') + ')'))) || []) : [];
      const at = new Map(ids.map((x, i) => [x, i]));
      return reply({ collection: { id, name: c.name, public: Boolean(c.is_public), mine: own }, waves: await shape(await visible(got.sort((a, b) => at.get(Number(a.id)) - at.get(Number(b.id))))) });
    }
    if (!own) return fail('Not yours.', 403);
    if (waveId && method === 'POST') return (await keepIn(id, waveId)) ? reply({ ok: true }) : fail('This wave is gone.', 404);
    if (waveId && method === 'DELETE') { await db.remove('app_wave_collection_items', 'collection_id=eq.' + id + '&wave_id=eq.' + waveId, { returning: false }); return reply({ ok: true }); }
    if (method === 'PATCH') {
      const data = await body(request); const patch = {};
      if (data.name !== undefined) { patch.name = text(data.name, 30); if (!patch.name) return fail('Give it a name.'); }
      if (data.public !== undefined) patch.is_public = Boolean(data.public);
      if (Object.keys(patch).length) await db.update('app_wave_collections', 'id=eq.' + id, patch, { returning: false });
      return reply({ ok: true });
    }
    if (method === 'DELETE') { await db.remove('app_wave_collections', 'id=eq.' + id, { returning: false }); return reply({ ok: true }); }
  }

  // ---------- Stories (24 hours), like Instagram ----------
  // From a person, or from an artist page (posted in artist mode). The tray shows the people and
  // artists you follow (yours first, people you muted last); a private account's stories are for its
  // followers; Close friends stories only for the people on that list; "Hide story from" is honoured.
  // On top of the picture: text and stickers (mention, poll, question, link, hashtag, place, emoji).
  // Reusing someone's wave (in your story): their "Reuse of content" setting, and the wave's own switch.
  const mayReuse = async (w) => {
    if (Number(w.account_id) === me) return true;
    if (w.allow_reuse === false) return false;
    const conf = (await settingsOf([w.account_id]))(w.account_id);
    if (conf.private || conf.duets === 'none') return false;
    if (conf.duets !== 'followers') return true;
    const f = await myFollows();
    return letIn(f, w.account_id, w.artist_id);
  };
  const cleanOverlays = (list) => (Array.isArray(list) ? list.slice(0, 15).map((o) => ({
    text: text(o?.text, 200), x: num(o?.x, 0, 1, 0.5), y: num(o?.y, 0, 1, 0.5),
    color: /^#[0-9a-f]{6}$/i.test(o?.color || '') ? o.color : '#ffffff',
    style: ['plain', 'box', 'outline', 'soft', 'lift', 'emoji'].includes(o?.style) ? o.style : 'plain',
    size: num(o?.size, 12, 220, 26), rotate: num(o?.rotate, -180, 180, 0), font: text(o?.font, 30), align: ['left', 'center', 'right'].includes(o?.align) ? o.align : 'center', ...cleanPicture(o?.pic),
  })).filter((o) => o.text) : []);
  // The account behind an @name, as it's written: an artist by their page's name, everyone else by their own.
  const namedBy = async (handle) => {
    const is = likeName(handle);
    const page = ((await db.select('app_artists', 'select=account_id,username,wave_username&listener_page=eq.0&account_id=not.is.null&or=(username.ilike.' + is + ',wave_username.ilike.' + is + ')&limit=1').catch(() => [])) || [])[0];
    if (page) return { username: page.wave_username || page.username, id: Number(page.account_id) };
    const p = ((await db.select('app_listeners', 'select=id,username&username=ilike.' + is + '&limit=1').catch(() => [])) || [])[0];
    return p ? { username: p.username, id: Number(p.id) } : null;
  };
  const cleanStickers = async (list, trackId) => {
    const out = [];
    for (const k of (Array.isArray(list) ? list : []).slice(0, 6)) {
      const base = { x: num(k?.x, 0, 1, 0.5), y: num(k?.y, 0, 1, 0.5), scale: num(k?.scale, 0.5, 2.5, 1), rotate: num(k?.rotate, -180, 180, 0) };
      if (k?.type === 'poll') {
        const options = (Array.isArray(k.options) ? k.options : []).map((o) => text(o, 40)).filter(Boolean).slice(0, 4);
        if (options.length >= 2) out.push({ ...base, type: 'poll', question: text(k.question, 120), options });
      } else if (k?.type === 'quiz') {
        // One right answer; it's told only after someone answers.
        const options = (Array.isArray(k.options) ? k.options : []).map((o) => text(o, 40)).filter(Boolean).slice(0, 4); const answer = Number(k.answer);
        if (options.length >= 2 && Number.isInteger(answer) && answer >= 0 && answer < options.length) out.push({ ...base, type: 'quiz', question: text(k.question, 120), options, answer });
      } else if (k?.type === 'slider') out.push({ ...base, type: 'slider', question: text(k.question, 120), emoji: /^\p{Extended_Pictographic}/u.test(String(k.emoji || '')) ? String(k.emoji).slice(0, 12) : '😍' });
      else if (k?.type === 'add' && !out.some((x) => x.type === 'add')) { const add = await chainSticker(db, base, k, { text, blockedWith }); if (add) out.push(add); }
      else if (k?.type === 'story' && !out.some((x) => x.type === 'story')) { const shared = await storySticker(db, base, k, { me, blockedWith, settingsOf, authors, publicFile }); if (shared) out.push(shared); }
      else if (k?.type === 'question') out.push({ ...base, type: 'question', prompt: text(k.prompt, 120) || 'Ask me a question' });
      else if (k?.type === 'mention') {
        const handle = text(k.username, 30).replace(/^@/, '');
        const who = handle ? await namedBy(handle) : null;
        if (who && !(await blockedWith()).has(who.id)) out.push({ ...base, type: 'mention', ...who });
      } else if (k?.type === 'link') {
        const u = text(k.url, 300);
        if (/^https?:\/\/[^\s]+\.[^\s]+/i.test(u)) out.push({ ...base, type: 'link', url: u, label: text(k.label, 40) });
      } else if (k?.type === 'hashtag') { const tag = text(k.tag, 40).replace(/^#/, '').replace(/\s+/g, ''); if (tag) out.push({ ...base, type: 'hashtag', tag }); }
      else if (k?.type === 'place') { const place = text(k.place, 60); if (place) out.push({ ...base, type: 'place', place }); }
      else if (k?.type === 'wave') {
        // A wave shared to a story: its cover and who made it, kept with the sticker.
        const wv = (await db.select('app_waves', 'select=id,account_id,artist_id,poster_path,status,visibility,allow_reuse&id=eq.' + (Number(k.waveId) || 0) + '&limit=1').catch(() => []))?.[0];
        if (wv && wv.status === 'live' && (!wv.visibility || wv.visibility === 'everyone') && (await mayReuse(wv))) {
          const who = (await authors([wv]))(wv);
          out.push({ ...base, type: 'wave', waveId: Number(wv.id), cover: publicFile(wv.poster_path), by: who?.name || '' });
        }
      }
      else if (k?.type === 'photo') {
        // A photo of yours on it, cut to a shape; only a file this story's upload was given.
        const p = text(k.path, 200);
        if (new RegExp('^waves/' + me + '/[a-z0-9]+-s[0-5]\\.jpg$').test(p)) out.push({ ...base, type: 'photo', path: p, ratio: num(k.ratio, 0.1, 10, 1), shape: ['full', 'circle', 'square', 'heart'].includes(k.shape) ? k.shape : 'full', zoom: num(k.zoom, 1, 6, 1), dx: num(k.dx, -6, 6, 0), dy: num(k.dy, -6, 6, 0), turn: num(k.turn, -180, 180, 0) });
      }
      else if (k?.type === 'countdown') { const at = Date.parse(k.at); if (at > Date.now() - 864e5 && at < Date.now() + 366 * 864e5) out.push({ ...base, type: 'countdown', title: text(k.title, 60), at: new Date(at).toISOString() }); }
      else if (k?.type === 'music' && trackId && Number(k.trackId) === trackId && !out.some((x) => x.type === 'music')) out.push({ ...base, type: 'music', trackId });
    }
    return out;
  };
  // Where the picture sits (moved, zoomed, turned; fitted or filling) and what's behind it.
  const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : null);
  const cleanLayout = (l) => {
    if (!l || typeof l !== 'object') return null;
    const back = l.back && typeof l.back === 'object' ? l.back : {};
    const colors = (Array.isArray(back.colors) ? back.colors : []).map(hex).filter(Boolean).slice(0, 3);
    return {
      fit: l.fit === 'contain' ? 'contain' : 'cover', ratio: num(l.ratio, 0.1, 10, 0.5625),
      x: num(l.x, -1, 1, 0), y: num(l.y, -1, 1, 0), scale: num(l.scale, 0.2, 5, 1), rotate: num(l.rotate, -360, 360, 0),
      // A long video plays just the part chosen (a minute at most).
      ...(l.trim && typeof l.trim === 'object' && Number(l.trim.to) > Number(l.trim.from) ? { trim: { from: num(l.trim.from, 0, 36000, 0), to: Math.min(num(l.trim.to, 0, 36000, 0), num(l.trim.from, 0, 36000, 0) + MAX_SECONDS + 1) } } : {}),
      back: back.type === 'color' && colors.length ? { type: 'color', colors } : { type: 'blur' },
    };
  };
  const storyOut = (s, seen, extra = {}) => ({
    id: Number(s.id), kind: s.kind, media: publicFile(s.media_path), poster: publicFile(s.poster_path || (s.kind === 'photo' ? s.media_path : '')),
    duration: Number(s.duration) || 0, trackId: s.track_id ? Number(s.track_id) : null, soundStart: Number(s.sound_start) || 0,
    ...(!s.track_id && !s.video_muted && s.matched_track_id ? { matchedTrackId: Number(s.matched_track_id) } : {}),
    caption: s.caption || '', at: s.created_at, seen: Boolean(seen), mine: Number(s.account_id) === me, ...(Number(s.account_id) !== me && s.status !== 'live' ? { hidden: true } : {}),
    overlays: Array.isArray(s.overlays) ? s.overlays : [], // (An app from before photos could be put on one draws a kind it doesn't know as a poll: it finds no answers in it.)
    stickers: (Array.isArray(s.stickers) ? s.stickers : []).map((k) => (k?.type === 'photo' ? { ...k, photo: publicFile(k.path), question: '', options: [] } : k)),
    closeFriends: s.audience === 'friends', ...(Number(s.account_id) === me && s.audience === 'followers' ? { forFollowers: true } : {}), ...(Number(s.account_id) === me && s.audience === 'direct' ? { onlySent: true } : {}), videoMuted: Boolean(s.video_muted), replies: s.allow_replies !== false, filter: s.filter || '', layout: s.layout || null, drawing: s.drawing_path ? publicFile(s.drawing_path) : '',
    ...extra,
  });
  const storyGroups = async (rows) => {
    const [blocked, f] = await Promise.all([blockedWith(), myFollows()]);
    const owners = [...new Set(rows.map((s) => Number(s.account_id)).filter((x) => x !== me))];
    // Sent to you in Messages: you may watch it even if it isn't for everyone.
    const sentIds = rows.filter((s) => Number(s.account_id) !== me).map((s) => Number(s.id));
    const [sentToMe, conf, friendsOf, hiddenFrom, mutes] = await Promise.all([
      sentIds.length ? db.select('app_story_recipients', 'select=story_id&account_id=eq.' + me + '&story_id=in.(' + sentIds.join(',') + ')').then((r) => new Set(nums(r, 'story_id'))).catch(() => new Set()) : new Set(),
      settingsOf(rows.map((s) => s.account_id)),
      rows.some((s) => s.audience === 'friends' && Number(s.account_id) !== me) && owners.length
        ? db.select('app_close_friends', 'select=owner_id&friend_id=eq.' + me + '&owner_id=in.(' + owners.join(',') + ')').then((r) => new Set(nums(r, 'owner_id'))).catch(() => new Set()) : new Set(),
      owners.length ? sure(() => db.select('app_story_hidden', 'select=owner_id&viewer_id=eq.' + me + '&owner_id=in.(' + owners.join(',') + ')')).then((r) => new Set(nums(r, 'owner_id'))) : new Set(),
      db.select('app_story_mutes', 'select=owner_key&account_id=eq.' + me).then((r) => new Set((r || []).map((x) => x.owner_key))).catch(() => new Set()),
    ]);
    const allowedRows = rows.filter((s) => {
      const owner = Number(s.account_id);
      if (owner === me) return true;
      if (blocked.has(owner) || hiddenFrom.has(owner)) return false;
      if (sentToMe.has(Number(s.id))) return true;
      if (s.audience === 'direct') return false;
      if (s.audience === 'followers' && !letIn(f, owner, s.artist_id)) return false;
      if (s.audience === 'friends' && !friendsOf.has(owner)) return false;
      // A private account's stories and highlights are for its followers, an artist's page too.
      if (conf(owner).private && !letIn(f, owner, s.artist_id)) return false;
      return true;
    });
    const ids = allowedRows.map((s) => Number(s.id));
    const [seenRows, voteRows] = ids.length ? await Promise.all([
      db.select('app_story_views', 'select=story_id,liked,reaction&account_id=eq.' + me + '&story_id=in.(' + ids.join(',') + ')').then((r) => r || []).catch(() => []),
      db.select('app_story_votes', 'select=story_id,sticker,option&account_id=eq.' + me + '&story_id=in.(' + ids.join(',') + ')').then((r) => r || []).catch(() => []),
    ]) : [[], []];
    const seen = new Map(seenRows.map((r) => [Number(r.story_id), r]));
    const myVotes = new Map(voteRows.map((r) => [Number(r.story_id) + ':' + Number(r.sticker), Number(r.option)]));
    // Poll results: shown to the owner, and to anyone once they've voted (like Instagram).
    const VOTED = ['poll', 'quiz', 'slider'];
    const pollIds = allowedRows.filter((s) => (s.stickers || []).some((k) => VOTED.includes(k.type))).map((s) => Number(s.id));
    const tallies = pollIds.length ? ((await db.select('app_story_votes', 'select=story_id,account_id,sticker,option&story_id=in.(' + pollIds.join(',') + ')&limit=20000').catch(() => [])) || []).filter((v) => !blocked.has(Number(v.account_id))) : [];
    const count = new Map();
    const slid = new Map();
    for (const v of tallies) { const k = Number(v.story_id) + ':' + Number(v.sticker); const e = slid.get(k) || { n: 0, sum: 0 }; e.n += 1; e.sum += Number(v.option); slid.set(k, e); if (Number(v.option) > 3) continue; const c = count.get(k) || [0, 0, 0, 0]; c[Number(v.option)] = (c[Number(v.option)] || 0) + 1; count.set(k, c); }
    const [who, words, sounds] = await Promise.all([authors(allowedRows), storyWords(db, allowedRows, { me, blocked, settingsOf, faces }), soundsByWave(db, allowedRows.filter((s) => !s.track_id && !s.video_muted && !s.matched_track_id).map((s) => Number(s.matched_wave_id)), { me, authors, publicFile, settingsOf })]);
    const groups = new Map();
    for (const s of [...allowedRows].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) {
      const key = storyOwner(s);
      const mineNow = Number(s.account_id) === me;
      const stickers = (s.stickers || []).map((k, i) => {
        if (!VOTED.includes(k.type)) return k;
        const voted = myVotes.get(Number(s.id) + ':' + i);
        if (k.type === 'slider') { const e = slid.get(Number(s.id) + ':' + i); const open = mineNow || voted != null; return { ...k, voted: voted ?? null, average: open && e ? Math.round(e.sum / e.n) : null, count: open && e ? e.n : 0 }; }
        if (k.type === 'quiz' && !mineNow && voted == null) { const { answer: _hidden, ...rest } = k; return { ...rest, voted: null, results: null }; }
        return { ...k, voted: voted ?? null, results: mineNow || voted != null ? (count.get(Number(s.id) + ':' + i) || [0, 0, 0, 0]).slice(0, k.options.length) : null };
      });
      const v = seen.get(Number(s.id));
      if (!groups.has(key)) groups.set(key, { key, owner: who(s), mine: mineNow, muted: mutes.has(key), stories: [] });
      const rule = mineNow ? {} : conf(Number(s.account_id));
      groups.get(key).stories.push(storyOut({ ...s, stickers }, Boolean(v), { liked: Boolean(v?.liked), ...(words.get(Number(s.id)) || {}), ...(rule.story_send_on === false ? { noSend: true } : {}), ...(rule.story_reshare === false ? { noReshare: true } : {}), ...(sounds.has(Number(s.matched_wave_id)) ? { original: sounds.get(Number(s.matched_wave_id)) } : {}) }));
    }
    // Yours: how many saw each one and the last few faces (Instagram's "Activity" on your story).
    const mineIds = allowedRows.filter((s) => Number(s.account_id) === me).map((s) => Number(s.id));
    if (mineIds.length) {
      // The same people as in the list behind it: nobody blocked, nobody who's gone.
      const views = ((await db.select('app_story_views', 'select=story_id,account_id,liked&story_id=in.(' + mineIds.join(',') + ')&order=created_at.desc&limit=5000').catch(() => [])) || []).filter((v) => Number(v.account_id) !== me && !blocked.has(Number(v.account_id)));
      const per = new Map();
      for (const v of views) { const k = Number(v.story_id); const e = per.get(k) || { count: 0, likes: 0, ids: [], likers: [] }; e.count += 1; if (v.liked) { e.likes += 1; if (e.likers.length < 6) e.likers.push(Number(v.account_id)); } if (e.ids.length < 3) e.ids.push(Number(v.account_id)); per.set(k, e); }
      const face = await faces(views.slice(0, 600).map((v) => v.account_id));
      for (const g of groups.values()) {
        if (!g.mine) continue;
        g.stories = g.stories.map((x) => { const e = per.get(Number(x.id)); return { ...x, views: e?.count || 0, likes: e?.likes || 0, likers: (e?.likers || []).map((id) => face(id)).filter(Boolean).map((p) => ({ name: p.name, avatar: p.avatar })), viewers: (e?.ids || []).map((id) => face(id)).filter(Boolean).map((p) => ({ name: p.name, avatar: p.avatar })) }; });
      }
    }
    const list = [...groups.values()].map((g) => ({ ...g, allSeen: g.stories.every((x) => x.seen || x.mine), latest: g.stories[g.stories.length - 1].at, closeFriends: g.stories.some((x) => x.closeFriends && !x.seen) }));
    // Yours first, then the ones with something new (newest first), then the rest; muted at the end.
    return list.sort((a, b) => (Number(b.mine) - Number(a.mine)) || (Number(a.muted) - Number(b.muted)) || (Number(a.allSeen) - Number(b.allSeen)) || String(b.latest).localeCompare(String(a.latest)));
  };
  const storyColumns = 'id,account_id,artist_id,kind,media_path,poster_path,duration,track_id,sound_start,caption,status,created_at,expires_at,overlays,stickers,audience,video_muted,allow_replies,filter,layout,drawing_path,matched_track_id,matched_wave_id';
  const liveStories = () => 'status=eq.live&expires_at=gt.' + encodeURIComponent(new Date().toISOString());
  if (path === '/api/app/w/stories' && method === 'GET') {
    const f = await myFollows();
    const people = [...f.people, me].slice(0, 400); const pages = [...f.artists].slice(0, 400);
    const or = ['account_id.in.(' + people.join(',') + ')', pages.length ? 'artist_id.in.(' + pages.join(',') + ')' : ''].filter(Boolean).join(',');
    const rows = (await sure(() => db.select('app_stories', 'select=' + storyColumns + '&' + liveStories() + '&audience=neq.direct&or=(' + or + ')&order=created_at.desc&limit=600'))) || [];
    return reply({ groups: await storyGroups(rows) });
  }
  // The ones up now; for the app's own account also what it hid or banned of them.
  const upStories = async (q) => withHeld(db, me, 'story', (await sure(() => db.select('app_stories', 'select=' + storyColumns + '&' + (isOfficial(me) ? liveStories().replace('status=eq.live', 'status=in.(live,hidden,removed)') : liveStories()) + q))) || []);
  const storiesOfX = path.match(/^\/api\/app\/w\/stories\/of\/(person|artist)\/(\d+)$/);
  if (storiesOfX && method === 'GET') {
    const id = Number(storiesOfX[2]);
    const q = storiesOfX[1] === 'artist' ? 'artist_id=eq.' + id : 'artist_id=is.null&account_id=eq.' + id;
    const rows = await upStories('&audience=neq.direct&' + q + '&order=created_at.desc&limit=100');
    return reply({ groups: await storyGroups(rows) });
  }
  // Mute someone's stories (they go to the end of the tray, greyed), or unmute.
  const muteX = path.match(/^\/api\/app\/w\/stories\/mute\/([ap]\d+)$/);
  if (muteX && (method === 'POST' || method === 'DELETE')) {
    if (method === 'POST') await db.upsert('app_story_mutes', [{ account_id: me, owner_key: muteX[1] }], { onConflict: 'account_id,owner_key', returning: false });
    else await db.remove('app_story_mutes', 'account_id=eq.' + me + '&owner_key=eq.' + muteX[1], { returning: false });
    return reply({ ok: true });
  }
  // Hide your story from people: the list, and adding or taking someone off it.
  if (path === '/api/app/w/stories/hidden' && method === 'GET') {
    const off = await blockedWith(); const rows = ((await db.select('app_story_hidden', 'select=viewer_id&owner_id=eq.' + me + '&limit=1000').catch(() => [])) || []).filter((r) => !off.has(Number(r.viewer_id)));
    const face = await faces(rows.map((r) => r.viewer_id));
    return reply({ people: rows.map((r) => face(r.viewer_id)).filter(Boolean) });
  }
  // A whole change of who's hidden from, or of your close friends, at once.
  if (path === '/api/app/w/stories/people' && method === 'POST') {
    const data = await body(request); const close = data.list === 'close';
    if (!close && data.list !== 'hidden') return fail('Not found.', 404);
    const ids = (x) => [...new Set((Array.isArray(x) ? x : []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0 && n !== me))].slice(0, 1000);
    const table = close ? 'app_close_friends' : 'app_story_hidden'; const them = close ? 'friend_id' : 'viewer_id';
    const off = ids(data.remove); let add = ids(data.add);
    if (add.length) {
      const [real, blocked] = await Promise.all([db.select('app_listeners', 'select=id&id=in.(' + add.join(',') + ')').then((r) => new Set(nums(r, 'id'))), close ? blockedWith() : new Set()]);
      add = add.filter((x) => real.has(x) && !blocked.has(x));
    }
    if (off.length) await db.remove(table, 'owner_id=eq.' + me + '&' + them + '=in.(' + off.join(',') + ')', { returning: false });
    if (add.length) await db.upsert(table, add.map((x) => ({ owner_id: me, [them]: x })), { onConflict: 'owner_id,' + them, returning: false });
    return reply({ ok: true });
  }
  const hideX = path.match(/^\/api\/app\/w\/stories\/hidden\/(\d+)$/);
  if (hideX && (method === 'POST' || method === 'DELETE')) {
    const other = Number(hideX[1]);
    if (other === me) return fail('Pick someone else.');
    if (method === 'POST') await db.upsert('app_story_hidden', [{ owner_id: me, viewer_id: other }], { onConflict: 'owner_id,viewer_id', returning: false });
    else await db.remove('app_story_hidden', 'owner_id=eq.' + me + '&viewer_id=eq.' + other, { returning: false });
    return reply({ ok: true });
  }
  // A story sent to people in Messages (like Instagram's send): one message each, with the story on
  // it; they may watch it from there (also when it isn't on the tray for them, e.g. sent privately).
  // People who blocked you, or don't take messages from you, are skipped quietly.
  const sendStoryTo = async (storyId, toList, grant) => {
    const ids = [...new Set((Array.isArray(toList) ? toList : []).map(Number).filter((x) => x > 0 && x !== me))].slice(0, 32);
    if (!ids.length) return 0;
    const [blocks, takers] = await Promise.all([
      sure(() => db.select('app_message_blocks', 'select=blocker_id,blocked_id&or=(and(blocker_id.eq.' + me + ',blocked_id.in.(' + ids.join(',') + ')),and(blocked_id.eq.' + me + ',blocker_id.in.(' + ids.join(',') + ')))')).then((r) => r || []),
      sure(() => takersOf(db, me, ids)),
    ]);
    const off = new Set(blocks.flatMap((b) => [Number(b.blocker_id), Number(b.blocked_id)]));
    const ok = ids.filter((to) => !off.has(to) && takers.has(to));
    if (!ok.length) return 0;
    if (grant) await db.upsert('app_story_recipients', ok.map((to) => ({ story_id: storyId, account_id: to, sent_by: me })), { onConflict: 'story_id,account_id', ignoreDuplicates: true, returning: false }).catch(() => {});
    await db.insert('app_messages', ok.map((to) => ({ from_id: me, to_id: to, body: '', track_id: null, story_id: storyId, story_note: 'share' })), { returning: false });
    for (const to of ok) tellLive(env, ctx, to, { t: 'message', from: me });
    const say = await noticesOf(db, ok, me, '', 'Sent you a story'); const rows = ok.filter((to) => say.get(to)).map((to) => ({ title: viewer?.name || 'LuKaWaves', body: say.get(to).body, listener_id: to, link: say.get(to).link }));
    if (rows.length) await db.insert('app_alerts', rows, { returning: false }).catch(() => {});
    return ok.length;
  };
  // Each post has a number of its own, the same however often the phone tries: what it became, if it did.
  const postKey = (k) => /^[a-z0-9]{12,40}$/.test(String(k || ''));
  const storyBefore = async (k) => (postKey(k) ? ((await db.select('app_stories', 'select=' + storyColumns + '&account_id=eq.' + me + '&post_key=eq.' + k + '&limit=1').catch(() => [])) || [])[0] || null : null);
  // Deleted while it was going up: off if it got here, and turned away if it's still on its way (asked before it's
  // put in, and again after: whichever of the two came first, it never shows).
  const dropped = async (k) => (postKey(k) ? Boolean((await db.select('app_post_drops', 'select=post_key&account_id=eq.' + me + '&post_key=eq.' + k + '&limit=1'))?.length) : false);
  const postDropX = path.match(/^\/api\/app\/w\/posting\/([a-z0-9]{12,40})$/);
  if (postDropX && method === 'DELETE') {
    await db.upsert('app_post_drops', [{ account_id: me, post_key: postDropX[1] }], { onConflict: 'account_id,post_key', ignoreDuplicates: true, returning: false });
    const mine = 'account_id=eq.' + me + '&post_key=eq.' + postDropX[1] + '&status=neq.removed';
    await Promise.all([db.update('app_stories', mine, { status: 'removed' }, { returning: false }), db.update('app_waves', mine, { status: 'removed', removed_at: new Date().toISOString() }, { returning: false })]);
    ctx.waitUntil(db.remove('app_post_drops', 'account_id=eq.' + me + '&at=lt.' + encodeURIComponent(new Date(Date.now() - 30 * 864e5).toISOString()), { returning: false }).catch(() => {}));
    return reply({ ok: true });
  }
  if (path === '/api/app/w/stories' && method === 'POST') {
    if (!(await switchOn(db, 'wavesPosting'))) return fail('Posting is paused for a little while. Try again soon.', 503);
    const data = await body(request);
    const media = text(data.media, 200);
    const m = media.match(new RegExp('^waves/' + me + '/[a-z0-9]+\\.(mp4|mov|m4v|jpg|jpeg|png|webp|heic)$'));
    if (!m) return fail('Send the photo or video first.');
    const photo = /^(jpg|jpeg|png|webp|heic)$/.test(m[1]);
    const poster = new RegExp('^waves/' + me + '/[a-z0-9]+-cover\\.jpg$').test(text(data.poster, 200)) ? text(data.poster, 200) : (photo ? media : null);
    if (await restingUntil(db, me)) return fail('Posting is paused for a day: several of your posts broke the community rules. See System notifications.', 403);
    // Tried again after its answer was lost: it's up already.
    if (await dropped(data.key)) return fail('This story is gone.', 410);
    const had = await storyBefore(data.key); if (had) return reply({ story: storyOut(had, false) });
    if (!(await allowed('story', 30, 1440))) return fail('That’s a lot of stories today. Try again tomorrow.', 429);
    let artistId = null;
    if (data.asArtist) {
      const page = ((await db.select('app_artists', 'select=id&account_id=eq.' + me + '&listener_page=eq.0&limit=1').catch(() => [])) || [])[0];
      if (page) artistId = Number(page.id);
    }
    const trackId = Number(data.trackId) || null;
    if (trackId) {
      if (!(await openSongs(db, [trackId])).length) return fail('That song can’t be used.');
    }
    const stickers = await cleanStickers(data.stickers, trackId);
    const drawing = new RegExp('^waves/' + me + '/[a-z0-9]+-draw\\.png$').test(text(data.drawing, 200)) ? text(data.drawing, 200) : null;
    const row = {
      account_id: me, artist_id: artistId, kind: photo ? 'photo' : 'video', media_path: media, poster_path: poster, status: 'live',
      duration: num(data.duration, 0, MAX_SECONDS + 5), track_id: trackId, sound_start: num(data.soundStart, 0, 3600), caption: text(data.caption, 300),
      overlays: cleanOverlays(data.overlays), stickers, audience: ['followers', 'friends', 'direct'].includes(data.audience) ? data.audience : 'everyone',
      video_muted: Boolean(data.videoMuted), allow_replies: data.allowReplies !== false,
      filter: FILTER_KEYS.includes(data.filter) ? data.filter : '', drawing_path: drawing,
      layout: cleanLayout(data.layout), kept: await settingsOf([me]).then((c) => c(me).story_archive !== false).catch(() => true),
      expires_at: new Date(Date.now() + 864e5).toISOString(),
    };
    // Sent in pieces: shown once the workflow has joined and shrunk it (a minute or two).
    const pieces = photo ? 0 : Math.max(0, Math.min(BIG_PARTS, Number(data.parts) || 0));
    if (pieces > 1) { row.status = 'processing'; row.big_parts = pieces; }
    if (postKey(data.key)) row.post_key = data.key;
    // The same one twice at once: the first is the answer to both.
    let rows; try { rows = await db.insert('app_stories', row); } catch (problem) { const first = problem?.code === '23505' ? await storyBefore(data.key) : null; if (!first) throw problem; return reply({ story: storyOut(first, false) }); }
    if (await dropped(data.key).catch(() => false)) { await db.update('app_stories', 'account_id=eq.' + me + '&post_key=eq.' + data.key, { status: 'removed' }, { returning: false }); return fail('This story is gone.', 410); }
    // Shrunk (sent in pieces), or a video with no cover yet: the workflow sees to it.
    if (!photo) ctx.waitUntil(kickWorkflowFile(env, 'video-shrink.yml'));
    if (poster || photo) ctx.waitUntil(makeSmall(env, createSupabaseStorage(env), poster || media));
    // Its own sound: Content ID finds the song in it (one sent in pieces is listened to once joined).
    if (!photo && pieces < 2) ctx.waitUntil(kickContentId(env));
    const s = Array.isArray(rows) ? rows[0] : rows;
    if (s?.id && stickers.some((k) => k.type === 'add')) s.stickers = await joinChain(db, s, stickers, me, viewer?.name).catch(() => stickers);
    if (s?.id && row.audience === 'everyone') ctx.waitUntil(noteReshares(db, s, stickers, me, viewer?.name));
    // Checked once it's up, like waves: taken down (and the maker told) if it breaks the rules.
    ctx.waitUntil((async () => {
      if (!s?.id) return;
      const seen = await lookAt([poster || media, ...photosOf(row)], [row.caption, ...row.overlays.map((o) => o.text), ...stickers.flatMap((k) => [k.question, k.prompt, k.title, k.place, k.label, k.tag, ...(k.options || [])])].filter(Boolean).join(' '));
      await storyLooked(db, { id: Number(s.id), account: me, poster: poster || null, seen });
    })());
    // People mentioned on it are told: the ones who can open it.
    const named = stickers.filter((k) => k.type === 'mention' && k.id !== me).map((k) => k.id);
    if (named.length) ctx.waitUntil((async () => {
      for (const to of await storyFor(db, s || row, await mayMention(named), data.to)) {
        await db.insert('app_alerts', { title: 'You were mentioned', body: ((viewer?.name || 'Someone') + ' mentioned you in their story').slice(0, 140), listener_id: to, link: '/wave-profile?kind=person&id=' + me }, { returning: false }).catch(() => {});
      }
    })());
    // Sent to people too (or only to them, when it's "direct"): to their Messages.
    if (s?.id && Array.isArray(data.to) && data.to.length) await sendStoryTo(Number(s.id), data.to, true).catch(() => 0);
    return reply({ story: storyOut(s || row, false) });
  }
  // "Add yours": the stories under the same words.
  const chainX = path.match(/^\/api\/app\/w\/stories\/chain\/(\d+)$/);
  if (chainX && method === 'GET') {
    const d = await openChain(db, Number(chainX[1]), me, { storyGroups, storyColumns, liveStories, faces, blockedWith });
    return d ? reply(d) : fail('This is gone.', 404);
  }
  // One story by itself (opened from Messages): for anyone who may watch it.
  const storyOneX = path.match(/^\/api\/app\/w\/stories\/one\/(\d+)$/);
  if (storyOneX && method === 'GET') {
    const r = ((await sure(() => db.select('app_stories', 'select=' + storyColumns + '&id=eq.' + Number(storyOneX[1]) + '&limit=1'))) || [])[0];
    const mine = r && Number(r.account_id) === me;
    if (!r || !(await withHeld(db, me, 'story', [r])).length || (!mine && Date.parse(r.expires_at) < Date.now())) return fail('This story is gone.', 404);
    const groups = await storyGroups([r]);
    if (!groups.length) return fail('This story is gone.', 404);
    return reply({ group: groups[0] });
  }
  // Your archive: every story of yours from the last 30 days (and older ones kept in highlights).
  if (path === '/api/app/w/stories/archive' && method === 'GET') {
    const rows = ((await db.select('app_stories', 'select=' + storyColumns + ',kept&account_id=eq.' + me + '&status=eq.live&order=created_at.desc&limit=400').catch(() => [])) || [])
      // (Put up while the archive was off: only on your story, its day.)
      .filter((x) => x.kept !== false || Date.parse(x.expires_at) > Date.now());
    const live = new Set(rows.filter((x) => Date.parse(x.expires_at) > Date.now()).map((x) => Number(x.id)));
    // With who saw each one, like on your story.
    const mineAll = (await storyGroups(rows)).filter((g) => g.mine).flatMap((g) => g.stories).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return reply({ stories: mineAll.map((x) => ({ ...x, seen: true, expired: !live.has(x.id) })) });
  }
  // The last 30 days of yours in numbers, with the people who watch the most.
  if (path === '/api/app/w/stories/month' && method === 'GET') {
    const m = (await db.rpc('app_story_month', { p_owner: me }).catch(() => null)) || { stories: 0, views: 0, people: 0, likes: 0, average: 0, best: null, fans: [] };
    const face = await faces((m.fans || []).map((x) => x.id));
    return reply({ ...m, fans: (m.fans || []).map((x) => { const p = face(x.id); return p && { ...p, n: Number(x.n) }; }).filter(Boolean) });
  }
  // Highlights on a profile: the circles, then one opened (its stories, for anyone who may see them).
  const hlOf = path.match(/^\/api\/app\/w\/highlights\/of\/(person|artist)\/(\d+)$/);
  if (hlOf && method === 'GET') {
    const id = Number(hlOf[2]);
    const q = hlOf[1] === 'artist' ? 'artist_id=eq.' + id : 'artist_id=is.null&account_id=eq.' + id;
    const list = await highlightSet({ db, q, me, storyColumns, storyGroups });
    // With their stories (?full=1), so opening one and going on to the next never waits.
    const full = url.searchParams.get('full') === '1';
    return reply({ highlights: list.map(({ group, ...h }) => (full ? { ...h, group } : h)) });
  }
  // The order they stand in on your profile.
  if (path === '/api/app/w/highlights/order' && method === 'PUT') {
    const ids = [...new Set([(await body(request)).ids || []].flat().map(Number).filter(Boolean))].slice(0, 100);
    const own = new Set(nums(await db.select('app_story_highlights', 'select=id&account_id=eq.' + me + '&limit=200').catch(() => []), 'id'));
    await Promise.all(ids.filter((x) => own.has(x)).map((x, n) => db.update('app_story_highlights', 'id=eq.' + x + '&account_id=eq.' + me, { position: n }, { returning: false })));
    return reply({ ok: true });
  }
  const hlSeen = path.match(/^\/api\/app\/w\/highlights\/(\d+)\/seen$/);
  if (hlSeen && method === 'POST') {
    const h = ((await db.select('app_story_highlights', 'select=id,account_id&id=eq.' + Number(hlSeen[1]) + '&limit=1').catch(() => [])) || [])[0];
    if (h && Number(h.account_id) !== me && !(await blockedWith()).has(Number(h.account_id))) await db.rpc('app_highlight_opened', { p_account: me, p_id: Number(h.id) }).catch(() => {});
    return reply({ ok: true });
  }
  const hlX = path.match(/^\/api\/app\/w\/highlights(?:\/(\d+))?$/);
  if (hlX && hlX[1] && method === 'GET') {
    const id = Number(hlX[1]);
    const [h] = await highlightSet({ db, q: 'id=eq.' + id, me, storyColumns, storyGroups });
    if (!h) return fail('This highlight is gone.', 404);
    return reply({ group: h.group });
  }
  if (hlX && !hlX[1] && method === 'POST') {
    const data = await body(request);
    const ids = (Array.isArray(data.storyIds) ? data.storyIds : []).map(Number).filter(Boolean).slice(0, 100);
    const own = ids.length ? ((await db.select('app_stories', 'select=id,artist_id&account_id=eq.' + me + '&id=in.(' + ids.join(',') + ')').catch(() => [])) || []) : [];
    if (!own.length) return fail('Pick at least one story.');
    // In the order they were picked.
    own.sort((a, b) => ids.indexOf(Number(a.id)) - ids.indexOf(Number(b.id)));
    const count = ((await db.select('app_story_highlights', 'select=id&account_id=eq.' + me + '&limit=101').catch(() => [])) || []).length;
    if (count >= 100) return fail('That’s a lot of highlights.');
    const artistId = data.asArtist && own[0].artist_id ? Number(own[0].artist_id) : null;
    const rows = await db.insert('app_story_highlights', { account_id: me, artist_id: artistId, title: text(data.title, 30), cover_story_id: own.some((x) => Number(x.id) === Number(data.cover)) ? Number(data.cover) : Number(own[0].id), position: count });
    const h = Array.isArray(rows) ? rows[0] : rows;
    await db.upsert('app_story_highlight_items', own.map((x, n) => ({ highlight_id: Number(h.id), story_id: Number(x.id), position: n })), { onConflict: 'highlight_id,story_id', ignoreDuplicates: true, returning: false });
    return reply({ highlight: { id: Number(h.id), title: h.title || '' } });
  }
  if (hlX && hlX[1] && (method === 'PATCH' || method === 'DELETE')) {
    const id = Number(hlX[1]);
    const h = (await db.select('app_story_highlights', 'select=id,account_id&id=eq.' + id + '&limit=1').catch(() => []))?.[0];
    if (!h || Number(h.account_id) !== me) return fail('Not yours.', 403);
    if (method === 'DELETE') { await db.remove('app_story_highlights', 'id=eq.' + id, { returning: false }); return reply({ ok: true }); }
    const data = await body(request);
    const change = {};
    if (typeof data.title === 'string') change.title = text(data.title, 30);
    const add = (Array.isArray(data.add) ? data.add : []).map(Number).filter(Boolean).slice(0, 100);
    if (add.length) {
      const own = ((await db.select('app_stories', 'select=id&account_id=eq.' + me + '&id=in.(' + add.join(',') + ')').catch(() => [])) || []).map((x) => Number(x.id));
      if (own.length) await db.upsert('app_story_highlight_items', own.map((x) => ({ highlight_id: id, story_id: x })), { onConflict: 'highlight_id,story_id', ignoreDuplicates: true, returning: false });
    }
    const remove = (Array.isArray(data.remove) ? data.remove : []).map(Number).filter(Boolean).slice(0, 100);
    if (remove.length) await db.remove('app_story_highlight_items', 'highlight_id=eq.' + id + '&story_id=in.(' + remove.join(',') + ')', { returning: false });
    // The whole list at once, in its order (the edit screen): what isn't in it leaves the highlight.
    if (Array.isArray(data.stories)) {
      const want = [...new Set(data.stories.map(Number).filter(Boolean))].slice(0, 200);
      const own = new Set(want.length ? nums(await db.select('app_stories', 'select=id&account_id=eq.' + me + '&id=in.(' + want.join(',') + ')').catch(() => []), 'id') : []);
      const keep = want.filter((x) => own.has(x));
      if (!keep.length) return fail('Pick at least one story.');
      await db.upsert('app_story_highlight_items', keep.map((x, n) => ({ highlight_id: id, story_id: x, position: n })), { onConflict: 'highlight_id,story_id', returning: false });
      await db.remove('app_story_highlight_items', 'highlight_id=eq.' + id + '&story_id=not.in.(' + keep.join(',') + ')', { returning: false });
    }
    // Something new in it: its ring lights up again for the people who had opened it.
    if (add.length || Array.isArray(data.stories)) change.updated_at = new Date().toISOString();
    if (Number(data.cover) && ((await db.select('app_stories', 'select=id&account_id=eq.' + me + '&id=eq.' + Number(data.cover) + '&limit=1').catch(() => [])) || []).length) change.cover_story_id = Number(data.cover);
    if (Object.keys(change).length) await db.update('app_story_highlights', 'id=eq.' + id, change, { returning: false });
    return reply({ ok: true });
  }
  // How stories were watched (stepped on, back, left…), sent together when the viewer closes.
  if (path === '/api/app/w/stories/steps' && method === 'POST') {
    const rows = cleanSteps((await body(request)).steps);
    if (!rows.length) return reply({ ok: true });
    // Only stories of someone else that this account has really opened.
    const seen = new Set(nums(await db.select('app_story_views', 'select=story_id&account_id=eq.' + me + '&story_id=in.(' + rows.map((r) => r.id).join(',') + ')').catch(() => []), 'story_id'));
    const own = rows.filter((r) => seen.has(r.id));
    if (own.length) await db.rpc('app_story_stepped', { p_account: me, p_rows: own }).catch(() => {});
    return reply({ ok: true });
  }
  const oneSaid = await handleStoryComment({ path, method, request, env, ctx, db, me, reply, fail, text, body, lookAt, reported,
    storyOf: async (id) => { const r = (await sure(() => db.select('app_stories', 'select=' + storyColumns + '&id=eq.' + id + '&limit=1'))) || []; if (!r.length || !(await withHeld(db, me, 'story', r)).length) return false; if (Number(r[0].account_id) === me) return true;
      return (Date.parse(r[0].expires_at) > Date.now() || ((await db.select('app_story_highlight_items', 'select=story_id&story_id=eq.' + id + '&limit=1').catch(() => [])) || []).length > 0) && (await storyGroups(r)).length > 0; } });
  if (oneSaid) return oneSaid;
  const storyX = path.match(/^\/api\/app\/w\/stories\/(\d+)(?:\/(view|viewers|numbers|like|react|reply|vote|answer|report|send|comments))?$/);
  if (storyX) {
    const id = Number(storyX[1]);
    const s = ((await sure(() => db.select('app_stories', 'select=' + storyColumns + '&id=eq.' + id + '&limit=1'))) || [])[0];
    if (!s || (s.status === 'removed' && !(await withHeld(db, me, 'story', [s])).length)) return fail('This story is gone.', 404);
    const mine = Number(s.account_id) === me;
    const owner = Number(s.account_id);
    const inHighlight = async () => ((await db.select('app_story_highlight_items', 'select=story_id&story_id=eq.' + id + '&limit=1').catch(() => [])) || []).length > 0;
    const canSeeStory = async () => mine || ((await withHeld(db, me, 'story', [s])).length > 0 && (Date.parse(s.expires_at) > Date.now() || (await inHighlight())) && (await storyGroups([s])).length > 0);
    const act = storyX[2];
    if (act === 'comments') { const said = await handleStorySaid({ method, request, env, ctx, db, me, viewer, s, canSeeStory, reply, fail, text, body, faces, blockedWith, settingsOf, allowed, lookAt, mentionAlert }); if (said) return said; }
    // Yours, from its More menu (like Instagram's): turn replies off or on, archive it now (it leaves
    // your story and stays in your archive), or mention someone on it after posting.
    if (!act && method === 'PATCH') {
      if (!mine) return fail('Only you can change your story.', 403);
      const data = await body(request);
      const change = {};
      if (typeof data.allowReplies === 'boolean') change.allow_replies = data.allowReplies;
      if (data.archive === true) { change.expires_at = new Date().toISOString(); change.kept = true; }
      if (data.mention && Number(data.mention.id) && Number(data.mention.id) !== me) {
        const who = Number(data.mention.id);
        const list = Array.isArray(s.stickers) ? s.stickers : [];
        if (!list.some((k) => k.type === 'mention' && Number(k.id) === who) && list.length < 10) {
          const username = (await faces([who]))(who)?.username;
          if (!username || (await blockedWith()).has(who)) return fail('Not found.', 404);
          change.stickers = [...list, { type: 'mention', username, id: who, x: 0.5, y: Math.min(0.9, 0.78 + list.filter((k) => k.type === 'mention').length * 0.06), scale: 0.9 }];
          if ((await storyFor(db, s, await mayMention([who]))).length) await db.insert('app_alerts', { title: 'You were mentioned', body: ((viewer?.name || 'Someone') + ' mentioned you in their story').slice(0, 140), listener_id: who, link: '/wave-profile?kind=person&id=' + me }, { returning: false }).catch(() => {});
        }
      }
      if (Object.keys(change).length) await db.update('app_stories', 'id=eq.' + id, change, { returning: false });
      return reply({ ok: true });
    }
    if (act === 'view' && method === 'POST') {
      if (mine) return reply({ ok: true });
      if (!(await canSeeStory())) return fail('This story is gone.', 404);
      await db.upsert('app_story_views', [{ story_id: id, account_id: me }], { onConflict: 'story_id,account_id', ignoreDuplicates: true, returning: false }).catch(() => {});
      // The maker's Activity counts up while it's open.
      tellLive(env, ctx, owner, { t: 'story', id });
      return reply({ ok: true });
    }
    // Its numbers: who it reached and what they did.
    if (act === 'numbers' && method === 'GET') {
      if (!mine) return fail('Only you can see this.', 403);
      return reply((await db.rpc('app_story_numbers', { p_story: id, p_owner: me })) || {});
    }
    if (act === 'viewers' && method === 'GET') {
      if (!mine) return fail('Only you can see who saw your story.', 403);
      return reply(await storyViewers({ db, story: s, me, faces, blockedWith }));
    }
    // A heart (or taking it back): the owner sees it in the viewers list.
    if (act === 'like' && method === 'POST') {
      if (mine || !(await canSeeStory())) return fail('This story is gone.', 404);
      const on = (await body(request)).on !== false;
      await db.upsert('app_story_views', [{ story_id: id, account_id: me, liked: on }], { onConflict: 'story_id,account_id', returning: false });
      tellLive(env, ctx, owner, { t: 'story', id });
      return reply({ ok: true, liked: on });
    }
    // Send this story to people in Messages (yours, or someone's that's for everyone).
    if (act === 'send' && method === 'POST') {
      if (!(await canSeeStory())) return fail('This story is gone.', 404);
      if (!mine && s.audience !== 'everyone') return fail('This story can’t be sent on.', 403);
      if (!mine && (await settingsOf([owner]))(owner).story_send_on === false) return fail('This story can’t be sent on.', 403);
      if (!(await allowed('story-send', 60, 60))) return fail('That’s a lot of sending. Try again in a bit.', 429);
      const n = await sendStoryTo(id, (await body(request)).to, mine);
      return reply({ ok: true, sent: n });
    }
    // Replies and quick reactions go to Messages, if the owner takes replies from you.
    if ((act === 'reply' || act === 'react' || act === 'answer') && method === 'POST') {
      if (mine || !(await canSeeStory())) return fail('This story is gone.', 404);
      const data = await body(request);
      const rule = ((await sure(() => db.select('app_wave_settings', 'select=story_replies&account_id=eq.' + owner + '&limit=1'))) || [])[0]?.story_replies || 'everyone';
      if (s.allow_replies === false || rule === 'off') return fail('Replies are off for this story.', 403);
      if (rule === 'followers') {
        const ok = (await followersAmong(db, me, [owner]).catch(() => new Set())).has(owner);
        if (!ok) return fail('Only people they follow can reply.', 403);
      }
      if (!(await allowed('story-reply', 30, 10))) return fail('Slow down a little.', 429);
      // It lands in Messages tied to the story, so the chat shows which story it was about.
      let message = ''; let note = act;
      if (act === 'react') {
        const emoji = text(data.emoji, 8);
        if (!['😂', '😮', '😍', '😢', '👏', '🔥', '🎉', '💯', '❤️'].includes(emoji)) return fail('Pick a reaction.');
        await db.upsert('app_story_views', [{ story_id: id, account_id: me, reaction: emoji }], { onConflict: 'story_id,account_id', returning: false }).catch(() => {});
        message = emoji;
      } else if (act === 'answer') {
        const at = Number(data.sticker) || 0;
        const k = (s.stickers || [])[at];
        message = text(data.text, 300);
        if (!k || k.type !== 'question' || !message) return fail('Write an answer.');
        note = 'answer:' + at;
      } else {
        message = text(data.text, 1000);
        if (!message) return fail('Write a message.');
      }
      await db.insert('app_messages', { from_id: me, to_id: owner, body: message, track_id: null, story_id: id, story_note: note }, { returning: false });
      tellLive(env, ctx, owner, { t: 'message', from: me });
      const say = await noticeOf(db, owner, me, message, act === 'react' ? 'Reacted ' + message + ' to your story' : act === 'answer' ? 'Answered your question: ' + message.slice(0, 100) : 'Replied to your story: ' + message.slice(0, 100));
      if (say) await db.insert('app_alerts', { title: viewer?.name || 'LuKaWaves', body: say.body, listener_id: owner, link: say.link }, { returning: false }).catch(() => {});
      return reply({ ok: true });
    }
    if (act === 'vote' && method === 'POST') {
      if (mine || !(await canSeeStory())) return fail('This story is gone.', 404);
      const data = await body(request);
      const index = Number(data.sticker) || 0;
      const k = (s.stickers || [])[index];
      const option = Number(data.option);
      const most = k?.type === 'slider' ? 101 : ['poll', 'quiz'].includes(k?.type) ? k.options.length : 0;
      if (!Number.isInteger(option) || option < 0 || option >= most) return fail('Pick an answer.');
      await db.upsert('app_story_votes', [{ story_id: id, account_id: me, sticker: index, option }], { onConflict: 'story_id,account_id,sticker', ignoreDuplicates: true, returning: false });
      const all = (await db.select('app_story_votes', 'select=option&story_id=eq.' + id + '&sticker=eq.' + index + '&limit=20000').catch(() => [])) || [];
      if (k.type === 'slider') return reply({ ok: true, average: all.length ? Math.round(all.reduce((n, v) => n + Number(v.option), 0) / all.length) : null, count: all.length });
      const results = k.options.map((_, i) => all.filter((v) => Number(v.option) === i).length);
      return reply({ ok: true, results, ...(k.type === 'quiz' ? { answer: k.answer } : {}) });
    }
    if (act === 'report' && method === 'POST') {
      if (mine) return fail('That’s yours.');
      const reason = text((await body(request)).reason, 40) || 'other';
      if (!(await canSeeStory())) return fail('This story is gone.', 404);
      await reported('app_story_reports', { story_id: id, reporter_id: me, reason });
      return reply({ ok: true });
    }
    if (!act && method === 'DELETE') {
      if (!mine) return fail('Not yours.', 403);
      await db.update('app_stories', 'id=eq.' + id, { status: 'removed' }, { returning: false });
      return reply({ ok: true });
    }
  }

  if (commentsX && method === 'POST') {
    const id = Number(commentsX[1]);
    const data = await body(request);
    const message = text(data.body, 500);
    // A photo, a sticker or a voice note can go with the text (or alone), uploaded first to your folder.
    const m = data.media || null;
    // (A saved sticker can be someone else's picture; photos and voice notes come from your own folder.)
    const media = m && ['image', 'sticker', 'voice'].includes(m.kind) && new RegExp('^waves/' + (m.kind === 'sticker' ? '\\d+' : me) + '/c[a-z0-9]+\\.(jpg|jpeg|png|webp|gif|m4a|aac|mp4)$').test(text(m.path, 200))
      ? { media_kind: m.kind, media_path: text(m.path, 200), media_w: Math.round(num(m.width, 0, 8000, 0)) || null, media_h: Math.round(num(m.height, 0, 8000, 0)) || null, media_seconds: m.kind === 'voice' ? num(m.seconds, 0, 120, 0) : null }
      : null;
    if (!message && !media) return fail('Write a comment.');
    const w = await canSee(id);
    if (!w || w.status !== 'live') return fail('This wave is gone.', 404);
    if (w.allow_comments === false) return fail('Comments are off for this wave.', 403);
    if (Number(w.account_id) !== me) {
      const rule = (await settingsOf([w.account_id]))(w.account_id).comments;
      if (rule === 'off') return fail('Comments are off for this wave.', 403);
      if (rule === 'followers') {
        const f = await myFollows();
        const full = ((await db.select('app_waves', 'select=artist_id&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
        const ok = letIn(f, w.account_id, full?.artist_id);
        if (!ok) return fail('Only followers can comment on this wave.', 403);
      }
    }
    const recent = (await db.select('app_wave_comments', 'select=id&account_id=eq.' + me + '&created_at=gte.' + new Date(Date.now() - 60e3).toISOString()).catch(() => [])) || [];
    if (recent.length >= 8) return fail('Slow down a little.', 429);
    // A reply sits under a comment of this same wave, one level deep.
    const under = Number(data.parentId) ? ((await sure(() => db.select('app_wave_comments', 'select=id,parent_id&id=eq.' + Number(data.parentId) + '&wave_id=eq.' + id + '&limit=1'))) || [])[0] : null;
    const parentId = under ? Number(under.parent_id) || Number(under.id) : null; const answers = under ? Number(under.id) : null;
    const rows = await db.insert('app_wave_comments', { wave_id: id, account_id: me, body: message, parent_id: parentId, ...(media || {}) });
    ctx.waitUntil(bump(id, 'comments', 1));
    // Tell the wave's maker (and the person replied to) in the app.
    const who = viewer.name || viewer.username || 'Someone';
    const said = message || (media?.media_kind === 'voice' ? '🎤' : media?.media_kind === 'sticker' ? '😀' : '📷');
    const row = Array.isArray(rows) ? rows[0] : rows;
    const spot = '/wave?id=' + id + (row?.id ? '&comment=' + Number(row.id) : '');
    // (One its owner filters out is seen by its writer only: nobody hears of it.)
    const quiet = Number(w.account_id) !== me && filteredBy((await settingsOf([w.account_id]))(w.account_id))(message);
    const alertTo = async (to, title) => { if (!quiet && to && to !== me && !(await blockedWith()).has(to) && !(await isRestricted(db, to, me))) await db.insert('app_alerts', { title, body: (who + ': ' + said).slice(0, 140), listener_id: to, link: spot }, { returning: false }).catch(() => {}); };
    ctx.waitUntil(alertTo(Number(w.account_id), 'New comment on your wave'));
    if (!quiet) ctx.waitUntil(mentionAlert(message, 'mentioned you in a comment', spot, w));
    if (parentId) {
      const parent = ((await db.select('app_wave_comments', 'select=account_id&id=eq.' + answers + '&limit=1').catch(() => [])) || [])[0];
      if (parent && Number(parent.account_id) !== Number(w.account_id)) ctx.waitUntil(alertTo(Number(parent.account_id), 'New reply to your comment'));
    }
    // What it says is checked, and its photo or sticker: one that breaks the rules is taken down, and its writer told why.
    if (row?.id && (message || media?.media_kind !== 'voice')) ctx.waitUntil((async () => {
      const seen = await lookAt(media && media.media_kind !== 'voice' ? [media.media_path] : [], message, { kind: 'comment', ref: Number(row.id) });
      if (!seen.hits.length) return;
      await db.remove('app_wave_comments', 'id=eq.' + Number(row.id), { returning: false }).catch(() => {});
      await systemNote(db, me, 'commentDown', { why: seen.hits.join(','), text: message.slice(0, 120) }, { link: '/wave?id=' + id });
    })());
    return reply({ comment: { id: Number(row?.id) || 0, body: message, media: media ? mediaOf(media) : null, at: new Date().toISOString(), mine: true, creator: Number(w.account_id) === me, likes: 0, liked: false, creatorLiked: false, disliked: false, parentId, replies: [], person: (await faces([me]))(me) } });
  }
  // Someone liked your comment, or reposted your wave: told once a day per person, so doing it again doesn't spam.
  const tellOnce = async (id, what) => {
    const row = what === 'comment'
      ? ((await db.select('app_wave_comments', 'select=account_id,wave_id&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0]
      : ((await db.select('app_waves', 'select=account_id&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
    const to = Number(row?.account_id); if (!to || to === me) return;
    const link = what === 'comment' ? '/wave?id=' + Number(row.wave_id) + '&comment=' + id : '/wave?id=' + id;
    const said = ((viewer?.name || viewer?.username || 'Someone') + (what === 'comment' ? ' ❤️ liked your comment' : ' 🔁 reposted your wave')).slice(0, 140);
    const dup = ((await db.select('app_alerts', 'select=id&listener_id=eq.' + to + '&link=eq.' + encodeURIComponent(link) + '&body=eq.' + encodeURIComponent(said) + '&created_at=gt.' + new Date(Date.now() - 864e5).toISOString() + '&limit=1').catch(() => [])) || []).length;
    if (!dup) await db.insert('app_alerts', { title: 'LuKa Waves', body: said, listener_id: to, link }, { returning: false }).catch(() => {});
  };
  const commentLikeX = path.match(/^\/api\/app\/w\/comments\/(\d+)\/like$/);
  if (commentLikeX && (method === 'POST' || method === 'DELETE')) {
    const id = Number(commentLikeX[1]);
    if (method === 'POST') { const c = ((await sure(() => db.select('app_wave_comments', 'select=wave_id,account_id&id=eq.' + id + '&limit=1'))) || [])[0]; if (!c || !(await canSee(c.wave_id)) || (await blockedWith()).has(Number(c.account_id))) return fail('This comment is gone.', 404); }
    const had = ((await sure(() => db.select('app_wave_comment_likes', 'select=comment_id&account_id=eq.' + me + '&comment_id=eq.' + id))) || []).length > 0;
    if (method === 'POST' && !had) { await db.upsert('app_wave_comment_likes', [{ account_id: me, comment_id: id }], { onConflict: 'account_id,comment_id', returning: false }); ctx.waitUntil(db.rpc('app_wave_comment_bump', { p_comment: id, p_delta: 1 }).catch(() => {})); ctx.waitUntil(tellOnce(id, 'comment')); }
    if (method === 'DELETE' && had) { await db.remove('app_wave_comment_likes', 'account_id=eq.' + me + '&comment_id=eq.' + id, { returning: false }); ctx.waitUntil(db.rpc('app_wave_comment_bump', { p_comment: id, p_delta: -1 }).catch(() => {})); }
    return reply({ ok: true });
  }
  const commentDislikeX = path.match(/^\/api\/app\/w\/comments\/(\d+)\/dislike$/);
  if (commentDislikeX && (method === 'POST' || method === 'DELETE')) {
    const id = Number(commentDislikeX[1]);
    if (method === 'POST') { const c = ((await sure(() => db.select('app_wave_comments', 'select=wave_id,account_id&id=eq.' + id + '&limit=1'))) || [])[0]; if (!c || !(await canSee(c.wave_id)) || (await blockedWith()).has(Number(c.account_id))) return fail('This comment is gone.', 404); }
    const had = ((await sure(() => db.select('app_wave_comment_dislikes', 'select=comment_id&account_id=eq.' + me + '&comment_id=eq.' + id))) || []).length > 0;
    if (method === 'POST' && !had) { await db.upsert('app_wave_comment_dislikes', [{ account_id: me, comment_id: id }], { onConflict: 'account_id,comment_id', returning: false }); ctx.waitUntil(db.rpc('app_wave_comment_dislike_bump', { p_comment: id, p_delta: 1 }).catch(() => {})); }
    if (method === 'DELETE' && had) { await db.remove('app_wave_comment_dislikes', 'account_id=eq.' + me + '&comment_id=eq.' + id, { returning: false }); ctx.waitUntil(db.rpc('app_wave_comment_dislike_bump', { p_comment: id, p_delta: -1 }).catch(() => {})); }
    return reply({ ok: true });
  }
  const commentDelX = path.match(/^\/api\/app\/w\/comments\/(\d+)$/);
  if (commentDelX && method === 'DELETE') {
    const c = ((await sure(() => db.select('app_wave_comments', 'select=id,wave_id,account_id&id=eq.' + Number(commentDelX[1]) + '&limit=1'))) || [])[0];
    if (!c) return reply({ ok: true });
    const w = ((await sure(() => db.select('app_waves', 'select=account_id&id=eq.' + Number(c.wave_id) + '&limit=1'))) || [])[0];
    if (Number(c.account_id) !== me && Number(w?.account_id) !== me) return fail('Not yours.', 403);
    const gone = ((await db.remove('app_wave_comments', 'or=(id.eq.' + Number(c.id) + ',parent_id.eq.' + Number(c.id) + ')').catch(() => [])) || []).length || 1;
    ctx.waitUntil(bump(Number(c.wave_id), 'comments', -gone));
    return reply({ ok: true });
  }

  // The numbers on the waves being watched, as they are now.
  if (path === '/api/app/w/numbers' && method === 'GET') {
    const ids = [...new Set((url.searchParams.get('ids') || '').split(',').map(Number).filter((x) => x > 0))].slice(0, 6);
    if (!ids.length) return reply({ waves: [] });
    const [rows, line] = await Promise.all([
      // Only of the ones you may see: followers' and close friends' included, a private account's not.
      db.select('app_waves', 'select=id,account_id,artist_id,visibility,likes,comments,saves,shares,views,reposts&id=in.(' + ids.join(',') + ')&status=eq.live').then((r) => r || []).catch(() => []).then(visible),
      // And whoever you follow has just reposted it.
      lineOf(ids),
    ]);
    const [conf, theirs] = await Promise.all([settingsOf(nums(rows, 'account_id')), blockedWith().then((off) => theirsIn(db, off, ids))]);
    return reply({ waves: rows.map((w) => ({ id: Number(w.id), ...(conf(w.account_id).hide_likes && Number(w.account_id) !== me ? { likes: 0, likesHidden: true } : { likes: less(w.likes, theirs(w.id).likes) }), comments: less(w.comments, theirs(w.id).comments), saves: less(w.saves, theirs(w.id).saves), shares: Number(w.shares) || 0, views: Number(w.views) || 0, reposts: less(w.reposts, theirs(w.id).reposts),
      ...(me ? { repostedBy: line.get(Number(w.id))?.repostedBy || [], repostedCount: line.get(Number(w.id))?.repostedCount || 0 } : {}) })) });
  }
  // Who liked a wave of yours: the Likes page beside its comments, and the faces floating up over it.
  const likersX = path.match(/^\/api\/app\/w\/waves\/(\d+)\/likers$/);
  if (likersX && method === 'GET') {
    const id = Number(likersX[1]); const w = me ? ((await db.select('app_waves', 'select=account_id&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0] : null;
    if (!w || Number(w.account_id) !== me) return fail('Not yours.', 403);
    const whole = (k, most, not) => Math.max(0, Math.min(most, Math.floor(Number(url.searchParams.get(k) ?? not)) || 0)); const skip = whole('skip', 1e6, 0);
    const got = await db.rpc('app_wave_likers', { p_wave: id, p_me: me, p_skip: skip, p_limit: whole('limit', 100, 40) || 40 }); const all = (Array.isArray(got) ? got[0] : got) || { total: 0, items: [] };
    const items = (all.items || []).filter((p) => p.id).map((p) => ({ ...p, avatar: mediaUrl(p.avatar || '') }));
    return reply({ total: Number(all.total) || 0, items, more: skip + items.length < Number(all.total) });
  }
  const toggleX = path.match(/^\/api\/app\/w\/waves\/(\d+)\/(like|save|not-interested|repost)$/);
  if (toggleX && (method === 'POST' || method === 'DELETE')) {
    const id = Number(toggleX[1]);
    const it = method === 'POST' ? await canSee(id) : null;
    if (method === 'POST' && !it) return fail('This wave is gone.', 404);
    // Only what's for everyone is passed on, never your own nor a private account's.
    if (it && toggleX[2] === 'repost') {
      if (Number(it.account_id) === me || (it.visibility || 'everyone') !== 'everyone' || (await settingsOf([it.account_id]))(it.account_id).private) return fail("This wave can't be reposted.", 403);
      if (!(await allowed('repost', 60, 10))) return fail('Slow down a little.', 429);
    }
    const table = toggleX[2] === 'like' ? 'app_wave_likes' : toggleX[2] === 'save' ? 'app_wave_saves' : toggleX[2] === 'repost' ? 'app_wave_reposts' : 'app_wave_not_interested';
    const field = toggleX[2] === 'like' ? 'likes' : toggleX[2] === 'save' ? 'saves' : '';
    // A few words with a repost, for the people who follow you; sent again, they change.
    const sent = toggleX[2] === 'repost' && method === 'POST' ? (await body(request).catch(() => ({})))?.note : undefined; const note = text(sent || '', 80);
    const no = note ? await profileLook(env, db, me, { words: note }) : ''; if (no) return fail('Some words here break the community rules.', 400);
    // In one step, so tapping fast can never count twice: what the database says is new (or gone) is.
    const changed = method === 'POST' ? ((await db.upsert(table, [{ account_id: me, wave_id: id, ...(note ? { note } : {}) }], { onConflict: 'account_id,wave_id', ignoreDuplicates: true })) || []).length > 0
      : ((await db.remove(table, 'account_id=eq.' + me + '&wave_id=eq.' + id)) || []).length > 0;
    if (method === 'POST' && !changed && sent !== undefined) await db.update(table, 'account_id=eq.' + me + '&wave_id=eq.' + id, { note }, { returning: false });
    if (method === 'POST' && changed) {
      if (field) ctx.waitUntil(bump(id, field, 1));
      if (toggleX[2] === 'repost') ctx.waitUntil(tellOnce(id, 'repost'));
      // A like tells the maker (like TikTok), once a day per person and wave, so liking again doesn't spam.
      if (toggleX[2] === 'like') ctx.waitUntil((async () => {
        const w = ((await db.select('app_waves', 'select=account_id&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
        const to = Number(w?.account_id); if (!to || to === me) return;
        const link = '/wave?id=' + id; const who = viewer?.name || viewer?.username || 'Someone';
        const body = (who + ' ❤️ liked your wave').slice(0, 140);
        const dup = ((await db.select('app_alerts', 'select=id&listener_id=eq.' + to + '&link=eq.' + encodeURIComponent(link) + '&body=eq.' + encodeURIComponent(body) + '&created_at=gt.' + new Date(Date.now() - 864e5).toISOString() + '&limit=1').catch(() => [])) || []).length;
        if (!dup) await db.insert('app_alerts', { title: 'LuKa Waves', body, listener_id: to, link }, { returning: false }).catch(() => {});
      })());
    } else if (method === 'DELETE' && changed) {
      if (field) ctx.waitUntil(bump(id, field, -1));
      // No longer saved: out of your collections too.
      if (toggleX[2] === 'save') ctx.waitUntil((async () => {
        const mine = nums(await db.select('app_wave_collections', 'select=id&account_id=eq.' + me).catch(() => []), 'id');
        if (mine.length) await db.remove('app_wave_collection_items', 'wave_id=eq.' + id + '&collection_id=in.(' + mine.join(',') + ')', { returning: false }).catch(() => {});
      })());
    }
    if (toggleX[2] === 'not-interested') return reply({ ok: true });
    // And the numbers as they stand now.
    const n = ((await db.select('app_waves', 'select=account_id,likes,saves,reposts&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
    const off = (await theirsIn(db, await blockedWith(), [id]))(id);
    const quiet = n && Number(n.account_id) !== me && (await settingsOf([n.account_id]))(n.account_id).hide_likes;
    return reply({ ok: true, ...(n ? { ...(quiet ? { likes: 0, likesHidden: true } : { likes: less(n.likes, off.likes) }), saves: less(n.saves, off.saves), reposts: less(n.reposts, off.reposts) } : {}) });
  }

  const soundSaveX = path.match(/^\/api\/app\/w\/sounds\/(-?\d+)\/save$/);
  if (soundSaveX && (method === 'POST' || method === 'DELETE')) {
    const id = Number(soundSaveX[1]);
    // Below zero: a wave's own sound, while you can see the wave.
    if (method === 'POST' && !(id < 0 ? (await canSee(-id)) && (await soundsByWave(db, [-id], { me, authors, publicFile, settingsOf })).size : await songFor(db, id, me))) return fail('Not found.', 404);
    if (method === 'POST') await db.upsert('app_sound_saves', [{ account_id: me, track_id: id }], { onConflict: 'account_id,track_id', returning: false });
    else await db.remove('app_sound_saves', 'account_id=eq.' + me + '&track_id=eq.' + id, { returning: false });
    return reply({ ok: true });
  }

  const reportX = path.match(/^\/api\/app\/w\/waves\/(\d+)\/report$/);
  if (reportX && method === 'POST') {
    const data = await body(request);
    if (!(await canSee(Number(reportX[1])))) return fail('This wave is gone.', 404);
    if (await reported('app_wave_reports', { wave_id: Number(reportX[1]), reporter_id: me, reason: text(data.reason, 40), note: text(data.note, 1000) || null })) ctx.waitUntil(systemNote(db, me, 'reportGot', { waveId: Number(reportX[1]) }));
    return reply({ ok: true });
  }

  // Waves settings and privacy, like TikTok's.
  if (path === '/api/app/w/settings') {
    if (method === 'GET') return reply({ settings: (await settingsOf([me]))(me) });
    if (method === 'PATCH') {
      const data = await body(request);
      const pick = (v, list) => (list.includes(v) ? v : undefined);
      const row = { account_id: me, updated_at: new Date().toISOString() };
      let old = []; // Files nothing needs once this is saved.
      if (data.private !== undefined) row.private = Boolean(data.private);
      if (data.suggest_me !== undefined) row.suggest_me = Boolean(data.suggest_me);
      if (Array.isArray(data.feed_words)) row.feed_words = [...new Set(data.feed_words.map((w) => text(w, 30).toLowerCase()).filter(Boolean))].slice(0, 100);
      if (data.feed_reset) row.feed_reset_at = new Date().toISOString();
      { const v = pick(data.messages, ['fans']); if (v) row.messages = v; }
      { const v = pick(data.group_adds, ['everyone', 'known']); if (v) row.group_adds = v; }
      if (data.hide_unwanted !== undefined) row.hide_unwanted = Boolean(data.hide_unwanted);
      for (const k of ['comments', 'mentions', 'messages', 'duets']) { const v = pick(data[k], ['everyone', 'followers', 'none', 'off']); if (v) row[k] = v === 'none' && k === 'comments' ? 'off' : v; }
      if (data.downloads !== undefined) row.downloads = Boolean(data.downloads);
      { const v = pick(data.story_replies, ['everyone', 'followers', 'off']); if (v) row.story_replies = v; }
      for (const k of ['story_archive', 'story_reshare', 'story_send_on']) if (typeof data[k] === 'boolean') row[k] = data[k];
      if (data.show_likes !== undefined) row.show_likes = Boolean(data.show_likes);
      if (data.hide_likes !== undefined) row.hide_likes = Boolean(data.hide_likes);
      if (data.tag_approval !== undefined) row.tag_approval = Boolean(data.tag_approval);
      { const v = pick(data.tags, ['everyone', 'followers', 'none']); if (v) row.tags = v; }
      if (data.app_prefs && typeof data.app_prefs === 'object') row.app_prefs = appPrefs(data.app_prefs);
      if (data.show_liked !== undefined) row.show_liked = Boolean(data.show_liked);
      if (data.filter_spam !== undefined) row.filter_spam = Boolean(data.filter_spam);
      if (data.show_following !== undefined) row.show_following = Boolean(data.show_following);
      if (data.viewer_history !== undefined) row.viewer_history = Boolean(data.viewer_history);
      if (data.read_status !== undefined) row.read_status = Boolean(data.read_status);
      if (data.show_active !== undefined) row.show_active = Boolean(data.show_active);
      if (data.safe_mode !== undefined) row.safe_mode = Boolean(data.safe_mode);
      // (2-step verification is changed on the Security page, which asks who it is: account-security.js.)
      // The background: a photo or a GIF, never a video. Empty takes it off.
      if (typeof data.background === 'string') {
        const own = (p, kinds) => new RegExp('^waves/' + me + '/[a-z0-9]+(-cover)?\\.(' + kinds + ')$').test(p);
        if (data.background_video || (data.background && !own(data.background, 'jpg|jpeg|png|webp|gif'))) return fail('Send a photo.');
        { const no = await gifStop(env, data.background); if (no) { ctx.waitUntil(dropPictures(db, env, [data.background]).catch(() => {})); return fail(no, 413); } }
        if (data.background && (await lookAt([data.background], '', { kind: 'profile', ref: me })).hits.length) {
          ctx.waitUntil(dropPictures(db, env, [data.background]).catch(() => {}));
          return fail('This name or picture breaks the community rules.');
        }
        const was = ((await db.select('app_wave_settings', 'select=background_path,background_video&account_id=eq.' + me + '&limit=1').catch(() => [])) || [])[0];
        old = [was?.background_path, was?.background_video];
        row.background_path = data.background || null; row.background_video = null;
      }
      if (Array.isArray(data.links)) {
        const links = [...new Set(data.links.map((l) => text(l, 200)).filter(Boolean))];
        if (links.some((l) => !/^https?:\/\/[^\s.]+(\.[^\s.]+)+/i.test(l))) return fail('Check the links.');
        const no = links.length ? await profileLook(env, db, me, { words: links.join(' ') }) : ''; if (no) return fail(no);
        row.links = links.slice(0, 5);
      }
      if (Array.isArray(data.filter_words)) row.filter_words = [...new Set(data.filter_words.map((w) => text(w, 30).toLowerCase()).filter(Boolean))].slice(0, 100);
      await db.upsert('app_wave_settings', [row], { onConflict: 'account_id', returning: false });
      if (old.length) ctx.waitUntil(dropPictures(db, env, old).catch(() => {}));
      // Starting the feed over: the waves you marked "not interested" may come back too.
      if (data.feed_reset) await Promise.all(['app_wave_not_interested', 'app_taste', 'app_taste_near'].map((x) => db.remove(x, 'account_id=eq.' + me, { returning: false }).catch(() => {})));
      // Public again: everyone who was waiting is let in.
      if (data.private === false) {
        const asked = (await db.select('app_follow_requests', 'select=requester_id,artist_id&owner_id=eq.' + me + '&limit=2000').catch(() => [])) || [];
        if (asked.length) { await acceptFollows(db, me, asked); await db.remove('app_follow_requests', 'owner_id=eq.' + me, { returning: false }); }
      }
      return reply({ settings: (await settingsOf([me]))(me), ...(row.background_path ? { background: publicFile(row.background_path) } : {}) });
    }
  }
  // Activity, like TikTok's inbox: likes and comments on your waves, replies, mentions, new followers.
  if (path === '/api/app/w/activity' && method === 'GET') {
    const since = new Date(Date.now() - 45 * 864e5).toISOString();
    // What doesn't wait for something else is asked together.
    const list = (rows) => rows.then((r) => r || []).catch(() => []); const must = (rows) => sure(rows).then((r) => r || []);
    const reads = [
      list(db.select('app_follow_requests', 'select=requester_id&owner_id=eq.' + me + '&order=created_at.desc&limit=200')),
      list(db.select('app_people_follows', 'select=follower_id,created_at&followee_id=eq.' + me + '&order=created_at.desc&limit=100')),
      list(db.select('app_wave_reposts', 'select=wave_id,created_at&account_id=eq.' + me + '&created_at=gte.' + since + '&order=created_at.desc&limit=100')),
      // Replies to a repost of yours, or to what you said under one.
      list(db.select('app_repost_replies', 'select=id,account_id,wave_id,body,created_at&or=(to_id.eq.' + me + ',owner_id.eq.' + me + ')&account_id=neq.' + me + '&created_at=gte.' + since + '&order=created_at.desc&limit=100')),
      settingsOf([me]), myFollows(), blockedWith(),
    ];
    const [mine, myComments, runs, everyAsk, follows, reposted, reReplies, conf, f, blockedSet] = await Promise.all([
      must(() => db.select('app_waves', 'select=id,poster_path,video_path,kind&account_id=eq.' + me + '&status=neq.removed&order=created_at.desc&limit=300')),
      must(() => db.select('app_wave_comments', 'select=id,wave_id,body&account_id=eq.' + me + '&order=created_at.desc&limit=300')),
      list(db.select('app_artists', 'select=id,username,wave_username&account_id=eq.' + me + '&listener_page=eq.0')),
      ...reads,
    ]);
    const asked = everyAsk.filter((r) => !blockedSet.has(Number(r.requester_id)));
    const ids = nums(mine, 'id');
    const W = new Map(mine.map((w) => [Number(w.id), w]));
    const pages = runs.map((r) => Number(r.id));
    // Every name you go by: yours, and your page's.
    const unames = [...new Set([viewer.username, ...runs.flatMap((r) => [r.username, r.wave_username])].map((n) => String(n || '').toLowerCase()).filter(Boolean))];
    const mineById = new Map(myComments.map((c) => [Number(c.id), c]));
    const [commentLikes, reposts, fans, likes, comments, allReplies, named, saves] = await Promise.all([
      myComments.length ? db.select('app_wave_comment_likes', 'select=account_id,comment_id,created_at&comment_id=in.(' + nums(myComments, 'id').join(',') + ')&account_id=neq.' + me + '&created_at=gte.' + since + '&order=created_at.desc&limit=100').then((r) => r || []).catch(() => []) : [],
      ids.length ? db.select('app_wave_reposts', 'select=account_id,wave_id,created_at&wave_id=in.(' + ids.join(',') + ')&account_id=neq.' + me + '&created_at=gte.' + since + '&order=created_at.desc&limit=100').then((r) => r || []).catch(() => []) : [],
      pages.length ? db.select('app_follows', 'select=listener_id,created_at&artist_id=in.(' + pages.join(',') + ')&listener_id=neq.' + me + '&order=created_at.desc&limit=100').then((r) => r || []).catch(() => []) : [],
      ids.length ? db.select('app_wave_likes', 'select=account_id,wave_id,created_at&wave_id=in.(' + ids.join(',') + ')&account_id=neq.' + me + '&created_at=gte.' + since + '&order=created_at.desc&limit=150').then((r) => r || []).catch(() => []) : [],
      ids.length ? db.select('app_wave_comments', 'select=id,account_id,wave_id,body,parent_id,created_at&hidden=not.is.true&wave_id=in.(' + ids.join(',') + ')&account_id=neq.' + me + '&created_at=gte.' + since + '&order=created_at.desc&limit=150').then((r) => r || []).catch(() => []) : [],
      myComments.length ? db.select('app_wave_comments', 'select=id,account_id,wave_id,body,parent_id,created_at&hidden=not.is.true&parent_id=in.(' + nums(myComments, 'id').join(',') + ')&account_id=neq.' + me + '&created_at=gte.' + since + '&order=created_at.desc&limit=100').then((r) => r || []).catch(() => []) : [],
      unames.length ? db.select('app_wave_comments', 'select=id,account_id,wave_id,body,created_at&hidden=not.is.true&or=(' + unames.map((n) => 'body.ilike.' + encodeURIComponent('*@') + likeName(n) + '*').join(',') + ')&account_id=neq.' + me + '&created_at=gte.' + since + '&order=created_at.desc&limit=60').then((r) => r || []).catch(() => []) : [],
      ids.length ? db.select('app_wave_saves', 'select=account_id,wave_id,created_at&wave_id=in.(' + ids.join(',') + ')&account_id=neq.' + me + '&created_at=gte.' + since + '&order=created_at.desc&limit=100').then((r) => r || []).catch(() => []) : [],
    ]);
    // Your exact name (@sam isn't @samuel), and only what's said on waves you may see.
    const called = named.filter((c) => mentionsOf(c.body).some((n) => unames.includes(n)));
    const elsewhere = [...new Set([...called, ...allReplies].map((c) => Number(c.wave_id)))].filter((x) => !W.has(x));
    const outside = elsewhere.length ? await visible((await db.select('app_waves', 'select=id,account_id,artist_id,visibility&' + live + '&id=in.(' + elsewhere.join(',') + ')').catch(() => [])) || []) : [];
    const open = new Set([...W.keys(), ...nums(outside, 'id')]);
    // What a wave's owner filters out isn't there for anyone but its writer.
    const ownerOf = new Map(outside.map((w) => [Number(w.id), Number(w.account_id)])); const wants = await settingsOf([...ownerOf.values()]);
    const shown = (c) => !filteredBy(ownerOf.has(Number(c.wave_id)) ? wants(ownerOf.get(Number(c.wave_id))) : conf(me))(c.body);
    const mentions = called.filter((c) => open.has(Number(c.wave_id)) && shown(c)); const replies = allReplies.filter((c) => open.has(Number(c.wave_id)) && shown(c));
    // Likes from people you know on a wave you reposted (since you did).
    const mineRe = reposted.filter((x) => !W.has(Number(x.wave_id))); const friends = [...new Set([...f.people, ...nums(follows, 'follower_id'), ...nums(fans, 'listener_id')])].filter((x) => x !== me).slice(0, 400);
    const [reLikes, reWaves] = await Promise.all([
      mineRe.length && friends.length ? db.select('app_wave_likes', 'select=account_id,wave_id,created_at&wave_id=in.(' + nums(mineRe, 'wave_id').join(',') + ')&account_id=in.(' + friends.join(',') + ')&order=created_at.desc&limit=100').then((r) => r || []).catch(() => []) : [],
      mineRe.length ? db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&id=in.(' + nums(mineRe, 'wave_id').join(',') + ')').then(async (r) => visible(r || [])).catch(() => []) : [],
    ]);
    const reAt = new Map(mineRe.map((x) => [Number(x.wave_id), x.created_at])); const R = new Map(reWaves.map((w) => [Number(w.id), w]));
    const people = [...nums(reReplies, 'account_id'), ...nums(saves, 'account_id'), ...nums(reLikes, 'account_id'), ...nums(likes, 'account_id'), ...nums(comments, 'account_id'), ...nums(replies, 'account_id'), ...nums(follows, 'follower_id'), ...nums(mentions, 'account_id'), ...nums(commentLikes, 'account_id'), ...nums(reposts, 'account_id'), ...nums(fans, 'listener_id'), ...nums(asked, 'requester_id').slice(0, 3)];
    const face = await faces(people);
    const cover = (id) => { const w = W.get(Number(id)) || R.get(Number(id)); return w ? publicFile(w.poster_path || (w.kind === 'photo' ? w.video_path : '')) : ''; };
    const seen = new Set(); const known = (p) => Boolean(p) && letIn(f, p.id, p.artistId);
    const items = [
      ...likes.map((x) => ({ kind: 'like', at: x.created_at, person: face(x.account_id), waveId: Number(x.wave_id), cover: cover(x.wave_id) })),
      ...saves.map((x) => ({ kind: 'save', at: x.created_at, person: face(x.account_id), waveId: Number(x.wave_id), cover: cover(x.wave_id) })),
      ...reLikes.filter((x) => R.has(Number(x.wave_id)) && Number(R.get(Number(x.wave_id)).account_id) !== Number(x.account_id) && x.created_at > reAt.get(Number(x.wave_id))).map((x) => ({ kind: 'likeRepost', at: x.created_at, person: face(x.account_id), waveId: Number(x.wave_id), cover: cover(x.wave_id) })),
      ...comments.filter((c) => !c.parent_id && shown(c)).map((x) => ({ kind: 'comment', commentId: Number(x.id), at: x.created_at, person: face(x.account_id), waveId: Number(x.wave_id), cover: cover(x.wave_id), text: x.body })),
      ...replies.map((x) => ({ kind: 'reply', commentId: Number(x.id), at: x.created_at, person: face(x.account_id), waveId: Number(x.wave_id), cover: cover(x.wave_id), text: x.body })),
      ...reReplies.map((x) => ({ kind: 'reply', repost: true, at: x.created_at, person: face(x.account_id), waveId: Number(x.wave_id), cover: cover(x.wave_id), text: x.body })),
      ...mentions.map((x) => ({ kind: 'mention', commentId: Number(x.id), at: x.created_at, person: face(x.account_id), waveId: Number(x.wave_id), cover: '', text: x.body })),
      ...commentLikes.map((x) => { const c = mineById.get(Number(x.comment_id)); return { kind: 'commentLike', at: x.created_at, person: face(x.account_id), waveId: Number(c?.wave_id) || 0, commentId: Number(x.comment_id), cover: cover(c?.wave_id), text: c?.body || '' }; }),
      ...reposts.map((x) => ({ kind: 'repost', at: x.created_at, person: face(x.account_id), waveId: Number(x.wave_id), cover: cover(x.wave_id) })),
      ...fans.map((x) => ({ kind: 'follow', at: x.created_at, person: face(x.listener_id), following: known(face(x.listener_id)) })),
      ...follows.map((x) => ({ kind: 'follow', at: x.created_at, person: face(x.follower_id), following: known(face(x.follower_id)) })),
    ].filter((x) => { const k = x.kind + ':' + (x.person?.id || 0) + ':' + (x.waveId || 0) + ':' + (x.text || ''); if (seen.has(k)) return false; seen.add(k); return Boolean(x.person) && !blockedSet.has(Number(x.person.id)); })
      .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 200);
    // Someone you follow: theirs come first at the top of Activity.
    for (const x of items) if (known(x.person)) x.known = true;
    return reply({ items, seenAt: conf(me).activity_seen_at || null, requests: { count: asked.length, faces: nums(asked, 'requester_id').slice(0, 3).map(face).filter(Boolean) } });
  }

  // Waves you saved, or liked.
  if ((path === '/api/app/w/saved' || path === '/api/app/w/liked') && method === 'GET') {
    const saved = (await sure(() => db.select(path.endsWith('liked') ? 'app_wave_likes' : 'app_wave_saves', 'select=wave_id&account_id=eq.' + me + '&order=created_at.desc&limit=200'))) || [];
    const ids = nums(saved, 'wave_id');
    if (!ids.length) return reply({ waves: [] });
    const rows = (await sure(() => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&id=in.(' + ids.join(',') + ')'))) || [];
    const order = new Map(ids.map((x, i) => [x, i]));
    return reply({ waves: await dress(await visible(rows.sort((a, b) => order.get(Number(a.id)) - order.get(Number(b.id))))) });
  }

  // Posting: the phone asks where to send the video (and its cover picture), sends them straight to
  // storage, then publishes the wave.
  const postedBefore = async (k) => {
    if (!postKey(k)) return null;
    const w = ((await db.select('app_waves', 'select=' + WAVE_COLUMNS + ',publish_at&account_id=eq.' + me + '&post_key=eq.' + k + '&limit=1').catch(() => [])) || [])[0];
    // Deleted since: posting it again is a new wave.
    if (w?.status === 'removed') { await db.update('app_waves', 'id=eq.' + Number(w.id), { post_key: null }, { returning: false }); return null; }
    return w || null;
  };
  if (path === '/api/app/w/upload' && method === 'POST') {
    const data = await body(request);
    // Tried again after its answer was lost: it's up already, nothing is sent again.
    const back = data.what === 'background';
    const [had, story, rest, recent] = await Promise.all([postedBefore(data.key), data.what === 'story' ? storyBefore(data.key) : null,
      // Several taken down lately: posting rests for a day (see judge.js).
      !back && /^(mp4|mov|m4v|webm)$/i.test(String(data.ext || '')) ? restingUntil(db, me) : 0,
      db.select('app_waves', 'select=id&account_id=eq.' + me + '&created_at=gte.' + new Date(Date.now() - 864e5).toISOString()).then((r) => r || []).catch(() => [])]);
    if (story) return reply({ postedStory: storyOut(story, false) });
    if (had) return reply({ posted: (await shape([had]))[0], ...(had.status === 'scheduled' ? { scheduled: had.publish_at } : {}) });
    if (rest) return reply({ error: 'Posting is paused for a day: several of your posts broke the community rules. See System notifications.', restUntil: new Date(rest).toISOString() }, 403);
    const young = false;
    if (!back && recent.length >= (young ? 10 : 50)) return fail('That’s a lot of waves today. Try again tomorrow.', 429);
    const ext = /^(mp4|mov|m4v|webm|jpg|jpeg|png|webp|heic)$/.test(String(data.ext || '').toLowerCase()) ? String(data.ext).toLowerCase() : back ? (data.ext === 'gif' ? 'gif' : 'jpg') : 'mp4';
    // A video on its way: the check gets ready meanwhile, so it's done soon after the video is up.
    if (!back && /^(mp4|mov|m4v|webm)$/.test(ext) && !(Number(data.parts) > 1)) ctx.waitUntil(kickContentId(env, true));
    const key = 'waves/' + me + '/' + Date.now().toString(36) + unguessable();
    const store = createSupabaseStorage(env); const sign = (p) => store.putLink(p, true);
    try {
      const extra = Math.max(0, Math.min(34, Number(data.more) || 0));
      const [video, poster, ...more] = await Promise.all([sign(key + '.' + ext), sign(key + '-cover.jpg'), ...Array.from({ length: extra }, (_, i) => sign(key + 'p' + (i + 1) + '.jpg'))]);
      const drawing = data.drawing ? { url: await sign(key + '-draw.png'), path: key + '-draw.png' } : null;
      const photos = data.what === 'story' ? await Promise.all(Array.from({ length: Math.max(0, Math.min(6, Number(data.photos) || 0)) }, async (_, i) => ({ url: await sign(key + '-s' + i + '.jpg'), path: key + '-s' + i + '.jpg' }))) : [];
      // A video heavier than one file can be (it goes up in pieces; our workflow joins and shrinks it).
      const pieces = Math.max(0, Math.min(BIG_PARTS, Number(data.parts) || 0));
      const parts = pieces > 1 ? await Promise.all(Array.from({ length: pieces }, async (_, i) => ({ url: await sign(key + '.' + ext + '.part' + i), path: key + '.' + ext + '.part' + i }))) : [];
      // More videos and photos of the same wave (our workflow makes them one).
      const joins = await Promise.all((Array.isArray(data.joins) ? data.joins : []).slice(0, MOST_FILES - 1).map(async (f, i) => {
        const at = key + 'j' + i + '.' + (/^(mp4|mov|m4v|webm|jpg)$/.test(String(f?.ext || '')) ? f.ext : 'mp4'); const n = Math.max(0, Math.min(BIG_PARTS, Number(f?.parts) || 0));
        return n > 1 ? { path: at, parts: await Promise.all(Array.from({ length: n }, async (_, k) => ({ url: await sign(at + '.part' + k), path: at + '.part' + k }))) } : { path: at, url: await sign(at) };
      }));
      return reply({ video: { url: video, path: key + '.' + ext }, poster: { url: poster, path: key + '-cover.jpg' }, more: more.map((u, i) => ({ url: u, path: key + 'p' + (i + 1) + '.jpg' })), drawing, parts, ...(photos.length ? { photos } : {}), ...(joins.length ? { joins } : {}) });
    } catch (problem) { return fail(problem.message || 'Upload is not ready.', 502); }
  }

  // Before posting: does the picture and what's written follow the rules? (A small copy; nothing is kept.)
  if (path === '/api/app/w/check' && method === 'POST') {
    if (!(await allowed('check', 1, 0.05, 0))) return reply({ state: 'later' });
    const data = await body(request);
    const picture = String(data.picture || '');
    if (picture.length > 700000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(picture) || !env.AI) return reply({ state: 'later' });
    const seen = await lookAt([picture], text(data.words, 1000));
    return reply({ state: !seen.done ? 'later' : seen.hits.length ? 'against' : 'ok', hits: seen.hits });
  }
  // What was found about one of your waves: its file, the rules, its sound.
  const checksX = path.match(/^\/api\/app\/w\/waves\/(\d+)\/checks$/);
  if (checksX && method === 'GET') {
    const w = ((await db.select('app_waves', 'select=account_id,kind,status,track_id,sound_wave_id,matched_track_id,matched_wave_id,own_sound_path,content_checked_at,check_file,check_rules,check_sound&id=eq.' + Number(checksX[1]) + '&limit=1')) || [])[0];
    if (!w || Number(w.account_id) !== me) return fail('Not yours.', 403);
    const sound = w.track_id || w.sound_wave_id ? 'chosen' : w.matched_track_id ? 'song' : w.matched_wave_id ? 'original' : w.own_sound_path ? 'own' : w.kind === 'photo' ? 'none' : w.check_sound || (w.content_checked_at ? 'none' : 'waiting');
    const state = ['checking', 'processing'].includes(w.status) ? (w.status === 'checking' ? await settleWave(db, Number(checksX[1]), env) : 'checking') : w.status;
    return reply({ state, file: w.kind === 'photo' ? 'ok' : w.check_file || (w.content_checked_at ? 'ok' : 'waiting'), rules: ['review', 'blocked'].includes(state) ? 'review' : state === 'checking' && w.check_rules !== 'ok' ? 'waiting' : 'ok', sound, trackId: Number(w.matched_track_id) || null });
  }
  if (path === '/api/app/w/waves' && method === 'POST') {
    const data = await body(request); const again = (w) => shape([w]).then(([x]) => reply({ wave: x, ...(w.status === 'scheduled' ? { scheduled: w.publish_at } : {}) }));
    const had = await postedBefore(data.key);
    if (had) return again(had);
    if (!(await switchOn(db, 'wavesPosting'))) return fail('Posting is paused for a little while. Your wave is kept as a draft; try again soon.', 503);
    if (await restingUntil(db, me)) return fail('Posting is paused for a day: several of your posts broke the community rules. See System notifications.', 403);
    const videoPath = text(data.video, 200);
    const m = videoPath.match(new RegExp('^waves/' + me + '/[a-z0-9]+\\.(mp4|mov|m4v|webm|jpg|jpeg|png|webp|heic)$'));
    if (!m) return fail('Send the video first.');
    const photo = /^(jpg|jpeg|png|webp|heic)$/.test(m[1]);
    const posterPath = new RegExp('^waves/' + me + '/[a-z0-9]+(-cover)?\\.(jpg|jpeg|png|webp|heic)$').test(text(data.poster, 200)) ? text(data.poster, 200) : (photo ? videoPath : null);
    // Posting as the artist only for the page the account runs.
    let artistId = null;
    if (data.asArtist) {
      const page = ((await db.select('app_artists', 'select=id&account_id=eq.' + me + '&listener_page=eq.0&limit=1').catch(() => [])) || [])[0];
      if (page) artistId = Number(page.id);
    }
    // A song, or (below zero) the original sound of another wave.
    const trackId = Number(data.trackId) > 0 ? Number(data.trackId) : null;
    const soundWave = Number(data.trackId) < 0 ? await soundToUse(db, -Number(data.trackId), mayReuse) : null;
    if (Number(data.trackId) < 0 && !soundWave) return fail('That sound can’t be used.');
    if (trackId) {
      if (!(await openSongs(db, [trackId])).length) return fail('That sound can’t be used.');
    }
    const row = {
      ...(soundWave ? { sound_wave_id: soundWave } : {}),
      kind: photo ? 'photo' : 'video', account_id: me, artist_id: artistId, video_path: videoPath, poster_path: posterPath,
      caption: text(data.caption, 2200), alt: text(data.alt, 500) || null, track_id: trackId, tags: tagsOf(data.caption), visibility: ['everyone', 'followers', 'friends', 'me'].includes(data.visibility) ? data.visibility : 'everyone',
      sound_start: num(data.soundStart, 0, 3600), sound_volume: num(data.soundVolume, 0, 1, 1), video_volume: num(data.videoVolume, 0, 1, 1),
      duration: num(data.duration, 0, MAX_SECONDS + 5), width: Math.round(num(data.width, 0, 10000)), height: Math.round(num(data.height, 0, 10000)),
      allow_comments: data.allowComments !== false,
      ...(data.allowReuse === false ? { allow_reuse: false } : {}),
      title: text(data.title, 90), location: text(data.location, 80), ai: Boolean(data.ai), allow_download: data.allowDownload !== false,
      // Edits applied when the wave plays (the file stays as it was): a colour filter, speed and a trim.
      edits: (() => { const e = data.edits || {}; const out = {};
        if (FILTER_KEYS.includes(e.filter)) out.filter = e.filter;
        const pace = Math.round((Number(e.speed) || 1) * 100) / 100; if (pace >= 0.1 && pace <= 10 && pace !== 1) out.speed = pace;
        const a = num(e.trimStart, 0, 600, 0); const b = num(e.trimEnd, 0, 600, 0);
        if (b > a + 0.5) { out.trimStart = a; out.trimEnd = b; }
        return { ...out, ...extraEdits(e, { num, me }) }; })(),
      media: photo && Array.isArray(data.photos) ? data.photos.map((x) => text(x, 200)).filter((x) => new RegExp('^waves/' + me + '/[a-z0-9]+\\.(jpg|jpeg|png|webp)$').test(x)).slice(0, 34) : [],
      // Post later: between 5 minutes and 30 days from now; it waits as "scheduled" until then.
      ...(() => {
        const when = Date.parse(String(data.publishAt || ''));
        if (!Number.isFinite(when) || when < Date.now() + 4 * 60e3 || when > Date.now() + 30 * 864e5) return {};
        return { status: 'scheduled', publish_at: new Date(when).toISOString() };
      })(),
      overlays: Array.isArray(data.overlays) ? data.overlays.slice(0, 10).map((o) => ({ text: text(o.text, 120), x: num(o.x, 0, 1, 0.5), y: num(o.y, 0, 1, 0.5), color: /^#[0-9a-f]{6}$/i.test(o.color || '') ? o.color : '#ffffff', style: ['plain', 'box', 'outline', 'soft', 'lift', 'emoji'].includes(o.style) ? o.style : 'plain', size: num(o.size, 12, 220, 26), rotate: num(o.rotate, -180, 180, 0), font: text(o.font, 30), ...(Number(o.base) >= 10 ? { base: num(o.base, 10, 90, 26) } : {}), align: ['left', 'center', 'right'].includes(o.align) ? o.align : 'center', ...cleanPicture(o.pic), ...(TEXT_MOVES.includes(o.move) ? { move: o.move } : {}), ...(num(o.to, 0, MAX_SECONDS, 0) > num(o.from, 0, MAX_SECONDS, 0) ? { from: num(o.from, 0, MAX_SECONDS, 0), to: num(o.to, 0, MAX_SECONDS, 0) } : {}) })).filter((o) => o.text) : [],
    };
    if (data.stitch && !photo) { const s = await stitchIn(data.stitch, { db, num, canSee, mayReuse }); if (!s) return fail('This wave can’t be stitched.'); row.stitch = s; }
    Object.assign(row, await carried(data, { text, num, db, me, settingsOf, blockedWith, nums }));
    // Shared with others: invited once it's up (only a wave everyone can watch, so they can open it).
    // (They're asked either way.)
    const invited = Array.isArray(data.partners) && data.partners.length && row.visibility === 'everyone' ? await carried({ people: data.partners }, { text, num, db, me, settingsOf, blockedWith, nums }).then((x) => [...(x.people || []), ...(x.people_asked || [])]) : [];
    // Answering a comment with a wave: a comment on one of your own waves.
    let answered = null;
    if (Number(data.replyTo)) {
      const c = ((await db.select('app_wave_comments', 'select=id,wave_id,account_id&id=eq.' + Number(data.replyTo) + '&limit=1').catch(() => [])) || [])[0];
      const on = c ? ((await db.select('app_waves', 'select=account_id&id=eq.' + Number(c.wave_id) + '&limit=1').catch(() => [])) || [])[0] : null;
      if (on && Number(on.account_id) === me) { answered = c; row.reply_comment_id = Number(c.id); }
    }
    // Sent in pieces: it shows once the workflow has joined and shrunk it (then Content ID listens).
    const pieces = photo ? 0 : Math.max(0, Math.min(BIG_PARTS, Number(data.parts) || 0));
    // Made out of several files: the same, all of them made one. Its maker sees the first meanwhile.
    if (Array.isArray(data.joins) && data.joins.length) {
      const join = photo ? null : joinsIn(data, { me, main: videoPath, seconds: data.mainSeconds, parts: pieces, bigParts: BIG_PARTS });
      if (!join) return fail('Send the video first.');
      row.join_files = join; row.big_parts = Math.max(1, pieces); if (row.status !== 'scheduled') row.status = 'processing';
      const now = meanwhile(join, row); const { trimStart: _a, trimEnd: _b, speed: _s, clips: _c, ...rest } = row.edits; row.edits = { ...rest, ...(now.clips ? { clips: now.clips } : {}) };
    } else if (pieces > 1) { row.big_parts = pieces; if (row.status !== 'scheduled') row.status = 'processing'; }
    if (row.status !== 'scheduled' && row.status !== 'processing') row.status = 'checking';
    if (postKey(data.key)) row.post_key = data.key;
    // The same post twice at once: the first one is the answer to both.
    let rows; try { rows = await db.insert('app_waves', row); } catch (problem) { const first = problem?.code === '23505' ? await postedBefore(data.key) : null; if (!first) throw problem; return again(first); }
    const w = Array.isArray(rows) ? rows[0] : rows;
    if (await dropped(data.key).catch(() => false)) { await db.update('app_waves', 'account_id=eq.' + me + '&post_key=eq.' + data.key, { status: 'removed', removed_at: new Date().toISOString() }, { returning: false }); return fail('This wave is gone.', 410); }
    if (w?.id && invited.length) await invitePartners(db, Number(w.id), invited).catch(() => {});
    // A video with its own sound: Content ID listens to it soon (the check runs on GitHub).
    if (row.poster_path) ctx.waitUntil(makeSmall(env, createSupabaseStorage(env), row.poster_path));
    if (row.big_parts) ctx.waitUntil(kickWorkflowFile(env, 'video-shrink.yml'));
    else if (!photo) ctx.waitUntil(kickContentId(env));
    // At the gate: its cover (or photos) and words now; a video's own pictures and sound by the workflow.
    // It goes out, and people in it are told, once all of it is found sound (see wave-gate.js).
    if (w?.id) ctx.waitUntil(atGate({ ...row, id: w.id }).catch(() => {}));
    if (row.status === 'scheduled') return reply({ wave: (await shape([w]))[0], scheduled: row.publish_at });
    return reply({ wave: (await shape([w]))[0] });
  }
  // Waves waiting for their time: the list, post now, a new time, or cancel.
  if (path === '/api/app/w/scheduled' && method === 'GET') {
    const rows = (await db.select('app_waves', 'select=' + WAVE_COLUMNS + ',publish_at&account_id=eq.' + me + '&status=eq.scheduled&order=publish_at.asc&limit=100').catch(() => [])) || [];
    return reply({ waves: rows.map((w) => ({ id: Number(w.id), kind: w.kind, poster: publicFile(w.poster_path || (w.kind === 'photo' ? w.video_path : '')), caption: w.title || w.caption || '', publishAt: w.publish_at })) });
  }
  const schedX = path.match(/^\/api\/app\/w\/scheduled\/(\d+)$/);
  if (schedX && (method === 'POST' || method === 'DELETE')) {
    const id = Number(schedX[1]);
    const w = ((await db.select('app_waves', 'select=id,account_id,status,big_parts&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
    if (!w || Number(w.account_id) !== me || w.status !== 'scheduled') return fail('This wave is not waiting to be posted.', 404);
    if (method === 'DELETE') {
      await db.update('app_waves', 'id=eq.' + id, { status: 'removed', removed_at: new Date().toISOString(), publish_at: null }, { returning: false });
      return reply({ ok: true });
    }
    const data = await body(request);
    if (data.now) {
      await db.update('app_waves', 'id=eq.' + id, { status: Number(w.big_parts) > 0 ? 'processing' : 'checking', publish_at: null, created_at: new Date().toISOString() }, { returning: false });
      await settleWave(db, id, env);
      return reply({ ok: true, posted: true });
    }
    const when = Date.parse(String(data.publishAt || ''));
    if (!Number.isFinite(when) || when < Date.now() + 4 * 60e3 || when > Date.now() + 30 * 864e5) return fail('Pick a time between 5 minutes and 30 days from now.');
    await db.update('app_waves', 'id=eq.' + id, { publish_at: new Date(when).toISOString() }, { returning: false });
    return reply({ ok: true, publishAt: new Date(when).toISOString() });
  }

  // ---------- Settings and privacy pages ----------
  const peopleOf = async (ids) => {
    const list = [...new Set(ids.map(Number).filter(Boolean))];
    if (!list.length) return [];
    const rows = (await db.select('app_listeners', 'select=id,name,username,avatar_url,verified&id=in.(' + list.join(',') + ')').catch(() => [])) || [];
    const m = new Map(rows.map((p) => [Number(p.id), { id: Number(p.id), name: p.name || '', username: p.username || '', avatar: mediaUrl(p.avatar_url || ''), verified: badge(p) }]));
    return list.map((id) => m.get(id)).filter(Boolean);
  };
  const tile = (w) => ({ id: Number(w.id), kind: w.kind, poster: publicFile(w.poster_path || (w.kind === 'photo' ? w.video_path : '')), caption: w.title || w.caption || '', visibility: w.visibility || 'everyone', allowComments: w.allow_comments !== false, allowReuse: w.allow_reuse !== false, status: w.status, at: w.created_at, removedAt: w.removed_at });
  // Manage posts: every wave of yours, recently deleted ones (30 days), and changes to many at once.
  if (path === '/api/app/w/manage' && method === 'GET') {
    const rows = (await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&account_id=eq.' + me + '&status=neq.removed&order=created_at.desc&limit=500').catch(() => [])) || [];
    return reply({ waves: rows.map(tile) });
  }
  if (path === '/api/app/w/manage/deleted' && method === 'GET') {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const rows = (await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&account_id=eq.' + me + '&status=eq.removed&removed_at=gte.' + since + '&order=removed_at.desc&limit=200').catch(() => [])) || [];
    return reply({ waves: rows.map(tile) });
  }
  const restoreX = path.match(/^\/api\/app\/w\/waves\/(\d+)\/restore$/);
  if (restoreX && method === 'POST') {
    // Only one you deleted yourself, in the last 30 days (one LuKa took down has no removed_at). Reported and
    // not looked at yet: it comes back held for review; still in pieces: it waits to be joined.
    const id = Number(restoreX[1]);
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const w = ((await db.select('app_waves', 'select=id,kind,big_parts,check_rules,check_file,content_checked_at,video_path,media,poster_path,caption,title,alt,overlays,poll&id=eq.' + id + '&account_id=eq.' + me + '&status=eq.removed&removed_at=gte.' + since + '&limit=1').catch(() => [])) || [])[0];
    if (!w) return fail('This wave can’t be restored.', 404);
    const held = await db.select('app_wave_reports', 'select=id&wave_id=eq.' + id + '&reporter_id=is.null&handled=eq.false&limit=1');
    const rules = String(w.check_rules || ''); const doubt = rules.startsWith('maybe:');
    // Deleted before it had passed (still being checked, or waiting for its time): it goes back to the gate.
    const passed = rules === 'ok' && (w.kind === 'photo' || Boolean(w.content_checked_at));
    const status = (rules && !['ok', 'cover'].includes(rules) && !doubt) || w.check_file === 'bad' ? 'blocked' : doubt || held?.length ? 'review' : Number(w.big_parts) > 0 ? 'processing' : passed ? 'live' : 'checking';
    const again = status === 'checking' || status === 'processing';
    await db.update('app_waves', 'id=eq.' + id, { status, removed_at: null, ...(again ? { gate_at: new Date().toISOString(), ...(w.kind !== 'photo' && rules !== 'ok' ? { content_checked_at: null } : {}) } : {}) }, { returning: false });
    if (status === 'checking') { ctx.waitUntil(atGate(w).catch(() => {})); if (w.kind !== 'photo') ctx.waitUntil(kickContentId(env)); }
    ctx.waitUntil(systemNote(db, me, 'waveRestored', { waveId: id }, { link: '/wave?id=' + id, cover: w.poster_path || null }));
    return reply({ ok: true });
  }
  if (path === '/api/app/w/manage' && method === 'PATCH') {
    const data = await body(request);
    const ids = (Array.isArray(data.ids) ? data.ids : []).map(Number).filter(Boolean).slice(0, 500);
    const patch = {};
    if (['everyone', 'followers', 'friends', 'me'].includes(data.visibility)) patch.visibility = data.visibility;
    if (data.allowComments !== undefined) patch.allow_comments = Boolean(data.allowComments);
    if (data.alt !== undefined) patch.alt = text(data.alt, 500) || null;
    if (data.allowReuse !== undefined) patch.allow_reuse = Boolean(data.allowReuse);
    if (data.remove) { patch.status = 'removed'; patch.removed_at = new Date().toISOString(); }
    const alt = patch.alt && ids.length ? await lookAtWords([patch.alt], ids[0]) : {};
    if (alt.stop) return alt.stop;
    if (alt.maybe) patch.check_rules = alt.maybe;
    if (ids.length && data.remove) await db.update('app_waves', 'account_id=eq.' + me + '&status=eq.hidden&id=in.(' + ids.join(',') + ')', { ...patch, visibility: 'me' }, { returning: false });
    if (ids.length && Object.keys(patch).length) await db.update('app_waves', 'account_id=eq.' + me + '&status=neq.removed&id=in.(' + ids.join(',') + ')', patch, { returning: false });
    if (alt.maybe) for (const id of ids) await settleWave(db, id, env);
    return reply({ ok: true });
  }
  // Close friends: people you pick; waves set to Close friends show only to them.
  if (path === '/api/app/w/close-friends') {
    if (method === 'GET') {
      const [mine, followers, off] = await Promise.all([
        db.select('app_close_friends', 'select=friend_id&owner_id=eq.' + me + '&order=created_at.desc&limit=1000').then((r) => r || []).catch(() => []),
        followersOf(db, me, 300).catch(() => []), blockedWith(),
      ]);
      const picked = nums(mine, 'friend_id'); const face = await faces([...picked, ...followers]);
      // (An artist by their page's name and picture; nobody who's gone.)
      const cards = (ids) => ids.map(face).filter((p) => p && (p.name || p.username));
      return reply({ friends: cards(picked.filter((x) => !off.has(x))), suggested: cards(followers.filter((x) => !picked.includes(x) && !off.has(x))) });
    }
    if (method === 'PUT' || method === 'DELETE') {
      const data = await body(request);
      const id = Number(data.id);
      if (!id || id === me) return fail('Pick someone else.');
      if (method === 'PUT' && !((await db.select('app_listeners', 'select=id&id=eq.' + id + '&limit=1')) || []).length) return fail('Not found.', 404);
      if (method === 'PUT' && (await blockedWith()).has(id)) return fail('Not available.', 403);
      if (method === 'PUT') await db.upsert('app_close_friends', [{ owner_id: me, friend_id: id }], { onConflict: 'owner_id,friend_id', returning: false });
      else await db.remove('app_close_friends', 'owner_id=eq.' + me + '&friend_id=eq.' + id, { returning: false });
      return reply({ ok: true });
    }
  }
  // Profile viewers (last 30 days), when Viewer history is on.
  if (path === '/api/app/w/viewers' && method === 'GET') {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const [on, all, shut] = await Promise.all([settingsOf([me]).then((c) => c(me).viewer_history),
      db.select('app_profile_views', 'select=viewer_id,viewed_at,named&owner_id=eq.' + me + '&viewed_at=gte.' + since + '&order=viewed_at.desc&limit=1000').then((r) => r || []).catch(() => []), blockedWith()]);
    const seen = all.filter((r) => !shut.has(Number(r.viewer_id)));
    // Off: how many came, never who.
    if (!on) return reply({ people: [], off: true, count: seen.length });
    const rows = seen.filter((r) => r.named !== false).slice(0, 200);
    const ids = nums(rows, 'viewer_id');
    // Both have it on, now too; and nobody who's blocked either way.
    const [face, conf, f] = await Promise.all([faces(ids), settingsOf(ids), myFollows()]);
    return reply({ count: seen.length, people: rows.filter((r) => conf(r.viewer_id).viewer_history).map((r) => {
      const p = face(r.viewer_id); return p?.name ? { ...p, following: p.artistId ? f.artists.has(p.artistId) : f.people.has(p.id), at: r.viewed_at } : null;
    }).filter(Boolean) });
  }
  // Activity center: what you watched, your comments, and when your account was signed in.
  if (path === '/api/app/w/history/watch' && method === 'GET') {
    const rows = (await db.select('app_wave_views', 'select=wave_id,created_at&account_id=eq.' + me + '&order=created_at.desc&limit=400').catch(() => [])) || [];
    const ids = [...new Set(nums(rows, 'wave_id'))].slice(0, 120);
    const got = ids.length ? ((await sure(() => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + live + '&id=in.(' + ids.join(',') + ')'))) || []) : [];
    const o = new Map(ids.map((x, i) => [x, i]));
    return reply({ waves: await shape(await visible(got.sort((a, b) => o.get(Number(a.id)) - o.get(Number(b.id))))) });
  }
  if (path === '/api/app/w/history/comments' && method === 'GET') {
    const rows = (await db.select('app_wave_comments', 'select=id,wave_id,body,created_at&account_id=eq.' + me + '&order=created_at.desc&limit=200').catch(() => [])) || [];
    const ids = [...new Set(nums(rows, 'wave_id'))];
    const W = new Map(((ids.length ? await db.select('app_waves', 'select=id,account_id,artist_id,visibility,kind,poster_path,video_path,status&id=in.(' + ids.join(',') + ')').then((r) => visible((r || []).filter((w) => w.status === 'live' || (Number(w.account_id) === me && w.status !== 'removed')))).catch(() => []) : []) || []).map((w) => [Number(w.id), w]));
    return reply({ comments: rows.map((c) => { const w = W.get(Number(c.wave_id)); return { id: Number(c.id), waveId: Number(c.wave_id), body: c.body, at: c.created_at, poster: w ? publicFile(w.poster_path || (w.kind === 'photo' ? w.video_path : '')) : '' }; }) });
  }
  // Where you're signed in, and signing one phone (or all the others) out.
  const deviceX = path.match(/^\/api\/app\/w\/history\/account(?:\/([\w-]{12,20}))?$/);
  if (deviceX && (method === 'GET' || method === 'DELETE')) {
    const token = String(request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
    // The same form the sessions are kept in (SHA-256, base64url).
    const hash = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const rows = (await db.select('app_sessions', 'select=token_hash,created_at,expires_at,made_by,place,phone&listener_id=eq.' + me + '&order=created_at.desc&limit=50')) || [];
    if (method === 'GET') return reply({ sessions: rows.map((r) => ({ id: r.token_hash.slice(0, 16), at: r.created_at, active: Date.parse(r.expires_at) > Date.now(), current: r.token_hash === hash, by: r.made_by || '', place: r.place || '', phone: r.phone || '' })) });
    const out = rows.filter((r) => r.token_hash !== hash && (!deviceX[1] || r.token_hash.slice(0, 16) === deviceX[1]));
    if (deviceX[1] && !out.length) return fail('This device is already signed out.', 404);
    if (out.length) await db.remove('app_sessions', 'listener_id=eq.' + me + '&token_hash=in.(' + out.map((r) => r.token_hash).join(',') + ')', { returning: false });
    // Live lets every phone go; the ones still signed in come back by themselves.
    if (out.length) ctx.waitUntil(shutLive(env, me));
    return reply({ ok: true, out: out.length });
  }
  // Download your data: your profile, waves, comments and settings as one file.
  if (path === '/api/app/w/export' && method === 'GET') {
    const mine = (table, columns, who = 'account_id', limit = 2000) => db.select(table, 'select=' + columns + '&' + who + '=eq.' + me + '&limit=' + limit).then((r) => r || []).catch(() => []);
    const [person, waves, comments, conf, stories, playlists, votes, searches, tags, less, following, storyComments, messages, groupMessages] = await Promise.all([
      db.select('app_listeners', 'select=id,name,username,email,bio,created_at&id=eq.' + me).then((r) => (r || [])[0] || null).catch(() => null),
      mine('app_waves', 'id,kind,title,caption,location,visibility,created_at,status', 'account_id', 1000),
      mine('app_wave_comments', 'id,wave_id,body,created_at'),
      settingsOf([me]),
      mine('app_stories', 'id,kind,caption,audience,created_at'), mine('app_wave_playlists', 'id,name,created_at'),
      mine('app_wave_votes', 'wave_id,option,created_at'), mine('app_wave_searches', 'term,times,last_at'),
      mine('app_tag_follows', 'tag,created_at'), mine('app_wave_less', 'kind,label,created_at'),
      mine('app_people_follows', 'followee_id,created_at', 'follower_id'), mine('app_story_comments', 'id,story_id,body,created_at'),
      // Only what you wrote yourself: the other side of a chat is theirs.
      mine('app_messages', 'id,to_id,body,created_at', 'from_id'), mine('app_group_messages', 'id,group_id,body,created_at', 'from_id'),
    ]);
    return reply({ exported: new Date().toISOString(), account: person, waves, comments, storyComments, stories, playlists, votes, searches, followedTags: tags, showLess: less, following, messages, groupMessages, settings: conf(me) });
  }

  // Comments with a photo, sticker or voice note: a place to upload it first.
  if (path === '/api/app/w/comment-upload' && method === 'POST') {
    // Up to 40 files an hour per person: photos, stickers and voice notes for comments.
    if (!(await allowed('comment-upload', 40, 60))) return fail('Slow down a little.', 429);
    const data = await body(request);
    const ext = ['jpg', 'png', 'webp', 'gif', 'm4a', 'aac', 'mp4'].includes(data.ext) ? data.ext : 'jpg';
    const key = 'waves/' + me + '/c' + Date.now().toString(36) + unguessable() + '.' + ext;
    const to = await createSupabaseStorage(env).putLink(key).catch(() => null);
    return to ? reply({ url: to, path: key, public: publicFile(key) }) : fail('Upload is not available right now.', 502);
  }
  // Your saved stickers (any picture you add, or a sticker from someone's comment).
  if (path === '/api/app/w/stickers') {
    if (method === 'GET') {
      const rows = (await db.select('app_comment_stickers', 'select=id,path,width,height&account_id=eq.' + me + '&order=created_at.desc&limit=200').catch(() => [])) || [];
      return reply({ stickers: rows.map((r) => ({ id: Number(r.id), path: r.path, url: publicFile(r.path), width: Number(r.width) || 0, height: Number(r.height) || 0 })) });
    }
    if (method === 'POST') {
      const data = await body(request);
      const p = text(data.path, 200);
      if (!/^waves\/\d+\/c[a-z0-9]+\.(jpg|jpeg|png|webp|gif)$/.test(p)) return fail('Pick a picture.');
      const have = (await db.select('app_comment_stickers', 'select=id&account_id=eq.' + me + '&path=eq.' + encodeURIComponent(p) + '&limit=1').catch(() => [])) || [];
      const count = ((await db.select('app_comment_stickers', 'select=id&account_id=eq.' + me + '&limit=300').catch(() => [])) || []).length;
      if (!have.length && count >= 300) return fail('You have a lot of stickers. Remove some first.', 400);
      if (!have.length) await db.insert('app_comment_stickers', { account_id: me, path: p, width: Math.round(num(data.width, 0, 8000, 0)) || null, height: Math.round(num(data.height, 0, 8000, 0)) || null }, { returning: false });
      return reply({ ok: true });
    }
  }
  const stickerX = path.match(/^\/api\/app\/w\/stickers\/(\d+)$/);
  if (stickerX && method === 'DELETE') {
    await db.remove('app_comment_stickers', 'id=eq.' + Number(stickerX[1]) + '&account_id=eq.' + me, { returning: false });
    return reply({ ok: true });
  }
  // The wave's maker pins one comment to the top (pinning another moves the pin), like TikTok.
  const commentPinX = path.match(/^\/api\/app\/w\/comments\/(\d+)\/pin$/);
  if (commentPinX && (method === 'POST' || method === 'DELETE')) {
    const c = ((await db.select('app_wave_comments', 'select=id,wave_id,parent_id&id=eq.' + Number(commentPinX[1]) + '&limit=1').catch(() => [])) || [])[0];
    const w = c ? ((await db.select('app_waves', 'select=account_id&id=eq.' + Number(c.wave_id) + '&limit=1').catch(() => [])) || [])[0] : null;
    if (!c || !w || Number(w.account_id) !== me || c.parent_id) return fail('Not yours.', 403);
    await db.update('app_wave_comments', 'wave_id=eq.' + Number(c.wave_id) + '&pinned_at=not.is.null', { pinned_at: null }, { returning: false }).catch(() => {});
    if (method === 'POST') await db.update('app_wave_comments', 'id=eq.' + Number(c.id), { pinned_at: new Date().toISOString() }, { returning: false });
    return reply({ ok: true });
  }
  const commentReportX = path.match(/^\/api\/app\/w\/comments\/(\d+)\/report$/);
  if (commentReportX && method === 'POST') {
    const data = await body(request);
    const c = ((await db.select('app_wave_comments', 'select=wave_id&id=eq.' + Number(commentReportX[1]) + '&limit=1')) || [])[0];
    if (!c || !(await canSee(Number(c.wave_id)))) return fail('This comment is gone.', 404);
    await reported('app_comment_reports', { comment_id: Number(commentReportX[1]), reporter_id: me, reason: text(data.reason, 40) || null });
    return reply({ ok: true });
  }

  const editX = path.match(/^\/api\/app\/w\/waves\/(\d+)$/);
  if (editX && (method === 'PATCH' || method === 'DELETE')) {
    const id = Number(editX[1]);
    const w = ((await db.select('app_waves', 'select=id,account_id,video_path,poster_path,status,visibility,caption,title,alt,location&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
    if (!w || Number(w.account_id) !== me) return fail('Not yours.', 403);
    if (w.status === 'removed') return method === 'DELETE' ? reply({ ok: true }) : fail('This wave is gone.', 404);
    if (w.status === 'blocked' && method !== 'DELETE') return fail('This wave breaks the community rules. It can only be deleted.', 403);
    if (method === 'DELETE') {
      // (One you had hidden is still only yours if you bring it back.)
      await db.update('app_waves', 'id=eq.' + id, { status: 'removed', removed_at: new Date().toISOString(), ...(w.status === 'hidden' ? { visibility: 'me' } : {}) }, { returning: false });
      ctx.waitUntil(systemNote(db, me, 'waveDeleted', { waveId: id }, { link: '/wave-settings?page=deleted', cover: w.poster_path || null }));
      return reply({ ok: true });
    }
    const data = await body(request);
    const patch = {};
    if (data.caption !== undefined) { patch.caption = text(data.caption, 2200); patch.tags = tagsOf(patch.caption); }
    if (['everyone', 'followers', 'friends', 'me'].includes(data.visibility)) patch.visibility = data.visibility;
    if (data.allowComments !== undefined) patch.allow_comments = Boolean(data.allowComments);
    if (data.alt !== undefined) patch.alt = text(data.alt, 500) || null;
    if (data.allowDownload !== undefined) patch.allow_download = Boolean(data.allowDownload);
    if (data.allowReuse !== undefined) patch.allow_reuse = Boolean(data.allowReuse);
    if (data.ai !== undefined) patch.ai = Boolean(data.ai);
    if (data.title !== undefined) patch.title = text(data.title, 90);
    if (data.location !== undefined) patch.location = text(data.location, 80);
    const written = ['caption', 'title', 'alt', 'location'].filter((k) => patch[k] !== undefined && (patch[k] || '') !== (w[k] || ''));
    const looked = await lookAtWords(written.map((k) => patch[k]), id);
    if (looked.stop) return looked.stop;
    // (One already found against the rules stays that way.)
    if (looked.maybe && w.status !== 'blocked') patch.check_rules = looked.maybe;
    // Tagged people can change after it's posted; a poll can be taken off, not rewritten (people already answered it).
    if (Array.isArray(data.people)) {
      const was = ((await db.select('app_waves', 'select=people,people_asked&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0]; const had = new Set((was?.people || []).map(Number)); const asked = new Set((was?.people_asked || []).map(Number));
      const now = await carried({ people: data.people }, { text, num, db, me, settingsOf, blockedWith, nums });
      // Whoever said yes already isn't asked again.
      patch.people = [...(now.people || []), ...(now.people_asked || []).filter((x) => had.has(x))]; patch.people_asked = (now.people_asked || []).filter((x) => !had.has(x));
      for (const to of patch.people.filter((x) => !had.has(x))) ctx.waitUntil(tellTagged(to, id));
      for (const to of patch.people_asked.filter((x) => !asked.has(x))) ctx.waitUntil(tellTagged(to, id, true));
      for (const k of ['people', 'people_asked']) if (!patch[k].length) patch[k] = null;
    }
    if (data.poll === null) patch.poll = null;
    // Only between shown and hidden: one held for review, still processing or scheduled stays as it is.
    if (data.hidden !== undefined && ['live', 'hidden'].includes(w.status)) patch.status = data.hidden ? 'hidden' : 'live';
    // Pinned to the top of your profile, like TikTok: up to three.
    if (data.pinned !== undefined) {
      if (data.pinned) {
        const pinned = ((await db.select('app_waves', 'select=id&account_id=eq.' + me + '&pinned_at=not.is.null&status=neq.removed&id=neq.' + id).catch(() => [])) || []).length;
        if (pinned >= 3) return fail('You can pin up to 3 waves.', 400);
        patch.pinned_at = new Date().toISOString();
      } else patch.pinned_at = null;
    }
    if (data.poster && new RegExp('^waves/' + me + '/[a-z0-9]+(-cover)?\\.(jpg|jpeg|png|webp|heic)$').test(text(data.poster, 200))) patch.poster_path = text(data.poster, 200);
    if (Object.keys(patch).length) await db.update('app_waves', 'id=eq.' + id, patch, { returning: false });
    // Doubtful words (now, or while it was hidden): held until a person has looked.
    const now = looked.maybe || patch.status === 'live' ? await settleWave(db, id, env) : w.status;
    // Whoever the new words mention is told; the ones already in it were told when it went out.
    if (now === 'live' && patch.caption !== undefined && (patch.visibility || w.visibility) !== 'me') {
      const had = new Set(mentionsOf(w.caption)); const fresh = mentionsOf(patch.caption).filter((n) => !had.has(n));
      if (fresh.length) ctx.waitUntil(mentionAlert(fresh.map((n) => '@' + n).join(' '), 'mentioned you in a wave', '/wave?id=' + id, { ...w, ...patch }));
    }
    // A new cover is checked like the first one was.
    if (patch.poster_path && patch.poster_path !== w.poster_path) ctx.waitUntil((async () => {
      const seen = await lookAt([patch.poster_path], patch.caption || '', { kind: 'cover', ref: id });
      const why = [...seen.hits, ...seen.maybe];
      if (!why.length) return;
      // The one rule nobody is let off: down, like a wave of its own.
      if (seen.hits.includes('minors')) { await db.update('app_waves', 'id=eq.' + id, { check_rules: seen.hits.join(',') }, { returning: false }); await settleWave(db, id, env); return; }
      await db.update('app_waves', 'id=eq.' + id, { status: 'review', publish_at: null }, { returning: false }).catch(() => {});
      await db.insert('app_wave_reports', { wave_id: id, reporter_id: null, reason: 'auto: ' + why.join(', ') }, { returning: false }).catch(() => {});
      await systemNote(db, me, 'coverDown', { why: why.join(','), waveId: id }, { link: '/wave?id=' + id, cover: patch.poster_path });
    })());
    return reply({ ok: true });
  }

  return fail('Not found.', 404);
}
