// What the app's own account may do to an account, tried on a real database of its own (skipped where Postgres isn't installed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const home = '/usr/lib/postgresql'; const version = existsSync(home) ? readdirSync(home).filter((v) => existsSync(join(home, v, 'bin/initdb'))).sort((a, b) => b - a)[0] : null;
const file = (n) => readFileSync(new URL('../supabase/migrations/' + n, import.meta.url), 'utf8');

test('Official: only 19, never on the owner or itself, every one written down, hidden stays hidden', { skip: !version && 'no Postgres here' }, () => {
  const dir = mkdtempSync('/tmp/full-'); chmodSync(dir, 0o777);
  const bin = (n) => join(home, version, 'bin', n); const root = process.getuid() === 0;
  const as = (cmd, args, input) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (q) => as(bin('psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], q).trim();
  try {
    as(bin('initdb'), ['-D', dir + '/db', '-U', 'postgres', '-A', 'trust', '-N']);
    as(bin('pg_ctl'), ['-D', dir + '/db', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    sql(`create role anon; create role authenticated; create role service_role;
      create table app_listeners (id bigint primary key, name text not null default '', username text, verified smallint not null default 0, locked text);
      create table app_artists (id bigint primary key, account_id bigint, name text, username text, verified smallint default 0, owner smallint default 0, listener_page smallint default 0);
      create table app_paused (account_id bigint primary key references app_listeners(id) on delete cascade, paused_at timestamptz default now());
      create table studio_activity (id bigint generated always as identity primary key, action text, entity text, entity_id text, detail text, created_at text);
      create function app_delete_account(p_id bigint) returns void language sql as 'delete from app_listeners where id = p_id';`);
    for (const f of ['20261224_profile_labels.sql', '20261224_profile_powers.sql', '20270101_official_mark.sql', '20270102_full_access.sql']) sql(file(f));
    sql(`insert into app_listeners (id, name, username, verified, owner_account) values (1,'L','L',1,true),(6,'LuKa',null,0,true),(17,'G','G',2,false),(18,'H','H',1,false),(19,'LuKaWaves','LuKaWaves',4,false),(5,'Plain','plain',0,false),(7,'Other','other',0,false);
      insert into app_special_access (account_id) values (1),(6),(17);`);
    const act = (a, t, w, r = '') => sql(`select app_full_person(${a},${t},'${w}','${r}')`);
    const paused = (id) => sql(`select count(*) from app_paused where account_id = ${id}`) === '1'; const signIn = (id) => sql(`delete from app_paused where account_id = ${id}`);
    const all = ['ban', 'unban', 'hide', 'show', 'verify', 'unverify', 'label', 'unlabel', 'special', 'unspecial', 'delete'];
    // Anyone else: nothing, the owner's accounts and Special Access included; and nothing is written.
    for (const who of [1, 6, 17, 18, 5, 0]) for (const w of all) assert.equal(act(who, 7, w, 'Spam'), 'no', who + ' ' + w);
    assert.throws(() => sql("select app_full_note(6,'person',7,7,'edit','{}')")); assert.equal(sql('select count(*) from app_full_log'), '0');
    // The owner's accounts and its own: never hidden, banned or deleted.
    for (const id of [1, 6, 19]) for (const w of ['ban', 'hide', 'delete']) assert.equal(act(19, id, w, 'Spam'), 'no', id + ' ' + w);
    // Special Access is no shield from it.
    assert.equal(act(19, 17, 'ban', 'Spam'), 'ok'); assert.equal(act(19, 17, 'unban'), 'ok'); assert.equal(sql('select verified from app_listeners where id = 17'), '2');
    assert.equal(act(19, 5, 'ban'), 'reason'); assert.equal(act(19, 17, 'verify'), 'mark');
    // Special Access given and taken, the marks back as they were.
    assert.equal(act(19, 18, 'special'), 'ok'); assert.equal(sql('select verified from app_listeners where id = 18'), '3'); assert.equal(act(19, 18, 'unspecial'), 'ok'); assert.equal(sql('select verified from app_listeners where id = 18'), '1');
    // Hidden: signing in doesn't bring it back, showing it does.
    assert.equal(act(19, 5, 'hide'), 'ok'); signIn(5); assert.ok(paused(5)); assert.equal(act(19, 5, 'hide'), 'same'); assert.equal(act(19, 5, 'show'), 'ok'); assert.ok(!paused(5));
    // One its owner had paused stays paused after being shown again.
    sql('insert into app_paused (account_id) values (5)'); act(19, 5, 'hide'); act(19, 5, 'show'); assert.ok(paused(5)); signIn(5); assert.ok(!paused(5));
    // Hidden and banned together, undone in either order.
    act(19, 5, 'hide'); act(19, 5, 'ban', 'Spam'); act(19, 5, 'unban'); assert.ok(paused(5)); act(19, 5, 'show'); assert.ok(!paused(5));
    act(19, 5, 'hide'); act(19, 5, 'ban', 'Spam'); act(19, 5, 'show'); assert.ok(paused(5)); act(19, 5, 'unban'); assert.ok(!paused(5));
    act(19, 5, 'ban', 'Spam'); act(19, 5, 'hide'); act(19, 5, 'unban'); assert.ok(paused(5)); act(19, 5, 'show'); assert.ok(!paused(5));
    // Deleted, with its line in the log.
    act(19, 5, 'hide'); assert.equal(act(19, 5, 'delete'), 'ok'); assert.equal(sql('select count(*) from app_listeners where id = 5'), '0'); assert.equal(act(19, 5, 'delete'), 'gone');
    assert.equal(sql("select actor_id || ' ' || act || ' ' || ref || ' ' || (detail->>'name') from app_full_log order by id desc limit 1"), '19 delete 5 Plain');
    assert.equal(sql('select count(*) from app_full_log'), sql("select count(*) from studio_activity where entity like 'official%'"));
    // Itself shut out: nothing.
    sql("update app_listeners set locked = 'ban' where id = 19"); assert.equal(act(19, 7, 'hide'), 'no');
    for (const f of ['app_full_person(bigint,bigint,text,text)', 'app_full_note(bigint,text,bigint,bigint,text,jsonb)', 'app_full_safe(bigint)'])
      assert.equal(sql(`select has_function_privilege('anon','${f}','execute')::text || has_function_privilege('authenticated','${f}','execute')::text || has_function_privilege('service_role','${f}','execute')::text`), 'falsefalsetrue', f);
  } finally { try { as(bin('pg_ctl'), ['-D', dir + '/db', '-m', 'immediate', 'stop']); } catch { /* not started */ } rmSync(dir, { recursive: true, force: true }); }
});
