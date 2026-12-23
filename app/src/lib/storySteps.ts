// What you did on the stories you watched (stepped on, went back, left…): counted on the phone and
// sent in one go when the viewer closes or the app leaves the screen. It becomes the maker's numbers.
import { AppState } from 'react-native';
import { api } from './api';

export type Step = 'forward' | 'back' | 'exits' | 'next' | 'done' | 'replays' | 'profile' | 'link' | 'shares';
type Row = { id: number; seconds: number } & Partial<Record<Step, number>>;
const waiting = new Map<number, Row>();
const row = (id: number) => { let r = waiting.get(id); if (!r) { r = { id, seconds: 0 }; waiting.set(id, r); } return r; };
let token: string | null = null;

export function noteStep(id: number, step: Step) { if (id > 0) { const r = row(id); r[step] = (r[step] || 0) + 1; } }
export function noteSeconds(id: number, seconds: number) { if (id > 0 && seconds > 0.2) row(id).seconds += Math.min(120, seconds); }
export const stepsFor = (next: string | null) => { token = next; };

export function sendSteps() {
  const steps = [...waiting.values()];
  if (!steps.length || !token) { waiting.clear(); return; }
  waiting.clear();
  api('/api/app/w/stories/steps', { method: 'POST', token, body: { steps } }).catch(() => {
    // No connection: kept for the next time (this time the app is open).
    for (const s of steps.slice(0, 40)) if (!waiting.has(s.id)) waiting.set(s.id, s);
  });
}
AppState.addEventListener('change', (state) => { if (state !== 'active') sendSteps(); });
