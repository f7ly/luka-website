// A component that leaves early (nobody signed in, nothing to show) must do so after its last hook: one that leaves before
// some of them brings the page down the moment that changes, as signing out did with the stories row on screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith('.tsx') ? [join(d, e.name)] : []));
/** Lines of a component's own (two spaces in) that call a hook after one that returns. */
export function late(source) {
  const found = []; let left = 0;
  source.split('\n').forEach((line, i) => {
    if (/^\S/.test(line)) left = 0;
    else if (left && /^ {2}(?:(?:const|let) .*= *|use[A-Z]|.*; *(?:const .*= *)?)/.test(line) && /(?:^ {2}|[=;] ?)(?:React\.)?use[A-Z]\w*(?:<[^(]*>)?\(/.test(line)) found.push(`${i + 1} (left at ${left})`);
    if (/^ {2}if \(.*\) (?:return\b|\{.*\breturn\b)/.test(line)) left ||= i + 1;
  });
  return found;
}

test('no component leaves before its last hook', () => {
  assert.deepEqual(late("function A() {\n  if (!x) return null;\n  const [a, b] = useState<X | null>(null);\n}"), ['3 (left at 2)']);
  assert.deepEqual(late("function A() {\n  const a = useThing();\n  if (!a) return null;\n}\nfunction B() {\n  useEffect(() => {});\n}"), []);
  const all = files('app/src'); assert.ok(all.length > 100);
  assert.deepEqual(all.flatMap((f) => late(readFileSync(f, 'utf8')).map((l) => f + ':' + l)), []);
});
