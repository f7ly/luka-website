import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const adminHtml = read('public/admin.html');
const adminJs = read('public/assets/admin/admin.js');
const publicJs = read('public/script.js');
const worker = read('src/worker/index.js');
const diagnostics = read('src/worker/services/admin-diagnostics.js');
const entry = read('worker.js');
const wrangler = read('wrangler.toml');

const normalizedIds = [...adminHtml.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]);
assert.equal(new Set(normalizedIds).size, normalizedIds.length, 'admin.html must not contain duplicate IDs');

const sections = new Set([...adminHtml.matchAll(/<section\b[^>]*id=["']([^"']+)["']/g)].map((match) => match[1]));
const navTargets = [...adminHtml.matchAll(/data-section=["']([^"']+)["']/g)].map((match) => match[1]);
for (const target of navTargets) {
  assert.ok(sections.has(target), 'Navigation target has no section: ' + target);
}

assert.ok(adminHtml.includes('/assets/admin/admin.css'), 'admin.html must load the relocated admin stylesheet');
assert.ok(adminHtml.includes('/assets/admin/admin.js'), 'admin.html must load the relocated admin script');
assert.ok(adminJs.startsWith('(() =>'), 'Admin script must retain its isolated application wrapper');
assert.ok(entry.includes("./src/worker/index.js"), 'Root Worker entrypoint must re-export src/worker/index.js');
assert.ok(worker.includes("from './supabase-db.js'"), 'Worker implementation must use its colocated Supabase adapter');
assert.ok(worker.includes("from './services/admin-diagnostics.js'"), 'Worker must import the diagnostics service');
assert.ok(diagnostics.includes("supabase.count(table"), 'Diagnostics must inspect Supabase tables');
assert.ok(!/env\\.DB/.test(diagnostics), 'Diagnostics must not query legacy D1');
assert.ok(worker.includes("const releaseMetadataMatch = path.match"), 'Release metadata route must be present');
assert.ok(worker.includes("if (releaseMetadataMatch && request.method === 'GET')"), 'Release metadata read handler must be present');
assert.ok(worker.includes("if (releaseMetadataMatch && request.method === 'PUT')"), 'Release metadata save handler must be present');
assert.ok(diagnostics.includes("'youtube_oauth_states'"), 'Diagnostics must check YouTube OAuth state storage');
assert.ok(adminJs.includes("/api/admin/releases/"), 'Admin must call release metadata endpoints');
assert.ok(adminJs.includes('[data-item-card="') && !adminJs.includes('[data-item-id="'), 'Release Studio must target the actual Discography card attribute');
assert.ok(!adminJs.includes('D1 responding') && !adminJs.includes('D1 write / read / delete'), 'Admin diagnostics must describe Supabase, not D1');

const routeContracts = [
  ['/api/login', "path === '/api/login'"],
  ['/api/session', "path === '/api/session'"],
  ['/api/logout', "path === '/api/logout'"],
  ['/api/media/preview', "path === '/api/media/preview'"],
  ['/api/youtube', "path === '/api/youtube'"],
  ['/api/admin/content', "path === '/api/admin/content'"],
  ['/api/admin/settings', "path === '/api/admin/settings'"],
  ['/api/admin/studio-library', "path === '/api/admin/studio-library'"],
  ['/api/admin/analytics', "path === '/api/admin/analytics'"],
  ['/api/admin/media', "path === '/api/admin/media'"],
  ['/api/admin/activity', "path === '/api/admin/activity'"],
  ['/api/admin/tickets', "path === '/api/admin/tickets'"],
  ['/api/admin/diagnostics', "path === '/api/admin/diagnostics'"],
  ['/api/admin/releases/:id/metadata', 'const releaseMetadataMatch = path.match'],
  ['/api/admin/content/:id', 'const itemMatch = path.match'],
  ['/api/admin/studio-library/:id', 'const studioItemMatch=path.match'],
  ['/api/admin/media/:key', 'const mediaMatch = path.match'],
  ['/api/admin/tickets/:id', 'const ticketMatch = path.match']
];
for (const [route, handler] of routeContracts) {
  assert.ok(adminJs.includes(route.split('/:')[0]) || publicJs.includes(route), 'Frontend route reference missing: ' + route);
  assert.ok(worker.includes(handler), 'Worker handler missing: ' + route);
}
assert.ok(publicJs.includes('/api/public/tickets'), 'Public ticket form must have its API client');
assert.ok(worker.includes("path === '/api/public/tickets'"), 'Public ticket creation route must exist');


const buttonIds = [...adminHtml.matchAll(/<button\b[^>]*\bid=["']([^"']+)["']/g)].map((match) => match[1]);
assert.ok(buttonIds.length > 0, 'Button binding check must inspect actual admin buttons');
for (const id of buttonIds) {
  assert.ok(adminJs.includes('#' + id), 'Admin button has no JS binding reference: ' + id);
}
const formIds = [...adminHtml.matchAll(/<form\b[^>]*\bid=["']([^"']+)["']/g)].map((match) => match[1]);
assert.ok(formIds.length > 0, 'Form binding check must inspect actual admin forms');
for (const id of formIds) {
  assert.ok(adminJs.includes('#' + id), 'Admin form has no JS binding reference: ' + id);
}

assert.ok(wrangler.includes('main = "worker.js"'), 'Wrangler must keep the stable root entrypoint');
assert.ok(wrangler.includes('directory = "./public"'), 'Wrangler must serve static assets from public/');
assert.ok(wrangler.includes('keep_vars = true'), 'Deployments must preserve dashboard variables');

for (const route of [
  '/api/health',
  '/api/session',
  '/api/admin/content',
  '/api/admin/settings',
  '/api/admin/studio-library',
  '/api/admin/analytics',
  '/api/admin/media',
  '/api/admin/tickets',
  '/api/admin/diagnostics'
]) {
  assert.ok(worker.includes(route), 'Missing Worker route contract: ' + route);
}

assert.ok(!/SUPABASE_SERVICE_ROLE_KEY\s*=/.test(adminJs), 'Supabase secret must never appear in browser code');
assert.ok(!/DROP\s+TABLE/i.test(worker), 'Routine Worker code must not drop production tables');

console.log('LuKa repository structure checks passed.');
