// Native helpers that only exist in builds made after they were added; older builds and the web skip them.
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

type LukaDevice = { askBluetooth(): void; askLocalNetwork(): void };
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<LukaDevice>('LukaDevice') : null;

export const askBluetooth = () => { try { native?.askBluetooth(); } catch { /* not in this build */ } };
export const askLocalNetwork = () => { try { native?.askLocalNetwork(); } catch { /* not in this build */ } };
