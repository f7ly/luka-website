// Language and light/dark, saved on the phone. Arabic lays the screens out right to left.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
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
};

const SettingsContext = createContext<Settings | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  const [lang, setLangState] = useState<Lang>(deviceLang());
  const [appearance, setAppearanceState] = useState<Appearance>('system');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.multiGet(['luka.lang', 'luka.appearance']).then((pairs) => {
      const saved = Object.fromEntries(pairs);
      if (saved['luka.lang'] === 'ar' || saved['luka.lang'] === 'en') setLangState(saved['luka.lang']);
      if (['system', 'dark', 'light'].includes(saved['luka.appearance'] ?? '')) setAppearanceState(saved['luka.appearance'] as Appearance);
    }).finally(() => setReady(true));
  }, []);

  const setLang = useCallback((value: Lang) => { setLangState(value); AsyncStorage.setItem('luka.lang', value); }, []);
  const setAppearance = useCallback((value: Appearance) => { setAppearanceState(value); AsyncStorage.setItem('luka.appearance', value); }, []);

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
    };
  }, [lang, appearance, scheme, setLang, setAppearance, ready]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('useSettings outside SettingsProvider');
  return value;
}
