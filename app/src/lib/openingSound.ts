// The sound of the first opening. It's heard only when the phone isn't on silent, plays along with whatever another app is
// playing, and what the app itself needs from the phone's sound is put back after it. The picture never waits for it.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { AppState, Platform } from 'react-native';

/** As the player sets it when the app starts (player.tsx). */
const USUAL = { allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' } as const;
const LENGTH = 7.4;
/** Later than this it isn't started at all. */
const TOO_LATE = 1.5;

let player: AudioPlayer | null = null;
let ticking: ReturnType<typeof setInterval> | null = null;
let ending = false;
let off: (() => void) | null = null;

/** Made ready while the opening is drawn. (A browser doesn't let a page speak before it's touched.) */
export function readyOpeningSound() {
  if (Platform.OS === 'web' || player) return;
  try { player = createAudioPlayer(require('../../assets/opening-sound.mp3')); } catch { player = null; }
}

/** Being let go of. */
let letting = false;
const ended: (() => void)[] = [];
/** Once nothing of it is heard any more, and the phone's sound is the app's again: at once when it never played. */
export const whenOpeningSoundEnds = (f: () => void) => { if (player || letting) ended.push(f); else f(); };

function over() {
  if (ticking) clearInterval(ticking);
  ticking = null; off?.(); off = null;
  const p = player; player = null; ending = false;
  if (!p) return;
  letting = true;
  try { p.pause(); } catch { /* gone */ }
  // The phone lets go of the sound first: changed while it's held, another app's music would stop.
  setTimeout(() => { try { p.remove(); } catch { /* gone */ } setAudioModeAsync(USUAL).catch(() => {}).then(() => { letting = false; ended.splice(0).forEach((f) => f()); }); }, 300);
}

export async function playOpeningSound() {
  const p = player; if (!p) return;
  const began = Date.now(); const at = () => (Date.now() - began) / 1000;
  const sub = AppState.addEventListener('change', (s) => { if (s === 'background') over(); });
  off = () => sub.remove();
  if (AppState.currentState === 'background') { over(); return; }
  try { await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: false, shouldPlayInBackground: false, interruptionMode: 'mixWithOthers' }); } catch { over(); return; }
  if (player !== p || ending) return;
  let started = false;
  const go = async () => {
    if (started || player !== p || ending) return;
    if (at() > TOO_LATE) { over(); return; }
    if (!p.isLoaded) return;
    started = true;
    // Come late: from where the picture is.
    try { if (at() > 0.06) await p.seekTo(at()); if (player === p && !ending) p.play(); } catch { over(); }
  };
  ticking = setInterval(() => { if (!started) go(); else if (at() > LENGTH + 0.3) over(); }, 40);
  go();
}

/** Fades out and is gone. */
export function endOpeningSound() {
  const p = player; if (!p || ending) return;
  ending = true;
  if (ticking) clearInterval(ticking);
  if (!p.playing) { over(); return; }
  let v = 1;
  ticking = setInterval(() => { v -= 0.1; try { p.volume = Math.max(0, v); } catch { /* gone */ } if (v <= 0) over(); }, 40);
}
