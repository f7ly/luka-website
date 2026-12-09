// Screen frame: background, pull to refresh, space for the tab bar and the mini player.
import { BlurView } from 'expo-blur';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { runOnJS, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { MiniPlayer } from './MiniPlayer';

// How far the page is scrolled (negative while pulled down), for headers that stretch instead of
// leaving an empty gap above them, like TikTok and Spotify.
const PageScroll = createContext<SharedValue<number> | null>(null);

/** Wraps a header picture so pulling the page down stretches it up to the top of the screen. */
export function Stretch({ children }: { children: ReactNode }) {
  const y = useContext(PageScroll);
  const style = useAnimatedStyle(() => {
    const v = y ? y.value : 0;
    return { top: Math.min(0, v), bottom: 0 };
  });
  return <Animated.View style={[{ position: 'absolute', left: 0, right: 0 }, style]}>{children}</Animated.View>;
}

export function Page({ children, inTabs = true, top = true, header, bar, pullColor }: { children: ReactNode; inTabs?: boolean; top?: boolean; header?: ReactNode; bar?: ReactNode; /** The colour that fills the space above the page while it is pulled down. */ pullColor?: string }) {
  const insets = useSafeAreaInsets();
  const { colors } = useSettings();
  const { loading, refresh } = useCatalog();
  const { current } = usePlayer();
  // A bar pinned to the top in frosted glass; the page slides under it and it firms up once scrolled.
  const [barHeight, setBarHeight] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const bottom = (inTabs ? 64 + Math.max(insets.bottom, 10) : insets.bottom + 16) + (current ? 70 : 0);
  const y = useSharedValue(0);
  const hasBar = Boolean(bar);
  const onScroll = useAnimatedScrollHandler((e) => {
    const before = y.value;
    y.value = e.contentOffset.y;
    if (hasBar && (before > 4) !== (e.contentOffset.y > 4)) runOnJS(setScrolled)(e.contentOffset.y > 4);
  });
  const fill = useAnimatedStyle(() => ({ height: Math.max(0, -y.value) + 2 }));
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {pullColor ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: pullColor }, fill]} /> : null}
      <PageScroll.Provider value={y}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingTop: bar ? barHeight + 6 : top ? insets.top + 8 : 0, paddingBottom: bottom }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={colors.muted} />}
        showsVerticalScrollIndicator={false}
      >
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
      {!inTabs && current && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 4 }}><MiniPlayer /></View>
      )}
    </View>
  );
}
