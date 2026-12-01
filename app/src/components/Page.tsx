// Screen frame: background, pull to refresh, space for the tab bar and the mini player.
import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { MiniPlayer } from './MiniPlayer';

export function Page({ children, inTabs = true, top = true, header }: { children: ReactNode; inTabs?: boolean; top?: boolean; header?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { colors } = useSettings();
  const { loading, refresh } = useCatalog();
  const { current } = usePlayer();
  const bottom = (inTabs ? 64 + Math.max(insets.bottom, 10) : insets.bottom + 16) + (current ? 70 : 0);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingTop: top ? insets.top + 8 : 0, paddingBottom: bottom }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={colors.muted} />}
        showsVerticalScrollIndicator={false}
      >
        {header}
        {children}
      </ScrollView>
      {!inTabs && current && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 4 }}><MiniPlayer /></View>
      )}
    </View>
  );
}
