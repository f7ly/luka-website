// Writing on a profile stays sharp when it's tapped: it isn't made smaller, and no button's spring runs on after it can be seen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = (f) => readFileSync(new URL('../app/src/' + f, import.meta.url), 'utf8');
const profile = src('app/wave-profile.tsx'), head = src('components/PersonHead.tsx'), ui = src('components/ui.tsx');

test('your name opens the accounts without moving', () => assert.match(profile, /<Press onPress=\{\(\) => setSwitcher\(true\)\}[^>]*scaleTo=\{1\}/));
test('@username, numbers and links dim instead of shrinking', () => {
  assert.match(head, /function HandleTap[\s\S]{0,300}?hitSlop=\{\{[^}]*\}\} words /); assert.match(head, /const stat =[\s\S]{0,200}?hitSlop=\{8\} words /);
  assert.match(profile, /hitSlop=\{8\} words /); assert.match(profile, /Linking\.openURL\(l\).{0,40}hitSlop=\{5\} words /);
  assert.match(ui, /words \? \{ opacity: scale\.value \} : \{ transform/);
});
test('a button is still again within half a second', () => {
  const [, damping, , mass] = src('lib/theme.ts').match(/spring = \{ damping: (\d+), stiffness: (\d+), mass: ([\d.]+)/).map(Number); const end = Number(src('lib/theme.ts').match(/energyThreshold: ([\de.-]+)/)[1]);
  assert.ok((-Math.log(end) * mass) / damping < 0.5); assert.doesNotMatch(ui, /withSpring\([^)]*, spring\)/);
});
