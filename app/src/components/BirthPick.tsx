// The month and the year of birth, picked with a tap.
import { useMemo } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSettings } from '../lib/settings';
import { Press, T } from './ui';

export function BirthPick({ month, year, onMonth, onYear, style }: { month: number; year: number; onMonth: (m: number) => void; onYear: (y: number) => void; /** The list of years. */ style?: StyleProp<ViewStyle> }) {
  const { colors, lang, rtl } = useSettings();
  const now = new Date().getFullYear();
  const years = useMemo(() => Array.from({ length: 100 }, (_, i) => now - 5 - i), [now]);
  const monthName = (m: number) => {
    try { return new Date(2001, m - 1, 1).toLocaleString(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', { month: 'short' }); } catch { return String(m); }
  };
  return (
    <>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8 }}>
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
          <Press key={m} onPress={() => onMonth(m)} accessibilityState={{ selected: month === m }} scaleTo={0.95}
            style={{ width: '22.5%', height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: month === m ? colors.solid : colors.raised }}>
            <T weight="bold" size={14} numberOfLines={1} style={{ color: month === m ? colors.solidText : colors.text }}>{monthName(m)}</T>
          </Press>
        ))}
      </View>
      <View style={[{ borderRadius: 16, backgroundColor: colors.raised, overflow: 'hidden' }, style]}>
        <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 6 }}>
          {years.map((y) => (
            <Press key={y} onPress={() => onYear(y)} accessibilityState={{ selected: year === y }} scaleTo={0.98}
              style={{ height: 44, marginHorizontal: 6, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: year === y ? colors.solid : 'transparent' }}>
              <T weight={year === y ? 'bold' : 'regular'} size={17} style={{ color: year === y ? colors.solidText : colors.text }}>{String(y)}</T>
            </Press>
          ))}
        </ScrollView>
      </View>
    </>
  );
}
