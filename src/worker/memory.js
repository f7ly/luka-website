// What the database said a moment ago, kept beside it (see near-db.js): the same small question isn't asked again
// until something it was about is written. Every write the app makes passes through here and drops what it touched;
// writes made elsewhere (LuKa Studio, the pullers, the clocks) say so with forget(), and nothing is kept long anyway.
import { nearOf } from './db-home.js';
const KEEP = 45e3; const MOST = 2500; export const WIDE = 400;
// Songs are written from many places: those are kept only for a moment.
const SHORT = new Set(['app_tracks', 'app_alerts', 'app_metrics', 'settings', 'tickets', 'app_verify_requests']);
// Rows the database counts or cleans by itself when another table changes.
const ALSO = {
  app_wave_views: ['app_waves'], app_wave_likes: ['app_waves'], app_wave_saves: ['app_waves'], app_wave_shares: ['app_waves'], app_wave_comments: ['app_waves', 'app_wave_comment_likes'],
  app_wave_reposts: ['app_waves', 'app_repost_likes', 'app_repost_replies'], app_repost_reply_likes: ['app_repost_replies'], app_repost_likes: ['app_wave_reposts'],
  app_story_comments: ['app_story_comment_reports'], app_wave_comment_likes: ['app_wave_comments'], app_wave_comment_dislikes: ['app_wave_comments'],
};
// Deleting one of these takes rows of others with it.
const DEEP = new Set(['app_listeners', 'app_artists', 'app_waves', 'app_stories', 'app_tracks', 'app_playlists', 'app_groups', 'app_wave_comments']);
/** Questions asked as functions that only read, and what they read. The rest are never kept, and count as writing. */
export const READS = {
  app_follow_counts: ['app_people_follows', 'app_follows', 'app_artists', 'app_listeners', 'app_wave_likes', 'app_waves', 'app_paused'],
  app_repost_line: ['app_wave_reposts', 'app_wave_likes', 'app_people_follows', 'app_follows', 'app_artists', 'app_listeners', 'app_message_blocks', 'app_paused', 'app_wave_settings'],
  app_wave_likers: ['app_wave_likes', 'app_people_follows', 'app_follows', 'app_artists', 'app_listeners', 'app_message_blocks', 'app_paused', 'app_wave_settings', 'app_restricts', 'app_presence'],
  app_repost_list: ['app_repost_replies', 'app_repost_reply_likes', 'app_wave_reposts', 'app_repost_likes', 'app_people_follows', 'app_follows', 'app_artists', 'app_listeners', 'app_message_blocks', 'app_paused', 'app_wave_settings'],
  app_friend_ids: ['app_people_follows', 'app_follows', 'app_artists', 'app_close_friends', 'app_message_blocks', 'app_paused'],
  app_follow_list: ['app_people_follows', 'app_follows', 'app_artists', 'app_listeners', 'app_message_blocks', 'app_paused', 'app_wave_settings', 'app_follow_requests'],
  app_apart_counts: ['app_wave_likes', 'app_wave_comments', 'app_wave_saves', 'app_wave_reposts'], app_apart_likes: ['app_wave_likes', 'app_waves'], app_apart_comment_likes: ['app_wave_comment_likes', 'app_wave_comments'],
  app_wave_recent_stats: ['app_waves'], app_wave_algo_stats: ['app_waves'], app_streaks: ['app_messages'], app_story_numbers: ['app_story_views', 'app_story_steps', 'app_messages', 'app_people_follows', 'app_follows', 'app_artists', 'app_stories', 'app_message_blocks', 'app_paused'],
};
export const JUST_READS = new Set(['app_panel_pulse', 'app_panel_tickets', 'app_panel_songs', 'app_panel_sound', 'app_panel_waves', 'app_panel_account', 'app_chart_songs', 'app_full_hidden', 'app_catalog_songs', 'app_files_used', 'app_auth_person', 'app_reads', 'app_find_waves', 'app_heard_songs', 'app_story_month', 'app_streaks_ending', 'app_studio_report', 'app_studio_song', 'app_studio_sounds', 'app_studio_stats', 'app_studio_track_stats', 'app_tracks_alike', 'app_usage',
  'app_vectors_missing', 'app_wave_best_times', 'app_wave_insights', 'app_waves_overview', 'app_metrics_add', 'app_error_log', 'app_count_city', 'app_count_drop', 'app_count_play']);
const WRITES = { app_tag_say: ['app_waves'], app_ticket_say: ['tickets'], app_wave_bump: ['app_waves'], app_wave_comment_bump: ['app_wave_comments'], app_wave_comment_dislike_bump: ['app_wave_comments'], app_alert_followers: ['app_alerts'], app_story_stepped: ['app_story_steps'], app_highlight_opened: ['app_highlight_seen'] };
/** Every table named above. */
export const TABLES = new Set([...SHORT, ...DEEP, ...Object.entries(ALSO).flat(2), ...Object.values(READS).flat(), ...Object.values(WRITES).flat()]);

export class Memory {
  constructor(now = () => Date.now()) { this.now = now; this.kept = new Map(); this.turn = new Map(); this.all = 0; }

  stamp(tables) { return this.all + ':' + tables.map((t) => this.turn.get(t) || 0).join(','); }
  touch(table, method) {
    if (method === 'DELETE' && DEEP.has(table)) { this.forget(); return; }
    for (const t of [table, ...(ALSO[table] || [])]) this.turn.set(t, (this.turn.get(t) || 0) + 1);
  }
  forget() { this.all++; this.kept.clear(); }

  /** The answer kept for this question, or the database's; each asker gets rows of its own. */
  async read(tables, question, ask) {
    // "Since ten minutes ago" is the same question for a few seconds.
    const key = question.replace(/(20\d\d-\d\d-\d\d(?:T|%54)\d\d(?::|%3A)\d\d(?::|%3A)\d)\d(?:\.\d+)?(?=Z)/gi, '$1');
    const stamp = this.stamp(tables); const had = this.kept.get(key);
    if (had && had.stamp === stamp && had.until > this.now()) return structuredClone(await had.rows);
    const rows = ask();
    const mine = { rows, stamp, until: this.now() + (tables.some((t) => SHORT.has(t)) ? 4e3 : KEEP) };
    this.kept.delete(key); this.kept.set(key, mine);
    if (this.kept.size > MOST) for (const k of this.kept.keys()) { this.kept.delete(k); if (this.kept.size <= MOST * 0.8) break; }
    const drop = () => { if (this.kept.get(key) === mine) this.kept.delete(key); };
    let got; try { got = await rows; } catch (problem) { drop(); throw problem; }
    // Too big to hold, or written while it was on its way.
    if ((Array.isArray(got) && got.length > WIDE) || this.stamp(tables) !== stamp) drop();
    return structuredClone(got);
  }
  /** Around a write: what it touches is dropped before it's sent and again once it's in. */
  async write(table, method, send) { this.touch(table, method); try { return await send(); } finally { this.touch(table, method); } }
  async call(name, args, send) {
    if (READS[name]) return this.read(READS[name], 'rpc ' + name + JSON.stringify(args), send);
    if (JUST_READS.has(name)) return send();
    const what = WRITES[name]; const drop = () => { if (what) what.forEach((t) => this.touch(t)); else this.forget(); };
    drop(); try { return await send(); } finally { drop(); }
  }
}
/** The tables a question is about: its own, and the ones joined in. */
export const tablesOf = (table, query) => [...new Set([table, ...[...String(query || '').matchAll(/([a-z_][a-z0-9_]*)(?:!inner|!left)?\(/g)].map((m) => m[1]).filter((x) => /^app_|^settings$/.test(x))])];
/** From anywhere that isn't beside the database: something was written, so what's kept there goes. */
export function forgetNear(env) {
  if (!env?.NEAR_DB || env.MEMORY) return Promise.resolve();
  return env.NEAR_DB.get(env.NEAR_DB.idFromName(nearOf(env).one), { locationHint: nearOf(env).hint }).fetch('https://near/forget', { method: 'POST' }).then(() => {}, () => {});
}
