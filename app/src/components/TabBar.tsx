// Bottom tabs like Spotify's: a dark fade with Home, Search, Your Library and Create,
// and the playing song's bar sitting just above.
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import type { IconName } from './icons';
import { MiniPlayer } from './MiniPlayer';
import { askName } from './TrackMenu';
import { Icon, Press, T } from './ui';

const ICONS: Record<string, [IconName, IconName]> = {
  index: ['home', 'home-outline'],
  search: ['search', 'search-outline'],
  library: ['library', 'library-outline'],
  create: ['add', 'add'],
};

export function TabBar({ state, descriptors, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { colors, rtl, t } = useSettings();
  const account = useAccount();

  const create = () => {
    if (!account.listener) { router.push('/account'); return; }
    askName(t('newPlaylist'), '', async (name) => {
      const list = await account.createPlaylist(name);
      router.push({ pathname: '/playlist/[id]', params: { id: String(list.id) } });
    }, t);
  };

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
      <LinearGradient
        // Like Spotify: content fades out above the song bar and nothing shows through behind the tabs.
        colors={[colors.dark ? 'rgba(0,0,0,0)' : 'rgba(246,246,247,0)', colors.dark ? 'rgba(0,0,0,0.85)' : 'rgba(246,246,247,0.9)', colors.bg, colors.bg]}
        locations={[0, 0.28, 0.52, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: -36 }}
        pointerEvents="none"
      />
      <MiniPlayer />
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', paddingTop: 6, paddingBottom: Math.max(insets.bottom - 6, 8) }}>
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          const [on, off] = ICONS[route.name] ?? ['ellipse', 'ellipse-outline'];
          const label = String(descriptors[route.key].options.title ?? route.name);
          return (
            <Press
              key={route.key}
              style={{ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4 }}
              scaleTo={0.86}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              onPress={() => (route.name === 'create' ? create() : !focused && navigateToTab(route.key))}
            >
              <Icon name={focused ? on : off} size={route.name === 'create' ? 28 : 25} color={focused ? colors.text : colors.muted} />
              <T size={10} weight={focused ? 'bold' : 'regular'} style={{ textAlign: 'center', color: focused ? colors.text : colors.muted }}>{label}</T>
            </Press>
          );
        })}
      </View>
    </View>
  );
}
