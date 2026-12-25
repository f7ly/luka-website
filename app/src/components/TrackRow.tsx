// One song in a list: number or playing bars, cover, title, and a menu button.
import { memo, useEffect, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming, cancelAnimation } from 'react-native-reanimated';
import { playsInApp, sourceName, type Track } from '../lib/catalog';
import { useOnline } from '../lib/online';
import { playFrom, useSongState, warmTrack } from '../lib/player';
import { downloadMark, onPhone, subscribeDownloads } from '../lib/songCache';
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
  return <Animated.View style={[{ width: 3, borderRadius: 1, backgroundColor: colors.solid }, style]} />;
}

export function PlayingBars({ active }: { active: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 14 }}>
      <Bar delay={0} active={active} /><Bar delay={120} active={active} /><Bar delay={240} active={active} />
    </View>
  );
}

// Downloaded: a small filled arrow; on its way: a ring that fills; in line: an empty ring.
function DownloadMark({ url }: { url: string }) {
  const { colors } = useSettings();
  const mark = useSyncExternalStore(subscribeDownloads, () => downloadMark(url), () => '');
  if (!mark) return null;
  if (mark === 'done') return <Icon name="arrow-down-circle" size={15} color={colors.accent} />;
  const part = mark === 'wait' ? 0 : (Number(mark) + 1) / 10;
  return (
    <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: colors.muted, overflow: 'hidden', justifyContent: 'flex-end' }}>
      <View style={{ height: 14 * part, backgroundColor: colors.accent }} />
    </View>
  );
}

export const TrackRow = memo(function TrackRow({ track, list, number, onMenu }: { track: Track; list: Track[]; number?: number; onMenu?: (track: Track) => void }) {
  const { t, colors } = useSettings();
  const state = useSongState(track.id);
  const row = useRow();
  const online = useOnline();
  useSyncExternalStore(subscribeDownloads, () => onPhone(track.audioUrl), () => true);
  const isCurrent = state !== '';
  const external = !playsInApp(track);
  // No network: songs that are not on the phone are greyed out (they can't play).
  const away = !online && !external && !onPhone(track.audioUrl);
  return (
    <View style={away ? { opacity: 0.4 } : undefined}>
    <Press onPressIn={() => warmTrack(track)} onPress={() => playFrom(list, track.id)} scaleTo={0.97} style={[row, { gap: 12, paddingVertical: 7, paddingHorizontal: 16 }]}>
      {number !== undefined && (
        <View style={{ width: 22, alignItems: 'center' }}>
          {isCurrent ? <PlayingBars active={state === 'playing'} /> : <T muted size={15}>{number}</T>}
        </View>
      )}
      <Cover uri={track.cover} ratio={track.coverRatio} size={50} radius={5} />
      <View style={{ flex: 1, gap: 2 }}>
        <T weight={isCurrent ? 'bold' : 'medium'} size={16} numberOfLines={1}>{track.title}</T>
        <View style={[row, { gap: 5, alignItems: 'center' }]}>
          {track.hidden ? <Icon name="eye-off-outline" size={14} color={colors.muted} /> : null}
          {!external && track.audioUrl ? <DownloadMark url={track.audioUrl} /> : null}
          <T muted size={13} numberOfLines={1} style={{ flexShrink: 1 }}>{external ? t('opensIn', { app: sourceName[track.source] }) : t(track.kind === 'frequency' ? 'frequencies' : 'songs')}</T>
        </View>
      </View>
      {onMenu && (
        <Press onPress={() => onMenu(track)} hitSlop={12} style={{ padding: 4 }}>
          <Icon name="ellipsis-horizontal" size={20} color={colors.muted} />
        </Press>
      )}
    </Press>
    </View>
  );
});
