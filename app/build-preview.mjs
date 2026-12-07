// Builds the web copies of the app: the preview shown in LuKa Studio (public/app-preview) and the
// public web app at app.lukahere.com (public/web). Static hosts skip folders named node_modules,
// so the fonts and icons move to assets/m.
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});

for (const [folder, base] of [['app-preview', '/app-preview'], ['web', '']]) {
  const out = new URL(`../public/${folder}/`, import.meta.url).pathname;
  rmSync(out, { recursive: true, force: true });
  execSync(`npx expo export --platform web --output-dir ${out}`, { stdio: 'inherit', env: { ...process.env, LUKA_BASE_URL: base } });
  const from = join(out, 'assets/node_modules');
  if (existsSync(from)) renameSync(from, join(out, 'assets/m'));
  for (const file of walk(out).filter((path) => /\.(js|html|json|css)$/.test(path))) {
    const text = readFileSync(file, 'utf8');
    if (text.includes('assets/node_modules/')) writeFileSync(file, text.replaceAll('assets/node_modules/', 'assets/m/'));
  }
  console.log(`Web app ready in public/${folder}`);
}
