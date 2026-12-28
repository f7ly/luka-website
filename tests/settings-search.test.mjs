// The search in Settings finds every choice, in both languages, and the place it opens really has it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openApp } from './app-lib.mjs';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
const general = read('app/settings.tsx'); const waves = read('app/wave-settings.tsx'); const security = read('components/SecurityPage.tsx'); const prefs = read('components/ContentPrefs.tsx');
const parts = (code, from) => { const at = code.indexOf(from); return Object.fromEntries(code.slice(at).split(/\n        ?(?:  )?case '/).slice(1).map((x) => [x.slice(0, x.indexOf("'")), x])); };

test('every setting found is on the page it opens', async () => {
  const { ALL_SETTINGS } = await (await openApp()).lib('settingsIndex'); const G = parts(general, 'const body = ()'); const W = parts(waves, 'switch (page)');
  for (const e of ALL_SETTINGS) {
    const part = e.params?.part; const page = e.params?.page; if (!part && !page) continue;
    const code = part ? general : page === 'security' ? security : page === 'content' ? waves + prefs : waves;
    assert.ok(part ? G[part] !== undefined || general.includes(`case '${part}'`) : waves.includes(`case '${page}'`), 'page ' + (part || page));
    assert.ok(code.includes(`t('${e.word}')`) || code.includes(`'${e.word}'`), `${e.word} on ${part || page}`);
  }
  // Every switch and choice there is can be found.
  const known = new Set(ALL_SETTINGS.map((e) => e.word));
  const shown = [...(general + waves).matchAll(/(?:switchRow|toggleRow|choices|radios)\((?:'\w+', )?t\('(\w+)'\)/g)].map((m) => m[1]);
  assert.ok(shown.length > 30); for (const w of shown) assert.ok(known.has(w) || ['likesShown', 'waveDownloads'].includes(w), 'not in the search: ' + w);
});

test('typed either way it comes up, its own name first, and account things only for whoever is signed in', async () => {
  const { findSettings } = await (await openApp()).lib('settingsIndex'); const first = (q, me = true) => findSettings(q, me)[0]?.word;
  assert.equal(first('الاهتزاز'), 'hapticsWord'); assert.equal(first('vibration'), 'hapticsWord'); assert.equal(first('المكتومين'), 'mutedList'); assert.equal(first('اخفاء عدد الاعجابات'), 'hideLikes');
  assert.equal(first('google'), 'signInWays'); assert.equal(first('الستيتش'), 'stitchWho'); assert.equal(first('duet'), undefined); assert.equal(first('الديويت'), undefined);
  assert.equal(findSettings('delete account', false).length, 0); assert.equal(first('delete account'), 'deleteAccount'); assert.equal(first('   '), undefined);
});

test('every choice has one place: one account page, one page of alerts, one for the language and one for help, the same from both lists', () => {
  assert.ok(!general.includes("case 'account'") && general.includes("wave('account')"), 'one account page');
  for (const w of ['language', 'switchAccount', 'deleteAccount', 'downloadYourData', 'pauseAccount', 'quietHours', 'emailLabel']) {
    const both = [...(general + waves).matchAll(new RegExp(`(?:row|item|linkRow|switchRow|say)\\((?:'[^']*', |\\{ icon: '[^']*', label: )?t\\('${w}'\\)`, 'g'))].length;
    assert.ok(both <= 1, w + ' is offered ' + both + ' times');
  }
  // The same name and the same page, whichever list it's opened from.
  for (const [w, to] of [['notificationsWord', 'notifications'], ['contentDisplay', 'content'], ['aboutApp', 'about']]) { assert.ok(waves.includes(`t('${w}')`) && waves.includes(`part: '${to}' }`), w); assert.ok(general.includes(`openPart('${to}')`), w); }
  for (const w of ['account', 'securityTitle', 'supportLabel']) assert.ok(waves.includes(`t('${w}')`) && general.includes(`t('${w}')`), w);
});

test('with no internet the app says so itself, not in the phone’s own words; an answer of the server stays as it is', async () => {
  const { noNet } = await (await openApp()).lib('serverWords');
  for (const said of ['Network request failed', 'Failed to fetch', 'The Internet connection appears to be offline.']) assert.match(noNet(new TypeError(said)).message, /^(No internet|ما فيه نت)/);
  assert.equal(noNet(Object.assign(new Error('Failed to fetch'), { status: 500 })).message, 'Failed to fetch'); assert.equal(noNet(new Error('Pick a name')).message, 'Pick a name');
});
