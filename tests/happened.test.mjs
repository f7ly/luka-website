// The page behind the bell: likes of one day by the same people are one line, and a comment that names you is said once.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const { grouped, under, latest, byTime } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(readFileSync(new URL('../app/src/lib/happened.ts', import.meta.url), 'utf8'))));
const at = (day, hour) => new Date(2026, 11, day, hour).toISOString();
const x = (kind, person, waveId, when, more = {}) => ({ kind, person: { id: person, name: 'p' + person }, waveId, at: when, ...more });
const seen = (rows) => rows.map((r) => [r.person.id, r.others.map((p) => p.id), r.waves]);

test('the same person on three waves in one day is one line about three waves', () => {
  assert.deepEqual(seen(grouped([x('like', 1, 10, at(20, 15)), x('like', 1, 11, at(20, 14)), x('like', 1, 12, at(20, 9))])), [[1, [], [10, 11, 12]]]);
});
test('people who liked the same waves that day stand together; someone else’s like stays by itself', () => {
  const rows = grouped([x('like', 1, 10, at(20, 15)), x('like', 9, 30, at(20, 14)), x('like', 2, 10, at(20, 13)), x('like', 3, 11, at(20, 12)), x('like', 2, 11, at(20, 11))]);
  assert.deepEqual(seen(rows), [[1, [2, 3], [10, 11]], [9, [], [30]]]);
  assert.equal(rows[0].at, at(20, 15), 'the newest of them says when');
});
test('another day, or another thing done, is another line', () => {
  assert.equal(grouped([x('like', 1, 10, at(20, 1)), x('like', 1, 11, at(19, 23))]).length, 2);
  assert.equal(grouped([x('like', 1, 10, at(20, 3)), x('save', 1, 10, at(20, 2)), x('comment', 1, 10, at(20, 1), { commentId: 5 }), x('comment', 1, 10, at(20, 1), { commentId: 6 })]).length, 4);
});
test('each part has its own kinds, and nothing is lost', () => {
  const all = [x('follow', 1, undefined, at(20, 9)), x('like', 1, 10, at(20, 8)), x('save', 2, 10, at(20, 8)), x('repost', 3, 10, at(20, 8)), x('likeRepost', 3, 40, at(20, 8)), x('commentLike', 4, 10, at(20, 8), { commentId: 1 }), x('comment', 5, 10, at(20, 7), { commentId: 7 }), x('mention', 5, 10, at(20, 7), { commentId: 7 }), x('mention', 6, 50, at(20, 6), { commentId: 8 }), x('reply', 6, 10, at(20, 5), { commentId: 9 }), x('reply', 6, 10, at(20, 5), { commentId: 9, repost: true })];
  assert.deepEqual(under('follow', all).map((r) => r.kind), ['follow']);
  assert.deepEqual(under('like', all).map((r) => r.kind), ['like', 'save', 'repost', 'likeRepost', 'commentLike']);
  assert.deepEqual(under('comment', all).map((r) => r.kind), ['comment', 'mention', 'reply', 'reply'], 'said under a repost it is another one');
});
test('two of a part show, three when the third is new too', () => {
  const rows = under('follow', [20, 19, 18, 17].map((d) => x('follow', d, undefined, at(d, 9))));
  assert.equal(latest(rows, at(19, 1)).length, 2); assert.equal(latest(rows, at(17, 1)).length, 3); assert.equal(latest(rows, null).length, 2); assert.equal(latest(rows.slice(0, 1), null).length, 1);
});

test('all of it by time, and one kind of it', () => {
  const p = (id) => ({ id, name: 'P' + id, avatar: '', verified: false });
  const items = [{ kind: 'mention', commentId: 9, waveId: 1, at: '2026-12-04T10:00:00Z', person: p(4) }, { kind: 'follow', at: '2026-12-03T10:00:00Z', person: p(2) }, { kind: 'like', waveId: 1, at: '2026-12-02T10:00:00Z', person: p(3) }, { kind: 'comment', commentId: 7, waveId: 1, at: '2026-12-01T10:00:00Z', person: p(5) }];
  assert.deepEqual(byTime('all', items).map((x) => x.kind), ['mention', 'follow', 'like', 'comment']);
  assert.deepEqual(byTime('mention', items).map((x) => x.kind), ['mention']);
  assert.deepEqual(byTime('comment', items).map((x) => x.kind), ['mention', 'comment']);
});
