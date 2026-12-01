// Syntax-checks every ES module of the public site and the studio dashboard.
import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const roots = [new URL('../public/assets/admin/', import.meta.url), new URL('../public/js/', import.meta.url)];
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(new URL(`${e.name}/`, dir)) : e.name.endsWith('.js') ? [fileURLToPath(new URL(e.name, dir))] : []);

for (const file of roots.flatMap(files)) execFileSync(process.execPath, ['--input-type=module', '--check'], { input: (await import('node:fs')).readFileSync(file) });
console.log('Site and dashboard modules parse correctly.');
