// Over-the-air updates: new app code downloads quietly. Found while the app is opening (behind the
// intro), it is applied straight away, so one launch is enough; found later, it shows on the next start.
import * as Updates from 'expo-updates';
import { AppState, Platform } from 'react-native';

let checking = false;
const startedAt = Date.now();

async function fetchIfNew() {
  if (checking || Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
  checking = true;
  try {
    const found = await Updates.checkForUpdateAsync();
    if (found.isAvailable) {
      const got = await Updates.fetchUpdateAsync();
      // Still opening (the intro is on screen): switch to the new code now instead of next time.
      if (got.isNew && Date.now() - startedAt < 9000) await Updates.reloadAsync();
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
