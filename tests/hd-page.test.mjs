// LuKa HD's page: every sentence has its English, and what the link shows is a whole address.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const page = readFileSync(new URL('../public/hd.html', import.meta.url), 'utf8');
const g = { document: { documentElement: {} } }; g.window = g; vm.createContext(g);
vm.runInContext(readFileSync(new URL('../public/js/hd-words.js', import.meta.url), 'utf8'), g);
const EN = g.LukaWords.EN; const keys = Object.keys(EN); const AR = /[\u0621-\u064a]/;

test('everything the page says has its English', () => {
  const script = page.slice(page.indexOf('<script src="/js/hd-core.js')); const body = page.slice(page.indexOf('<body>'), page.indexOf('<script src="/js/hd-words.js'));
  const spoken = [...script.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1]).filter((x) => AR.test(x) && x !== 'عربي');
  assert.ok(spoken.length > 80); assert.deepEqual([...new Set(spoken)].filter((x) => !EN[x]), []);
  const written = [...body.matchAll(/>([^<]*)</g), ...body.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1].replace(/&rlm;/g, '').trim()).filter((x) => AR.test(x) && x !== 'لوكا');
  assert.deepEqual(written.filter((x) => !keys.some((k) => k.includes(x))), []);
  for (const [ar, en] of Object.entries(EN)) { assert.ok(!AR.test(en), en); assert.equal((ar.match(/<b/g) || []).length, (en.match(/<b/g) || []).length, ar); }
});
test('a shared link shows its picture: a whole address', () => {
  for (const name of ['hd', 'dl', 'ig', 'snap']) assert.match(readFileSync(new URL(`../public/${name}.html`, import.meta.url), 'utf8'), /og:image" content="https:\/\/lukahere\.com\/assets\/hd\/luka-big\.jpg"/);
});
