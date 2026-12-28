// The search in Settings finds every choice, in both languages, and the place it opens really has it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openApp } from './app-lib.mjs';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
const general = read('app/settings.tsx'); const waves = read('app/wave-settings.tsx'); const security = read('components/SecurityPage.tsx'); const prefs = read('components/ContentPrefs.tsx'); const phone = read('components/PhoneRow.tsx');
const parts = (code, from) => { const at = code.indexOf(from); return Object.fromEntries(code.slice(at).split(/\n        ?(?:  )?case '/).slice(1).map((x) => [x.slice(0, x.indexOf("'")), x])); };

test('every setting found is on the page it opens', async () => {
  const { ALL_SETTINGS } = await (await openApp()).lib('settingsIndex'); const G = parts(general, 'const body = ()'); const W = parts(waves, 'switch (page)');
  for (const e of ALL_SETTINGS) {
    const part = e.params?.part; const page = e.params?.page; if (!part && !page) continue;
    const code = part ? general : page === 'security' ? security : page === 'content' ? waves + prefs : page === 'account' ? waves + phone : waves;
    assert.ok(part ? G[part] !== undefined || general.includes(`case '${part}'`) : page === 'close' ? waves.includes("page === 'close') return <StoryPeople") : waves.includes(`case '${page}'`), 'page ' + (part || page));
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

test('every choice has one place: one list for the whole app, the same from the music and from Waves', () => {
  // Signed in, both doors open the same list.
  assert.match(general, /if \(me && !current\) return <WaveSettings music \/>/);
  // (Story settings also lead to the same close friends, like the story's own menu does.)
  const list = waves.slice(waves.indexOf('  const parts = ['));
  for (const w of ['account', 'securityTitle', 'notificationsWord', 'privateAccount', 'closeFriends', 'interactions', 'playback', 'equalizer', 'listeningPrivacy', 'lookRow', 'contentDisplay', 'contentPrefs', 'activity', 'screenTime', 'dataStorage', 'supportLabel', 'rightsForm', 'aboutApp', 'switchAccount']) {
    const list = waves.slice(waves.indexOf('  const parts = [')).replace(/case 'story': \{[\s\S]*?\n        \}\n/, '');
    assert.equal(list.split(`Row(t('${w}')`).length + list.split(new RegExp(`row\\('[^']*', t\\('${w}'\\)`)).length - 2, 1, w);
  }
  for (const w of ['blockedWord', 'restrictedAccounts', 'mutedList']) assert.equal(waves.split(`', t('${w}'), () => open(`).length, 2, w);
  // The parts it opens are all there.
  for (const [, to] of list.matchAll(/ part\('(\w+)'\)/g)) assert.ok(general.includes(`case '${to}':`), to);
  for (const w of ['language', 'deleteAccount', 'downloadYourData', 'pauseAccount', 'quietHours', 'emailLabel']) {
    const all = [...(general + waves + security).matchAll(new RegExp(`(?:(?:row|item|linkRow|switchRow|say)\\((?:'[^']*', )?|label=\\{)t\\('${w}'\\)`, 'g'))].length;
    assert.ok(w === 'quietHours' ? all === 2 : all === 1, w + ' is offered ' + all + ' times');
  }
});

test('with no internet the app says so itself, not in the phone’s own words; an answer of the server stays as it is', async () => {
  const { noNet } = await (await openApp()).lib('serverWords');
  for (const said of ['Network request failed', 'Failed to fetch', 'The Internet connection appears to be offline.']) assert.match(noNet(new TypeError(said)).message, /^(No internet|ما فيه نت)/);
  assert.equal(noNet(Object.assign(new Error('Failed to fetch'), { status: 500 })).message, 'Failed to fetch'); assert.equal(noNet(new Error('Pick a name')).message, 'Pick a name');
});
