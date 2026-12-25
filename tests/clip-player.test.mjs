// The real player of a video cut into clips (app/src/components/ClipPlayer.tsx), over a video that behaves like the phone's:
// it goes round by itself at the end of its file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const APP = new URL('../app/src/', import.meta.url); const url = (code) => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
const plain = (path, to, change = (s) => s) => { let code = stripTypeScriptTypes(change(readFileSync(new URL(path, APP), 'utf8'))); for (const [from, at] of Object.entries(to)) code = code.replaceAll("'" + from + "'", JSON.stringify(at)); return url(code); };
const FAKE = {
  react: url('export const useRef = (v) => ({ current: v }); export const useState = (v) => [v, () => {}]; export const useMemo = (f) => f(); export const useEffect = (f) => { globalThis.__effects.push(f); };'),
  'react-native': url('export const View = null;'),
  'react-native-reanimated': url('export const useSharedValue = (v) => ({ value: v }); export const withTiming = (v) => v; export const cancelAnimation = () => {}; export const useAnimatedStyle = () => ({}); export const Easing = { linear: 0 }; export default { View: null };'),
};
globalThis.__effects = [];
const clipsUrl = plain('lib/waveClips.ts', { './waveEdit': plain('lib/waveEdit.ts', {}) });
// (Up to where it draws: only the playing is looked at here.)
const { useCuts } = await import(plain('components/ClipPlayer.tsx', { ...FAKE, '../lib/waveClips': clipsUrl }, (s) => { const end = s.indexOf('const FULL ='); assert.ok(end > 0); return s.slice(0, end); }));

/** Plays these clips of a file `long` seconds for `seconds`; the clock starts `off` ms into a look, as it falls on a phone. */
function play(clips, long, seconds, off, then) {
  let clock = 1e6 + off; const real = { now: Date.now, set: globalThis.setInterval }; let step = null;
  const player = { at: clips[0].a, playing: false, playbackRate: 1, volume: 1, muted: false, play() { this.playing = true; }, pause() { this.playing = false; }, get currentTime() { return this.at; }, set currentTime(v) { this.at = v; } };
  const pass = (ms) => { clock += ms; if (player.playing) { player.at += (ms / 1000) * player.playbackRate; if (player.at >= long) player.at -= long; } };
  Date.now = () => clock; globalThis.setInterval = (f) => { step = f; return 0; }; globalThis.__effects = [];
  try {
    let rounds = 0; const seen = []; const cuts = useCuts(player, clips, { on: true, onRound: () => { rounds++; }, onTime: (t) => seen.push(t) }); globalThis.__effects.splice(0).forEach((f) => f());
    pass(off); for (let n = 0; n < (seconds * 1000) / 50; n++) { if (then && n === then.after) { cuts.seek(then.to); rounds = 0; } step(); pass(50); }
    return { rounds, seen };
  } finally { Date.now = real.now; globalThis.setInterval = real.set; }
}
const offs = Array.from({ length: 50 }, (_, i) => i);

test('a clip that ends with its file goes on to the next one, whenever it is looked at', () => {
  for (const off of offs) { const { seen } = play([{ a: 0, b: 4 }, { a: 0, b: 4 }], 4, 6, off); assert.ok(Math.max(...seen) > 5.5, off + ': got to ' + Math.max(...seen)); }
  for (const off of offs) { const { seen } = play([{ a: 0, b: 4 }, { a: 4, b: 4, hold: 3 }], 4, 6, off); assert.ok(Math.max(...seen) > 5.5, off + ': the still never came, ' + Math.max(...seen)); }
});
test('the last one ending with its file is told as a round, every time', () => {
  for (const off of offs) for (const speed of [1, 3, 10]) { const { rounds } = play([{ a: 0, b: 4, speed, turn: 90 }], 4, (4 / speed) * 3 + 0.8, off); assert.ok(rounds >= 3 && rounds <= 5, off + ' at ' + speed + 'x: ' + rounds); }
});
test('going back by hand near the end is not taken for a round', () => {
  for (const off of offs) for (const to of [0, 0.3, 1.5, 3.2]) { const { rounds, seen } = play([{ a: 0, b: 4 }], 4, 4.2, off, { after: 76, to }); assert.equal(rounds, 0, off + ' to ' + to); assert.ok(seen.at(-1) < to + 0.6); }
});
