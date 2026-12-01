// The bar above the tabs while something plays. Tap it to open the full player.
import { router } from 'expo-router';
import { View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { Cover, Glass, Icon, Press, T, useRow } from './ui';

export function MiniPlayer() {
  const player = usePlayer();
  const { colors, t } = useSettings();
  const row = useRow();
  const track = player.current;
  if (!track) return null;
  const progress = player.duration ? Math.min(1, player.position / player.duration) : 0;
  return (
    <Animated.View entering={FadeInDown.springify().damping(16)} exiting={FadeOutDown} style={{ paddingHorizontal: 8, marginBottom: 6 }}>
      <Press onPress={() => router.push('/player')} scaleTo={0.98}>
        <Glass radius={14} intensity={60}>
          <View style={[row, { gap: 10, padding: 7 }]}>
            <Cover uri={track.cover} size={42} radius={6} />
            <View style={{ flex: 1 }}>
              <T weight="bold" size={14} numberOfLines={1}>{track.title}</T>
              <T muted size={12} numberOfLines={1}>LuKa</T>
            </View>
            <Press onPress={player.toggle} hitSlop={10} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={player.playing ? t('pause') : t('play')}>
              <Icon name={player.playing ? 'pause' : 'play'} size={26} />
            </Press>
          </View>
          <View style={{ height: 2, marginHorizontal: 10, marginBottom: 4, borderRadius: 1, backgroundColor: colors.line, direction: 'ltr' }}>
            <View style={{ width: `${progress * 100}%`, height: '100%', backgroundColor: colors.text, borderRadius: 1 }} />
          </View>
        </Glass>
      </Press>
    </Animated.View>
  );
}
