// Settings › Equalizer: presets and seven bands (bass on the left, treble on the right).
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hasEqualizer } from '../../modules/luka-device';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { EQ_BANDS, EQ_PRESETS, setEqGains, useEqGains } from '../lib/equalizer';
import { useSettings } from '../lib/settings';

export default function Equalizer() {
  const { t, colors } = useSettings();
  const insets = useSafeAreaInsets();
  const gains = useEqGains();
  const preset = Object.keys(EQ_PRESETS).find((k) => EQ_PRESETS[k].every((g, i) => g === gains[i]));
  const H = 180;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 30, paddingHorizontal: 18, gap: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <GlassIcon icon="chevron-back" flip onPress={() => router.back()} />
          <T weight="bold" size={22}>{t('equalizer')}</T>
        </View>
        {!hasEqualizer() ? <T muted size={14}>{t('eqNeedsUpdate')}</T> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {Object.keys(EQ_PRESETS).map((k) => (
            <Press key={k} onPress={() => setEqGains(EQ_PRESETS[k])} scaleTo={0.95}
              style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: 'center', borderWidth: 1, borderColor: preset === k ? colors.text : colors.line, backgroundColor: preset === k ? colors.solid : 'transparent' }}>
              <T weight="bold" size={13} style={{ color: preset === k ? colors.solidText : colors.text }}>{t(('eq_' + k) as any)}</T>
            </Press>
          ))}
        </View>
        {/* Bass on the left in both languages, like every equalizer. */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', direction: 'ltr' } as any}>
          {EQ_BANDS.map((band, i) => {
            const g = gains[i];
            const set = (d: number) => setEqGains(gains.map((x, j) => (j === i ? x + d : x)));
            return (
              <View key={band} style={{ alignItems: 'center', gap: 8, width: 40 }}>
                <Press onPress={() => set(1)} hitSlop={8}><Icon name="add" size={20} /></Press>
                <View style={{ width: 6, height: H, borderRadius: 3, backgroundColor: colors.line, justifyContent: 'center' }}>
                  <View style={{ position: 'absolute', left: 0, right: 0, height: Math.abs(g) / 12 * (H / 2), top: g >= 0 ? H / 2 - Math.abs(g) / 12 * (H / 2) : H / 2, borderRadius: 3, backgroundColor: colors.solid }} />
                  <View style={{ position: 'absolute', left: -7, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.solid, top: H / 2 - (g / 12) * (H / 2) - 10 }} />
                </View>
                <Press onPress={() => set(-1)} hitSlop={8}><Icon name="remove" size={20} /></Press>
                <T weight="bold" size={12}>{g > 0 ? '+' + g : g}</T>
                <T muted size={11}>{band}</T>
              </View>
            );
          })}
        </View>
        <T muted size={12}>{t('eqHint')}</T>
      </ScrollView>
    </View>
  );
}
