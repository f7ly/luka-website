// Small lists kept on the phone (what you searched for, stickers you used last): each account has its own.
import AsyncStorage from './storage';
import { whoNow } from './who';

const keyOf = (name: string, who: number) => name + (who ? '.' + who : '');
/** This account's. One kept before accounts had their own goes to the account that's in use now. */
export async function readMine<R>(name: string): Promise<R[]> {
  const who = whoNow(); const key = keyOf(name, who);
  try {
    let kept = await AsyncStorage.getItem(key);
    if (kept === null && who) {
      kept = await AsyncStorage.getItem(name);
      if (kept !== null) { await AsyncStorage.setItem(key, kept); await AsyncStorage.removeItem(name); }
    }
    const list = JSON.parse(kept || '[]'); return Array.isArray(list) ? list : [];
  } catch { return []; }
}
export const keepMine = (name: string, list: unknown[]) => AsyncStorage.setItem(keyOf(name, whoNow()), JSON.stringify(list)).catch(() => {});
