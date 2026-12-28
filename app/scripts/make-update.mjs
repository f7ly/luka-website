// Turns `expo export` output into an over-the-air update the website serves to the iPhone app.
//
//   node scripts/make-update.mjs <export dir> <public config json>
//
// Writes:
//   public/app-updates/assets/<name>.<ext>        pictures and fonts, shared by every update
//   public/app-updates/<runtime>/<id>.bundle       the app code of this update (older ones are removed)
//   public/app-updates/<runtime>/manifest.json     what /api/app/updates/manifest hands to the app
//   public/app-updates/<runtime>/previous.json     the update before it (for gradual releases and
//                                                   rolling back from LuKa Studio), with its bundle kept
//   public/app-updates/<runtime>/history.json      the last ones, each with its own <id>.json and bundle: a new update reaches
//                                                   the owners' phones first, and the others stay on the one they were given
import { createHash, randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [exportDir, configPath] = process.argv.slice(2);
if (!exportDir || !configPath) throw new Error('Usage: make-update.mjs <export dir> <public config json>');

const here = dirname(fileURLToPath(import.meta.url));
const site = join(here, '..', '..', 'public', 'app-updates');
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const runtime = typeof config.runtimeVersion === 'string' ? config.runtimeVersion : String(config.version);
const metadata = JSON.parse(readFileSync(join(exportDir, 'metadata.json'), 'utf8'));
const ios = metadata.fileMetadata.ios;

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('base64url');
const md5 = (file) => createHash('md5').update(readFileSync(file)).digest('hex');
const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', ttf: 'font/ttf', otf: 'font/otf', wav: 'audio/wav', mp3: 'audio/mpeg', json: 'application/json' };

mkdirSync(join(site, 'assets'), { recursive: true });
mkdirSync(join(site, runtime), { recursive: true });

const assets = ios.assets.map(({ path, ext }) => {
  const from = join(exportDir, path);
  const name = path.split('/').pop();
  const to = join(site, 'assets', `${name}.${ext}`);
  if (!existsSync(to)) cpSync(from, to);
  return { hash: sha256(from), key: md5(from), contentType: types[ext] || 'application/octet-stream', fileExtension: `.${ext}`, url: `/app-updates/assets/${name}.${ext}` };
});

// The current update becomes "previous" (its bundle stays); older bundles go.
const dir = join(site, runtime);
const currentFile = join(dir, 'manifest.json');
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const before = [];
if (existsSync(currentFile)) {
  const current = read(currentFile); const known = join(dir, 'history.json'); const older = join(dir, 'previous.json');
  before.push(current, ...(existsSync(older) ? [read(older)] : []));
  if (existsSync(known)) for (const x of read(known)) if (!before.some((b) => b.id === x.id) && existsSync(join(dir, `${x.id}.json`))) before.push(read(join(dir, `${x.id}.json`)));
  writeFileSync(join(dir, 'previous.json'), JSON.stringify(current));
}
const kept = before.filter((m, i) => i < 5 && existsSync(join(dir, String(m.launchAsset?.url || '').split('/').pop())));
const stay = new Set(['manifest.json', 'previous.json', 'history.json', ...kept.flatMap((m) => [`${m.id}.json`, m.launchAsset.url.split('/').pop()])]);
for (const old of readdirSync(dir)) if (!stay.has(old)) rmSync(join(dir, old));
for (const m of kept) writeFileSync(join(dir, `${m.id}.json`), JSON.stringify(m));
const bundleFrom = join(exportDir, ios.bundle);
const id = randomUUID();
cpSync(bundleFrom, join(site, runtime, `${id}.bundle`));

const manifest = {
  id,
  createdAt: new Date().toISOString(),
  runtimeVersion: runtime,
  launchAsset: { hash: sha256(bundleFrom), key: md5(bundleFrom), contentType: 'application/javascript', fileExtension: '.bundle', url: `/app-updates/${runtime}/${id}.bundle` },
  assets,
  metadata: {},
  extra: { expoClient: config },
};
writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
writeFileSync(join(dir, 'history.json'), JSON.stringify([manifest, ...kept].map((m) => ({ id: m.id, createdAt: m.createdAt }))));
console.log(`Update ${id} for runtime ${runtime}: ${assets.length} assets.`);
