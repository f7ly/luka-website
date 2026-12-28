// What a browser does on its own that the app must not: Safari on the iPhone opens any film in its own full-screen
// player, with its own buttons, unless each one is told to stay in the page.
import { Platform } from 'react-native';

export const inBrowser = Platform.OS === 'web';
/** Just opened at the app's own address: the page itself has already turned it to Waves (see build-preview.mjs). */
export const cameHome = inBrowser && Boolean((globalThis as any).lukaHome);
if (inBrowser && typeof document !== 'undefined') {
  const make = document.createElement.bind(document);
  document.createElement = ((name: string, how?: ElementCreationOptions) => {
    const el = make(name, how);
    if (el instanceof HTMLVideoElement) for (const a of ['playsinline', 'webkit-playsinline', 'x-webkit-airplay']) el.setAttribute(a, a.startsWith('x-') ? 'deny' : '');
    return el;
  }) as typeof document.createElement;
}
