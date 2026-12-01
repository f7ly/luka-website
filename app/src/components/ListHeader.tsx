// Top of a list page: cover, title, count, and the big play / shuffle buttons.
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { Cover, Icon, Press, T, useRow } from './ui';

export function ListHeader({ title, subtitle, cover, list, art, actions }: { title: string; subtitle?: string; cover?: string; list: Track[]; art?: ReactNode; actions?: ReactNode }) {
  const { colors } = useSettings();
  const player = usePlayer();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const playingHere = player.current && list.some((item) => item.id === player.current?.id);
  return (
    <LinearGradient colors={[colors.dark ? '#2a2c31' : '#dcdde1', colors.bg]} style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10 }}>
      <Press onPress={() => router.back()} hitSlop={10} style={{ alignSelf: 'flex-start' }}><Icon name="chevron-back" size={26} flip /></Press>
      <View style={{ alignItems: 'center', marginVertical: 18 }}>
        {art ?? <Cover uri={cover} size={220} radius={8} />}
      </View>
      <T weight="bold" size={26} numberOfLines={2}>{title}</T>
      {subtitle ? <T muted size={14} style={{ marginTop: 4 }}>{subtitle}</T> : null}
      <View style={[row, { justifyContent: 'space-between', marginTop: 12 }]}>
        <View style={[row, { gap: 20 }]}>
          {actions}
          {list.length > 1 && (
            <Press onPress={() => player.playList(list, undefined, { shuffle: true })} hitSlop={10}><Icon name="shuffle" size={26} color={player.shuffle ? colors.text : colors.muted} /></Press>
          )}
        </View>
        {list.length > 0 && (
          <Press onPress={() => (playingHere ? player.toggle() : player.playList(list))} scaleTo={0.9}
            style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={playingHere && player.playing ? 'pause' : 'play'} size={26} color={colors.accentText} />
          </Press>
        )}
      </View>
    </LinearGradient>
  );
}
