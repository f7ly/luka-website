// Going from one account to another in Waves, like Instagram: the page slides away and the other account's comes in.
import { makeMutable } from 'react-native-reanimated';
import type { Listener } from './account';

export type SlideTo = { token: string; listener: Listener };
/** 0 where it belongs, 1 all the way off to the left. */
export const leaving = makeMutable(0);
/** The page steps back while the accounts are up. */
export const dipped = makeMutable(0);
/** The app's size as the opening's waves uncover it: 1 once it's settled. */
export const settling = makeMutable(1);
let tell: ((to: SlideTo) => void) | null = null;
export const onSlide = (f: (to: SlideTo) => void) => { tell = f; return () => { if (tell === f) tell = null; }; };
export const slideTo = (to: SlideTo) => { tell?.(to); };
