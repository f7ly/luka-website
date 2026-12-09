// Over-the-air updates: new app code downloads quietly and is used the next time the app opens.
// The app never restarts itself while open (a restart in the middle of using it looks like a crash).
import * as Updates from 'expo-updates';
import { AppState, Platform } from 'react-native';

let checking = false;

async function fetchIfNew() {
  if (checking || Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
  checking = true;
  try {
    const found = await Updates.checkForUpdateAsync();
    if (found.isAvailable) {
      await Updates.fetchUpdateAsync();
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
