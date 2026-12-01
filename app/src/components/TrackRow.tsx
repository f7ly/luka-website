// One song in a list: number or playing bars, cover, title, and a menu button.
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming, cancelAnimation } from 'react-native-reanimated';
import { playsInApp, sourceName, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { Cover, Icon, Press, T, useRow } from './ui';

function Bar({ delay, active }: { delay: number; active: boolean }) {
  const { colors } = useSettings();
  const height = useSharedValue(4);
  useEffect(() => {
    if (active) height.value = withRepeat(withSequence(withTiming(4, { duration: delay }), withTiming(14, { duration: 300 }), withTiming(5, { duration: 300 })), -1, true);
    else { cancelAnimation(height); height.value = withTiming(6); }
  }, [active, delay, height]);
  const style = useAnimatedStyle(() => ({ height: height.value }));
  return <Animated.View style={[{ width: 3, borderRadius: 1, backgroundColor: colors.text }, style]} />;
}

export function PlayingBars({ active }: { active: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 14 }}>
      <Bar delay={0} active={active} /><Bar delay={120} active={active} /><Bar delay={240} active={active} />
    </View>
  );
}

export function TrackRow({ track, list, number, onMenu }: { track: Track; list: Track[]; number?: number; onMenu?: (track: Track) => void }) {
  const { t, colors } = useSettings();
  const player = usePlayer();
  const row = useRow();
  const isCurrent = player.current?.id === track.id;
  const external = !playsInApp(track);
  return (
    <Animated.View entering={number !== undefined && number <= 14 ? FadeInDown.delay(number * 28).duration(320) : undefined}>
    <Press onPress={() => player.playList(list, track.id)} scaleTo={0.97} style={[row, { gap: 12, paddingVertical: 7, paddingHorizontal: 16 }]}>
      {number !== undefined && (
        <View style={{ width: 22, alignItems: 'center' }}>
          {isCurrent ? <PlayingBars active={player.playing} /> : <T muted size={15}>{number}</T>}
        </View>
      )}
      <Cover uri={track.cover} ratio={track.coverRatio} size={50} radius={5} />
      <View style={{ flex: 1, gap: 2 }}>
        <T weight={isCurrent ? 'bold' : 'medium'} size={16} numberOfLines={1}>{track.title}</T>
        <T muted size={13} numberOfLines={1}>{external ? t('opensIn', { app: sourceName[track.source] }) : t(track.kind === 'frequency' ? 'frequencies' : 'songs')}</T>
      </View>
      {onMenu && (
        <Press onPress={() => onMenu(track)} hitSlop={12} style={{ padding: 4 }}>
          <Icon name="ellipsis-horizontal" size={20} color={colors.muted} />
        </Press>
      )}
    </Press>
    </Animated.View>
  );
}
