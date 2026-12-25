// Is a file really on the phone, whole? The phone clears its quick storage whenever it needs the room, without a word.
import { Platform } from 'react-native';

const F: any = Platform.OS === 'web' ? null : (() => { try { return require('expo-file-system').File; } catch { return null; } })();
/** `size`: how big it was when it was kept (0 when not known). `least`: smaller than this is no file. */
export function wholeFile(path: string, size = 0, least = 1024): boolean {
  if (!F) return true; // (nothing to ask with: the player says it if it's gone)
  try { const f = new F(path); if (!f.exists) return false; const now = Number(f.size) || 0; return now >= least && (!size || now === size); } catch { return false; }
}
