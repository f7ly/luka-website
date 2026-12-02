// Native helpers that only exist in builds made after they were added; older builds and the web skip them.
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

type LukaDevice = {
  askBluetooth(): void;
  askLocalNetwork(): void;
  shareToInstagramStories?(path: string, top: string, bottom: string, appId: string): Promise<boolean>;
  canOpen?(scheme: string): boolean;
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
