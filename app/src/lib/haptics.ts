// The small taps you feel under your finger, all through here: Settings has a switch for them.
import * as H from 'expo-haptics';
import { Platform } from 'react-native';

let on = true;
export const feelTaps = (yes: boolean) => { on = yes; };
const say = (go: () => Promise<void>) => (on && Platform.OS !== 'web' ? go().catch(() => {}) : Promise.resolve());
export const selectionAsync = () => say(() => H.selectionAsync());
export const impactAsync = (style?: H.ImpactFeedbackStyle) => say(() => H.impactAsync(style));
export const notificationAsync = (type?: H.NotificationFeedbackType) => say(() => H.notificationAsync(type));
export { ImpactFeedbackStyle, NotificationFeedbackType } from 'expo-haptics';
