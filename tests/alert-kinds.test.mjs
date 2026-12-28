// Which switch each alert answers to: groups and stories have their own, apart from messages and comments.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './app-lib.mjs';
test('groups and stories each have their own kind', async () => {
  const { alertKind } = await (await openApp()).lib('alertKind'); const kind = (link, title, body) => alertKind({ id: 1, link, title, body });
  assert.equal(kind('/group?id=3', 'شلة', 'أهلا'), 'groups'); assert.equal(kind('/chat?id=3', 'سارة', 'أهلا'), 'messages');
  assert.equal(kind('/story?id=3', 'LuKa', 'x'), 'stories'); assert.notEqual(kind('/chat?id=3', 'سارة', 'Sara mentioned you in their story'), 'stories');
});
