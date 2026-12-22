// The app's one way of moving, used everywhere: things come in quickly from close by and settle softly, a row
// follows its neighbour by a beat, and nothing keeps you waiting. With the phone's Reduce Motion on, they fade.
import { Easing, FadeIn, FadeInDown, FadeInUp, FadeOut, LinearTransition, ReduceMotion } from 'react-native-reanimated';

export const settle = { damping: 19, stiffness: 210, mass: 0.8 };
export const pop = { damping: 11, stiffness: 320, mass: 0.6 };
export const ease = Easing.bezier(0.2, 0.8, 0.2, 1);
/** The nth thing in a list or a row (the first screenful only; the rest are simply there). */
export const arrive = (i: number, max = 8) => (i < max ? FadeInDown.delay(i * 38).duration(380).easing(ease).reduceMotion(ReduceMotion.System) : undefined);
/** A whole part of a page. */
export const part = (i = 0) => FadeInDown.delay(Math.min(i, 5) * 55).duration(420).easing(ease).reduceMotion(ReduceMotion.System);
export const drop = FadeInUp.duration(300).easing(ease);
export const appear = FadeIn.duration(220);
export const leave = FadeOut.duration(160);
/** Rows closing up when one goes, or moving when the order changes. */
export const reflow = LinearTransition.springify().damping(20).stiffness(220).reduceMotion(ReduceMotion.System);
