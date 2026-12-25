// Tuning the picture: what's laid over it, and the panel that sets it.
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { layersOf, ONE_WAY, tuned, TUNES, type Tune, type TuneKey } from '../lib/tune';
import type { WordKey } from '../lib/i18n';
import { useSettings } from '../lib/settings';
import { Bar } from './Bar';
import { Icon, Press, T } from './ui';

type Area = { left: number; top: number; width: number; height: number };
/** Laid straight on the picture, one by one (inside a view of their own they'd have nothing to mix with). */
export function TuneLayers({ tune, area }: { tune?: Tune; area: Area }) {
  if (!tune) return null; 
  // (A hair past the edges it stands at: the small picture in the editor would show a thin line of the untouched one.)
  const px = area.left < 1 ? 1 : 0; const py = area.top < 1 ? 1 : 0; const at = { position: 'absolute' as const, left: area.left - px, top: area.top - py, width: area.width + px * 2, height: area.height + py * 2 }; const dark = `rgba(0,0,0,${((tune.edge || 0) / 50) * 0.7})`;
  return (
    <>
      {layersOf(tune).map((l, i) => <View key={i} pointerEvents="none" style={{ ...at, backgroundColor: l.color, ...(l.mode ? { mixBlendMode: l.mode } : {}) } as any} />)}
      {tune.edge ? <>
        <LinearGradient pointerEvents="none" colors={[dark, 'transparent', 'transparent', dark]} locations={[0, 0.32, 0.68, 1]} style={at} />
        <LinearGradient pointerEvents="none" colors={[dark, 'transparent', 'transparent', dark]} locations={[0, 0.3, 0.7, 1]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={at} />
      </> : null}
    </>
  );
}

const LOOK: Record<TuneKey, { icon: any; word: WordKey }> = {
  light: { icon: 'sunny-outline', word: 'tuneLight' }, contrast: { icon: 'contrast-outline', word: 'tuneContrast' }, color: { icon: 'color-palette-outline', word: 'tuneColor' },
  heat: { icon: 'thermometer-outline', word: 'tuneHeat' }, fade: { icon: 'cloud-outline', word: 'tuneFade' }, edge: { icon: 'scan-outline', word: 'tuneEdge' },
};
/** `onBegin`: before each change (for going back a step). */
export function TunePanel({ tune, onBegin, onTune, onDone }: { tune?: Tune; onBegin: () => void; onTune: (t: Tune | undefined) => void; onDone: () => void }) {
  const { t, colors, rtl } = useSettings(); const [on, setOn] = useState<TuneKey>('light'); const now = useRef(tune); now.current = tune;
  const one = ONE_WAY.includes(on); const v = tune?.[on] || 0; const from = (p: number) => (one ? p * 50 : (p - 0.5) * 100);
  return (
    <View>
      <View style={{ height: 62, alignItems: 'center', justifyContent: 'center' }}>
        <Press onPress={() => { onBegin(); onTune(undefined); }} disabled={!tune} hitSlop={12} accessibilityLabel={t('resetWord')} style={{ position: 'absolute', [rtl ? 'right' : 'left']: 18, opacity: tune ? 1 : 0.35 }}><T weight="semi" size={14.5} style={{ color: colors.text }}>{t('resetWord')}</T></Press>
        <T weight="bold" size={17} style={{ color: colors.text }}>{t('tuneWord')}</T>
        <Press onPress={onDone} hitSlop={12} accessibilityLabel={t('done')} style={{ position: 'absolute', [rtl ? 'left' : 'right']: 14, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.over }}><Icon name="w-check-b" size={18} color={colors.overText} /></Press>
      </View>
      <Bar key={on} value={one ? v / 50 : v / 100 + 0.5} middle={!one} say={(p) => String(Math.round(from(p)))} onBegin={onBegin} onMove={(p) => onTune(tuned(now.current, on, from(p)))} onEnd={(p) => onTune(tuned(now.current, on, from(p)))} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 14, paddingBottom: 14 }}>
        {TUNES.map((k) => (
          <Press key={k} onPress={() => setOn(k)} accessibilityLabel={t(LOOK[k].word)} style={{ width: 68, alignItems: 'center', gap: 6 }}>
            <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: colors.card, borderWidth: 2, borderColor: on === k ? colors.brandOver : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={LOOK[k].icon} size={22} color={colors.text} />{tune?.[k] ? <View style={{ position: 'absolute', bottom: 5, width: 4, height: 4, borderRadius: 2, backgroundColor: colors.brandOver }} /> : null}
            </View>
            <T size={11} numberOfLines={1} style={{ color: on === k ? colors.text : colors.muted }}>{t(LOOK[k].word)}</T>
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}
