// Screen frame: background, pull to refresh, space for the tab bar and the mini player.
import { BlurView } from 'expo-blur';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Platform, RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { runOnJS, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { barTop } from './BottomBar';
import { MiniPlayer } from './MiniPlayer';

import { PageScroll, usePagePull } from '../lib/pageScroll';
import { PullSpinner, usePullToRefresh } from './PullSpinner';

/** A long list drawn a part at a time: the first rows at once, more as the page nears the end
 * (pass `more` to the Page's onNearEnd). Long playlists open instantly and scroll smoothly. */
export function useGrowing(total: number, step = 40) {
  const [shown, setShown] = useState(step);
  const more = useCallback(() => setShown((n) => n + step), [step]);
  return { shown: Math.min(shown, total), more: shown < total ? more : undefined };
}

/** Wraps a header picture so pulling the page down stretches it up to the top of the screen. */
export function Stretch({ children }: { children: ReactNode }) {
  const y = usePagePull();
  const style = useAnimatedStyle(() => {
    const v = y ? y.value : 0;
    return { top: Math.min(0, v), bottom: 0 };
  });
  return <Animated.View style={[{ position: 'absolute', left: 0, right: 0 }, style]}>{children}</Animated.View>;
}

export function Page({ children, inTabs = true, top = true, header, bar, pullColor, backdrop, backdropHeight = 0, onNearEnd }: { children: ReactNode; inTabs?: boolean; top?: boolean; header?: ReactNode; bar?: ReactNode; /** Called when the page is scrolled near its end (to draw more of a long list). */ onNearEnd?: () => void; /** The colour that fills the space above the page while it is pulled down. */ pullColor?: string; /** A picture behind the top of the page: it scrolls with the page and stretches when pulled down, under the system's refresh spinner (so the spinner shows). */ backdrop?: ReactNode; backdropHeight?: number }) {
  const insets = useSafeAreaInsets();
  const { colors } = useSettings();
  const { loading, refresh } = useCatalog();
  const { current } = usePlayer();
  // A bar pinned to the top in frosted glass; the page slides under it and it firms up once scrolled.
  const [barHeight, setBarHeight] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const bottom = (inTabs ? barTop(insets.bottom) + 16 : insets.bottom + 16) + (current ? 70 : 0);
  const y = useSharedValue(0);
  const hasBar = Boolean(bar);
  const endRef = useRef(onNearEnd);
  endRef.current = onNearEnd;
  const reachEnd = useCallback(() => endRef.current?.(), []);
  const wantsEnd = Boolean(onNearEnd);
  const asked = useSharedValue(0);
  const pull = usePullToRefresh(refresh);
  const onScroll = useAnimatedScrollHandler({ onScroll: (e) => {
    const before = y.value;
    y.value = e.contentOffset.y;
    if (hasBar && (before > 4) !== (e.contentOffset.y > 4)) runOnJS(setScrolled)(e.contentOffset.y > 4);
    // Near the end (about two screens left): ask once for each new length of the page.
    if (wantsEnd && e.contentOffset.y + e.layoutMeasurement.height * 3 > e.contentSize.height && asked.value !== e.contentSize.height) {
      asked.value = e.contentSize.height;
      runOnJS(reachEnd)();
    }
    pull.onScroll(e.contentOffset.y);
  }, onEndDrag: (e) => { pull.onEnd(e.contentOffset.y); } }, [hasBar, wantsEnd]);
  // How far the page is pulled down (while it loads it's held down too): pictures stretch to fill it.
  const pulled = useDerivedValue(() => y.value - pull.hold.value);
  const fill = useAnimatedStyle(() => ({ height: Math.max(0, -pulled.value) + 2 }));
  const back = useAnimatedStyle(() => (pulled.value < 0 ? { height: backdropHeight - pulled.value, transform: [{ translateY: 0 }] } : { height: backdropHeight, transform: [{ translateY: -pulled.value }] }) as any);
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {pullColor ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: pullColor }, fill]} /> : null}
      {backdrop && backdropHeight ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' }, back]}>{backdrop}</Animated.View> : null}
      <PageScroll.Provider value={pulled}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingTop: bar ? barHeight + 6 : top ? insets.top + 8 : 0, paddingBottom: bottom }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={Platform.OS === 'android' ? <RefreshControl refreshing={loading} onRefresh={refresh} /> : undefined}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={pull.spacer} />
        {header}
        {children}
      </Animated.ScrollView>
      </PageScroll.Provider>
      {bar ? (
        <View onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 0, right: 0, top: 0, paddingTop: insets.top + 6, paddingBottom: 10 }}>
          <BlurView intensity={scrolled ? 60 : 0} tint={colors.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: scrolled ? colors.glass : 'transparent', borderBottomWidth: scrolled ? StyleSheet.hairlineWidth : 0, borderColor: colors.glassEdge }]} />
          {bar}
        </View>
      ) : null}
      <PullSpinner y={y} hold={pull.hold} busy={pull.busy} refreshing={pull.refreshing} top={bar ? barHeight : (top ? insets.top + 4 : 4)} light={Boolean(backdrop)} />
      {!inTabs && current && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 4 }}><MiniPlayer /></View>
      )}
    </View>
  );
}
