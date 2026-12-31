// Screen frame: background, pull to refresh, space for the tab bar and the mini player.
import { BlurView } from 'expo-blur';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { runOnJS, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings, Wearing } from '../lib/settings';
import { useClockOver } from '../lib/clock';
import { ofMusic, opposite } from '../lib/themes';
import { barFollows, useBehindBar } from '../lib/barSize';
import { barTop } from './BottomBar';
import { Wave, WAVE } from './Wave';
import { MiniPlayer } from './MiniPlayer';
import { bannerTall } from './PersonHead';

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

/** The top of a music page: what stands above its waves, in the opposite colours, and the small bar that stays once it has gone by. */
export type WaveTop = { top: ReactNode; /** A picture behind the top, up to under the clock; it stretches when the page is pulled down. */ behind?: ReactNode; /** Where the waves' first crest is, counted from the left. */ crest?: number; /** In the small bar: a round picture or the way back, the page's name, and a button. */ side?: ReactNode; title?: ReactNode; end?: ReactNode };
const SMALL = 46;

export function Page({ wave, ...rest }: { wave?: WaveTop } & Parameters<typeof Sheet>[0]) {
  const { colors } = useSettings();
  return wave ? <Wearing colors={ofMusic(colors)}><Sheet {...rest} wave={wave} top={false} /></Wearing> : <Sheet {...rest} />;
}

function Sheet({ wave, children, inTabs = true, top = true, header, bar, pullColor, backdrop, backdropHeight = 0, photo, onNearEnd }: { /** What's behind the top is a photo, darkened. */ photo?: boolean; wave?: WaveTop; children: ReactNode; inTabs?: boolean; top?: boolean; header?: ReactNode; bar?: ReactNode; /** Called when the page is scrolled near its end (to draw more of a long list). */ onNearEnd?: () => void; /** The colour that fills the space above the page while it is pulled down. */ pullColor?: string; /** A picture behind the top of the page: it scrolls with the page and stretches when pulled down, under the system's refresh spinner (so the spinner shows). */ backdrop?: ReactNode; backdropHeight?: number }) {
  const insets = useSafeAreaInsets();
  const { colors, rtl } = useSettings();
  const { loading, refresh } = useCatalog();
  const { current } = usePlayer();
  // A bar pinned to the top in frosted glass; the page slides under it and it firms up once scrolled.
  const [barHeight, setBarHeight] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const bottom = (inTabs ? barTop(insets.bottom) + 16 : insets.bottom + 16) + (current ? 70 : 0);
  const y = useSharedValue(0);
  const hasBar = Boolean(bar); const behind = useBehindBar();
  const endRef = useRef(onNearEnd);
  endRef.current = onNearEnd;
  const reachEnd = useCallback(() => endRef.current?.(), []);
  const wantsEnd = Boolean(onNearEnd);
  const asked = useSharedValue(0);
  // The waves going by under the clock: the small bar comes in, and the clock changes colour with what's behind it.
  const other = opposite(colors); const [gone, setGone] = useState(false); const far = useSharedValue(1e6); const small = useSharedValue(0); const waved = Boolean(wave);
  // A photo behind the top is dark under the clock whatever the app wears, until it has gone by.
  const pictured = Boolean(photo) && backdropHeight > 0; useEffect(() => { if (pictured) far.value = Math.max(1, backdropHeight - insets.top - 12); }, [pictured, backdropHeight, insets.top]); // eslint-disable-line react-hooks/exhaustive-deps
  useClockOver(!waved && !pictured ? undefined : gone ? colors.dark : pictured || other.dark);
  const smallBar = useAnimatedStyle(() => ({ opacity: small.value }));
  const pull = usePullToRefresh(refresh);
  const onScroll = useAnimatedScrollHandler({ onScroll: (e) => {
    const before = y.value;
    y.value = e.contentOffset.y;
    if (hasBar && (before > 4) !== (e.contentOffset.y > 4)) runOnJS(setScrolled)(e.contentOffset.y > 4);
    if (waved || pictured) {
      const past = e.contentOffset.y > far.value;
      if (past !== (before > far.value)) { small.value = withTiming(past ? 1 : 0, { duration: 160 }); runOnJS(setGone)(past); }
    }
    // Near the end (about two screens left): ask once for each new length of the page.
    if (wantsEnd && e.contentOffset.y + e.layoutMeasurement.height * 3 > e.contentSize.height && asked.value !== e.contentSize.height) {
      asked.value = e.contentSize.height;
      runOnJS(reachEnd)();
    }
    if (behind) barFollows(e.contentOffset.y, e.contentSize.height - e.layoutMeasurement.height);
    pull.onScroll(e.contentOffset.y);
  }, onEndDrag: (e) => { pull.onEnd(e.contentOffset.y); } }, [hasBar, wantsEnd, waved, pictured, behind]);
  // How far the page is pulled down (while it loads it's held down too): pictures stretch to fill it.
  const pulled = useDerivedValue(() => y.value - pull.hold.value);
  const fill = useAnimatedStyle(() => ({ height: Math.max(0, -pulled.value) + 2 }));
  const back = useAnimatedStyle(() => (pulled.value < 0 ? { height: backdropHeight - pulled.value, transform: [{ translateY: 0 }] } : { height: backdropHeight, transform: [{ translateY: -pulled.value }] }) as any);
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {pullColor || wave ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: wave ? other.bg : pullColor }, fill]} /> : null}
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
        {wave ? (
          <Wearing colors={other}>
            <View onLayout={(e) => { far.value = e.nativeEvent.layout.height + WAVE.middle - insets.top - SMALL / 2; }} style={{ paddingTop: insets.top + 3, backgroundColor: other.bg }}>{wave.behind ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: bannerTall(insets.top + 4) }}><Stretch>{wave.behind}</Stretch></View> : null}{wave.top}</View>
            <Wave color={other.bg} crest={wave.crest} />
          </Wearing>
        ) : null}
        {header}
        {children}
      </Animated.ScrollView>
      </PageScroll.Provider>
      {wave ? (
        <>
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: wave.behind ? 'transparent' : other.bg }} />
          <Animated.View pointerEvents={gone ? 'box-none' : 'none'} accessibilityElementsHidden={!gone} importantForAccessibility={gone ? 'auto' : 'no-hide-descendants'} style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + SMALL, paddingTop: insets.top + 1, backgroundColor: colors.bg }, smallBar]}>
            <View pointerEvents="none" style={{ position: 'absolute', left: 64, right: 64, top: insets.top + 1, height: 34, alignItems: 'center', justifyContent: 'center' }}>{wave.title}</View>
            <View pointerEvents="box-none" style={{ height: 34, paddingHorizontal: 20, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between' }}><View>{wave.side}</View><View>{wave.end}</View></View>
          </Animated.View>
        </>
      ) : null}
      {bar ? (
        <View onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 0, right: 0, top: 0, paddingTop: insets.top + 6, paddingBottom: 10 }}>
          <BlurView intensity={scrolled ? 60 : 0} tint={colors.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: scrolled ? colors.glass : 'transparent', borderBottomWidth: scrolled ? StyleSheet.hairlineWidth : 0, borderColor: colors.glassEdge }]} />
          {bar}
        </View>
      ) : null}
      <PullSpinner y={y} hold={pull.hold} busy={pull.busy} refreshing={pull.refreshing} top={bar ? barHeight : (top || wave ? insets.top + 4 : 4)} light={Boolean(backdrop)} />
      {!inTabs && current && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 4 }}><MiniPlayer /></View>
      )}
    </View>
  );
}
