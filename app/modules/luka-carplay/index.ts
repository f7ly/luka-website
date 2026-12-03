// CarPlay bridge: the app sends the car what to show and plays what is picked there.
// Only builds made after CarPlay was added have it; older builds and the web skip it.
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

type Native = {
  setData(json: string): void;
  isConnected(): boolean;
  addListener?(event: 'onPlay', listener: (e: { id: number; queue: number[] }) => void): { remove(): void };
};
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<Native>('LukaCarPlay') : null;

export const carPlayAvailable = Boolean(native);
export const setCarPlayData = (data: unknown) => { try { native?.setData(JSON.stringify(data)); } catch { /* not in this build */ } };
export function onCarPlayPlay(listener: (e: { id: number; queue: number[] }) => void) {
  try { const sub = native?.addListener?.('onPlay', listener); return () => sub?.remove(); } catch { return () => {}; }
}
