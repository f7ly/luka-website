// Someone you blocked, or whose account is banned, isn't anywhere: not in a list, not in a number, not in a small face.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { setup } from './helpers.mjs';
const at = (h) => new Date(Date.now() + h * 36e5).toISOString();

async function world() {
  const s = setup(); const t = {}; for (const [id, name] of [[1, 'me'], [2, 'blocked'], [3, 'banned'], [4, 'friend']]) t[id] = await s.person(id, { name, username: name });
  const T = (n) => s.db.rowsOf(n);
  const count = (table, off, key, id) => T(table).filter((r) => off.includes(Number(r.account_id)) && Number(r[key]) === id).length;
  s.db.rpcs.set('app_apart_counts', ({ p_off, p_waves }) => p_waves.map((id) => ({ wave_id: id, likes: count('app_wave_likes', p_off, 'wave_id', id), comments: count('app_wave_comments', p_off, 'wave_id', id), saves: 0, reposts: 0 })));
  s.db.rpcs.set('app_apart_comment_likes', ({ p_off, p_comments }) => p_comments.map((id) => ({ comment_id: id, likes: count('app_wave_comment_likes', p_off, 'comment_id', id) })));
  s.db.rpcs.set('app_apart_likes', ({ p_off }) => T('app_wave_likes').filter((r) => p_off.includes(Number(r.account_id))).length);
  s.db.seed('app_stories', [{ id: 5, account_id: 1, artist_id: null, kind: 'photo', media_path: 'waves/1/s.jpg', poster_path: '', status: 'live', audience: 'everyone', stickers: [{ type: 'poll', question: '?', options: ['a', 'b'] }], overlays: [], kept: true, created_at: at(-1), expires_at: at(20) }]);
  s.db.seed('app_story_views', [2, 3, 4].map((id) => ({ story_id: 5, account_id: id, liked: true, created_at: at(-0.5) })));
  s.db.seed('app_story_votes', [2, 3, 4].map((id) => ({ story_id: 5, account_id: id, sticker: 0, option: 0, created_at: at(-0.5) })));
  s.db.seed('app_waves', [{ id: 7, account_id: 1, artist_id: null, kind: 'photo', video_path: 'waves/1/w.jpg', poster_path: '', caption: '', status: 'live', visibility: 'everyone', explore: true, likes: 3, comments: 4, saves: 0, shares: 0, views: 9, reposts: 0, created_at: at(-3) }]);
  s.db.seed('app_wave_likes', [2, 3, 4].map((id) => ({ account_id: id, wave_id: 7, created_at: at(-2) })));
  s.db.seed('app_wave_comments', [[11, 2], [12, 3], [13, 4]].map(([id, who]) => ({ id, wave_id: 7, account_id: who, body: 'c' + id, parent_id: null, likes: id === 13 ? 2 : 0, created_at: at(-2) })).concat([{ id: 14, wave_id: 7, account_id: 4, body: 'under', parent_id: 11, likes: 0, created_at: at(-1) }]));
  s.db.seed('app_wave_comment_likes', [{ account_id: 2, comment_id: 13, created_at: at(-1) }, { account_id: 1, comment_id: 13, created_at: at(-1) }]);
  s.db.seed('app_messages', [2, 3, 4].map((id) => ({ id: 20 + id, from_id: id, to_id: 1, body: 'hi', read_at: null, gone_at: null, created_at: at(-1) })));
  s.db.seed('app_message_marks', [2, 3, 4].map((id) => ({ listener_id: 1, other_id: id, accepted: true, muted: false })));
  s.db.seed('app_follow_requests', [2, 3, 4].map((id) => ({ requester_id: id, owner_id: 1, created_at: at(-1) })));
  s.db.seed('app_tracks', [{ id: 9, artist_id: null, published: 1, private: 0 }]);
  s.db.seed('app_comments', [2, 3, 4].map((id) => ({ id, track_id: 9, listener_id: id, body: 'x', created_at: at(-1) })));
  s.db.seed('app_likes', [2, 3, 4].map((id) => ({ item_id: 9, listener_id: id, created_at: at(-1) })));
  const shut = () => { s.db.seed('app_message_blocks', [{ blocker_id: 1, blocked_id: 2 }]); s.db.seed('app_paused', [{ account_id: 3 }]); s.db.rowsOf('app_listeners').find((r) => Number(r.id) === 3).locked = 'ban'; };
  return { s, shut, get: async (p, who = 1) => (await s.call('GET', p, { token: t[who] })).data };
}
const look = async (get) => {
  const story = (await get('/api/app/w/stories')).groups.flatMap((g) => g.stories).find((x) => x.id === 5); const talk = await get('/api/app/w/waves/7/comments'); const wave = (await get('/api/app/w/numbers?ids=7')).waves[0];
  const profile = await get('/api/app/w/profile/person/1'); const song = await get('/api/app/s/track/9'); const friend = talk.comments.find((c) => c.id === 13);
  return { views: story.views, likes: story.likes, faces: story.viewers.map((v) => v.name).sort(), poll: story.stickers[0].results[0], list: (await get('/api/app/w/stories/5/viewers')).count, wave: [wave.likes, wave.comments], page: [profile.waves[0].likes, profile.waves[0].comments, profile.stats.likes],
    said: talk.comments.map((c) => c.id).sort(), total: talk.total, heart: friend.likes, chats: (await get('/api/app/s/inbox')).threads.map((x) => x.person.id).sort(), unread: (await get('/api/app/s/unread')).unread,
    asks: (await get('/api/app/w/follow-requests')).people.map((p) => p.id).sort(), top: (await get('/api/app/w/activity')).requests.count, song: [song.likes, song.comments] };
};
test('blocked or banned: gone from the story strip, likes, comments, chats, requests and songs, and back once it is undone', async () => {
  const { s, shut, get } = await world();
  try {
    const all = { views: 3, likes: 3, faces: ['banned', 'blocked', 'friend'], poll: 3, list: 3, wave: [3, 4], page: [3, 4, 3], said: [11, 12, 13], total: 4, heart: 2, chats: [2, 3, 4], unread: 3, asks: [2, 3, 4], top: 3, song: [3, 3] };
    assert.deepEqual(await look(get), all);
    shut();
    const now = await look(get); assert.deepEqual({ ...now, wave: now.wave[0], page: now.page.filter((_, i) => i !== 1) }, { views: 1, likes: 1, faces: ['friend'], poll: 1, list: 1, wave: 1, page: [1, 1], said: [13], total: 1, heart: 1, chats: [4], unread: 1, asks: [4], top: 1, song: [1, 1] });
    // For someone else, only the banned one is gone.
    assert.equal((await get('/api/app/w/numbers?ids=7', 4)).waves[0].likes, 2);
    s.db.rowsOf('app_message_blocks').length = 0; s.db.rowsOf('app_paused').length = 0; s.db.rowsOf('app_listeners').find((r) => Number(r.id) === 3).locked = null;
    assert.deepEqual(await look(get), all, 'nothing was deleted');
  } finally { s.done(); }
});
test('the faces on the story follow the list behind it', () => {
  const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
  assert.match(read('app/story.tsx'), /onCounts=\{\(id, views, likes, viewers\) => patch\(id, \(x\) => \(\{ \.\.\.x, views, likes, viewers \}\)\)\}/); assert.match(read('components/StoryActivity.tsx'), /onCounts\(sid, r\.count, r\.likes, /);
});

const home = '/usr/lib/postgresql'; const version = existsSync(home) ? readdirSync(home).filter((v) => existsSync(join(home, v, 'bin/initdb'))).sort((a, b) => b - a)[0] : null;
const BASE = `create role anon; create role authenticated; create role service_role;
create table app_message_blocks(blocker_id bigint,blocked_id bigint); create table app_paused(account_id bigint);
create table app_waves(id bigint,account_id bigint,artist_id bigint,status text); create table app_wave_likes(account_id bigint,wave_id bigint); create table app_wave_saves(account_id bigint,wave_id bigint);
create table app_wave_comments(id bigint,account_id bigint,wave_id bigint,parent_id bigint,hidden boolean); create table app_wave_comment_likes(account_id bigint,comment_id bigint);
create table app_wave_reposts(account_id bigint,wave_id bigint,created_at timestamptz default now(),note text,likes int default 0); create table app_repost_likes(wave_id bigint,owner_id bigint,account_id bigint);
create table app_repost_replies(id bigint,owner_id bigint,wave_id bigint,account_id bigint,to_id bigint,body text,created_at timestamptz default now(),likes int default 0); create table app_repost_reply_likes(reply_id bigint,account_id bigint);
create table app_stories(id bigint,account_id bigint,status text,created_at timestamptz default now()); create table app_story_views(story_id bigint,account_id bigint,liked boolean,reaction text,created_at timestamptz default now());
create table app_story_steps(story_id bigint,account_id bigint,forward int,back int,exits int,next_person int,done int,replays int,profile int,link int,shares int,seconds int);
create table app_messages(from_id bigint,to_id bigint,story_id bigint,story_note text); create table app_people_follows(follower_id bigint,followee_id bigint); create table app_follows(listener_id bigint,artist_id bigint);
create table app_artists(id bigint,account_id bigint,listener_page int); create table app_wave_settings(account_id bigint,private boolean);
create function app_followed_ids(p_me bigint) returns table(id bigint) language sql stable as $$ select followee_id from app_people_follows where follower_id = p_me $$; create function app_wave_face(p bigint) returns jsonb language sql stable as $$ select jsonb_build_object('id', p) $$;
insert into app_message_blocks values (1,2),(5,1); insert into app_paused values (3);
insert into app_waves values (7,1,null,'live'),(8,1,null,'removed'); insert into app_wave_likes select a, w from generate_series(2,6) a, (values (7),(8)) v(w); insert into app_wave_saves values (2,7),(4,7);
insert into app_wave_comments values (1,2,7,null,false),(2,4,7,1,false),(3,3,7,1,false),(4,3,7,null,true),(5,4,7,null,null),(6,3,7,5,false); insert into app_wave_comment_likes values (2,5),(3,5),(4,5);
insert into app_wave_reposts(account_id,wave_id,likes) values (4,7,3),(2,7,0); insert into app_repost_likes values (7,4,2),(7,4,3),(7,4,6); insert into app_repost_replies(id,owner_id,wave_id,account_id,to_id,body,likes) values (1,4,7,6,2,'a',2),(2,4,7,2,4,'b',0); insert into app_repost_reply_likes values (1,2),(1,6);
insert into app_stories values (5,1,'live'); insert into app_story_views select 5, a, true from generate_series(2,6) a; insert into app_messages values (2,1,5,'reply'),(4,1,5,'reply'); insert into app_story_steps values (5,2,9,0,0,0,0,0,0,0,0,0),(5,4,1,0,0,0,0,0,0,0,0,0);
`;
test('the database leaves them out of what it counts', { skip: !version && 'no Postgres here' }, () => {
  const dir = mkdtempSync('/tmp/apart-'); chmodSync(dir, 0o777); const bin = (n) => join(home, version, 'bin', n); const root = process.getuid() === 0;
  const as = (cmd, args, input) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (q) => as(bin('psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], q).trim();
  try {
    as(bin('initdb'), ['-D', dir + '/db', '-U', 'postgres', '-A', 'trust', '-N', '-E', 'UTF8']); as(bin('pg_ctl'), ['-D', dir + '/db', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    const file = readFileSync(new URL('../supabase/migrations/20270218_out_of_sight.sql', import.meta.url), 'utf8'); sql(BASE); sql(file); sql(file);
    const ids = (me) => sql(`select string_agg(id::text, ',' order by id) from app_apart_ids(${me})`); assert.equal(ids(1), '2,3,5'); assert.equal(ids(4), '3'); assert.equal(ids(3), ''); assert.equal(ids(19), '');
    assert.equal(sql("select app_apart_counts('{2,3,5}', '{7,9}')"), '(7,3,4,1,1)', 'each once: theirs, and what is under theirs'); assert.equal(sql("select app_apart_comment_likes('{2,3,5}', '{5,1}')"), '(5,2)'); assert.equal(sql("select app_apart_likes('{2,3,5}', 1, 0)"), '3');
    const n = JSON.parse(sql('select app_story_numbers(5, 1)')); assert.deepEqual([n.views, n.likes, n.replies, n.steps.forward], [2, 2, 1, 1]); const m = JSON.parse(sql('select app_story_month(1)')); assert.deepEqual([m.views, m.people, m.fans.map((f) => f.id).sort()], [2, 2, [4, 6]]);
    const r = JSON.parse(sql('select app_repost_list(7, 1)')); assert.equal(r.total, 1); assert.equal(r.items[0].likes, 1); assert.deepEqual(r.items[0].replies.map((x) => [x.id, x.likes, x.to]), [[1, 1, null]]);
    for (const f of ['app_apart_ids(bigint)', 'app_apart_counts(bigint[], bigint[])', 'app_apart_comment_likes(bigint[], bigint[])', 'app_apart_likes(bigint[], bigint, bigint)', 'app_story_numbers(bigint, bigint)', 'app_repost_list(bigint, bigint, integer, integer)']) { assert.equal(sql(`select has_function_privilege('anon', 'public.${f}', 'execute')`), 'f'); assert.equal(sql(`select has_function_privilege('service_role', 'public.${f}', 'execute')`), 't'); }
  } finally { try { as(bin('pg_ctl'), ['-D', dir + '/db', '-m', 'immediate', 'stop']); } catch { /* not started */ } rmSync(dir, { recursive: true, force: true }); }
});
