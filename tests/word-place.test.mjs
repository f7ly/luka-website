import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newPhone, openApp } from './app-lib.mjs';

const { drawnAt, roomAt, withBase, toWrite, written } = await (await openApp(newPhone())).lib('wordPlace');
const words = { text: 'LuKaWaves', x: 0.5, y: 0.5, color: '#ffffff', style: 'plain', size: 26, base: 26 };

test('words pinched larger are drawn at the same size, so nothing is drawn again when they are let go', () => {
  for (const size of [13, 26, 40, 91.5, 180]) assert.equal(drawnAt({ ...words, size }), drawnAt(words));
});
test('lines break in the same places at every size: the room grows with the letters', () => {
  const room = 305; const ratio = (size) => roomAt(room, words, size) / size;
  for (const size of [12, 26, 52, 104, 200]) assert.ok(Math.abs(ratio(size) - room / 26) < 1e-9);
});
test('writing them again shows the size they were written at and gives back what the fingers made', () => {
  const big = { ...words, size: 78 };
  assert.equal(toWrite(big).size, 26);
  assert.equal(written(toWrite(big), big).size, 78);
  const larger = written({ ...toWrite(big), size: 40 }, big); assert.equal(larger.base, 40); assert.equal(larger.size, 120);
  assert.equal(written({ ...words, size: 30 }, null).size, 30);
});
test('words from before are given a size for their lines; stickers have none', () => {
  assert.equal(withBase({ size: 34, style: 'box' }).base, 34);
  assert.equal(withBase({ size: 64, style: 'emoji' }).base, undefined);
});
