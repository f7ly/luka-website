// Snapchat sharing; only in builds made after it was added (older builds and the web skip it).
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

type LukaSnap = { shareToSnapchat(path: string, link: string): Promise<boolean> };
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<LukaSnap>('LukaSnap') : null;

/** Opens Snapchat's camera with the picture as a sticker and the link attached. False if it can't. */
export async function shareToSnapchat(path: string, link: string) {
  try { return Boolean(await native?.shareToSnapchat(path, link)); } catch { return false; }
}
