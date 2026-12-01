// The Create tab opens the new-playlist prompt from the tab bar; this screen is only a fallback.
import { Redirect } from 'expo-router';

export default function Create() {
  return <Redirect href="/library" />;
}
