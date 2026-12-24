// A phone with an older catalog gets only what changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogChanges } from '../src/worker/catalog-delta.js';
test('catalog: new, changed and gone songs only', () => {
  const t = (id, title = 's' + id) => ({ id, title }); const old = { mark: 'a', tracks: [t(1), t(2), t(3), t(4), t(5)], artists: [], app_config: '{}' };
  const now = { mark: 'b', tracks: [t(1), t(2, 'new name'), t(4), t(5), t(6)], artists: [{ id: 1 }], app_config: '{}' };
  assert.deepEqual(catalogChanges(old, now), { delta: true, from: 'a', mark: 'b', artists: [{ id: 1 }], app_config: '{}', set: [t(2, 'new name'), t(6)], gone: [3] });
  assert.equal(catalogChanges({ mark: 'a', tracks: [] }, now), null); assert.equal(catalogChanges(null, now), null);
});
