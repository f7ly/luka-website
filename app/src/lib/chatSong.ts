// A song heard inside a chat, without opening the player: one at a time, only while that chat is on screen.
// Leaving the chat or the app stops it; it never plays on behind.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { localSong } from './songCache';

let now: { key: string; on: boolean } = { key: '', on: false };
let player: AudioPlayer | null = null; let sub: { remove: () => void } | null = null;
const heard = new Set<() => void>();
const say = (next: typeof now) => { now = next; heard.forEach((f) => f()); };
export const useChatSong = () => useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, () => now, () => now);

export function stopChatSong() {
  if (!player && !now.key) return;
  const old = player; player = null; sub?.remove(); sub = null;
  try { old?.pause(); old?.remove(); } catch { /* gone */ }
  say({ key: '', on: false });
}
/** Plays it here, or stops and carries on where it was. */
export function tapChatSong(key: string, url: string) {
  if (player && now.key === key) {
    try { if (now.on) player.pause(); else player.play(); } catch { stopChatSong(); return; }
    say({ key, on: !now.on }); return;
  }
  stopChatSong();
  setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
  try {
    const p = createAudioPlayer({ uri: localSong(url) || url }, { updateInterval: 500 }); player = p;
    // At its end it goes back to the start, quiet.
    sub = p.addListener('playbackStatusUpdate', (s: any) => { if (player === p && s?.didJustFinish) stopChatSong(); });
    p.play(); say({ key, on: true });
  } catch { stopChatSong(); }
}
AppState.addEventListener('change', (s) => { if (s === 'background') stopChatSong(); });
