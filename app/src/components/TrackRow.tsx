// One song in a list: number or playing bars, cover, title, and a menu button.
import { memo, useEffect, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming, cancelAnimation } from 'react-native-reanimated';
import { playsInApp, sourceName, useCatalog, type Track } from '../lib/catalog';
import { useOnline } from '../lib/online';
import { playFrom, useSongState, warmTrack } from '../lib/player';
import { downloadMark, onPhone, subscribeDownloads } from '../lib/songCache';
import { useSettings } from '../lib/settings';
import { compact } from '../lib/social';
import { Icon, Press, RowCover, T, tight, useRow } from './ui';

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

export const TrackRow = memo(function TrackRow({ track, list, title = track.title, number, plays, onMenu }: { track: Track; list: Track[]; /** Shown in place of its whole name. */ title?: string; number?: number; /** How many times it was played, after the name. */ plays?: number; onMenu?: (track: Track) => void }) {
  const { t, colors } = useSettings();
  const state = useSongState(track.id);
  const row = useRow();
  const online = useOnline(); const { artistOf } = useCatalog();
  useSyncExternalStore(subscribeDownloads, () => onPhone(track.audioUrl), () => true);
  const isCurrent = state !== '';
  const external = !playsInApp(track);
  // No network: songs that are not on the phone are greyed out (they can't play).
  const away = !online && !external && !onPhone(track.audioUrl);
  return (
    <View style={away ? { opacity: 0.4 } : undefined}>
    <Press onPressIn={() => warmTrack(track)} onPress={() => playFrom(list, track.id)} onLongPress={onMenu ? () => onMenu(track) : undefined} scaleTo={0.98} style={[row, { gap: 14, alignItems: 'center', paddingVertical: 6, paddingHorizontal: 20 }]}>
      {number !== undefined && (
        <View style={{ width: 22, alignItems: 'center' }}>
          {isCurrent ? <PlayingBars active={state === 'playing'} /> : <T weight="semi" size={16}>{number}</T>}
        </View>
      )}
      <RowCover track={track} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T weight={isCurrent ? 'bold' : 'semi'} size={16.5} numberOfLines={1} style={{ letterSpacing: tight(title, -0.41) }}>{title}</T>
        <View style={[row, { gap: 6, alignItems: 'center' }]}>
          {isCurrent && number === undefined ? <PlayingBars active={state === 'playing'} /> : null}
          {track.hidden ? <Icon name="eye-off-outline" size={14} color={colors.muted} /> : null}
          {!external && track.audioUrl ? <DownloadMark url={track.audioUrl} /> : null}
          <T muted size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{external ? t('opensIn', { app: sourceName[track.source] }) : artistOf(track).name}</T>
          {plays ? <View style={[row, { gap: 3, flexShrink: 0 }]}><Icon name="play" size={11} color={colors.muted} /><T muted size={13}>{compact(plays)}</T></View> : null}
        </View>
      </View>
      {onMenu && (
        <Press onPress={() => onMenu(track)} hitSlop={12} accessibilityLabel={t('more')}>
          <Icon name="w-t-dots" size={23} />
        </Press>
      )}
    </Press>
    </View>
  );
});
