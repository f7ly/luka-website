// Choosing the part of a long video, like Instagram: its frames along the bottom with a window to
// drag (or stretch from either end) up to a minute; the video plays just that part over and over.
// Nothing is cut from the file: the story plays the part chosen.
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import { framesOf } from '../lib/videoStill';
import { Press, T } from './ui';

const stamp = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}.${String(Math.floor((s % 1) * 100)).padStart(2, '0')}`;

export function StoryTrim({ player, uri, duration, start, max = 60, top, onDone, onBack }: {
  player: any; uri: string; duration: number; start: { from: number; to: number }; max?: number; top: number;
  onDone: (trim: { from: number; to: number }) => void; onBack: () => void;
}) {
  const { t } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const W = width - 32;
  const [range, setRange] = useState(start);
  const [frames, setFrames] = useState<any[]>([]);
  const [moving, setMoving] = useState(false);
  // Where it's playing now: a thin line runs along the strip, like Instagram's.
  const head = useSharedValue(start.from);
  const live = useRef(range);
  live.current = range;
  const sec = (px: number) => (px / W) * duration;
  // Frames along the strip.
  useEffect(() => {
    const times = Array.from({ length: 12 }, (_, i) => (duration * (i + 0.5)) / 12);
    return framesOf(player, uri, times, (i, x) => setFrames((l) => { const all = l.slice(); all[i] = x; return all; }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Plays the part chosen, over and over.
  useEffect(() => {
    try { player.currentTime = range.from; player.play(); } catch { /* not ready */ }
    const id = setInterval(() => { try { if (player.currentTime >= live.current.to || player.currentTime < live.current.from - 0.5) player.currentTime = live.current.from; head.value = withTiming(player.currentTime, { duration: 60, easing: Easing.linear }); } catch { /* gone */ } }, 60);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const drag = (which: 'from' | 'to' | 'both') => {
    let begin = live.current;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => { begin = live.current; setMoving(true); },
      onPanResponderMove: (_, g) => {
        const d = sec(g.dx);
        let { from, to } = begin;
        if (which === 'both') { const len = to - from; from = Math.max(0, Math.min(duration - len, from + d)); to = from + len; }
        else if (which === 'from') from = Math.max(Math.max(0, to - max), Math.min(to - 1, from + d));
        else to = Math.min(Math.min(duration, from + max), Math.max(from + 1, to + d));
        setRange({ from, to });
        try { player.currentTime = which === 'to' ? Math.max(from, to - 0.3) : from; } catch { /* gone */ }
      },
      onPanResponderRelease: () => { setMoving(false); try { player.currentTime = live.current.from; player.play(); } catch { /* gone */ } },
    });
  };
  const panFrom = useMemo(() => drag('from'), []); // eslint-disable-line react-hooks/exhaustive-deps
  const panTo = useMemo(() => drag('to'), []); // eslint-disable-line react-hooks/exhaustive-deps
  const panBoth = useMemo(() => drag('both'), []); // eslint-disable-line react-hooks/exhaustive-deps
  const headLook = useAnimatedStyle(() => ({ transform: [{ translateX: (Math.max(0, Math.min(duration, head.value)) / duration) * W - 1 }] }));
  const left = (range.from / duration) * W;
  const right = (range.to / duration) * W;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <View style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
        <Press onPress={onBack} hitSlop={10}><T weight="bold" size={16} style={{ color: '#fff' }}>{t('back')}</T></Press>
        <Press onPress={() => onDone(live.current)} hitSlop={10}><T weight="bold" size={16} style={{ color: '#fff' }}>{t('done')}</T></Press>
      </View>
      <View style={{ position: 'absolute', top: top - 4, left: 16, right: 16 }}>
        {moving ? (
          <View style={{ position: 'absolute', top: -26, left: Math.max(0, Math.min(W - 70, left - 35)), width: 70, alignItems: 'center' }}>
            <T size={11} style={{ color: '#fff' }}>{stamp(range.from)}</T>
          </View>
        ) : null}
        <View style={{ height: 52, borderRadius: 8, overflow: 'hidden', flexDirection: 'row', backgroundColor: '#222' }}>
          {Array.from({ length: 12 }, (_, i) => <View key={i} style={{ flex: 1, height: '100%' }}>{frames[i] ? <Image source={frames[i]} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}</View>)}
        </View>
        {/* Dimmed outside the part chosen. */}
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: left, height: 52, backgroundColor: 'rgba(0,0,0,0.6)', borderTopLeftRadius: 8, borderBottomLeftRadius: 8 }} />
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: right, right: 0, height: 52, backgroundColor: 'rgba(0,0,0,0.6)', borderTopRightRadius: 8, borderBottomRightRadius: 8 }} />
        {!moving ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: -4, left: 0, width: 2.5, height: 60, borderRadius: 2, backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 2 }, headLook]} /> : null}
        <View {...panBoth.panHandlers} style={{ position: 'absolute', top: 0, left, width: Math.max(0, right - left), height: 52, borderTopWidth: 3, borderBottomWidth: 3, borderColor: '#fff' }} />
        <View {...panFrom.panHandlers} hitSlop={{ left: 14, right: 6, top: 10, bottom: 10 }} style={{ position: 'absolute', top: 0, left: left - 6, width: 14, height: 52, borderTopLeftRadius: 6, borderBottomLeftRadius: 6, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 2, height: 16, borderRadius: 1, backgroundColor: '#888' }} />
        </View>
        <View {...panTo.panHandlers} hitSlop={{ left: 6, right: 14, top: 10, bottom: 10 }} style={{ position: 'absolute', top: 0, left: right - 8, width: 14, height: 52, borderTopRightRadius: 6, borderBottomRightRadius: 6, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 2, height: 16, borderRadius: 1, backgroundColor: '#888' }} />
        </View>
        <T size={12} style={{ color: 'rgba(255,255,255,0.8)', textAlign: 'center', marginTop: 8 }}>{stamp(range.to - range.from)}</T>
      </View>
    </View>
  );
}
