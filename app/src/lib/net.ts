// The network dropping is not a fault: what was on its way waits and carries on when it's back.
import { AppState, Platform } from 'react-native';

/** Nothing answered (or the server was down for a moment), as opposed to being told no. */
export const isDrop = (e: any) => !(Number(e?.status) >= 400 && Number(e?.status) < 500);
const waiting = new Set<() => void>();
let on = false;
const wake = () => { for (const f of [...waiting]) f(); };
/** Runs this when the network may be back: after a while (longer each time), or as soon as you return to the app. */
export function whenBack(go: () => void, tried: number) {
  if (!on) { on = true; AppState.addEventListener('change', (s: string) => { if (s === 'active') wake(); }); if (Platform.OS === 'web') (globalThis as any).addEventListener?.('online', wake); }
  const run = () => { if (!waiting.delete(run)) return; clearTimeout(timer); go(); };
  const timer = setTimeout(run, Math.min(30e3, 5000 * 2 ** tried)); waiting.add(run);
  return () => { waiting.delete(run); clearTimeout(timer); };
}
