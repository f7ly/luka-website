import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
const at = (p) => new URL('../app/' + p, import.meta.url);
const files = readdirSync(at('src'), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [String(f), readFileSync(at('src/' + f), 'utf8')]);
const source = files.find(([f]) => f.endsWith('glyphs.ts'))[1];
const names = source.match(/const NAMES = `([\s\S]*?)`/)[1].trim().split(/\s+/);

test("every icon the app asks for by name is in its own font, and the font has a drawing for each", () => {
  assert.equal(new Set(names).size, names.length);
  const font = readFileSync(at('assets/icons/luka-icons.ttf')); let glyphs = 0;
  for (let i = 0; i < font.readUInt16BE(4); i++) { const o = 12 + i * 16; if (font.toString('latin1', o, o + 4) === 'maxp') glyphs = font.readUInt16BE(font.readUInt32BE(o + 8) + 4); }
  assert.ok(glyphs > names.length, `${glyphs} drawings for ${names.length} names`);
  for (const [f, s] of files) for (const [, n] of s.matchAll(/'w-([a-z0-9-]+)'|"w-([a-z0-9-]+)"/g)) if (n) assert.ok(names.includes(n), `${f}: ${n}`);
  for (const [f, s] of files) for (const [, n] of s.matchAll(/name="w-([a-z0-9-]+)"/g)) assert.ok(names.includes(n), `${f}: ${n}`);
});

test('the pages take their words from the settings, and one switch and one bar are used everywhere', () => {
  for (const [f, s] of files) {
    if (!/components[\\/]Switch\.tsx$/.test(f)) assert.doesNotMatch(s, /import \{[^}]*\bSwitch\b[^}]*\} from 'react-native'/, f);
    if (/font\.(regular|medium|semi|bold)/.test(s)) assert.doesNotMatch(s, /fontFamily: (settings\.)?fonts?\.(regular|medium|semi|bold)/, f);
  }
  for (const n of ['WavesBar', 'TabBar']) assert.match(files.find(([f]) => f.endsWith(n + '.tsx'))[1], /<BottomBar /, n);
});
