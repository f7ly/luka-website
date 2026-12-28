// The control panel's own questions to the database, on a real one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const home = '/usr/lib/postgresql'; const version = existsSync(home) ? readdirSync(home).filter((v) => existsSync(join(home, v, 'bin/initdb'))).sort((a, b) => b - a)[0] : null;
const file = (n) => readFileSync(new URL('../supabase/migrations/' + n, import.meta.url), 'utf8');

const BASE = `create role anon; create role authenticated; create role service_role; create extension pg_trgm;
create table tickets(id bigint primary key,name text,message text,status text,admin_reply text,admin_reply_at text,user_replies text,listener_id bigint,created_at text,updated_at text,ai_handoff boolean);
create table app_artists(id bigint primary key,name text,removed boolean);
create table app_tracks(id bigint primary key,title text,artist_id bigint,artwork_url text,published int,media_url text,youtube_id text,audio_tries int,created_at timestamptz default now());
create table app_track_listens(day date,track_id bigint);
create function app_fold(t text) returns text language sql immutable as $$ select trim(regexp_replace(translate(regexp_replace(lower(coalesce(t, '')), '[ً-ٰٟـ]', '', 'g'), 'أإآٱىئؤة_#', 'ااااييوه  '), '\\s+', ' ', 'g')) $$;
create index app_tracks_words on app_tracks using gin (app_fold(title) gin_trgm_ops);
insert into tickets values (1,'a','first','open',null,null,'[]',null,'1','1',false),(2,'b','m','open',null,null,'[{"sender":"admin","message":"hey","at":"5"}]',1,'1','2',false),(3,'c','m','open',null,null,'bad json',1,'1','3',false),(4,'d','m','closed',null,null,'[{"sender":"visitor","message":"","image_url":"/x"}]',1,'1','4',false),(5,'e','m','in_progress',null,null,'[{"sender":"ai","message":"z"}]',1,'1','5',true),(6,'f','m','open','done','9','{}',1,'1','6',false);
insert into app_artists values (1,'أحمد',false),(2,'gone',true),(3,'Night Owl',null);
insert into app_tracks(id,title,artist_id,artwork_url,published,media_url,youtube_id,audio_tries) values (1,'قصة حُب',1,'',1,'/m','a',0),(2,'حب',1,'',1,'','b',3),(3,'night drive',2,'',1,'/m','c',0),(4,'good night',3,'',0,'/m','d',0),(5,'other',3,'',1,'','e',0),(6,'Night',null,'',1,'/m','f',0),(7,'nightly حب',1,'',1,'/m','g',0);
`;
test('the panel: who waits, songs by any word, and the counts', { skip: !version && 'no Postgres here' }, () => {
  const dir = mkdtempSync('/tmp/fullm-'); chmodSync(dir, 0o777);
  const bin = (n) => join(home, version, 'bin', n); const root = process.getuid() === 0;
  const as = (cmd, args, input) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (q) => as(bin('psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], q).trim();
  try {
    as(bin('initdb'), ['-D', dir + '/db', '-U', 'postgres', '-A', 'trust', '-N', '-E', 'UTF8']);
    as(bin('pg_ctl'), ['-D', dir + '/db', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    sql(BASE); const file = readFileSync(new URL('../supabase/migrations/20270214_panel_quick.sql', import.meta.url), 'utf8'); sql(file); sql(file);
    assert.equal(sql('select string_agg(id::text, chr(44) order by id) from tickets where waiting'), '1,3,5'); assert.equal(sql('select last_text || last_at from tickets where id = 2'), 'hey5'); assert.equal(sql('select last_text from tickets where id = 4'), '🖼');
    sql(`update tickets set user_replies = '[{"sender":"visitor","message":"again","at":"7"}]' where id = 2`); assert.equal(sql('select waiting::text || last_text from tickets where id = 2'), 'trueagain');
    const tickets = (k, n) => JSON.parse(sql(`select app_panel_tickets('${k}', ${n})`)); assert.deepEqual(tickets('waiting', 2).rows.map((r) => r.id), [5, 3, 2]); assert.equal(tickets('answered', 9).waiting, 4); assert.deepEqual(tickets('answered', 9).rows.map((r) => r.id), [6]); assert.deepEqual(tickets('closed', 9).rows.map((r) => r.id), [4]);
    const songs = (q, state = '', artist = 'null', from = 0, most = 51) => JSON.parse(sql(`select app_panel_songs('${q}', '${state}', ${artist}, ${from}, ${most})`)).map((r) => r.id);
    assert.deepEqual(songs(''), [7, 6, 5, 4, 2, 1], 'the newest first; a removed artist is left out');
    assert.deepEqual(songs('night'), [6, 7, 4, 5], 'the very title, then what starts with it, then what has it, then the artist');
    assert.deepEqual(songs('احمد'), [7, 2, 1], 'the artist, however the name is written'); assert.deepEqual(songs('احمد قصه'), [1], 'a word of each'); assert.deepEqual(songs('حب'), [2, 7]); assert.deepEqual(songs('zzz'), []);
    assert.deepEqual(songs('', 'draft'), [4]); assert.deepEqual(songs('', 'file'), [5, 2]); assert.deepEqual(songs('', '', 2), [3], 'one asked for by name'); assert.deepEqual(songs('', '', 'null', 1, 2), [6, 5]);
    assert.deepEqual(JSON.parse(sql('select app_panel_sound()')).find((r) => r.id === 1), { id: 1, tracks: 3, live: 3, ready: 2, waiting: 0, failed: 1 });
    for (const f of ['app_panel_tickets(text, integer)', 'app_panel_songs(text, text, bigint, integer, integer)', 'app_panel_sound()']) { assert.equal(sql(`select has_function_privilege('anon', 'public.${f}', 'execute')`), 'f'); assert.equal(sql(`select has_function_privilege('service_role', 'public.${f}', 'execute')`), 't'); }
  } finally { try { as(bin('pg_ctl'), ['-D', dir + '/db', '-m', 'immediate', 'stop']); } catch { /* not started */ } rmSync(dir, { recursive: true, force: true }); }
});

const WAVES = `create role anon; create role authenticated; create role service_role;
create function app_fold(t text) returns text language sql immutable as $$ select replace(lower(coalesce(t, '')), 'أ', 'ا') $$;
create table app_listeners(id bigint primary key,name text,username text,owner_account boolean default false); create table app_artists(id bigint primary key,name text,username text,wave_name text,wave_username text); create table app_affiliates(account_id bigint,main_id bigint);
create table app_waves(id bigint primary key,account_id bigint,artist_id bigint,kind text,poster_path text,video_path text,title text,caption text,location text,views int,likes int,comments int,status text,visibility text,removed_at timestamptz,check_file text,check_rules text,created_at timestamptz);
create table app_wave_reports(wave_id bigint,handled boolean default false); create table app_wave_appeals(wave_id bigint); create table app_full_holds(kind text,ref bigint,was jsonb not null default '{}',primary key(kind,ref)); create table app_full_log(actor_id bigint,kind text,ref bigint,account_id bigint,act text,detail jsonb);
create function app_full_safe(p bigint) returns boolean language sql stable as $$ select p = 19 or exists (select 1 from app_listeners where id = p and (owner_account or id = 6)) $$;
insert into app_listeners values (1,'Owner','own',true),(5,'Partner','p',false),(7,'أحمد','ahmad',false),(9,'Second','s',false); insert into app_artists values (3,'x','x','Page',null); insert into app_affiliates values (5,19),(9,19);
insert into app_waves(id,account_id,artist_id,caption,status,visibility,removed_at,created_at) select id,acc,art,cap,st,vis,gone,now()+id*interval '1 minute' from (values (1,7,null,'بحر','live','everyone',null),(2,7,null,'b','removed',null,null),(3,7,null,'c','live','friends',null),(4,7,null,'d','hidden','everyone',null),(5,7,null,'e','removed','everyone',now()),(6,7,null,'f','scheduled','everyone',null),(7,null,null,'g','review','everyone',null),(8,9,3,'h','live','everyone',null),(9,1,null,'i','live','followers',null)) v(id,acc,art,cap,st,vis,gone);
insert into app_wave_reports values (1,false),(1,true);
`;
test('the waves of the panel: what is in it, and who may touch which', { skip: !version && 'no Postgres here' }, () => {
  const dir = mkdtempSync('/tmp/fullm-'); chmodSync(dir, 0o777);
  const bin = (n) => join(home, version, 'bin', n); const root = process.getuid() === 0;
  const as = (cmd, args, input) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (q) => as(bin('psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], q).trim();
  try {
    as(bin('initdb'), ['-D', dir + '/db', '-U', 'postgres', '-A', 'trust', '-N', '-E', 'UTF8']);
    as(bin('pg_ctl'), ['-D', dir + '/db', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    const file = readFileSync(new URL('../supabase/migrations/20270215_panel_waves.sql', import.meta.url), 'utf8'); sql(WAVES); sql(file); sql(file);
    const list = (q = '', state = '', who = 'null', from = 0, most = 51) => JSON.parse(sql(`select app_panel_waves('${q}', '${state}', ${who}, ${from}, ${most})`)).map((r) => r.id);
    assert.deepEqual(list(), [9, 8, 7, 2, 1], 'not the private, the hidden by its maker, the deleted or the scheduled'); assert.deepEqual(list('', 'on'), [9, 8, 1]); assert.deepEqual(list('', 'off'), [2]); assert.deepEqual(list('', 'review'), [7]);
    assert.deepEqual(list('احمد'), [2, 1], 'by its maker'); assert.deepEqual(list('بحر'), [1]); assert.deepEqual(list('احمد بحر'), [1]); assert.deepEqual(list('page'), [8]); assert.deepEqual(list('', '', 9), [8]); assert.deepEqual(list('', '', 'null', 1, 2), [8, 7]);
    assert.equal(JSON.parse(sql('select app_panel_waves()')).find((r) => r.id === 1).reports, 1);
    const act = (what, ids, actor = 5, chief = false) => JSON.parse(sql(`select app_panel_wave_do(${actor}, ${chief}, array[${ids}]::bigint[], '${what}')`)).map((r) => r.id); const st = (id) => sql(`select status from app_waves where id = ${id}`);
    assert.deepEqual(act('hide', '1,3,4,5,8,9'), [1], 'a partner leaves the owner\'s, another partner\'s and what is private'); assert.equal(st(1), 'hidden'); assert.deepEqual(list('', 'off'), [2, 1]); assert.deepEqual(act('hide', '1'), []);
    assert.deepEqual(act('show', '1,2,7'), [1, 2, 7]); assert.deepEqual([st(1), st(2), st(7)], ['live', 'live', 'live']); assert.equal(sql('select count(*) from app_full_holds where ref in (1, 2)'), '0'); assert.deepEqual(act('show', '4'), [], 'its maker hid it, so it is theirs to show');
    assert.deepEqual(act('hide', '8,9', 1, true), [8, 9]); assert.deepEqual(act('delete', '1,5', 1, true), [1]); assert.equal(sql("select status || (removed_at < now() - interval '31 days') from app_waves where id = 1"), 'removedtrue'); assert.deepEqual(act('show', '1', 1, true), []); assert.deepEqual(act('nothing', '2', 1, true), []);
    assert.equal(sql("select string_agg(p.proname, ',') from pg_proc p where p.proname like 'app_panel_wave%' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute') or not has_function_privilege('service_role', p.oid, 'execute'))"), '');
  } finally { try { as(bin('pg_ctl'), ['-D', dir + '/db', '-m', 'immediate', 'stop']); } catch { /* not started */ } rmSync(dir, { recursive: true, force: true }); }
});

const ONE = `create role anon; create role authenticated; create role service_role;
create table app_listeners(id bigint primary key,email text,password_hash text,born date,country text,city text,created_at timestamptz default now(),username_at timestamptz); create table app_wave_settings(account_id bigint,private boolean,two_step boolean); create table app_paused(account_id bigint,paused_at timestamptz);
create table app_sign_ins(sub text,listener_id bigint,created_at timestamptz default now(),way text); create table app_presence(account_id bigint primary key references app_listeners(id) on delete cascade,seen_at timestamptz); create table app_sessions(listener_id bigint,expires_at timestamptz,created_at timestamptz default now(),made_by text,place text,phone text);
create table app_people_follows(follower_id bigint); create table app_follows(listener_id bigint); create table app_listener_plays(listener_id bigint,plays int,last_at timestamptz); create table app_wave_likes(account_id bigint); create table app_likes(listener_id bigint); create table app_wave_comments(account_id bigint);
create table app_message_reports(reported_id bigint); create table app_wave_reports(wave_id bigint); create table app_waves(id bigint,account_id bigint); create table tickets(listener_id bigint);
insert into app_listeners(id,email,password_hash) values (1,'a@b.test','hash!'); insert into app_wave_settings values (1,true,false); insert into app_sign_ins(sub,listener_id,way) values ('965',1,'phone'),('7',1,'google'); insert into app_sessions(listener_id,expires_at,phone) values (1,now()+interval '1 day','iPhone'),(1,now()-interval '1 day','Android');
insert into app_people_follows values (1); insert into app_follows values (1); insert into app_listener_plays values (1,3,now()),(1,4,now()); insert into app_wave_likes values (1); insert into app_wave_comments values (1); insert into app_message_reports values (1); insert into app_waves values (5,1); insert into app_wave_reports values (5); insert into tickets values (1);
`;
test('an accounts visits, and its details', { skip: !version && 'no Postgres here' }, () => {
  const dir = mkdtempSync('/tmp/fullm-'); chmodSync(dir, 0o777);
  const bin = (n) => join(home, version, 'bin', n); const root = process.getuid() === 0;
  const as = (cmd, args, input) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (q) => as(bin('psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], q).trim();
  try {
    as(bin('initdb'), ['-D', dir + '/db', '-U', 'postgres', '-A', 'trust', '-N', '-E', 'UTF8']);
    as(bin('pg_ctl'), ['-D', dir + '/db', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    const file = readFileSync(new URL('../supabase/migrations/20270216_account_facts.sql', import.meta.url), 'utf8'); sql(ONE); sql(file); sql(file);
    const here = (min) => sql(`insert into app_presence values (1, timestamptz '2026-12-28 10:00+00' + interval '${min} minutes') on conflict (account_id) do update set seen_at = excluded.seen_at`);
    for (const m of [0, 1, 2, 4, 30, 31]) here(m);
    assert.equal(sql("select string_agg(extract(epoch from left_at - came_at)::int::text, ',' order by came_at) from app_opens"), '240,60', 'two visits: four minutes, then one');
    const x = JSON.parse(sql('select app_panel_account(1)')); assert.deepEqual([x.email, x.phone, x.password, x.private, x.opens.length, x.ways.length, x.phones.length, x.following, x.plays, x.likes, x.comments, x.reports, x.tickets], ['a@b.test', '965', true, true, 2, 2, 1, 2, 7, 1, 1, 2, 1]);
    assert.equal(sql('select app_panel_account(99) is null'), 't'); assert.ok(!JSON.stringify(x).includes('hash!'));
    assert.equal(sql("select has_function_privilege('anon', 'app_panel_account(bigint)', 'execute') or has_function_privilege('authenticated', 'app_panel_account(bigint)', 'execute') or has_table_privilege('anon', 'app_opens', 'select')"), 'f'); sql('delete from app_listeners where id = 1'); assert.equal(sql('select count(*) from app_opens'), '0');
  } finally { try { as(bin('pg_ctl'), ['-D', dir + '/db', '-m', 'immediate', 'stop']); } catch { /* not started */ } rmSync(dir, { recursive: true, force: true }); }
});

const USE = `create role anon; create role authenticated; create role service_role;
create table app_listeners(id bigint primary key,email text,password_hash text,born date,country text,city text,created_at timestamptz default now(),username_at timestamptz); create table app_wave_settings(account_id bigint,private boolean,two_step boolean); create table app_paused(account_id bigint,paused_at timestamptz); create table app_sign_ins(sub text,listener_id bigint,created_at timestamptz,way text); create table app_presence(account_id bigint,seen_at timestamptz); create table app_opens(account_id bigint,came_at timestamptz,left_at timestamptz);
create table app_sessions(listener_id bigint,expires_at timestamptz,created_at timestamptz default now(),made_by text,place text,phone text);
create table app_artists(id bigint,name text,account_id bigint,avatar_url text); create table app_tracks(id bigint,title text,artist_id bigint,artwork_url text); create table app_waves(id bigint,account_id bigint,status text default 'live',visibility text default 'everyone',removed_at timestamptz,title text,caption text,kind text default 'video',poster_path text,video_path text);
create table app_people_follows(follower_id bigint,followee_id bigint,created_at timestamptz default now()); create table app_follows(listener_id bigint,artist_id bigint,created_at timestamptz default now()); create table app_listener_plays(listener_id bigint,track_id bigint,plays int,last_at timestamptz default now()); create table app_wave_likes(account_id bigint,wave_id bigint,created_at timestamptz default now()); create table app_likes(listener_id bigint,item_id bigint,created_at timestamptz default now());
create table app_wave_comments(id bigint,account_id bigint,wave_id bigint,body text,created_at timestamptz default now()); create table app_message_reports(id bigint,reported_id bigint,reasons text[],handled boolean default false,created_at timestamptz default now()); create table app_wave_reports(id bigint,wave_id bigint,reason text,handled boolean default false,created_at timestamptz default now()); create table tickets(id bigint,listener_id bigint,status text,message text,created_at timestamptz default now());
insert into app_listeners(id) values (1),(2); insert into app_artists values (3,'Singer',null,'face'); insert into app_tracks values (4,'Song',3,'art'); insert into app_waves(id,account_id,caption,poster_path) values (5,2,'open sea','p5'),(7,1,'mine','p7'); insert into app_waves(id,account_id,visibility,caption,poster_path) values (6,2,'me','secret sea','p6');
insert into app_people_follows values (1,2); insert into app_follows values (1,3); insert into app_listener_plays values (1,4,9); insert into app_likes values (1,4); insert into app_wave_likes values (1,5),(1,6); insert into app_wave_comments values (8,1,5,'nice'),(9,1,6,'whisper'); insert into app_message_reports values (1,1,'{spam}'); insert into app_wave_reports values (1,7,'nudity'); insert into tickets values (11,1,'open','help'); insert into app_sessions(listener_id,expires_at) values (1,now()+interval '1 day');
`;
test('what is behind the numbers of an account', { skip: !version && 'no Postgres here' }, () => {
  const dir = mkdtempSync('/tmp/fullm-'); chmodSync(dir, 0o777); const bin = (n) => join(home, version, 'bin', n); const root = process.getuid() === 0;
  const as = (cmd, args, input) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }); const sql = (q) => as(bin('psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], q).trim();
  try {
    as(bin('initdb'), ['-D', dir + '/db', '-U', 'postgres', '-A', 'trust', '-N', '-E', 'UTF8']); as(bin('pg_ctl'), ['-D', dir + '/db', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    const file = readFileSync(new URL('../supabase/migrations/20270217_account_use.sql', import.meta.url), 'utf8'); sql(USE); sql(file); sql(file);
    const got = (kind, from = 0, most = 51) => JSON.parse(sql(`select app_panel_account_list(1, '${kind}', ${from}, ${most})`)); const one = JSON.parse(sql('select app_panel_account(1)'));
    assert.deepEqual(got('listens').map((r) => [r.ref, r.n, r.title, r.under]), [[4, 9, 'Song', 'Singer']]); assert.deepEqual(got('following').map((r) => r.kind + r.ref).sort(), ['artist3', 'person2']);
    for (const k of ['following', 'likes', 'comments', 'reports', 'tickets']) assert.equal(got(k).length, one[k], k + ' counts what it lists');
    const likes = got('likes'); assert.deepEqual(likes.map((r) => r.kind + r.ref).sort(), ['song4', 'wave5', 'wave6']); assert.equal(likes.find((r) => r.ref === 5).text, 'open sea'); assert.deepEqual(got('likes', 1, 1).length, 1);
    const all = JSON.stringify([likes, got('comments')]); assert.doesNotMatch(all, /secret|whisper|p6/, 'a wave that is not public is only said to be there'); assert.match(all, /nice/); assert.deepEqual(got('comments').map((r) => [r.ref, r.open]).sort(), [[8, true], [9, false]]);
    assert.deepEqual(got('reports').map((r) => [r.kind, r.reason]).sort(), [['chat', 'spam'], ['report', 'nudity']]); assert.deepEqual(got('nothing'), []); assert.equal(one.phones[0].web, null);
    assert.equal(sql("select has_function_privilege('anon', 'app_panel_account_list(bigint,text,integer,integer)', 'execute') or has_function_privilege('authenticated', 'app_panel_account_list(bigint,text,integer,integer)', 'execute')"), 'f');
  } finally { try { as(bin('pg_ctl'), ['-D', dir + '/db', '-m', 'immediate', 'stop']); } catch { /* not started */ } rmSync(dir, { recursive: true, force: true }); }
});
