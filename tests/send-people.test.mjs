// Sending to people: everyone stands there from the first moment, and whoever is here has the green dot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
test('the row starts with whom you follow as last known, never with your chats alone first', () => {
  const row = read('components/SendRow.tsx'); assert.match(row, /useState<Person\[\]>\(\(\) => \(account\.token && peek</); assert.doesNotMatch(row, /setFollowing\] = useState<Person\[\]>\(\[\]\)/);
  assert.match(read('lib/keepReady.ts'), /\/api\/app\/people\/\$\{me\.id\}\/following/, 'and it is on the phone before the first time');
});
test('the green dot is live in every place you pick people to send to', () => {
  assert.equal((read('components/SendRow.tsx').match(/<PersonDot id=/g) || []).length, 2); assert.match(read('components/SendToPeople.tsx'), /<PersonDot id=\{p\.id\}/);
  assert.match(read('components/FaceFrame.tsx'), /function PersonDot[^\n]*useHere\(id\)/);
});
