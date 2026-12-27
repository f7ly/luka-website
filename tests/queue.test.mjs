import test from 'node:test';
import assert from 'node:assert/strict';
import { backInOrder, keptSpot, nextRun, placeAgain, putIn, slipIn } from '../app/src/lib/queue.ts';

test('a long list is kept around the song that is on, so the same song comes back', () => {
  const list = Array.from({ length: 1000 }, (_, i) => i);
  for (const at of [0, 40, 299, 300, 640, 999]) { const k = keptSpot(list, at); assert.equal(k.list[k.index], at); assert.equal(k.list.length, 300); }
  assert.deepEqual(keptSpot([1, 2, 3], 2), { list: [1, 2, 3], index: 2 });
  assert.deepEqual(keptSpot([], 0), { list: [], index: 0 });
});
test('shuffle off with a song that was added: it stays on', () => {
  assert.deepEqual(backInOrder([1, 2], 9), [9, 1, 2]);
  assert.deepEqual(backInOrder([1, 2], 2), [1, 2]);
});
test('what goes into the phone’s player follows the queue as it is now', () => {
  const yes = () => true;
  assert.equal(nextRun([0, 1, 2, 3], 0, 1, yes), 3);
  assert.equal(nextRun([0, 1, 2, 3], 0, 2, yes), 3);
  assert.equal(nextRun([0, 1, 2, 3], 0, 1, (x) => x !== 2), 1);
  assert.equal(nextRun(Array(100).fill(1), 10, 11, yes), 50);
  assert.equal(nextRun([0], 0, 1, yes), 0);
});
test('some of the list was taken down: the song that was on comes back, not the one in its old place', () => {
  assert.equal(placeAgain([1, 2, 3, 4], 2, [1, 3, 4]), 1);
  assert.equal(placeAgain([1, 2, 3, 4], 1, [1, 3, 4]), 1);
  assert.equal(placeAgain([1, 2], 1, [1]), 0);
  assert.equal(placeAgain([], 0, []), -1);
});
test('the same song twice in the list: it comes back in its own place', () => {
  assert.equal(placeAgain([1, 1, 2], 0, [1, 1, 2]), 0);
  assert.equal(placeAgain([1, 1, 2], 1, [1, 1, 2]), 1);
});
test('a song added to the queue is still there when shuffle turns on or off', () => {
  assert.deepEqual(putIn([1, 2, 3], 9, 2), [1, 2, 9, 3]);
  assert.deepEqual(putIn([1, 2, 3], 9), [1, 2, 3, 9]);
  assert.deepEqual(putIn([1, 2, 3], 3, 1), [1, 2, 3]);
});

// The phone's own list, as its code does it: `insert` makes every song anew from the one that's on, which starts over.
const phoneList = (songs, on, second) => ({
  songs: [...songs], on, second,
  add(s) { this.songs.push(s); }, remove(i) { if (i <= this.on) this.second = 0; this.songs.splice(i, 1); },
  insert(s, i) { this.songs.splice(i, 0, s); this.second = 0; },
});
test('play next and add to queue leave the song that is on where it is',  () => {
  const next = phoneList(['a', 'b', 'c', 'd'], 1, 93); slipIn(next, 2, 4, 'new', ['c', 'd']);
  assert.deepEqual([next.songs, next.second], [['a', 'b', 'new', 'c', 'd'], 93]);
  const last = phoneList(['a', 'b'], 0, 40); slipIn(last, 2, 2, 'new', []);
  assert.deepEqual([last.songs, last.second], [['a', 'b', 'new'], 40]);
});
