// App themes: the colours, the seasons, then the phone's own looks. Each card is the app in small, in the theme's colours.
import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Backdrop } from '../components/Backdrop';
import { ThemeSheet } from '../components/ThemeSheet';
import { GlassIcon, Press, T } from '../components/ui';
import type { WordKey } from '../lib/i18n';
import { useWear } from '../lib/myTheme';
import { coloursOf, useSettings } from '../lib/settings';
import type { Palette } from '../lib/theme';
import { baseOf, COLOURS, SEASONS, SYSTEM } from '../lib/themes';

const PLAIN: Record<string, WordKey> = { system: 'system', dark: 'darkMode', light: 'lightMode' };

/** The app in small: a few circles, lines, a button and the bar at the bottom. */
function Small({ c, width, rtl }: { c: Palette; width: number; rtl: boolean }) {
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const u = width / 100;
  const row = (w: number, k: number, dot?: boolean) => (
    <View key={k} style={{ flexDirection: dir, alignItems: 'center', gap: 7 * u }}>
      <View style={{ width: 19 * u, height: 19 * u, borderRadius: 10 * u, backgroundColor: k ? c.raised : c.brand }} />
      <View style={{ flex: 1, gap: 5 * u, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: `${w}%`, height: 5 * u, borderRadius: 3 * u, backgroundColor: c.text }} />
        <View style={{ width: `${w * 0.66}%`, height: 4 * u, borderRadius: 2 * u, backgroundColor: c.faint }} />
      </View>
      {dot ? <View style={{ width: 7 * u, height: 7 * u, borderRadius: 4 * u, backgroundColor: c.brand }} /> : null}
    </View>
  );
  return (
    <View style={{ width, height: width * 1.42, backgroundColor: c.bg, padding: 9 * u, gap: 9 * u }}>
      <Backdrop colors={c} small />
      <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ width: 34 * u, height: 7 * u, borderRadius: 4 * u, backgroundColor: c.text }} />
        <View style={{ width: 11 * u, height: 11 * u, borderRadius: 6 * u, backgroundColor: c.raised }} />
      </View>
      {row(82, 0, true)}{row(64, 1)}
      <View style={{ height: 16 * u, marginTop: 2 * u, borderRadius: 8 * u, backgroundColor: c.solid }} />
      <View style={{ position: 'absolute', left: 9 * u, right: 9 * u, bottom: 8 * u, height: 17 * u, borderRadius: 9 * u, backgroundColor: c.raised, flexDirection: dir, alignItems: 'center', justifyContent: 'space-around' }}>
        {[0, 1, 2, 3].map((i) => <View key={i} style={{ width: 6.5 * u, height: 6.5 * u, borderRadius: 4 * u, backgroundColor: i ? c.muted : c.brand }} />)}
      </View>
    </View>
  );
}

export default function AppThemes() {
  const { t, colors, theme, phone, rtl } = useSettings();
  const insets = useSafeAreaInsets(); const wear = useWear();
  const { width: W } = useWindowDimensions();
  const worn = baseOf(theme);
  const [looking, setLooking] = useState<string | null>(null);
  const GAP = 12; const wide = Math.min(W, 560) - 32;
  const card = Math.floor((wide - GAP * 2) / 3); const inner = card - 8;
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const nameOf = (id: string) => t(PLAIN[id] || (`theme_${id}` as WordKey));
  const one = (id: string) => (
    <Press key={id} haptic onPress={() => setLooking(id)} scaleTo={0.95} accessibilityLabel={nameOf(id)} accessibilityState={{ selected: worn === id }} style={{ width: card, alignItems: 'center', gap: 8 }}>
      <View style={{ width: card, padding: 1.5, borderRadius: 21, borderWidth: 2.5, borderColor: worn === id ? (colors.dark ? '#ffffff' : '#111111') : 'transparent' }}>
        <View style={{ borderRadius: 17, overflow: 'hidden', borderWidth: 1, borderColor: colors.line }}>
          {id === 'system' ? (
            <View style={{ flexDirection: 'row', height: (inner - 2) * 1.42 }}>
              <View style={{ width: (inner - 2) / 2, overflow: 'hidden' }}><Small c={coloursOf('light', phone)} width={inner - 2} rtl={rtl} /></View>
              <View style={{ width: (inner - 2) / 2, overflow: 'hidden' }}><View style={{ marginLeft: -(inner - 2) / 2 }}><Small c={coloursOf('dark', phone)} width={inner - 2} rtl={rtl} /></View></View>
            </View>
          ) : <Small c={coloursOf(worn === id ? theme : id, phone)} width={inner - 2} rtl={rtl} />}
        </View>
      </View>
      <T weight="medium" size={13.5} numberOfLines={1} style={{ textAlign: 'center' }}>{nameOf(id)}</T>
    </Press>
  );
  const part = (word: WordKey, ids: readonly string[]) => (
    <View style={{ gap: 14 }}>
      <T weight="bold" size={19}>{t(word)}</T>
      <View style={{ flexDirection: dir, flexWrap: 'wrap', columnGap: GAP, rowGap: 18 }}>{ids.map(one)}</View>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ flexDirection: dir, alignItems: 'center', paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 8 }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={18} style={{ flex: 1, textAlign: 'center' }}>{t('appThemes')}</T>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ alignSelf: 'center', width: wide, paddingTop: 12, paddingBottom: insets.bottom + 40, gap: 34 }}>
        {part('themesOfColour', COLOURS.map((x) => x.id))}
        {part('themesOfSeason', SEASONS.map((x) => x.id))}
        {part('themesOfPhone', SYSTEM)}
      </ScrollView>
      <ThemeSheet id={looking} name={looking ? nameOf(looking) : ''} onClose={() => setLooking(null)} onWear={wear} />
    </View>
  );
}
