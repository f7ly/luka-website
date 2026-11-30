// Syntax-checks every ES module of the studio dashboard.
import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../public/assets/admin/', import.meta.url);
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(new URL(`${e.name}/`, dir)) : e.name.endsWith('.js') ? [fileURLToPath(new URL(e.name, dir))] : []);

for (const file of files(root)) execFileSync(process.execPath, ['--input-type=module', '--check'], { input: (await import('node:fs')).readFileSync(file) });
console.log('Dashboard modules parse correctly.');
