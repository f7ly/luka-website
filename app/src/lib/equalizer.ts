// The equalizer's settings: seven bands in dB, kept on the phone, applied to the app's player.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export const EQ_BANDS = ['60', '150', '400', '1K', '2.4K', '6K', '15K'];
export const EQ_PRESETS: Record<string, number[]> = {
  flat: [0, 0, 0, 0, 0, 0, 0],
  bass: [7, 5, 2, 0, 0, 0, 0],
  vocal: [-2, -1, 1, 4, 4, 2, 0],
  treble: [0, 0, 0, 1, 3, 5, 6],
  tarab: [3, 2, 0, 2, 3, 2, 1],
  night: [-3, -2, 0, 1, 1, -1, -3],
  loud: [5, 3, 0, -1, 1, 3, 4],
};

let gains: number[] = EQ_PRESETS.flat;
const listeners = new Set<() => void>();
AsyncStorage.getItem('luka.eq').then((v) => {
  const saved = v ? JSON.parse(v) : null;
  if (Array.isArray(saved) && saved.length === 7) { gains = saved.map(Number); listeners.forEach((l) => l()); }
}).catch(() => {});

export function setEqGains(next: number[]) {
  gains = next.map((g) => Math.max(-12, Math.min(12, Math.round(g))));
  listeners.forEach((l) => l());
  AsyncStorage.setItem('luka.eq', JSON.stringify(gains)).catch(() => {});
}
export const useEqGains = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => gains, () => gains);
