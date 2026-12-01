// Glass tab bar with the mini player sitting on top of it.
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import { MiniPlayer } from './MiniPlayer';
import type { IconName } from './icons';
import { Glass, Icon, Press, T } from './ui';

const ICONS: Record<string, [IconName, IconName]> = {
  index: ['home', 'home-outline'],
  search: ['search', 'search-outline'],
  library: ['library', 'library-outline'],
};

export function TabBar({ state, descriptors, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { colors, rtl } = useSettings();
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      <MiniPlayer />
      <Glass radius={0} intensity={70} style={{ borderLeftWidth: 0, borderRightWidth: 0, borderBottomWidth: 0 }}>
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10) }}>
          {state.routes.map((route, i) => {
            const focused = state.index === i;
            const [on, off] = ICONS[route.name] ?? ['ellipse', 'ellipse-outline'];
            const label = String(descriptors[route.key].options.title ?? route.name);
            return (
              <Press
                key={route.key}
                style={{ flex: 1, alignItems: 'center', gap: 3 }}
                scaleTo={0.88}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                onPress={() => { if (!focused) navigateToTab(route.key); }}
              >
                <Icon name={focused ? on : off} size={25} color={focused ? colors.text : colors.faint} />
                <T size={11} weight={focused ? 'bold' : 'regular'} style={{ textAlign: 'center', color: focused ? colors.text : colors.faint }}>{label}</T>
              </Press>
            );
          })}
        </View>
      </Glass>
    </View>
  );
}
