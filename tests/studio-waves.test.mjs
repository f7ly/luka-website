// LuKa Studio › the app's waves: one that waits for a person says so, and stands first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import { handleAppAdmin } from '../src/worker/app-api.js';

test('a wave waiting for a person comes first in the Studio, even when it’s older', async () => {
  const s = setup(); await s.person(7, { name: 'Sara' }); const at = (d) => new Date(Date.now() - d * 864e5).toISOString();
  s.wave(1, 7, { status: 'review', created_at: at(9) }); s.wave(2, 7, { created_at: at(1) }); s.wave(3, 7, { status: 'removed', created_at: at(0) });
  const u = new URL('https://lukahere.com/api/admin/app/waves'); const r = await handleAppAdmin(new Request(u), s.env, u, 'owner', { waitUntil() {} });
  const d = await r.json(); assert.deepEqual(d.waves.map((w) => [w.id, w.status]), [[1, 'review'], [3, 'removed'], [2, 'live']]);
});
test('and the page calls it waiting, and counts it', () => {
  const page = readFileSync(new URL('../public/assets/admin/pages/app.js', import.meta.url), 'utf8');
  assert.match(page, /w\.status === 'review' \? t\('Waiting for review'\)/); assert.match(page, /String\(reported\.length \+ held\.length \+/);
});
test('no button in the Studio’s lists is an empty circle', async () => {
  const { rowButton } = await import('../public/assets/admin/pages/shared/row-buttons.js');
  const { readdirSync } = await import('node:fs'); const dir = new URL('../public/assets/admin/pages/', import.meta.url); const used = new Set();
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/rowButton\('([a-z-]+)'/g)) used.add(m[1]);
  assert.ok(used.size > 5);
  for (const a of used) { const b = String(rowButton(a, 1, 'Word')); assert.ok(/<svg/.test(b) || />Word<\/button>/.test(b), a); }
});
