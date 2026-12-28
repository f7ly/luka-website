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
