// The rules of what Special Access may do, tried on a real database of its own (skipped where Postgres isn't installed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const home = '/usr/lib/postgresql'; const version = existsSync(home) ? readdirSync(home).filter((v) => existsSync(join(home, v, 'bin/initdb'))).sort((a, b) => b - a)[0] : null;
const file = (n) => readFileSync(new URL('../supabase/migrations/' + n, import.meta.url), 'utf8');

test('Special Access: who may, on whom, how many, and back as it was', { skip: !version && 'no Postgres here' }, () => {
  const dir = mkdtempSync('/tmp/powers-'); chmodSync(dir, 0o777);
  const bin = (n) => join(home, version, 'bin', n); const root = process.getuid() === 0;
  const as = (cmd, args, input) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (q) => as(bin('psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], q).trim();
  try {
    as(bin('initdb'), ['-D', dir + '/db', '-U', 'postgres', '-A', 'trust', '-N']);
    as(bin('pg_ctl'), ['-D', dir + '/db', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    sql(`create role anon; create role authenticated; create role service_role;
      create table app_listeners (id bigint primary key, name text not null default '', username text, verified smallint not null default 0, locked text);
      create table app_artists (id bigint primary key, account_id bigint, name text, username text, verified smallint default 0, owner smallint default 0, listener_page smallint default 0);
      create table app_paused (account_id bigint primary key, paused_at timestamptz default now());
      create table studio_activity (id bigint generated always as identity primary key, action text, entity text, entity_id text, detail text, created_at text);`);
    sql(file('20261224_profile_labels.sql')); sql(file('20261224_profile_powers.sql'));
    // 1 and 6 are the owner's, 17 has Special Access and the pink mark, 4 wears the owner's mark without being them.
    sql(`insert into app_listeners (id, name, username, verified, owner_account) values (1,'L','L',1,true),(6,'LuKa',null,0,true),(17,'G','G',2,false),(18,'H','H',1,false),(4,'Nawal',null,0,false),(5,'Plain','plain',0,false),(7,'Singer','singer',0,false);
      insert into app_listeners (id, name) select g, 'n' || g from generate_series(100, 115) g;
      insert into app_artists (id, account_id, name, username, verified, owner) values (2,6,'LuKa','Luka',1,1),(37,4,'Nawal','nawal',1,1),(50,7,'Singer','singer',1,0);
      insert into app_special_access (account_id) values (1),(6),(17),(18);`);
    // The app's own account: a mark nobody else can have, and that nothing here changes.
    sql(file('20270101_official_mark.sql')); sql("insert into app_listeners (id, name, verified) values (19, 'LuKaWaves', 4)");
    assert.equal(sql("select app_badge(4)::text || app_badge(1)::text || app_badge(2)::text || app_badge(3)::text || app_badge(0, 1)::text"), '"official"true"pink""black"true');
    assert.throws(() => sql('update app_listeners set verified = 4 where id = 18')); assert.throws(() => sql('update app_artists set verified = 4 where id = 50'));
    assert.equal(sql("select app_power_act(6,19,'verify','')"), 'mark'); assert.equal(sql("select app_power_act(6,19,'unverify','')"), 'mark');
    sql('select app_set_special_access(19, true)'); assert.equal(sql('select verified from app_listeners where id = 19'), '4');
    sql('select app_set_special_access(19, false)'); assert.equal(sql('select verified from app_listeners where id = 19'), '4');
    sql("delete from studio_activity; delete from app_listeners where id = 19");
    const act = (a, t, w, r = '') => sql(`select app_power_act(${a},${t},'${w}','${r}')`);
    const all = () => sql(`select string_agg(t.r, '|' order by t.r) from (select 'l' || row_to_json(l) r from app_listeners l union all select 'a' || row_to_json(a) from app_artists a union all select 'p' || row_to_json(p) from app_paused p union all select 's' || row_to_json(s) from app_artist_labels s) t`);
    const undoLast = () => sql('select app_power_undo((select max(id) from app_power_log where undone_at is null and actor_id is not null))');
    const start = all();

    // Nobody without it, and nobody on the owner's accounts, on others who have it, or on themselves.
    for (const w of ['ban', 'unban', 'verify', 'unverify', 'label', 'unlabel']) {
      assert.equal(act(5, 100, w, 'Spam'), 'no', w);
      for (const t of [1, 6, 18, 17]) assert.equal(act(17, t, w, 'Spam'), 'no', w + ' on ' + t);
    }
    assert.equal(act(17, 100, 'owner', 'x'), 'no'); assert.equal(act(17, 100, 'ban'), 'reason'); assert.equal(act(17, 999, 'ban', 'Spam'), 'gone');
    // The pink, the black and the owner's marks stay, whoever asks.
    assert.equal(act(1, 17, 'unverify'), 'mark'); assert.equal(act(6, 4, 'unverify'), 'mark');
    assert.equal(all(), start, 'nothing moved');
    assert.equal(sql('select count(*) from studio_activity'), '0');

    // The blue mark and the label, given and taken; an undo puts back exactly what was there.
    assert.equal(act(17, 7, 'verify'), 'ok'); assert.equal(sql('select verified from app_listeners where id=7'), '1'); assert.equal(undoLast(), 'ok');
    assert.equal(act(17, 7, 'unverify'), 'ok'); assert.equal(sql('select verified from app_artists where id=50'), '0'); assert.equal(undoLast(), 'ok');
    assert.equal(act(17, 5, 'label'), 'ok'); assert.equal(undoLast(), 'ok'); assert.equal(act(17, 7, 'unlabel'), 'ok'); assert.equal(undoLast(), 'ok');
    assert.equal(all(), start, 'as it was');

    // A ban and back: someone who had paused themselves is paused again, not opened.
    sql("insert into app_paused values (5, '2026-01-01')"); const paused = all();
    assert.equal(act(17, 5, 'ban', 'Spam'), 'ok'); assert.equal(sql('select locked from app_listeners where id=5'), 'ban');
    assert.equal(act(17, 5, 'ban', 'Spam'), 'same'); assert.equal(act(17, 5, 'unban'), 'ok'); assert.equal(all(), paused);
    assert.equal(act(17, 100, 'ban', 'Spam'), 'ok'); assert.equal(sql('select count(*) from app_paused where account_id=100'), '1'); assert.equal(undoLast(), 'ok'); assert.equal(all(), paused);
    // Undoing an unban bans again, and the next unban still opens everything.
    act(17, 100, 'ban', 'Spam'); act(17, 100, 'unban'); assert.equal(undoLast(), 'ok'); assert.equal(sql('select locked from app_listeners where id=100'), 'ban');
    assert.equal(act(1, 100, 'unban'), 'ok'); assert.equal(all(), paused);
    // An older one can't be undone over a newer one.
    act(17, 101, 'label'); const old = sql('select max(id) from app_power_log'); act(17, 101, 'unlabel'); assert.equal(sql(`select app_power_undo(${old})`), 'newer');
    assert.match(sql("select string_agg(action || ' ' || detail, E'\\n' order by id) from studio_activity"), /banned @G → Plain \(@plain\) · Ban · Spam\n/);

    // Ten bans a day each, however they're undone; the owner has no limit.
    sql('truncate app_power_log');
    for (let i = 100; i < 110; i++) assert.equal(act(17, i, 'ban', 'Spam'), 'ok');
    assert.equal(act(17, 110, 'ban', 'Spam'), 'limit'); assert.equal(act(17, 100, 'unban'), 'ok'); assert.equal(act(17, 110, 'ban', 'Spam'), 'limit');
    assert.equal(act(18, 110, 'ban', 'Spam'), 'ok');
    for (const owner of [1, 6]) for (let i = 100; i < 112; i++) { act(owner, i, 'unban'); assert.equal(act(owner, i, 'ban', 'Spam'), 'ok'); }
    sql("update app_power_log set created_at = now() - interval '25 hours'"); assert.equal(act(17, 112, 'ban', 'Spam'), 'ok');

    // Each one turned off by itself; taken back or banned, all of them stop at once.
    sql("select app_set_power(17,'ban',false)"); assert.equal(act(17, 113, 'ban', 'Spam'), 'no'); assert.equal(act(17, 113, 'verify'), 'ok');
    sql("select app_set_power(17,'ban',true)"); assert.equal(act(1, 17, 'ban', 'Spam'), 'ok', 'the owner may'); assert.equal(act(17, 113, 'label'), 'no'); act(1, 17, 'unban'); assert.equal(act(17, 113, 'label'), 'ok');
    sql('select app_set_special_access(17, false)'); assert.equal(act(17, 114, 'ban', 'Spam'), 'no');
    // Called by the server alone.
    for (const f of ['app_power_do(bigint,bigint,text,text,jsonb)', 'app_power_act(bigint,bigint,text,text)', 'app_power_undo(bigint)', 'app_set_power(bigint,text,boolean)'])
      assert.equal(sql(`select has_function_privilege('anon','${f}','execute')::text || has_function_privilege('authenticated','${f}','execute')::text || has_function_privilege('service_role','${f}','execute')::text`), 'falsefalsetrue', f);
  } finally { try { as(bin('pg_ctl'), ['-D', dir + '/db', '-m', 'immediate', 'stop']); } catch { /* not started */ } rmSync(dir, { recursive: true, force: true }); }
});
