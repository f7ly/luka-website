// Writes src/lib/seaPage.ts, the page a phone draws the Inbox's sea in, from src/lib/seaDraw.js. Run it after changing that file.
import { readFileSync, writeFileSync } from 'node:fs';
const at = (p) => new URL('../src/lib/' + p, import.meta.url);
export const pageOf = (code) => `// Made by scripts/sea-page.mjs from seaDraw.js: change that one.\nexport const SEA_CODE = ${JSON.stringify(code.slice(code.indexOf('export function')).replace('export ', '').trim())};\n`;
if (import.meta.url === new URL('file://' + process.argv[1]).href) writeFileSync(at('seaPage.ts'), pageOf(readFileSync(at('seaDraw.js'), 'utf8')));
