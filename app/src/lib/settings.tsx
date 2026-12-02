// Language and light/dark, saved on the phone. Arabic lays the screens out right to left.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance as PhoneLook, AppState } from 'react-native';
import { deviceLang, translate, type Lang, type WordKey } from './i18n';
import { dark, fonts, light, type Palette } from './theme';

type Appearance = 'system' | 'dark' | 'light';
type Settings = {
  lang: Lang;
  rtl: boolean;
  appearance: Appearance;
  colors: Palette;
  font: typeof fonts.latin;
  t: (key: WordKey, vars?: Record<string, string | number>) => string;
  setLang: (lang: Lang) => void;
  setAppearance: (value: Appearance) => void;
  ready: boolean;
  flags: { movingCover: boolean; homeExclusives: boolean };
  setFlag: (key: 'movingCover' | 'homeExclusives', on: boolean) => void;
};

const SettingsContext = createContext<Settings | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  // The phone's own light/dark. Read again when the app comes back, since iOS can change it while we are away.
  const [scheme, setScheme] = useState(PhoneLook.getColorScheme());
  useEffect(() => {
    const look = PhoneLook.addChangeListener(({ colorScheme }) => setScheme(colorScheme));
    const back = AppState.addEventListener('change', (state) => { if (state === 'active') setScheme(PhoneLook.getColorScheme()); });
    return () => { look.remove(); back.remove(); };
  }, []);
  const [lang, setLangState] = useState<Lang>(deviceLang());
  const [appearance, setAppearanceState] = useState<Appearance>('system');
  const [ready, setReady] = useState(false);
  const [flags, setFlags] = useState({ movingCover: true, homeExclusives: true });

  useEffect(() => {
    AsyncStorage.multiGet(['luka.lang', 'luka.appearance', 'luka.flags', 'luka.langDevice', 'luka.lookReset']).then((pairs) => {
      const saved = Object.fromEntries(pairs);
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

  const setLang = useCallback((value: Lang) => { setLangState(value); AsyncStorage.setItem('luka.lang', value); }, []);
  const setAppearance = useCallback((value: Appearance) => { setAppearanceState(value); AsyncStorage.setItem('luka.appearance', value); }, []);

  const setFlag = useCallback((key: 'movingCover' | 'homeExclusives', on: boolean) => {
    setFlags((f) => { const next = { ...f, [key]: on }; AsyncStorage.setItem('luka.flags', JSON.stringify(next)); return next; });
  }, []);

  const value = useMemo<Settings>(() => {
    const isDark = appearance === 'system' ? scheme !== 'light' : appearance === 'dark';
    return {
      lang,
      rtl: lang === 'ar',
      appearance,
      colors: isDark ? dark : light,
      font: lang === 'ar' ? fonts.arabic : fonts.latin,
      t: (key, vars) => translate(lang, key, vars),
      setLang,
      setAppearance,
      ready,
      flags,
      setFlag,
    };
  }, [lang, appearance, scheme, setLang, setAppearance, ready, flags, setFlag]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('useSettings outside SettingsProvider');
  return value;
}
