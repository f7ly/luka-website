// What the app's own account may do to waves, stories and comments, tried on a real database of its own (skipped where Postgres isn't installed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const home = '/usr/lib/postgresql'; const version = existsSync(home) ? readdirSync(home).filter((v) => existsSync(join(home, v, 'bin/initdb'))).sort((a, b) => b - a)[0] : null;
const file = (n) => readFileSync(new URL('../supabase/migrations/' + n, import.meta.url), 'utf8');

test('Official over waves, stories and comments: only 19, its hold stays, the numbers stay right', { skip: !version && 'no Postgres here' }, () => {
  const dir = mkdtempSync('/tmp/fullw-'); chmodSync(dir, 0o777);
  const bin = (n) => join(home, version, 'bin', n); const root = process.getuid() === 0;
  const as = (cmd, args, input) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (q) => as(bin('psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], q).trim();
  try {
    as(bin('initdb'), ['-D', dir + '/db', '-U', 'postgres', '-A', 'trust', '-N']);
    as(bin('pg_ctl'), ['-D', dir + '/db', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    const counts = file('20261223_real_counts.sql'); const rowCount = counts.slice(counts.indexOf('create or replace function public.app_row_count'), counts.indexOf('end $$;', counts.indexOf('create or replace function public.app_row_count')) + 7);
    sql(`create role anon; create role authenticated; create role service_role;
      create table app_listeners (id bigint primary key, name text not null default '', username text, verified smallint not null default 0, locked text);
      create table app_artists (id bigint primary key, account_id bigint, verified smallint default 0, owner smallint default 0, listener_page smallint default 0, published smallint default 1); create table app_tracks (id bigint primary key, artist_id bigint, published smallint default 1);
      create table app_paused (account_id bigint primary key, paused_at timestamptz default now());
      create table studio_activity (id bigint generated always as identity primary key, action text, entity text, entity_id text, detail text, created_at text);
      create table app_waves (id bigint primary key, account_id bigint, status text default 'live', removed_at timestamptz, visibility text default 'everyone', title text, caption text, comments int default 0, check_rules text);
      create table app_stories (id bigint primary key, account_id bigint, status text default 'live', audience text default 'everyone', caption text, expires_at timestamptz default now() + interval '1 day');
      create table app_wave_comments (id bigint primary key, wave_id bigint references app_waves(id) on delete cascade, account_id bigint, body text default '', parent_id bigint references app_wave_comments(id) on delete cascade);
      create table app_wave_appeals (wave_id bigint, state text); create table app_story_highlight_items (story_id bigint);
      create function app_delete_account(p_id bigint) returns void language sql as 'delete from app_listeners where id = p_id';
      ${rowCount}
      create trigger count_comments after insert or delete on app_wave_comments for each row execute function app_row_count('app_waves', 'comments', 'wave_id');
      create function app_counts_check(p_days int default null) returns int language sql as $x$ select sum(rc)::int from (select (select count(*)::int from app_wave_comments x where x.wave_id = w.id) rc from app_waves w) z $x$;`);
    for (const f of ['20261224_profile_labels.sql', '20261224_profile_powers.sql', '20270101_official_mark.sql', '20270102_full_access.sql', '20270103_full_music.sql', '20270104_full_waves.sql', '20270104_full_waves.sql']) sql('set check_function_bodies = off; ' + file(f));
    sql(`insert into app_listeners (id, name, username, owner_account) values (1,'L','L',true),(6,'LuKa',null,true),(17,'G','G',false),(19,'LuKaWaves','LuKaWaves',false),(5,'S','s',false);
      insert into app_waves (id, account_id, visibility, status) values (100,5,'everyone','live'),(101,5,'me','live'),(102,5,'friends','live'),(103,6,'everyone','live'),(104,19,'everyone','live'),(105,5,'everyone','hidden');
      insert into app_stories (id, account_id, audience) values (200,5,'everyone'),(201,5,'direct'),(202,6,'everyone');
      insert into app_wave_comments (id, wave_id, account_id, body, parent_id) values (300,100,5,'a',null),(301,100,17,'b',300),(302,100,17,'c',300),(303,100,17,'d',null),(304,101,5,'x',null);`);
    const act = (a, k, id, w, r = '') => sql(`select app_full_post(${a},'${k}',${id},'${w}','${r}')`);
    const st = (id, t = 'app_waves') => sql(`select status from ${t} where id = ${id}`); const n = () => sql('select comments from app_waves where id = 100'); const shown = () => sql("select string_agg(id::text, ',' order by id) from app_wave_comments where wave_id = 100 and not hidden");
    for (const who of [1, 6, 17, 5, 0, 'null']) for (const [k, id] of [['wave', 100], ['story', 200], ['comment', 300]]) for (const w of ['hide', 'show', 'ban', 'unban', 'delete']) assert.equal(act(who, k, id, w, 'Spam'), 'no', who + k + w);
    assert.equal(sql('select count(*) from app_full_log'), '0');
    for (const [k, id] of [['wave', 101], ['wave', 102], ['story', 201], ['comment', 304], ['wave', 999]]) assert.equal(act(19, k, id, 'hide'), 'gone', k + id);
    assert.equal(act(19, 'wave', 103, 'ban', 'Spam'), 'no'); assert.equal(act(19, 'story', 202, 'ban', 'Spam'), 'no'); assert.equal(act(19, 'wave', 104, 'delete'), 'no'); assert.equal(act(19, 'wave', 105, 'hide'), 'no');
    // Hidden: its maker can't show it, nor bring it back through the trash.
    assert.equal(act(19, 'wave', 100, 'hide'), 'ok'); sql("update app_waves set status = 'live' where id = 100"); assert.equal(st(100), 'hidden'); sql("update app_waves set status = 'removed', removed_at = now() where id = 100"); assert.equal(act(19, 'wave', 100, 'show'), 'gone');
    sql("update app_waves set status = 'live', removed_at = null where id = 100"); assert.equal(st(100), 'hidden'); assert.equal(act(19, 'wave', 100, 'show'), 'ok'); assert.equal(st(100), 'live');
    // Banned: with a reason, and back as it was before.
    assert.equal(act(19, 'wave', 100, 'ban'), 'reason'); act(19, 'wave', 100, 'hide'); assert.equal(act(19, 'wave', 100, 'ban', 'Spam'), 'ok'); assert.equal(act(19, 'wave', 100, 'show'), 'no'); sql("update app_waves set status = 'live' where id = 100"); assert.equal(st(100), 'removed');
    assert.equal(act(19, 'wave', 100, 'unban'), 'ok'); assert.equal(st(100), 'hidden'); act(19, 'wave', 100, 'show'); assert.equal(st(100), 'live');
    act(19, 'wave', 105, 'ban', 'Spam'); act(19, 'wave', 105, 'unban'); assert.equal(st(105), 'hidden'); assert.equal(sql('select count(*) from app_full_holds'), '0');
    // Taken down in LuKa Studio: brought back from here too. And Studio lets go of a hold.
    sql("update app_waves set status = 'removed' where id = 100"); assert.equal(act(19, 'wave', 100, 'unban'), 'ok'); assert.equal(st(100), 'live');
    act(19, 'wave', 100, 'ban', 'Spam'); sql("select app_full_let_go('wave',100)"); sql("update app_waves set status = 'live' where id = 100"); assert.equal(st(100), 'live');
    assert.equal(act(19, 'story', 200, 'hide'), 'ok'); sql("update app_stories set status = 'live' where id = 200"); assert.equal(st(200, 'app_stories'), 'hidden'); act(19, 'story', 200, 'show'); act(19, 'story', 200, 'ban', 'Spam'); assert.equal(st(200, 'app_stories'), 'removed'); act(19, 'story', 200, 'unban'); assert.equal(st(200, 'app_stories'), 'live');
    // Comments: the answers go and come with it, and the number is what people see.
    assert.equal(n(), '4'); act(19, 'comment', 302, 'hide'); assert.equal(n(), '3'); act(19, 'comment', 300, 'ban', 'Spam'); assert.equal(shown(), '303'); assert.equal(n(), '1');
    sql("insert into app_wave_comments (id, wave_id, account_id, parent_id) values (305,100,17,300)"); assert.equal(n(), '1'); assert.equal(sql('select app_counts_check()'), '2');
    act(19, 'comment', 300, 'unban'); assert.equal(shown(), '300,301,303,305'); act(19, 'comment', 302, 'show'); assert.equal(n(), '5');
    act(19, 'comment', 301, 'hide'); assert.equal(act(19, 'comment', 300, 'delete'), 'ok'); assert.equal(n(), '1'); assert.equal(shown(), '303'); assert.equal(sql('select count(*) from app_full_holds'), '0');
    // Deleted: gone now, and past what its maker can bring back; the hourly cleaning takes it.
    assert.equal(act(19, 'wave', 100, 'delete'), 'ok'); assert.equal(sql("select status || (removed_at < now() - interval '31 days')::text from app_waves where id = 100"), 'removedtrue'); assert.equal(act(19, 'wave', 100, 'unban'), 'gone');
    sql('insert into app_story_highlight_items values (200)'); assert.equal(act(19, 'story', 200, 'delete'), 'ok'); assert.equal(sql("select status || (expires_at < now() - interval '1 day')::text || (select count(*) from app_story_highlight_items) from app_stories where id = 200"), 'removedtrue0'); assert.equal(act(19, 'story', 200, 'unban'), 'gone');
    assert.equal(sql("select actor_id || ' ' || kind || ' ' || ref || ' ' || account_id || ' ' || act from app_full_log order by id desc limit 1"), '19 story 200 5 delete');
    assert.equal(sql("select string_agg(p.proname, ',') from pg_proc p where p.proname in ('app_full_post','app_comment_hidden','app_comment_under','app_full_keep_down','app_full_forget') and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute') or not has_function_privilege('service_role', p.oid, 'execute'))"), '');
  } finally { try { as(bin('pg_ctl'), ['-D', dir + '/db', '-m', 'immediate', 'stop']); } catch { /* not started */ } rmSync(dir, { recursive: true, force: true }); }
});
