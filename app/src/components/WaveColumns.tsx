// Your city and the community: two columns of pictures, each as tall as it was made, with a line or two of what was said,
// who made it and its likes. A tap opens it full screen, and the ones after it follow on.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSideways } from '../lib/seeking';
import Animated, { cancelAnimation, Easing, FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { columnsOf, wordsOn, type Cell } from '../lib/waveColumns';
import { handWaves, short, type Wave } from '../lib/waves';
import { Avatar, Icon, Press, T } from './ui';

const GREY = '#1d1d21'; const EDGE = 8; const GAP = 8;
/** Where each page was left. */
const leftAt: Record<string, number> = {};
export const columnsToTop = (name: string) => { leftAt[name] = 0; };
export const columnsAtTop = (name: string) => (leftAt[name] || 0) < 40;

/** Grey shapes in the same places, breathing until the waves come. */
function Waiting({ width, top }: { width: number; top: number }) {
  const p = useSharedValue(1); useEffect(() => { p.value = withRepeat(withTiming(0.5, { duration: 850, easing: Easing.inOut(Easing.quad) }), -1, true); return () => cancelAnimation(p); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ opacity: p.value }));
  const w = (width - EDGE * 2 - GAP) / 2; const bar = (wide: any, h: number) => <View style={{ width: wide, height: h, borderRadius: h / 2, backgroundColor: GREY }} />;
  return (
    <Animated.View style={[{ flexDirection: 'row', gap: GAP, paddingHorizontal: EDGE, paddingTop: top }, look]}>
      {[[1.45, 1.1, 1.5], [1.15, 1.5, 1.3]].map((col, i) => <View key={i} style={{ width: w, gap: 16 }}>{col.map((h, k) => <View key={k} style={{ gap: 8 }}><View style={{ height: w * h, borderRadius: 10, backgroundColor: GREY }} />{bar('88%', 11)}{bar('55%', 11)}</View>)}</View>)}
    </Animated.View>
  );
}

const Tile = memo(function Tile({ cell, wave: w, open }: { cell: Cell; wave: Wave; open: (id: number) => void }) {
  const { rtl } = useSettings(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const uri = w.poster || (w.kind === 'photo' ? w.photos?.[0] || w.video : ''); const said = wordsOn(w);
  const line = { color: '#fff', lineHeight: 18, writingDirection: 'auto' as const, textAlign: rtl ? 'right' as const : 'left' as const };
  return (
    <Animated.View entering={FadeIn.duration(220)} style={{ position: 'absolute', left: cell.x, top: cell.y, width: cell.width, height: cell.height }}>
      <Press onPress={() => open(w.id)} scaleTo={0.975} accessibilityLabel={(said || w.author.name) + '، ' + w.author.name}>
        <View style={{ height: cell.picture, borderRadius: 10, overflow: 'hidden', backgroundColor: GREY }}>
          {uri ? <Image source={{ uri }} recyclingKey={String(w.id)} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={260} /> : null}
          <View style={{ position: 'absolute', top: 7, [rtl ? 'left' : 'right']: 7, width: 25, height: 25, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.34)', alignItems: 'center', justifyContent: 'center' } as any}><Icon name={w.kind === 'photo' ? 'images' : 'videocam'} size={14} color="#fff" /></View>
        </View>
        {cell.lines ? <T size={13.5} numberOfLines={cell.lines} maxFontSizeMultiplier={1} style={[line, { marginTop: 7 }]}>{said}</T> : null}
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 5, height: 20, marginTop: 6 }}>
          <Avatar name={w.author.name} uri={w.author.avatar || undefined} size={18} />
          <T size={12} numberOfLines={1} maxFontSizeMultiplier={1} style={{ flex: 1, color: 'rgba(255,255,255,0.62)', textAlign: rtl ? 'right' : 'left' }}>{w.author.name}</T>
          <Icon name={w.liked ? 'heart' : 'heart-outline'} size={14} color={w.liked ? '#fff' : 'rgba(255,255,255,0.62)'} />
          <T size={12} maxFontSizeMultiplier={1} style={{ color: 'rgba(255,255,255,0.62)' }}>{w.likesHidden ? '' : short(w.likes)}</T>
        </View>
      </Press>
    </Animated.View>
  );
});

export function WaveColumns({ name, waves, width, height, top, bottom, loading, empty, onEnd, onRefresh }: { name: string; waves: Wave[]; width: number; height: number; /** Under the tabs. */ top: number; bottom: number; loading: boolean; empty: React.ReactNode; onEnd: () => void; onRefresh: () => Promise<unknown> }) {
  const { rtl } = useSettings(); const sideways = useSideways();
  const { cells, tall } = useMemo(() => columnsOf(waves, width, EDGE, GAP, rtl), [waves, width, rtl]);
  // Only what's near the screen is drawn, by steps of half a screen.
  const step = height / 2; const [at, setAt] = useState(() => Math.floor((leftAt[name] || 0) / step)); const asked = useRef(0);
  const [pulling, setPulling] = useState(false); const list = useRef(waves); list.current = waves; const [first] = useState(leftAt[name] || 0);
  const open = useRef((id: number) => { router.push({ pathname: '/wave', params: { id: String(id), list: 'hand:' + handWaves(list.current) } }); }).current;
  const onScroll = (e: any) => {
    const y = e.nativeEvent.contentOffset.y; leftAt[name] = y; const now = Math.max(0, Math.floor(y / step)); if (now !== at) setAt(now);
    if (y + height * 2 > e.nativeEvent.contentSize.height && Date.now() - asked.current > 1500 && list.current.length) { asked.current = Date.now(); onEnd(); }
  };
  const from = at * step - height; const to = at * step + height * 2.5;
  return (
    <View style={{ width, height, backgroundColor: '#000' }}>
      {!waves.length && loading ? <Waiting width={width} top={top + 6} /> : (
        <ScrollView scrollEnabled={!sideways} showsVerticalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={32} contentOffset={{ x: 0, y: first }} contentContainerStyle={{ paddingTop: top + 6, paddingBottom: bottom + 16, minHeight: height + 1 }}
          refreshControl={<RefreshControl refreshing={pulling} progressViewOffset={top} tintColor="#fff" onRefresh={() => { setPulling(true); onRefresh().finally(() => setPulling(false)); }} />}>
          {waves.length ? <View style={{ height: tall }}>{waves.map((w, i) => { const c = cells[i]; return c.y + c.height > from && c.y < to ? <Tile key={w.id} cell={c} wave={w} open={open} /> : null; })}</View>
            : <View style={{ height: height - top - bottom - 40, alignItems: 'center', justifyContent: 'center' }}>{empty}</View>}
        </ScrollView>
      )}
      {/* The tabs stand on black here, over what scrolls under them. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: top, backgroundColor: '#000' }} />
    </View>
  );
}
