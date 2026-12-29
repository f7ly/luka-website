// Stories, the maker's side: who saw one, what they did, and its numbers. And highlights as a set:
// every one on a profile with its stories, so opening one and moving to the next is instant.
import { followedAmong, followersAmong } from './ties.js';
import { withHeld } from './full-waves.js';
import { isOfficial } from './labels.js';
import { sure } from './blocks.js';
const nums = (rows, k) => [...new Set((rows || []).map((r) => Number(r[k])).filter(Boolean))];
const STEPS = ['forward', 'back', 'exits', 'next', 'done', 'replays', 'profile', 'link', 'shares'];

/** What a phone may report about stories it watched: small whole numbers, one row a story. */
export function cleanSteps(list) {
  const out = new Map();
  for (const r of Array.isArray(list) ? list.slice(0, 60) : []) {
    const id = Number(r?.id); if (!Number.isInteger(id) || id <= 0) continue;
    const row = out.get(id) || { id, seconds: 0 };
    for (const k of STEPS) { const n = Math.floor(Number(r[k])); if (n > 0) row[k] = Math.min(50, (row[k] || 0) + n); }
    const s = Number(r.seconds); if (s > 0) row.seconds = Math.min(600, Math.round((row.seconds + s) * 10) / 10);
    out.set(id, row);
  }
  return [...out.values()].filter((r) => r.seconds || STEPS.some((k) => r[k]));
}

/** Of these people, the ones who can open this story now (`to`: who it's being sent to). Only they ever hear of it; if it
 *  can't be told, nobody does. Blocks are the caller's to leave out. */
export async function storyFor(db, story, ids, to = []) {
  const owner = Number(story.account_id); const list = [...new Set((ids || []).map(Number))].filter((x) => x && x !== owner); if (!list.length) return [];
  const who = '=in.(' + list.join(',') + ')'; const seen = story.audience || 'everyone';
  try {
    const [hidden, sent, conf, close] = await Promise.all([
      db.select('app_story_hidden', 'select=viewer_id&owner_id=eq.' + owner + '&viewer_id' + who).then((r) => new Set(nums(r, 'viewer_id'))),
      story.id ? db.select('app_story_recipients', 'select=account_id&story_id=eq.' + Number(story.id) + '&account_id' + who).then((r) => new Set(nums(r, 'account_id'))) : new Set(),
      db.select('app_wave_settings', 'select=private&account_id=eq.' + owner + '&limit=1').then((r) => (r || [])[0]),
      seen === 'friends' ? db.select('app_close_friends', 'select=friend_id&owner_id=eq.' + owner + '&friend_id' + who).then((r) => new Set(nums(r, 'friend_id'))) : null,
    ]);
    for (const x of Array.isArray(to) ? to : []) sent.add(Number(x));
    const fans = seen === 'followers' || conf?.private ? await followersAmong(db, owner, list) : null;
    return list.filter((x) => !hidden.has(x) && (sent.has(x) || (seen !== 'direct' && (!close || close.has(x)) && (!fans || fans.has(x)))));
  } catch { return []; }
}

export async function storyViewers({ db, story, me, faces, blockedWith }) {
  const id = Number(story.id);
  const [rows, said, votes, blocked] = await Promise.all([
    db.select('app_story_views', 'select=account_id,created_at,liked,reaction&story_id=eq.' + id + '&order=created_at.desc&limit=1000').then((r) => (r || []).filter((x) => Number(x.account_id) !== me)),
    db.select('app_messages', 'select=id,from_id,body,created_at,story_note&to_id=eq.' + me + '&story_id=eq.' + id + '&order=created_at.desc&limit=200').then((r) => r || []).catch(() => []),
    db.select('app_story_votes', 'select=account_id,sticker,option&story_id=eq.' + id + '&order=created_at.desc&limit=2000').then((r) => r || []).catch(() => []),
    blockedWith(),
  ]);
  const seen = rows.filter((r) => !blocked.has(Number(r.account_id)));
  const talk = said.filter((m) => m.story_note !== 'share' && m.body && !blocked.has(Number(m.from_id)));
  const everyone = nums([...seen, ...talk.map((m) => ({ account_id: m.from_id })), ...votes], 'account_id');
  const [face, mine, theirs] = await Promise.all([faces(everyone),
    followedAmong(db, me, everyone).catch(() => new Set()),
    followersAmong(db, me, everyone).catch(() => new Set())]);
  const card = (x) => { const p = face(x); return p ? { ...p, following: mine.has(Number(x)), followsYou: theirs.has(Number(x)) } : null; };
  // Hearts and reactions first, then the newest.
  const people = seen.map((r) => { const p = card(r.account_id); return p && { ...p, at: r.created_at, liked: Boolean(r.liked), reaction: r.reaction || null }; }).filter(Boolean)
    .sort((a, b) => Number(b.liked || Boolean(b.reaction)) - Number(a.liked || Boolean(a.reaction)));
  const kind = (m) => String(m.story_note || 'reply').split(':');
  const replies = talk.map((m) => { const p = card(m.from_id); return p && { ...p, key: Number(m.id), text: String(m.body).slice(0, 300), kind: kind(m)[0], at: m.created_at }; }).filter(Boolean);
  // Each sticker that was answered: the totals, and who said what.
  const stickers = (Array.isArray(story.stickers) ? story.stickers : []).map((k, i) => {
    const got = votes.filter((v) => Number(v.sticker) === i && !blocked.has(Number(v.account_id)));
    if (k.type === 'poll' || k.type === 'quiz') return { at: i, type: k.type, title: k.question || '', answer: k.type === 'quiz' ? k.answer : undefined, options: k.options.map((label, o) => ({ label, count: got.filter((v) => Number(v.option) === o).length, people: got.filter((v) => Number(v.option) === o).slice(0, 60).map((v) => card(v.account_id)).filter(Boolean) })) };
    if (k.type === 'slider') return { at: i, type: 'slider', title: k.question || '', emoji: k.emoji, count: got.length, average: got.length ? Math.round(got.reduce((n, v) => n + Number(v.option), 0) / got.length) : null, people: got.slice(0, 60).map((v) => { const p = card(v.account_id); return p && { ...p, value: Number(v.option) }; }).filter(Boolean) };
    if (k.type === 'question') return { at: i, type: 'question', title: k.prompt || '', answers: talk.filter((m) => kind(m)[0] === 'answer' && Number(kind(m)[1]) === i).map((m) => { const p = card(m.from_id); return p && { ...p, key: Number(m.id), text: String(m.body).slice(0, 300) }; }).filter(Boolean) };
    return null;
  }).filter((k) => k && (k.count || k.answers?.length || k.options?.some((o) => o.count)));
  return { count: people.length, likes: people.filter((p) => p.liked).length, people, replies, stickers };
}

/** A story shared to your own: yours, or one for everyone (from an open account) that mentions you. */
export async function storySticker(db, base, k, { me, blockedWith, settingsOf, authors, publicFile }) {
  const s = ((await db.select('app_stories', 'select=id,account_id,artist_id,kind,media_path,poster_path,status,audience,expires_at,stickers&id=eq.' + (Number(k.storyId) || 0) + '&limit=1').catch(() => [])) || [])[0];
  if (!s || s.status !== 'live' || s.audience !== 'everyone' || Date.parse(s.expires_at) < Date.now()) return null;
  const owner = Number(s.account_id);
  if (owner !== me) {
    if (!(s.stickers || []).some((x) => x.type === 'mention' && Number(x.id) === me)) return null;
    if ((await blockedWith()).has(owner) || (await settingsOf([owner]))(owner).private || (await settingsOf([owner]))(owner).story_reshare === false) return null;
  }
  const who = (await authors([s]))(s);
  return { ...base, type: 'story', storyId: Number(s.id), cover: publicFile(s.poster_path || (s.kind === 'photo' ? s.media_path : '')), by: who?.username || who?.name || '' };
}
/** Kept, and its maker told. */
export async function noteReshares(db, story, stickers, me, name) {
  const from = stickers.filter((k) => k.type === 'story').map((k) => k.storyId)[0];
  if (!from) return;
  await db.insert('app_story_reshares', { story_id: Number(story.id), from_story: from, account_id: me }, { returning: false }).catch(() => {});
  const s = ((await db.select('app_stories', 'select=account_id&id=eq.' + from + '&limit=1').catch(() => [])) || [])[0];
  if (s && (await storyFor(db, story, [s.account_id])).length) await db.insert('app_alerts', { title: name || 'LuKaWaves', body: 'Shared your story to their story', listener_id: Number(s.account_id), link: '/wave-profile?kind=person&id=' + me }, { returning: false }).catch(() => {});
}

/** One profile's highlights, each with the stories this viewer may see, in their order. */
export async function highlightSet({ db, q, me, storyColumns, storyGroups, publicFile }) {
  const list = (await sure(() => db.select('app_story_highlights', 'select=id,account_id,title,cover_story_id,position,created_at,updated_at&' + q + '&order=position.asc,created_at.asc&limit=100'))) || [];
  if (!list.length) return [];
  const ids = nums(list, 'id');
  const [items, seen] = await Promise.all([
    sure(() => db.select('app_story_highlight_items', 'select=highlight_id,story_id,position,added_at&highlight_id=in.(' + ids.join(',') + ')&order=added_at.asc&limit=5000')).then((r) => r || []),
    me ? db.select('app_highlight_seen', 'select=highlight_id,seen_at&account_id=eq.' + me + '&highlight_id=in.(' + ids.join(',') + ')').then((r) => new Map((r || []).map((x) => [Number(x.highlight_id), Date.parse(x.seen_at)]))).catch(() => new Map()) : new Map(),
  ]);
  const storyIds = nums(items, 'story_id');
  const rows = await withHeld(db, me, 'story', storyIds.length ? (await sure(() => db.select('app_stories', 'select=' + storyColumns + '&id=in.(' + storyIds.join(',') + ')&status=' + (isOfficial(me) ? 'in.(live,hidden,removed)' : 'eq.live')))) || [] : []);
  const groups = await storyGroups(rows);
  const byId = new Map(groups.flatMap((g) => g.stories.map((s) => [Number(s.id), { s, g }])));
  return list.map((h) => {
    const id = Number(h.id);
    const own = items.filter((r) => Number(r.highlight_id) === id).sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || String(a.added_at).localeCompare(String(b.added_at))).map((r) => byId.get(Number(r.story_id))).filter(Boolean);
    if (!own.length) return null;
    const cover = byId.get(Number(h.cover_story_id)); const c = (own.find((x) => cover && x.s.id === cover.s.id) || own[0]).s;
    const { owner, mine, key } = own[0].g;
    return { id, title: h.title || '', count: own.length, cover: c.poster || (c.kind === 'photo' ? c.media : ''), coverId: c.id, fresh: !mine && !((seen.get(id) || 0) >= Date.parse(h.updated_at || h.created_at)),
      group: { key: 'h' + id, highlight: id, title: h.title || '', coverId: c.id, ownerKey: key, owner, mine, muted: false, stories: own.map((x) => x.s), allSeen: true, latest: own[own.length - 1].s.at } };
  }).filter(Boolean);
}
