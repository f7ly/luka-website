// Where the app opens: Waves, For You. Only a link, an alert, or new code coming in (back to the page you were on) opens elsewhere.
export const HOME = '/waves';
export type Before = { path: string; params: Record<string, string>; /** The tab under that page. */ base?: string; waves?: { place: import('./wavesNav').WavesPlace; tab: import('./waves').FeedTab; wave: number } };
/** The pages at the very bottom: the tabs. */
export const TABS = ['/', '/search', '/library', HOME];
/** An address that says nothing but the app itself. */
export const isBare = (url: string) => /^(?:[a-z][a-z0-9+.-]*:)?\/*(?:app\.lukahere\.com)?\/*(?:[?#].*)?$/i.test(url);
/** The tab the app starts on. */
export const baseOf = (back: Pick<Before, 'path' | 'base'> | null) => (!back ? HOME : back.base && TABS.includes(back.base) ? back.base : TABS.includes(back.path) ? back.path : '/');
const MUSIC = /^\/(a|all|artist|blends?|collection|edit-track|equalizer|exclusives|f|find|following|gifts?|insights|jam|join|library|list|listening|new-playlist|person|player|playlists?|profile|profile-playlists|radio|search|shelf|studio|studio-track|top|track|u|uploads|wrapped)(\/|$)/;
/** Where a page's back button goes when nothing is behind it: the music's pages to the music, all others to Waves. */
export const behind = (path: string) => (MUSIC.test(path) ? '/' : HOME);
