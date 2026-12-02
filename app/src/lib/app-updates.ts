// Over-the-air updates: new app code downloads quietly and shows the next time the app starts.
// expo-updates already checks on launch; this also checks when the listener comes back to the app.
import * as Updates from 'expo-updates';
import { AppState, Platform } from 'react-native';

let checking = false;

async function fetchIfNew() {
  if (checking || Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
  checking = true;
  try {
    const found = await Updates.checkForUpdateAsync();
    if (found.isAvailable) await Updates.fetchUpdateAsync();
  } catch {
    // Offline or the server is busy: try again next time.
  } finally {
    checking = false;
  }
}

export function watchForUpdates() {
  const sub = AppState.addEventListener('change', (state) => { if (state === 'active') fetchIfNew(); });
  return () => sub.remove();
}
