// Companies: their label and mark, who may give them, and names kept for who they belong to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { setup } from './helpers.mjs';
import { namesOf, singerOf, singersOf, songOf, withCompanies } from '../app/src/lib/singers.ts';
import { handleAppAdmin, namePage } from '../src/worker/app-api.js';

globalThis.caches = globalThis.caches || { default: { match: async () => null, put: async () => {}, delete: async () => {} } };
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const P = '/api/app/w/full/person/';

run('Company shows under the name with a note as the mark, in the app and on the page outside it', async (s) => {
  await s.person(5, { username: 'label', verified: 5 }); s.db.seed('app_companies', [{ account_id: 5, marks: {} }]);
  const a = (await s.call('GET', '/api/app/w/profile/person/5')).data.author; assert.deepEqual([a.labels, a.verified], [['company'], 'music']);
  const url = new URL('https://app.lukahere.com/@label'); const html = await (await namePage(s.env, url, 'label', new Request(url))).text();
  assert.match(html, /<b>Company<\/b>/); assert.match(html, /rotate\(60 12 12\)/); assert.doesNotMatch(html, /class="tick/);
});

run('only the app’s own account and the owner in LuKa Studio give it', async (s) => {
  const asked = []; s.db.rpcs.set('app_set_company', (a) => { asked.push([a.p_account, a.p_on]); return 'ok'; });
  const t = {}; for (const id of [5, 7, 19]) t[id] = await s.person(id, id === 19 ? { username: 'LuKaWaves', verified: 4 } : {});
  for (const who of [undefined, t[5], t[7]]) assert.equal((await s.call('POST', P + 7, { token: who, body: { act: 'company' } })).status, 403);
  const studio = (role, method) => { const u = new URL('https://lukahere.com/api/admin/app/listeners/7/company'); return handleAppAdmin(new Request(u, { method }), s.env, u, role); };
  assert.equal((await studio('manager', 'PUT')).status, 403); assert.equal(asked.length, 0);
  assert.equal((await s.call('POST', P + 7, { token: t[19], body: { act: 'company' } })).status, 200); assert.equal((await studio('owner', 'DELETE')).status, 200);
  assert.deepEqual(asked, [[7, true], [7, false]]);
});

run('a name kept for someone is free to nobody else, however it’s written', async (s) => {
  const t = await s.person(5); const theirs = await s.person(6); s.db.seed('app_held_names', [{ name: 'rotana', whose: 'Rotana', account_id: 6 }]);
  const free = async (u, token = t) => (await s.call('GET', '/api/app/username/check?u=' + u, { token })).data.available;
  for (const u of ['rotana', 'Rotana', 'ro.tana', 'rotana1', 'rotana_9']) assert.equal(await free(u), false, u);
  assert.equal(await free('rotan'), true); assert.equal(await free('rotana', theirs), true);
});

test('a company’s page says who it is and whose the rights are, where an artist’s takes questions', () => {
  const read = (f) => readFileSync(new URL('../app/src/' + f, import.meta.url), 'utf8'); const page = read('app/artist.tsx'); const extras = read('components/ArtistExtras.tsx'); const words = read('lib/i18n.ts');
  assert.match(page, /questions=\{!hasAbout\(artist\)\}/); assert.match(page, /hasRights\(artist\) \? <CompanyAbout artist=\{artist\} \/> : null/);
  assert.match(extras, /\{questions \? <View[\s\S]*questionsAnswered[\s\S]*<\/View> : null\}/);
  const about = read('components/CompanyAbout.tsx'); assert.match(page, /pageLinks\(artist, t\('website'\)\)/); assert.match(about, /rotana\.net/);
  const singers = about.slice(about.indexOf('const SINGERS'), about.indexOf('const companyOf')); const keys = [...singers.matchAll(/\n  (\w+): \{/g)].map((m) => m[1]); assert.deepEqual(keys, ['aseelhameem', 'falahshthein', 'abdullahalmokhles', 'ghreebalmokles', 'alfarwan', 'mohammedabdo', 'rabehsaqer', 'khalidabdulrahman', 'ayed', 'aseelabubakr', 'artist', 'sultanalmurshed', 'abbasibrahim', 'jawadalali', 'ibrahimalhakmi', 'daliamubarak', 'zenaemad', 'ahlam', 'eidaalmenhali', 'shammahamdan', 'mehadhamad', 'hamadalameri', 'aryam', 'dianahaddad', 'fahadalkubaisi', 'eisaalkubaisi', 'rashedalmajid', 'mohammedalzailai', 'monaamarsh', 'ibraheemalsul6an', 'jaberalkaser', 'mashael', 'abdulmajeedabdullah', 'majidalmohandis', 'essamkamal', 'sherine', 'angham', 'bahaasultan', 'hussainaljassmi', 'balqees', 'ahmedalharmi', 'adelebrahim', 'mohamedalshehhi', 'esraaalaseel', 'yaserabdalwahab', 'essaalmarzoug', 'nawal', 'rashedalfares', 'naifalbadr', 'saadalfahad', 'ismailmubarak', 'naifalnaif']);
  const urls = [...singers.matchAll(/'(https:\/\/[^']+)'/g)].map((m) => m[1]); assert.equal(new Set(urls).size, urls.length); for (const url of urls) assert.match(url, /^https:\/\/(www\.youtube\.com\/@|www\.instagram\.com\/|www\.tiktok\.com\/@|www\.snapchat\.com\/add\/|x\.com\/)[\w.-]+$/);
  for (const k of [...singers.matchAll(/about: '(\w+)'/g)].map((m) => m[1])) assert.match(words, new RegExp(`  ${k}: \\['[^']+', '[^']+'\\]`)); assert.equal(singers.match(/about: '/g).length, 52); assert.doesNotMatch(words.slice(words.indexOf('  aseelAbout'), words.indexOf('\n', words.indexOf('  rakanAbout'))), /[«“]/); // who they are, not a list of songs
  // each speaks of its own singer, never of another
  const abouts = words.split('\n').filter((l) => /^  \w+About: \['/.test(l)); for (const [k, other] of [['mokhlesAbout', /غريب|فروان|Ghareeb|Farwan/], ['farwanAbout', /غريب|Ghareeb/], ['ghareebAbout', /فروان|عبدالله/], ['sultanAbout', /عايض|Ayed/], ['aseelAbout', /كريم|Karim/], ['ahlamAbout', /الشامسي|Shamsi/], ['anghamAbout', /سليمان|Soliman/], ['sherineAbout', /محروس|Mahrous/], ['abbasAbout', /سامي|Sami/]]) { const line = abouts.find((l) => l.startsWith('  ' + k + ':')); assert.ok(line, k); assert.doesNotMatch(line, other); }
  assert.match(singers, /ayed: [^\n]*tiktok\.com\/@ayedofficial/); assert.match(singers, /mohammedalzailai: [^\n]*@alzelaai/); // their own accounts, as they give them
  assert.match(about, /artist\.verified && artist\.verified !== 'music' \? SINGERS\[/); // only the marked page, never one that took the name
  for (const [, url] of about.replace(singers, '').matchAll(/'(https:\/\/[^']+)'/g)) assert.match(url, /rotana|musicalhaneen|luxuryksa_?$|LuxuryEventsKSA$|luxuryksa\.com$|lukahere\.com$/i);
  for (const k of ['rotanaName', 'rotanaAbout', 'haneenName', 'haneenAbout', 'luxuryName', 'luxuryAbout']) { assert.ok(about.includes(`'${k}'`)); assert.match(words, new RegExp(`  ${k}: \\['[^']+', '[^']+'\\]`)); } assert.match(about, /\n  musicalhaneen: \{/);
  for (const k of ['companyRightsText', 'singerRightsText']) for (const w of words.match(new RegExp(k + ": \\['([^']+)', '([^']+)'\\]")).slice(1)) assert.ok(w.includes('{name}'));
  // No singer's or company's page goes without the rights, listed there or not.
  assert.match(about, /hasRights = [^\n]* => hasAbout\(artist\) \|\| \(artist\.first && !artist\.owner\);/); assert.doesNotMatch(about, /if \(singer\) return/); assert.match(about, /company \? 'companyRightsText' : 'singerRightsText'/);
});

test('singers and companies come before every other page, and before the followed ones', () => {
  const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'); const all = read('app/src/app/all.tsx');
  assert.match(read('app/src/lib/catalog.tsx'), /first: Number\(row\.verified\) === 5 \|\| Number\(row\.sort_order\) < 0,/); assert.match(read('src/worker/app-api.js'), /owner,sort_order,subscribers[^']*&order=sort_order\.asc/);
  const body = all.match(/const ahead = [\s\S]*?\];/)[0].replace(/\(a: \(typeof list\)\[number\]\)/, '(a)'); const order = new Function('kind', 'mine', 'list', 'follows', body);
  const list = [{ id: 1, first: true }, { id: 2 }, { id: 3, first: true }, { id: 4 }]; const ids = (kind, mine) => order(kind, mine, list, (id) => id === 4).map((a) => a.id);
  assert.deepEqual([ids('artists', false), ids('artists', true), ids('stations', false)], [[1, 3, 4, 2], [4], [4, 1, 2, 3]]);
});

test('a company’s singers: the one with most songs first, and a picked one’s songs by their own names', () => {
  const songs = ['حسين الجسمي - لاري', 'نوال - فداك', 'نوال - يكفي', 'بدون اسم'].map((title) => ({ title }));
  assert.deepEqual(singersOf(songs), ['نوال', 'حسين الجسمي']); assert.deepEqual(singersOf(songs.slice(1)), []);
  assert.deepEqual([songOf(songs[0].title), songOf('بدون اسم'), singerOf('بدون اسم'), songOf('A - B - C'), singerOf('Al-Jassmi - X')], ['لاري', 'بدون اسم', '', 'B - C', 'Al-Jassmi']);
  assert.deepEqual(singersOf(['فضل شاكر & يارا - خدني معك', 'فضل شاكر - نار الشوق'].map((title) => ({ title }))), ['فضل شاكر', 'يارا']); assert.deepEqual([namesOf('محمد شاكر - س'), namesOf('بدون اسم')], [['فضل شاكر'], []]);
  assert.match(readFileSync(new URL('../app/src/app/artist.tsx', import.meta.url), 'utf8'), /artist\.verified === 'music' \? singersOf\(songs\) : \[\]/);
});

const home = '/usr/lib/postgresql'; const version = existsSync(home) ? readdirSync(home).filter((v) => existsSync(join(home, v, 'bin/initdb'))).sort((a, b) => b - a)[0] : null;
test('the database: given and taken back as it was, never the owner, LuKaWaves or Special Access', { skip: !version && 'no Postgres here' }, () => {
  const dir = mkdtempSync('/tmp/company-'); chmodSync(dir, 0o777); const bin = (n) => join(home, version, 'bin', n); const root = process.getuid() === 0;
  const as = (cmd, args, input) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (q) => as(bin('psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], q).trim();
  try {
    as(bin('initdb'), ['-D', dir + '/db', '-U', 'postgres', '-A', 'trust', '-N']); as(bin('pg_ctl'), ['-D', dir + '/db', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    sql(`create role anon; create role authenticated; create role service_role;
      create table app_listeners (id bigint primary key, name text default '', verified smallint not null default 0, locked text, owner_account boolean not null default false);
      create table app_artists (id bigint primary key, account_id bigint, verified smallint default 0, owner smallint default 0); create table app_special_access (account_id bigint primary key);
      create table studio_activity (id bigint generated always as identity primary key, action text, entity text, entity_id text, detail text, created_at text);`);
    sql(readFileSync(new URL('../supabase/migrations/20270219_company.sql', import.meta.url), 'utf8'));
    sql("insert into app_listeners (id, verified, owner_account) values (1,1,true),(5,1,false),(17,2,false),(19,4,false); insert into app_artists values (50,5,2,0); insert into app_special_access values (17)");
    const give = (id, on) => sql(`select app_set_company(${id}, ${on})`); const marks = () => sql('select (select verified from app_listeners where id = 5) || (select verified::text from app_artists where id = 50)');
    for (const id of [1, 17, 19]) assert.equal(give(id, true), 'no'); assert.equal(give(99, true), 'gone');
    assert.equal(give(5, true), 'ok'); assert.equal(marks(), '55'); assert.equal(give(5, true), 'same'); assert.equal(sql('select app_badge(5)'), '"music"');
    assert.equal(give(5, false), 'ok'); assert.equal(marks(), '12'); assert.equal(give(5, false), 'same'); assert.equal(sql('select count(*) from studio_activity'), '2');
    sql("alter table app_listeners add column username text, add column email text"); sql(readFileSync(new URL('../supabase/migrations/20270220_company_door.sql', import.meta.url), 'utf8'));
    sql("insert into app_listeners (id, username, email) values (30,'rotana','a@gmail.com'),(31,'rotana','a@rotana.com'),(32,'other','a@rotana.net'),(33,'Rotana','a@rotana.net'),(34,'rotana','x@rotana.net@evil.com')");
    const door = (id) => sql(`select app_open_door(${id})`); for (const id of [30, 31, 32, 34]) assert.equal(door(id), 'no', String(id));
    assert.equal(door(33), 'ok'); assert.equal(sql('select verified from app_listeners where id = 33'), '5'); assert.equal(sql('select count(*) from app_held_names where account_id = 33'), '14');
  } finally { try { as(bin('pg_ctl'), ['-D', dir + '/db', '-m', 'immediate', 'stop']); } catch { /* not started */ } rmSync(dir, { recursive: true, force: true }); }
});

run('a kept name opens on its owner’s own domain, once the code sent there comes back; on no other email', async (s) => {
  const real = globalThis.fetch; const opened = [];
  globalThis.fetch = async (url, init) => (/\/auth\/v1\/otp/.test(String(url)) ? new Response('{}') : /\/auth\/v1\/verify/.test(String(url)) ? new Response('{}', { status: JSON.parse(init.body).token === '123456' ? 200 : 401 }) : real(url, init));
  try {
    s.db.seed('app_held_names', [{ name: 'rotana', whose: 'Rotana', account_id: null, door: 'rotana.net' }, { name: 'rotanamusic', whose: 'Rotana', account_id: null, door: null }]);
    s.db.rpcs.set('app_open_door', (a) => { opened.push(a.p_account); return 'ok'; });
    const make = (email, username) => s.call('POST', '/api/app/signup', { body: { email, username, password: 'long-enough-77', name: 'Rotana' }, headers: { 'cf-connecting-ip': '203.0.113.7' } });
    for (const [e, u] of [['a@gmail.com', 'rotana'], ['a@rotana.com', 'rotana'], ['a@notrotana.net', 'rotana'], ['a@rotana.net.evil.com', 'rotana'], ['a@rotana.net', 'rotana1']]) assert.equal((await make(e, u)).status, 409, e + ' ' + u);
    assert.equal((await s.call('GET', '/api/app/username/check?u=rotana')).data.available, true, 'before the email is given'); const other = await s.person(9); assert.equal((await s.call('GET', '/api/app/username/check?u=rotana', { token: other })).data.available, false);
    const asked = (await make('team@rotana.net', 'rotana')).data; assert.equal(asked.needCode, true); assert.equal(opened.length, 0);
    assert.equal((await s.call('POST', '/api/app/code/verify', { body: { email: 'team@rotana.net', code: '999999', ticket: asked.ticket } })).status, 401); assert.equal(opened.length, 0);
    const done = await s.call('POST', '/api/app/code/verify', { body: { email: 'team@rotana.net', code: '123456', ticket: asked.ticket } });
    assert.equal(done.data.listener.username.toLowerCase(), 'rotana'); assert.equal(done.data.listener.verified, 'music'); assert.equal(opened.length, 1);
  } finally { globalThis.fetch = real; }
});

test('a company’s page in Music wears its note too, not an artist’s check', () => {
  const src = readFileSync(new URL('../app/src/lib/catalog.tsx', import.meta.url), 'utf8'); const line = src.match(/^ {4}verified: (.+),$/m)?.[1]; assert.ok(line);
  const said = (verified) => new Function('row', 'return ' + line)({ verified });
  assert.equal(said(5), 'music'); assert.equal(said(1), true); assert.equal(said(0), false);
  assert.match(readFileSync(new URL('../app/src/app/artist.tsx', import.meta.url), 'utf8'), /banner: artist\.verified === 'music' \? artist\.cover : ''/);
  assert.match(readFileSync(new URL('../app/src/app/artist.tsx', import.meta.url), 'utf8'), /artist\.verified === 'music' \? <HandleLine [^>]*labels=\{\['company'\]\}/);
});

test("an artist's page doesn't show how many follow its YouTube channel", () => {
  const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const page = read('app/src/app/artist.tsx'); assert.doesNotMatch(page, /subscribersCount|short\(subscribers\)/); assert.doesNotMatch(read('app/src/lib/i18n.ts'), /subscribers on YouTube/);
});

test("a singer's page has their songs from the company that brings them out, each once", () => {
  const at = (id, artistId, title, order) => ({ id, artistId, title, order }); const pages = [{ id: 1, name: 'نوال', verified: 'artist' }, { id: 2, name: 'بلقيس', verified: '' }, { id: 63, name: 'Rotana', username: 'Rotana', verified: 'music' }, { id: 65, name: 'H', username: 'MusicAlHaneen', verified: 'music' }];
  const songs = [at(1, 1, 'طيب', 300), at(2, 63, 'نوال - تهددني', 200), at(3, 63, 'نوال - طيب', 400), at(4, 63, 'بلقيس - قدر', 100), at(5, 63, 'نوال & آخر - معا', 500), at(6, 65, 'نوال - غيره', 1)];
  const got = withCompanies(songs, pages); assert.deepEqual(got.get(1).map((x) => x.id), [2, 1, 5]); assert.equal(got.has(2), false); assert.equal(got.has(63), false); // only a marked page, and the company keeps its own list
  assert.match(readFileSync(new URL('../app/src/lib/catalog.tsx', import.meta.url), 'utf8'), /withCompanies\(tracks, artists\)/); assert.match(readFileSync(new URL('../app/src/app/artist.tsx', import.meta.url), 'utf8'), /track\.artistId !== artist\.id/);
});

test('the terms say whose the music is, and how its owner can have it taken down', () => {
  const words = readFileSync(new URL('../app/src/lib/legalText.ts', import.meta.url), 'utf8'); assert.match(words, /Rights of artists and companies[^\n]*record companies[^\n]*copyright\.html/); assert.match(words, /حقوق الفنانين والشركات[^\n]*شركات الإنتاج[^\n]*copyright\.html/); assert.doesNotMatch(words, /shared by their artists|ينشرها فنانينها/);
});
