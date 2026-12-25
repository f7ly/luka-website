// Time spent in Waves, like TikTok's screen time: counted and kept on this phone only. A daily
// limit, a reminder to rest after a while without a stop, and hours of sleep.
import { useSyncExternalStore } from 'react';
import AsyncStorage from './storage';

export type Rules = { /** Minutes a day, 0 for none. */ limit: number; /** Minutes in one go, 0 for none. */ rest: number; /** Hour it starts (0–23), or -1. Ends at 6. */ sleep: number };
export type Pause = 'limit' | 'rest' | 'sleep' | null;
type Kept = { days: Record<string, number>; opens: Record<string, number>; rules: Rules };

const KEY = 'luka.screenTime';
export const dayKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

/** Whether the feed should stop now, and why. `more` is what was allowed on top of the limit today. */
export function pauseFor(rules: Rules, today: number, run: number, hour: number, more: number, sleepOff: boolean): Pause {
  if (rules.limit && today >= (rules.limit + more) * 60) return 'limit';
  if (rules.sleep >= 0 && !sleepOff && (rules.sleep > 6 ? hour >= rules.sleep || hour < 6 : hour >= rules.sleep && hour < 6)) return 'sleep';
  if (rules.rest && run >= rules.rest * 60) return 'rest';
  return null;
}
/** The last seven days, oldest first. */
export function weekOf(days: Record<string, number>, now = new Date()) {
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i); return { day: dayKey(d), seconds: days[dayKey(d)] || 0 }; });
}

let kept: Kept = { days: {}, opens: {}, rules: { limit: 0, rest: 0, sleep: -1 } };
let ready = false;
let run = 0; let last = 0; let more = { day: '', minutes: 0 }; let sleepOff = 0;
let pause: Pause = null;
let look = { ...kept, pause };
const heard = new Set<() => void>();
const tell = () => { look = { ...kept, pause }; heard.forEach((f) => f()); };
let saveAt: ReturnType<typeof setTimeout> | null = null;
const save = (now = false) => {
  const write = () => { saveAt = null; AsyncStorage.setItem(KEY, JSON.stringify(kept)).catch(() => {}); };
  if (now) { if (saveAt) clearTimeout(saveAt); write(); } else if (!saveAt) saveAt = setTimeout(write, 15000);
};
AsyncStorage.getItem(KEY).then((v) => {
  try {
    if (v) {
      const old = JSON.parse(v) as Kept;
      const days: Record<string, number> = { ...old.days }; for (const [k, n] of Object.entries(kept.days)) days[k] = (days[k] || 0) + n;
      // Two months are plenty.
      for (const k of Object.keys(days).sort().slice(0, -60)) delete days[k];
      kept = { days, opens: { ...old.opens, ...kept.opens }, rules: { ...kept.rules, ...old.rules } };
    }
  } catch { /* starts fresh */ }
  ready = true; tell();
}).catch(() => { ready = true; });

const judge = () => {
  const now = new Date(); const d = dayKey(now);
  const next = pauseFor(kept.rules, kept.days[d] || 0, run, now.getHours(), more.day === d ? more.minutes : 0, sleepOff > Date.now());
  if (next !== pause) { pause = next; tell(); }
};
/** Called every few seconds while waves are on screen. */
export function spend(seconds: number) {
  if (!ready) return;
  const at = Date.now();
  // Away for five minutes or more: that was a rest.
  if (last && at - last > 5 * 60e3) run = 0;
  // Stopped: looked at again, so a new day, a finished night or a real rest opens the feed.
  if (pause) { judge(); return; }
  const d = dayKey();
  if (!last || at - last > 10 * 60e3) kept.opens = { [d]: (kept.opens[d] || 0) + 1 };
  last = at; run += seconds;
  kept.days = { ...kept.days, [d]: (kept.days[d] || 0) + seconds };
  save(); judge();
}
/** A second of today watched on its own page: it counts, and says so at once. */
export function tick() { if (!ready) return; const d = dayKey(); kept.days = { ...kept.days, [d]: (kept.days[d] || 0) + 1 }; save(); tell(); }
export function setRules(patch: Partial<Rules>) { kept = { ...kept, rules: { ...kept.rules, ...patch } }; run = 0; save(true); pause = null; judge(); tell(); }
/** Carrying on after a stop: 15 more minutes of the day, a new stretch, or the rest of this night. */
export function carryOn() {
  if (pause === 'limit') { const d = dayKey(); more = { day: d, minutes: (more.day === d ? more.minutes : 0) + 15 + Math.max(0, Math.ceil((kept.days[d] || 0) / 60) - kept.rules.limit - (more.day === d ? more.minutes : 0)) }; }
  if (pause === 'sleep') sleepOff = Date.now() + 60 * 60e3;
  run = 0; pause = null; judge(); tell();
}
export const useScreenTime = () => useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, () => look, () => look);
