// Screen frame: background, pull to refresh, space for the tab bar and the mini player.
import { BlurView } from 'expo-blur';
import { useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { MiniPlayer } from './MiniPlayer';

export function Page({ children, inTabs = true, top = true, header, bar }: { children: ReactNode; inTabs?: boolean; top?: boolean; header?: ReactNode; bar?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { colors } = useSettings();
  const { loading, refresh } = useCatalog();
  const { current } = usePlayer();
  // A bar pinned to the top in frosted glass; the page slides under it and it firms up once scrolled.
  const [barHeight, setBarHeight] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const bottom = (inTabs ? 64 + Math.max(insets.bottom, 10) : insets.bottom + 16) + (current ? 70 : 0);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingTop: bar ? barHeight + 6 : top ? insets.top + 8 : 0, paddingBottom: bottom }}
        onScroll={bar ? (e) => setScrolled(e.nativeEvent.contentOffset.y > 4) : undefined}
        scrollEventThrottle={32}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={colors.muted} />}
        showsVerticalScrollIndicator={false}
      >
        {header}
        {children}
      </ScrollView>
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
