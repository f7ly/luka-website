// What the app's own account may do to songs and artist pages, tried on a real database of its own (skipped where Postgres isn't installed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const home = '/usr/lib/postgresql'; const version = existsSync(home) ? readdirSync(home).filter((v) => existsSync(join(home, v, 'bin/initdb'))).sort((a, b) => b - a)[0] : null;
const file = (n) => readFileSync(new URL('../supabase/migrations/' + n, import.meta.url), 'utf8');

test('Official over the music: only 19, hidden stays hidden, back as it was, deleted never comes in again', { skip: !version && 'no Postgres here' }, () => {
  const dir = mkdtempSync('/tmp/fullm-'); chmodSync(dir, 0o777);
  const bin = (n) => join(home, version, 'bin', n); const root = process.getuid() === 0;
  const as = (cmd, args, input) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (q) => as(bin('psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], q).trim();
  try {
    as(bin('initdb'), ['-D', dir + '/db', '-U', 'postgres', '-A', 'trust', '-N']);
    as(bin('pg_ctl'), ['-D', dir + '/db', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    sql(`create role anon; create role authenticated; create role service_role;
      create table app_listeners (id bigint primary key, name text not null default '', username text, verified smallint not null default 0, locked text);
      create table app_artists (id bigint primary key, account_id bigint, name text, username text, bio text, avatar_url text, cover_url text, channel_url text, subscribers bigint, sort_order int default 0, verified smallint default 0, owner smallint default 0, listener_page smallint default 0, published smallint not null default 1, auto_publish smallint default 1);
      create table app_tracks (id bigint primary key, artist_id bigint references app_artists(id) on delete cascade, kind text default 'frequency', title text, media_url text default '/media/audio/x.mp3', artwork_url text, artwork_ratio real, youtube_id text unique, from_release smallint, released_at timestamptz, sort_order int, created_at timestamptz default now(), color text, canvas_url text, mood text, published smallint not null default 0);
      create table app_skipped_videos (youtube_id text primary key, reason text not null default '');
      create table app_paused (account_id bigint primary key references app_listeners(id) on delete cascade, paused_at timestamptz default now());
      create table studio_activity (id bigint generated always as identity primary key, action text, entity text, entity_id text, detail text, created_at text);
      create function app_delete_account(p_id bigint) returns void language sql as 'delete from app_listeners where id = p_id';`);
    for (const f of ['20261224_profile_labels.sql', '20261224_profile_powers.sql', '20270101_official_mark.sql', '20270102_full_access.sql', '20270103_full_music.sql']) sql(file(f));
    sql(`insert into app_listeners (id, name, username, verified, owner_account) values (1,'L','L',1,true),(6,'LuKa',null,0,true),(17,'G','G',2,false),(19,'LuKaWaves','LuKaWaves',4,false),(5,'Singer','s',0,false);
      insert into app_special_access (account_id) values (1),(6),(17);
      insert into app_artists (id, account_id, name, owner) values (10,null,'Alone',0),(11,5,'Singer',0),(12,1,'LuKa',1);
      insert into app_tracks (id, artist_id, title, youtube_id, published) values (100,10,'A','aaaaaaaaaaa',1),(101,10,'B','bbbbbbbbbbb',1),(102,10,'Draft',null,0),(110,11,'S',null,1),(120,12,'Mine',null,1);`);
    const act = (a, k, id, w, r = '', skip = '{}') => sql(`select app_full_music(${a},'${k}',${id},'${w}','${r}','${skip}')`);
    const out = (t = 'app_tracks') => sql(`select string_agg(id::text, ',' order by id) from ${t} where published = 1`);
    const hidden = () => { const r = JSON.parse(sql('select app_full_hidden()')); return [r.artists.map((a) => a.id).sort().join(), r.tracks.map((t) => t.id + t.hidden[0]).sort().join()]; };
    for (const who of [1, 6, 17, 5, 0]) for (const [k, id] of [['track', 100], ['artist', 10]]) for (const w of ['hide', 'show', 'ban', 'unban', 'delete']) assert.equal(act(who, k, id, w, 'Spam'), 'no', who + k + w);
    for (const w of ['hide', 'ban', 'delete']) assert.equal(act(19, 'artist', 12, w, 'Spam'), 'no', 'the owner’s page ' + w);
    assert.equal(sql('select count(*) from app_full_log'), '0'); assert.equal(act(19, 'track', 102, 'hide'), 'no', 'a draft isn’t out');
    // One song: neither the artist nor the channel reading brings it back.
    assert.equal(act(19, 'track', 100, 'hide'), 'ok'); sql('update app_tracks set published = 1 where artist_id = 10 and id <> 102'); sql("insert into app_tracks (id, artist_id, youtube_id, published) values (999,10,'aaaaaaaaaaa',1) on conflict (youtube_id) do update set published = 1");
    assert.equal(out(), '101,110,120'); assert.deepEqual(hidden(), ['', '100s']); assert.equal(act(19, 'track', 100, 'show'), 'ok'); assert.equal(out(), '100,101,110,120');
    // A page and its songs; what came in meanwhile comes out with it, what was hidden by itself or a draft doesn't.
    act(19, 'track', 101, 'hide'); assert.equal(act(19, 'artist', 10, 'hide'), 'ok'); sql('update app_artists set published = 1 where id = 10');
    sql("insert into app_tracks (id, artist_id, title, youtube_id, published, created_at) values (103,10,'New','ccccccccccc',1, now() + interval '1 minute'),(104,10,'Short','ddddddddddd',1, now() + interval '1 minute'); insert into app_skipped_videos values ('ddddddddddd','short')");
    assert.equal(out(), '110,120'); assert.equal(out('app_artists'), '11,12'); assert.deepEqual(hidden(), ['10', '100p,101s']);
    assert.equal(act(19, 'artist', 10, 'show'), 'ok'); assert.equal(out(), '100,103,110,120'); assert.equal(act(19, 'track', 101, 'show'), 'ok');
    // Shown while its page is hidden: it's back with the page.
    act(19, 'track', 101, 'hide'); act(19, 'artist', 10, 'hide'); act(19, 'track', 101, 'show'); assert.equal(out(), '110,120'); act(19, 'artist', 10, 'show'); assert.equal(out(), '100,101,103,110,120');
    // A page without an account: banned by itself, hidden before stays hidden after.
    assert.equal(act(19, 'artist', 10, 'ban'), 'reason'); assert.equal(act(19, 'artist', 10, 'ban', 'Spam'), 'ok'); assert.equal(act(19, 'artist', 10, 'show'), 'no'); assert.equal(act(19, 'artist', 10, 'unban'), 'ok'); assert.equal(out(), '100,101,103,110,120');
    act(19, 'artist', 10, 'hide'); act(19, 'artist', 10, 'ban', 'Spam'); act(19, 'artist', 10, 'unban'); assert.equal(out('app_artists'), '11,12'); act(19, 'artist', 10, 'show'); assert.equal(out('app_artists'), '10,11,12');
    // One with an account: the account is banned, and its page and songs are in the hidden list.
    assert.equal(act(19, 'artist', 11, 'ban', 'Spam'), 'ok'); assert.equal(sql('select locked from app_listeners where id = 5'), 'ban'); assert.deepEqual(hidden(), ['11', '110p']); assert.equal(act(19, 'artist', 11, 'unban'), 'ok'); assert.deepEqual(hidden(), ['', '']);
    // LuKa Studio publishing it again lets go of it.
    act(19, 'track', 100, 'hide'); sql("select app_full_let_go('track',100)"); assert.ok(out().startsWith('100,'));
    // Deleted: gone, with what keeps it from being read in again, and its line in the log.
    act(19, 'track', 100, 'hide'); assert.equal(act(19, 'track', 100, 'delete', '', '{song:10:a}'), 'ok'); assert.equal(sql("select string_agg(youtube_id, ',' order by youtube_id) from app_skipped_videos where reason = 'Deleted'"), 'aaaaaaaaaaa,song:10:a');
    assert.equal(act(19, 'artist', 10, 'delete'), 'ok'); assert.equal(sql('select count(*) from app_tracks where artist_id = 10'), '0'); assert.equal(sql('select count(*) from app_full_holds'), '0');
    assert.equal(sql("select actor_id || ' ' || kind || ' ' || act || ' ' || (detail->>'name') from app_full_log order by id desc limit 1"), '19 artist delete Alone');
    for (const f of ['app_full_music(bigint,text,bigint,text,text,text[])', 'app_full_hidden()', 'app_full_let_go(text,bigint)']) assert.equal(sql(`select has_function_privilege('anon','${f}','execute')::text || has_function_privilege('authenticated','${f}','execute')::text || has_function_privilege('service_role','${f}','execute')::text`), 'falsefalsetrue', f);
  } finally { try { as(bin('pg_ctl'), ['-D', dir + '/db', '-m', 'immediate', 'stop']); } catch { /* not started */ } rmSync(dir, { recursive: true, force: true }); }
});
