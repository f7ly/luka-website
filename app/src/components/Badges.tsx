// Your badges: each with how far you are to its next step; the ones you have light up.
import { useMemo } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { badgesOf, levelOf } from '../lib/badges';
import type { Listen } from '../lib/taste';
import { arrive } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { Icon, T, useRow } from './ui';

export function Badges({ list }: { list: Listen[] }) {
  const { t, colors } = useSettings();
  const row = useRow();
  const badges = useMemo(() => badgesOf(list).sort((a, b) => levelOf(b) - levelOf(a)), [list]);
  return (
    <View style={[row, { flexWrap: 'wrap', gap: 10 }]}>
      {badges.map((b, i) => {
        const level = levelOf(b); const next = b.steps[level]; const from = level ? b.steps[level - 1] : 0; const part = next ? Math.max(0.04, (b.value - from) / (next - from)) : 1;
        return (
          <Animated.View key={b.key} entering={arrive(i, 9)} style={{ width: '31%', flexGrow: 1, alignItems: 'center', gap: 6, paddingVertical: 8 }}>
            <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: level ? b.color : colors.surface, opacity: level ? 1 : 0.6, alignItems: 'center', justifyContent: 'center' }}><Icon name={(level ? b.icon : b.icon + '-outline') as any} size={27} color={level ? '#fff' : colors.muted} /></View>
            <View style={{ flexDirection: 'row', gap: 3 }}>{b.steps.map((_, k) => <View key={k} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: k < level ? b.color : colors.faint }} />)}</View>
            <T weight="bold" size={12} numberOfLines={1}>{t(('badge_' + b.key) as any)}</T>
            <View style={{ width: 70, height: 3, borderRadius: 2, backgroundColor: colors.faint, overflow: 'hidden' }}><View style={{ width: `${part * 100}%`, height: 3, backgroundColor: b.color }} /></View>
            <T muted size={11}>{next ? `${b.value} / ${next}` : t('badgeDone')}</T>
          </Animated.View>
        );
      })}
    </View>
  );
}
