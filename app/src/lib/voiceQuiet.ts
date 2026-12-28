// While someone records a voice note, or hears one, everything round it is quiet: the wave under the comments holds where it is and
// goes on from there after, so its sound is never in the recording nor over the voice.
import { useEffect, useSyncExternalStore } from 'react';

const talking = new Set<object>(); const heard = new Set<() => void>();
const say = () => heard.forEach((f) => f());
export const hush = (who: object) => { if (!talking.has(who)) { talking.add(who); say(); } };
export const unhush = (who: object) => { if (talking.delete(who)) say(); };
export const useHushed = () => useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, () => talking.size > 0, () => false);
/** Quiet for as long as this is so. */
export function useHush(on: boolean) { useEffect(() => { if (!on) return; const who = {}; hush(who); return () => unhush(who); }, [on]); }
