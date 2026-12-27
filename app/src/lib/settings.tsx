// Language and light/dark, saved on the phone. Arabic lays the screens out right to left.
import AsyncStorage, { readNow } from './storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Appearance as PhoneLook, AppState } from 'react-native';
import { setShownLang, deviceLang, translate, type Lang, type WordKey } from './i18n';
import { followPhone, type Look } from './phoneLook';
import { dark, fonts, light, type Palette } from './theme';
import { smoothly } from './themeFade';
import { feelTaps } from './haptics';
import { isTheme, ofSheet, paletteOf, still } from './themes';

type Appearance = 'system' | 'dark' | 'light';
const plainLook = (id: string): id is Appearance => id === 'system' || id === 'dark' || id === 'light';
type Settings = {
  lang: Lang;
  rtl: boolean;
  /** The theme worn: the phone's look, dark, light, or one of the app's own. */
  theme: string;
  /** Changes it. `at once`: with nothing to show for it (another account coming in). */
  setTheme: (id: string, atOnce?: boolean) => void;
  /** The phone's own light or dark, whatever was picked here. */ phone: Look;
  /** Text a step larger, for the whole app: 1 is as designed. */
  bigger: number; setBigger: (n: number) => void;
  colors: Palette;
  font: typeof fonts;
  t: (key: WordKey, vars?: Record<string, string | number>) => string;
  setLang: (lang: Lang) => void;
  ready: boolean;
  flags: Flags;
  setFlag: (key: FlagKey, on: boolean) => void;
  /** Several at once (the account's own, from another phone). */ putFlags: (some: Partial<Flags>) => void;
  /** Private session: nothing you play is saved to your history; ends by itself after 6 hours. */
  privateSession: boolean;
  setPrivateSession: (on: boolean) => void;
};

export const DEFAULT_FLAGS = {
  // The song's own video in the player, in place of its cover.
  songVideo: true,
  homeExclusives: true,
  autoplay: true,
  createButton: true,
  newOnProfile: true,
  dataSaver: false,
  // The player on plain black, without the cover's colour or the artist's Canvas.
  blackPlayer: false,
  // Notifications for new frequencies and messages from LuKa Studio.
  releaseAlerts: true,
  // Notifications by kind, like Instagram (shown by this phone; Activity still lists everything).
  alertMessages: true,
  alertLikes: true,
  alertComments: true,
  alertMentions: true,
  alertFollowers: true,
  alertStories: true,
  alertGroups: true,
  // Waves start by themselves, or wait for a tap.
  wavesAutoplay: true,
  // The words of today's song in place of its name while it plays.
  dayWords: true,
  // The small taps felt under the finger.
  haptics: true,
};
/** What was kept, as it is now: groups went with messages before they had a switch of their own. */
export const readFlags = (kept: Partial<Flags>): Partial<Flags> => ({ ...(kept.alertMessages === false ? { alertGroups: false } : {}), ...kept });
export type Flags = typeof DEFAULT_FLAGS;
export type FlagKey = keyof Flags;
const PRIVATE_HOURS = 6;

// Read at once, so the first thing on screen is already in the look that was picked.
export const savedLook = (): Appearance => { const v = readNow('luka.lookReset') ? readNow('luka.appearance') : null; return v === 'dark' || v === 'light' ? v : 'system'; };

/** The theme this phone wore last, or the look picked before there were themes. */
const savedTheme = () => { const v = readNow('luka.theme'); return isTheme(v) ? v : savedLook(); };
/** Before anything is up: is the first thing on screen dark? */
export const startsDark = () => { const v = savedTheme(); const own = paletteOf(v); return own ? own.dark : v === 'system' ? PhoneLook.getColorScheme() !== 'light' : v === 'dark'; };

const SettingsContext = createContext<Settings | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  // The phone's own light/dark, live. (In a browser there's nothing to tell: the page only listens.)
  const [phone, setPhone] = useState<Look>(() => (PhoneLook.getColorScheme() === 'light' ? 'light' : 'dark'));
  const follow = useRef<ReturnType<typeof followPhone> | null>(null);
  useEffect(() => {
    const f = follow.current = followPhone(PhoneLook as any, setPhone); let away = false;
    const back = AppState.addEventListener('change', (state) => { if (state === 'background') away = true; else if (state === 'active' && away) { away = false; f.back(); } });
    return () => { f.stop(); back.remove(); };
  }, []);
  const [lang, setLangState] = useState<Lang>(deviceLang());
  const [theme, setThemeState] = useState(savedTheme);
  useEffect(() => { follow.current?.pick(plainLook(theme) ? theme : paletteOf(theme)?.dark ? 'dark' : 'light'); }, [theme]);
  const [ready, setReady] = useState(false);
  const [flags, setFlags] = useState<Flags>(DEFAULT_FLAGS);
  const [bigger, setBiggerNow] = useState(1);
  useEffect(() => { AsyncStorage.getItem('luka.textSize').then((v) => { const n = Number(v); if (n >= 1 && n <= 1.3) setBiggerNow(n); }).catch(() => {}); }, []);
  const setBigger = useCallback((n: number) => { setBiggerNow(n); AsyncStorage.setItem('luka.textSize', String(n)); }, []);
  const [privateUntil, setPrivateUntil] = useState(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    AsyncStorage.multiGet(['luka.lang', 'luka.appearance', 'luka.flags', 'luka.langDevice', 'luka.lookReset', 'luka.privateUntil', 'luka.theme']).then((pairs) => {
      const saved = Object.fromEntries(pairs);
      setPrivateUntil(Number(saved['luka.privateUntil']) || 0);
      try { if (saved['luka.flags']) setFlags((f) => ({ ...f, ...readFlags(JSON.parse(saved['luka.flags'] as string)) })); } catch { /* ignore */ }
      // The language picked for the app in the iPhone's Settings wins when it changed since last time.
      const device = deviceLang();
      if (saved['luka.langDevice'] && saved['luka.langDevice'] !== device) { setLangState(device); AsyncStorage.setItem('luka.lang', device); }
      else if (saved['luka.lang'] === 'ar' || saved['luka.lang'] === 'en') setLangState(saved['luka.lang']);
      AsyncStorage.setItem('luka.langDevice', device);
      // Once: go back to following the phone (older versions saved a fixed look).
      if (isTheme(saved['luka.theme'])) setThemeState(saved['luka.theme']);
      else if (!saved['luka.lookReset']) { AsyncStorage.multiSet([['luka.lookReset', '1'], ['luka.appearance', 'system']]); }
      else if (['system', 'dark', 'light'].includes(saved['luka.appearance'] ?? '')) setThemeState(saved['luka.appearance'] as Appearance);
    }).finally(() => setReady(true));
  }, []);

  setShownLang(lang);
  const setLang = useCallback((value: Lang) => { setLangState(value); AsyncStorage.setItem('luka.lang', value); }, []);
  const worn = useRef(theme); worn.current = theme;
  const setTheme = useCallback((id: string, atOnce?: boolean) => {
    if (!isTheme(id) || id === worn.current) return;
    worn.current = id; AsyncStorage.setItem('luka.theme', id);
    if (atOnce) setThemeState(id); else smoothly(() => setThemeState(id));
  }, []);

  // Re-check the private session now and then so it ends on time.
  useEffect(() => {
    if (privateUntil <= Date.now()) return;
    const id = setInterval(() => setNow(Date.now()), 60000);
    const back = AppState.addEventListener('change', (state) => { if (state === 'active') setNow(Date.now()); });
    return () => { clearInterval(id); back.remove(); };
  }, [privateUntil]);
  const setPrivateSession = useCallback((on: boolean) => {
    const until = on ? Date.now() + PRIVATE_HOURS * 3600000 : 0;
    setPrivateUntil(until); setNow(Date.now());
    AsyncStorage.setItem('luka.privateUntil', String(until));
  }, []);

  const setFlag = useCallback((key: FlagKey, on: boolean) => {
    setFlags((f) => { const next = { ...f, [key]: on }; AsyncStorage.setItem('luka.flags', JSON.stringify(next)); return next; });
  }, []);

  const putFlags = useCallback((some: Partial<Flags>) => {
    const known = Object.fromEntries(Object.entries(readFlags(some)).filter(([k, v]) => k in DEFAULT_FLAGS && typeof v === 'boolean'));
    setFlags((f) => { const next = { ...f, ...known }; AsyncStorage.setItem('luka.flags', JSON.stringify(next)); return next; });
  }, []);
  useEffect(() => { feelTaps(flags.haptics); }, [flags.haptics]);

  const value = useMemo<Settings>(() => {
    const isDark = theme === 'system' ? phone !== 'light' : theme === 'dark';
    return {
      lang,
      rtl: lang === 'ar',
      theme, phone,
      colors: paletteOf(theme) || (isDark ? dark : light),
      font: fonts,
      t: (key, vars) => translate(lang, key, vars),
      setLang,
      setTheme,
      ready,
      flags,
      bigger, setBigger,
      setFlag, putFlags,
      privateSession: privateUntil > now,
      setPrivateSession,
    };
  }, [lang, theme, phone, setLang, setTheme, ready, flags, bigger, setBigger, setFlag, putFlags, privateUntil, now, setPrivateSession]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

/** What's inside wears these colours, whatever the app is wearing. */
export function Wearing({ colors, children }: { colors: Palette; children: ReactNode }) {
  const settings = useSettings();
  const value = useMemo(() => ({ ...settings, colors }), [settings, colors]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
/** The app's own black or white with only the theme's buttons (the player). */
export function Still({ children }: { children: ReactNode }) { return <Wearing colors={still(useSettings().colors)}>{children}</Wearing>; }
/** Over a video everything is dark, whatever the app is wearing; what's picked and the main buttons keep the theme's colour. */
export function Night({ children }: { children: ReactNode }) {
  const c = useSettings().colors;
  const night = useMemo(() => ({ ...dark, solid: c.over, solidText: c.overText, solidInk: c.brandOver, brand: c.over, brandText: c.overText, brandInk: c.brandOver, brandOver: c.brandOver, over: c.over, overText: c.overText }), [c]);
  return <Wearing colors={night}>{children}</Wearing>;
}
/** The colours of a theme on this phone right now. */
export const coloursOf = (id: string, phone: Look) => paletteOf(id) || ((id === 'system' ? phone !== 'light' : id === 'dark') ? dark : light);

export function useSettings() {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('useSettings outside SettingsProvider');
  return value;
}

/** What's inside a sheet from the bottom: the same app, with the sheet as its ground. */
export function InSheet({ children }: { children: ReactNode }) {
  const s = useSettings(); const value = useMemo(() => ({ ...s, colors: ofSheet(s.colors) }), [s]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
