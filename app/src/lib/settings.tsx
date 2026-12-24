// Language and light/dark, saved on the phone. Arabic lays the screens out right to left.
import AsyncStorage, { readNow } from './storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Appearance as PhoneLook, AppState } from 'react-native';
import { setShownLang, deviceLang, translate, type Lang, type WordKey } from './i18n';
import { followPhone, type Look } from './phoneLook';
import { dark, fonts, light, type Palette } from './theme';

type Appearance = 'system' | 'dark' | 'light';
type Settings = {
  lang: Lang;
  rtl: boolean;
  appearance: Appearance; /** The phone's own light or dark, whatever was picked here. */ phone: Look;
  /** Text a step larger, for the whole app: 1 is as designed. */
  bigger: number; setBigger: (n: number) => void;
  colors: Palette;
  font: typeof fonts.latin;
  t: (key: WordKey, vars?: Record<string, string | number>) => string;
  setLang: (lang: Lang) => void;
  setAppearance: (value: Appearance) => void;
  ready: boolean;
  flags: Flags;
  setFlag: (key: FlagKey, on: boolean) => void;
  /** Private session: nothing you play is saved to your history; ends by itself after 6 hours. */
  privateSession: boolean;
  setPrivateSession: (on: boolean) => void;
};

export const DEFAULT_FLAGS = {
  movingCover: true,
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
};
export type Flags = typeof DEFAULT_FLAGS;
export type FlagKey = keyof Flags;
const PRIVATE_HOURS = 6;

// Read at once, so the first thing on screen is already in the look that was picked.
const savedLook = (): Appearance => { const v = readNow('luka.lookReset') ? readNow('luka.appearance') : null; return v === 'dark' || v === 'light' ? v : 'system'; };

/** Before anything is up: is the first thing on screen dark? */
export const startsDark = () => { const v = savedLook(); return v === 'system' ? PhoneLook.getColorScheme() !== 'light' : v === 'dark'; };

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
  const [appearance, setAppearanceState] = useState<Appearance>(savedLook);
  useEffect(() => { follow.current?.pick(appearance); }, [appearance]);
  const [ready, setReady] = useState(false);
  const [flags, setFlags] = useState<Flags>(DEFAULT_FLAGS);
  const [bigger, setBiggerNow] = useState(1);
  useEffect(() => { AsyncStorage.getItem('luka.textSize').then((v) => { const n = Number(v); if (n >= 1 && n <= 1.3) setBiggerNow(n); }).catch(() => {}); }, []);
  const setBigger = useCallback((n: number) => { setBiggerNow(n); AsyncStorage.setItem('luka.textSize', String(n)); }, []);
  const [privateUntil, setPrivateUntil] = useState(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    AsyncStorage.multiGet(['luka.lang', 'luka.appearance', 'luka.flags', 'luka.langDevice', 'luka.lookReset', 'luka.privateUntil']).then((pairs) => {
      const saved = Object.fromEntries(pairs);
      setPrivateUntil(Number(saved['luka.privateUntil']) || 0);
      try { if (saved['luka.flags']) setFlags((f) => ({ ...f, ...JSON.parse(saved['luka.flags'] as string) })); } catch { /* ignore */ }
      // The language picked for the app in the iPhone's Settings wins when it changed since last time.
      const device = deviceLang();
      if (saved['luka.langDevice'] && saved['luka.langDevice'] !== device) { setLangState(device); AsyncStorage.setItem('luka.lang', device); }
      else if (saved['luka.lang'] === 'ar' || saved['luka.lang'] === 'en') setLangState(saved['luka.lang']);
      AsyncStorage.setItem('luka.langDevice', device);
      // Once: go back to following the phone (older versions saved a fixed look).
      if (!saved['luka.lookReset']) { AsyncStorage.multiSet([['luka.lookReset', '1'], ['luka.appearance', 'system']]); }
      else if (['system', 'dark', 'light'].includes(saved['luka.appearance'] ?? '')) setAppearanceState(saved['luka.appearance'] as Appearance);
    }).finally(() => setReady(true));
  }, []);

  setShownLang(lang);
  const setLang = useCallback((value: Lang) => { setLangState(value); AsyncStorage.setItem('luka.lang', value); }, []);
  const setAppearance = useCallback((value: Appearance) => { setAppearanceState(value); AsyncStorage.setItem('luka.appearance', value); }, []);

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

  const value = useMemo<Settings>(() => {
    const isDark = appearance === 'system' ? phone !== 'light' : appearance === 'dark';
    return {
      lang,
      rtl: lang === 'ar',
      appearance, phone,
      colors: isDark ? dark : light,
      font: lang === 'ar' ? fonts.arabic : fonts.latin,
      t: (key, vars) => translate(lang, key, vars),
      setLang,
      setAppearance,
      ready,
      flags,
      bigger, setBigger,
      setFlag,
      privateSession: privateUntil > now,
      setPrivateSession,
    };
  }, [lang, appearance, phone, setLang, setAppearance, ready, flags, bigger, setBigger, setFlag, privateUntil, now, setPrivateSession]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('useSettings outside SettingsProvider');
  return value;
}
