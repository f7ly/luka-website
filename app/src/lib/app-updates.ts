// Over-the-air updates: new app code downloads quietly while the opening plays. If it's ready by
// the time the opening ends, the app starts on it right there (nothing is on screen yet, so it
// looks like part of opening); otherwise it's used the next time the app opens. The app never
// restarts itself once you're using it (a restart in the middle of using it looks like a crash).
import * as Updates from 'expo-updates';
import { AppState, Platform } from 'react-native';
import Storage, { readNow } from './storage';

let checking = false;
let waiting = false;
let opened = false;
const SKIP_OPENING = 'luka.skipOpeningOnce';

async function fetchIfNew() {
  if (checking || Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
  checking = true;
  try {
    const found = await Updates.checkForUpdateAsync();
    if (found.isAvailable) {
      const got = await Updates.fetchUpdateAsync();
      if (got.isNew) waiting = true;
    }
  } catch {
    // Offline or the server is busy: try again next time.
  } finally {
    checking = false;
  }
}

export function watchForUpdates() {
  fetchIfNew();
  const sub = AppState.addEventListener('change', (state) => { if (state === 'active') fetchIfNew(); });
  return () => sub.remove();
}

/** As the opening ends: start on the new code if it's here (the opening isn't played twice), else carry on. */
export async function openOnNewest(carryOn: () => void) {
  if (!waiting || opened) { opened = true; carryOn(); return; }
  try {
    await Storage.setItem(SKIP_OPENING, '1');
    await Updates.reloadAsync();
  } catch {
    Storage.removeItem(SKIP_OPENING).catch(() => {});
    opened = true;
    carryOn();
  }
}

/** True once, right after starting on new code from the opening: it isn't played again. */
export function openingJustPlayed() {
  const skip = readNow(SKIP_OPENING) === '1';
  if (skip) Storage.removeItem(SKIP_OPENING).catch(() => {});
  return skip;
}
