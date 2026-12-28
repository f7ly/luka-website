// Going back, going to where the app opens, and opening a page from a link with that place behind it.
import { router } from 'expo-router';
import { routeNow } from './app-updates';
import { behind, HOME } from './start';
import { freshWaves, goWaves } from './wavesNav';

/** Back; with nothing behind (a link, the page read again), to the part of the app this page belongs to. */
export const goBack = () => { if (router.canGoBack()) router.back(); else router.replace(behind(routeNow()) as any); };
/** Into the app: Waves, on For You (signed in). */
export function goHome() { freshWaves(); if (router.canDismiss()) router.dismissAll(); router.replace(HOME as any); }
/** Another account picked in Waves: its own profile, where the picking is done. */
export function goMine() { freshWaves(); goWaves('profile'); if (router.canDismiss()) router.dismissAll(); router.replace(HOME as any); }
/** Another account picked in the music: its Home, never Waves. */
export function goMusic() { if (router.canDismiss()) router.dismissAll(); router.replace('/' as any); }
/** From a page that only stands for a link: that place at once, over where you were or, the app just opened, over Waves. */
export function openFromLink(name: string, params?: Record<string, string>) {
  const to = { pathname: '/' + name, params } as any;
  if (router.canGoBack()) { router.replace(to); return; }
  freshWaves(); router.replace(HOME as any); router.push(to);
}
