// The moving logo: it ends as exactly the still one, and nothing jumps on the way there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const L = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(read('app/src/lib/logoWave.ts'))));
const numbers = (path) => path.match(/-?\d+(\.\d+)?/g).map(Number);

test('the wave it is drawn from is the logo\'s own wave', () => {
  const svg = read('app/assets/logo-wave.svg');
  const [w, h] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number);
  assert.ok(Math.abs(w - L.STRIP.width) < 0.01 && h === L.STRIP.height);
  const d = svg.match(/ d="([^V]+)V/)[1]; const n = numbers(d); const ends = [[n[0], n[1]]];
  for (let i = 2; i < n.length; i += 6) ends.push([n[i + 4], n[i + 5]]);
  assert.ok(ends.length > 60);
  for (const [x, y] of ends) assert.ok(Math.abs(y - (L.STRIP.above + L.SWING * Math.sin(2 * Math.PI * x / L.LENGTH))) < 0.02);
});

test('at the end every cut is where the still logo has it', () => {
  assert.equal(L.moonAt(L.TOTAL), 0); assert.equal(L.heightAt(L.TOTAL), 1);
  for (const i of [0, 1, 2]) assert.equal(L.openAt(L.TOTAL, i), 1);
  // The still logo's own drawing: each cut's top edge, point by point.
  const cuts = read('public/assets/brand/mark.svg').match(/<path d="(M[^"]+)"/)[1].split('Z').filter(Boolean);
  cuts.forEach((path, i) => {
    const top = numbers(path.split('L')[0]); const { y, phase } = L.CUTS[i];
    const slide = L.slideAt(phase, L.travelAt(L.TOTAL, 0));
    for (let k = 0; k < top.length; k += 6) {
      const x = top[k]; if (x < L.BOX.from || x > L.BOX.from + L.BOX.size) continue;
      const shown = y + L.SWING * Math.sin(2 * Math.PI * (x - L.BOX.from - slide) / L.LENGTH);
      assert.ok(Math.abs(shown - top[k + 1]) < 1, `cut ${i} at ${x}`);
    }
  });
});

test('it moves on without a jump, the wave always covers the logo, and two whole turns bring it back', () => {
  const turns = (L.travelAt(L.TOTAL, 0) - L.travelAt(0, 0)) / (2 * Math.PI); assert.ok(Math.abs(turns - 2) < 1e-9);
  assert.ok(L.heightAt(0) < 0.5);
  let was = null;
  for (let t = 0; t <= L.TOTAL + 0.001; t += 1 / 120) {
    const now = [L.moonAt(t), L.heightAt(t) * 100, L.openAt(t, 0) * 100, L.travelAt(t, 0) * 10];
    if (was) now.forEach((v, i) => assert.ok(Math.abs(v - was[i]) < 7, `${i} at ${t}`));
    for (const c of L.CUTS) { const s = L.slideAt(c.phase, L.travelAt(t, 0)); assert.ok(s <= 0 && s + L.STRIP.width >= L.BOX.size); }
    was = now;
  }
});
