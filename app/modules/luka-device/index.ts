// Native helpers that only exist in builds made after they were added; older builds and the web skip them.
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

type LukaDevice = {
  askBluetooth(): void;
  askLocalNetwork(): void;
  shareToInstagramStories?(path: string, top: string, bottom: string, appId: string): Promise<boolean>;
  canOpen?(scheme: string): boolean;
  canLock?(): boolean;
  unlock?(reason: string): Promise<boolean>;
  donate?(title: string, subtitle: string, link: string): void;
  showPlaying?(trackId: number, title: string, artist: string, playing: boolean): void;
  hidePlaying?(): void;
  setEqualizer?(player: unknown, gains: number[]): void;
};
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<LukaDevice>('LukaDevice') : null;

export const askBluetooth = () => { try { native?.askBluetooth(); } catch { /* not in this build */ } };
export const askLocalNetwork = () => { try { native?.askLocalNetwork(); } catch { /* not in this build */ } };

/** Opens Instagram's story editor with the picture as a sticker. False when Instagram isn't there or this build can't. */
export async function shareToInstagramStories(path: string, top: string, bottom: string, appId: string) {
  try { return Boolean(await native?.shareToInstagramStories?.(path, top, bottom, appId)); } catch { return false; }
}
/** Whether an app (by its link scheme) is installed. Unknown in older builds: treated as installed. */
export const canOpen = (scheme: string) => { try { return native?.canOpen ? native.canOpen(scheme) : true; } catch { return true; } };

/** Face ID / Touch ID / passcode is set up on this phone and this build can ask for it. */
export const canLock = () => { try { return Boolean(native?.canLock?.()); } catch { return false; } };
/** Asks for Face ID (or the passcode). True when unlocked; true too in builds that can't ask. */
export async function unlock(reason: string) { try { return native?.unlock ? Boolean(await native.unlock(reason)) : true; } catch { return false; } }
/** Offers what was just played to Siri Suggestions, Shortcuts and Spotlight. */
export const donate = (title: string, subtitle: string, link: string) => { try { native?.donate?.(title, subtitle, link); } catch { /* not in this build */ } };

/** The system's AirPlay picker (speakers, TV); nothing in builds without it. */
let RoutePicker: any = null;
// Only builds that have Face ID support also have the picker (both came in 1.4.0).
try { if (Platform.OS === 'ios' && native?.canLock) RoutePicker = require('expo-modules-core').requireNativeViewManager('LukaDevice'); } catch { RoutePicker = null; }
export const AirPlayButton = RoutePicker as null | ((props: { tint?: string; style?: any }) => any);

/** The Live Activity (lock screen and Dynamic Island) for what's playing; nothing in builds without it. */
export const showPlaying = (trackId: number, title: string, artist: string, playing: boolean) => { try { native?.showPlaying?.(trackId, title, artist, playing); } catch { /* not in this build */ } };
export const hidePlaying = () => { try { native?.hidePlaying?.(); } catch { /* not in this build */ } };

/** The equalizer exists in this build (1.6.0 and later). */
export const hasEqualizer = () => Boolean(native?.setEqualizer);
/** Sets the equalizer's seven bands (dB, -12…12) on the app's player; all zero turns it off. */
export const setEqualizer = (player: unknown, gains: number[]) => { try { if (player) native?.setEqualizer?.(player, gains); } catch { /* not in this build */ } };
