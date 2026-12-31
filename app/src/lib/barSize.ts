// The bottom bar steps back while a page is scrolled down and comes back whole on the way up. The pages behind it say where they are.
import { createContext, useContext } from 'react';
import { makeMutable, runOnUI, withSpring } from 'react-native-reanimated';
import { sized } from './barMath';

/** 0: whole, 1: small. */
export const barSmall = makeMutable(0);
const is = makeMutable(false); const from = makeMutable(-1);
const go = { damping: 34, stiffness: 300, mass: 1, overshootClamping: true };
/** The page has moved. For scroll handlers on the phone's own thread. */
export function barFollows(y: number, max: number) {
  'worklet';
  const next = sized(is.value, from.value, y, max); from.value = next.from;
  if (next.small !== is.value) { is.value = next.small; barSmall.value = withSpring(next.small ? 1 : 0, go); }
}
/** The same, for a list that tells it here. */
export const barFollowsList = (e: { nativeEvent: { contentOffset: { y: number }; contentSize: { height: number }; layoutMeasurement: { height: number } } }) => { const n = e.nativeEvent; runOnUI(barFollows)(n.contentOffset.y, n.contentSize.height - n.layoutMeasurement.height); };
/** Whole again: another page has come up. */
export const wholeBar = () => runOnUI(() => { 'worklet'; from.value = -1; if (is.value) { is.value = false; barSmall.value = withSpring(0, go); } })();

/** The pages that stand behind the bar (one opened over them moves nothing). */
export const BehindBar = createContext(false);
export const useBehindBar = () => useContext(BehindBar);
