// Song rights, on a real database: who may change what, and that nothing is muted or hidden for an owner nobody confirmed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const home = '/usr/lib/postgresql'; const version = existsSync(home) ? readdirSync(home).filter((v) => existsSync(join(home, v, 'bin/initdb'))).sort((a, b) => b - a)[0] : null;
const BASE = `create role anon; create role authenticated; create role service_role bypassrls;
create table app_artists(id bigint primary key, account_id bigint, removed boolean default false, content_id boolean default false);
create table app_tracks(id bigint primary key, artist_id bigint, published int default 1, private int, early_until timestamptz, media_url text);
create table app_track_listens(track_id bigint);
create table app_waves(id bigint primary key, status text, video_volume real, matched_track_id bigint, match_offset real, match_score real, check_rules text, publish_at timestamptz);
create table app_stories(id bigint primary key, status text, video_muted boolean, matched_track_id bigint, match_offset real, match_score real);
create table settings(key text primary key, value text);
grant select, insert, update on app_waves, app_stories, app_tracks, app_artists, settings, app_track_listens to service_role;
insert into app_artists values (1,100,false,false),(2,200,false,true),(3,300,true,true);
insert into app_tracks(id,artist_id,media_url) values (10,1,'/media/audio/a'),(20,2,'/media/audio/b'),(30,3,'/media/audio/c'),(40,1,'/media/audio/d');
insert into app_track_listens values (40);
insert into app_waves values (1,'live',0.8,null,null,null,'ok'),(2,'live',1,null,null,null,'ok'); insert into app_stories values (5,'live',false);`;
const STEPS = String.raw`do $$ declare r jsonb; m bigint; w app_waves; begin
  r := app_rights_save(20,100,false,'{"owner":"x"}'); assert r->>'error'='not-yours', 'another artist''s';
  r := app_rights_save(10,100,false,'{"owner":"Label","isrc":"kw-a12-26-00001","upc":"012345678905","countries":["kw","sa"]}'); assert r->>'status'='unconfirmed' and r->>'isrc'='KWA122600001' and r->'countries'='["KW","SA"]', r::text;
  r := app_rights_save(10,100,false,'{"status":"confirmed"}'); assert r->>'error'='staff-only';
  r := app_rights_save(10,1,true,'{"status":"confirmed"}'); assert r->>'error'='proof';
  r := app_rights_save(10,100,false,'{"policy":"block"}'); assert r->>'error'='confirm-first';
  r := app_rights_save(10,1,true,'{"isrc":"nope"}'); assert r->>'error'='wrong', r::text;
  insert into app_sound_matches(kind,item_id,account_id,track_id,score,strength,state) values ('wave',1,300,10,12,'strong','seen') returning id into m;
  r := app_sound_act(m,'mute',null,'auto'); assert r->>'state'='linked', 'nobody muted before it is confirmed';
  select * into w from app_waves where id=1; assert w.matched_track_id=10 and w.video_volume=0.8::real;
  r := app_rights_save(10,1,true,'{"status":"confirmed","proof":"contract","policy":"mute"}'); assert r->>'policy'='mute', r::text;
  r := app_sound_act(m,'policy',null,'auto'); assert r->>'state'='muted'; select * into w from app_waves where id=1; assert w.video_volume=0;
  r := app_sound_act(m,'block',1,'staff'); select * into w from app_waves where id=1; assert w.status='blocked' and w.check_rules='rights' and w.video_volume=0.8::real, w::text;
  r := app_sound_act(m,'dismiss',1,'staff'); select * into w from app_waves where id=1; assert w.status='live' and w.check_rules='ok' and w.matched_track_id is null and w.video_volume=0.8::real, w::text;
  r := app_rights_save(10,100,false,'{"owner":"Someone else"}'); assert r->>'status'='unconfirmed' and r->>'policy'='link', r::text;
  insert into app_sound_matches(kind,item_id,account_id,track_id,score,strength,state) values ('story',5,300,10,12,'strong','seen') returning id into m;
  perform app_rights_save(10,1,true,'{"status":"confirmed","policy":"block"}'); r := app_sound_act(m,'policy',null,'auto'); assert (select status from app_stories where id=5)='blocked';
  r := app_sound_act(m,'link',1,'staff'); assert (select status from app_stories where id=5)='live';
  assert (select count(*) from app_rights_log)=10, (select count(*)::text from app_rights_log);
end $$;
reset role;
do $$ begin update app_rights_log set action='x'; assert false; exception when raise_exception then null; end $$;
do $$ begin insert into app_track_rights(track_id,status) values (20,'confirmed'); assert false,'x'; exception when check_violation then null; end $$;
do $$ begin insert into app_track_rights(track_id,policy) values (20,'mute'); assert false,'x'; exception when check_violation then null; end $$;
set role anon; do $$ begin perform 1 from app_track_peaks; assert false,'x'; exception when insufficient_privilege then null; end $$; 
do $$ begin perform app_rights_save(10,1,true,'{}'); assert false,'x'; exception when insufficient_privilege then null; end $$; reset role;
`;
test('rights: proof before confirming, confirming before muting, and every step kept', { skip: !version && 'no Postgres here' }, () => {
  const dir = mkdtempSync('/tmp/rights-'); chmodSync(dir, 0o777);
  const bin = (n) => join(home, version, 'bin', n); const root = process.getuid() === 0;
  const as = (cmd, args, input) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (q) => as(bin('psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], q).trim();
  try {
    as(bin('initdb'), ['-D', dir + '/db', '-U', 'postgres', '-A', 'trust', '-N', '-E', 'UTF8']);
    as(bin('pg_ctl'), ['-D', dir + '/db', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    const file = readFileSync(new URL('../supabase/migrations/20270222_rights.sql', import.meta.url), 'utf8'); const tunes = readFileSync(new URL('../supabase/migrations/20270223_tunes.sql', import.meta.url), 'utf8'); sql(BASE); sql(file); sql(file); sql(tunes); sql(tunes);
    assert.equal(sql("select value from settings where key = 'sound_rights'"), 'off', 'off until the owner says');
    sql(STEPS);
    const todo = () => JSON.parse(sql('select app_peaks_todo(9)')); assert.deepEqual(todo().songs.map((x) => x.id), [20, 40, 10], 'whoever has it on, then the most played; a removed page never');
    sql("insert into app_track_peaks(track_id, peaks, tune, file) values (20, 'x', 'x', '/media/audio/b'), (40, 'x', 'x', '/media/audio/old'), (10, 'x', '', '/media/audio/a')"); assert.deepEqual([todo().made, todo().songs.map((x) => x.id), todo().left], [[20], [40, 10], 2], 'a new sound file is listened to again');
    for (const t of ['app_track_rights', 'app_track_peaks', 'app_sound_matches', 'app_sound_disputes', 'app_rights_log']) { assert.equal(sql(`select relrowsecurity from pg_class where relname = '${t}'`), 't'); for (const who of ['anon', 'authenticated']) assert.equal(sql(`select has_table_privilege('${who}', '${t}', 'select')`), 'f'); }
  } finally { try { as(bin('pg_ctl'), ['-D', dir + '/db', '-m', 'immediate', 'stop']); } catch { /* not started */ } rmSync(dir, { recursive: true, force: true }); }
});
