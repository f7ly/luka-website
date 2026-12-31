// The tabs of the music: Home, Search, Your Library and Waves, and the playing song's bar just above.
import { useUnread } from '../lib/social';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Modal, Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { useFit } from '../lib/screenFit';
import { useBare } from '../lib/seeking';
import { usePartner } from '../lib/panel';
import { useSettings } from '../lib/settings';
import type { IconName } from './icons';
import { barTop, BottomBar, type BarItem } from './BottomBar';
import { MiniPlayer } from './MiniPlayer';
import { WavesBar } from './WavesBar';
import { overAt, sideAt, UNDER } from '../lib/wavesNav';
import { Icon, Press, T } from './ui';
import { clear } from '../lib/themes';

const ICONS: Record<string, [IconName, IconName]> = {
  index: ['w-home-on', 'w-home-on'],
  search: ['w-search', 'w-search-b'],
  library: ['w-books', 'w-books'],
  create: ['w-plus', 'w-plus'],
  waves: ['w-pulse', 'w-pulse'],
};

// LuKa Waves: on the phones and the web.
export const wavesOn = true;

export function TabBar({ state, descriptors, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  // It stands over every page, so a maker's profile coming in "over" it is its right side cut away as far as the profile has come.
  const { width: across } = useWindowDimensions();
  const cut = useAnimatedStyle(() => ({ transform: [{ translateX: -sideAt.value * across }], overflow: sideAt.value > 0 ? 'hidden' : 'visible' }));
  const aside = useAnimatedStyle(() => ({ transform: [{ translateX: sideAt.value * across * (1 - UNDER) }, { translateY: overAt.value * 150 }] as any }));
  const { colors, rtl, t } = useSettings();
  const account = useAccount();
  const partner = usePartner(); const artistMode = account.asArtist && Boolean(account.listener?.artist);
  const unread = useUnread(); const fit = useFit();
  const onWaves = state.routes[state.index]?.name === 'waves'; const seeking = Boolean(useBare());

  // Like Spotify: Create opens a sheet above the tabs, then the "name your playlist" screen.
  const [sheet, setSheet] = useState(false);
  const [sheetShown, setSheetShown] = useState(false);
  const sp = useSharedValue(0);
  useEffect(() => {
    if (sheet) { setSheetShown(true); sp.value = withTiming(1, { duration: 480, easing: Easing.out(Easing.cubic) }); }
    else sp.value = withTiming(0, { duration: 320, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(setSheetShown)(false); });
  }, [sheet]); // eslint-disable-line react-hooks/exhaustive-deps
  const sheetDim = useAnimatedStyle(() => ({ opacity: sp.value }));
  const sheetUp = useAnimatedStyle(() => ({ opacity: sp.value, transform: [{ translateY: (1 - sp.value) * 60 }] }));
  const create = () => {
    if (!account.listener) { router.push('/account'); return; }
    setSheet(true);
  };

  // Beside the side menu (tablet or computer, in the browser) only the playing song stays down here.
  if (fit.rail && !onWaves) return <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 10 }}><MiniPlayer /></View>;
  // Waves has its own bar (the way back to the music is at its top corner).
  if (onWaves) return <Animated.View pointerEvents={seeking ? 'none' : 'box-none'} style={[{ position: 'absolute', left: 0, right: 0, bottom: 0 }, cut, seeking && { bottom: -400 }]}><Animated.View pointerEvents="box-none" style={aside}><WavesBar inset={insets.bottom} /></Animated.View></Animated.View>;
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
      <Modal visible={sheetShown} transparent animationType="none" onRequestClose={() => setSheet(false)}>
        <Animated.View style={[{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }, sheetDim]}>
          <Pressable style={{ flex: 1 }} onPress={() => setSheet(false)} />
        </Animated.View>
        <Animated.View style={[sheetUp, { position: 'absolute', left: 10, right: 10, bottom: barTop(insets.bottom) + 10, borderRadius: 26, backgroundColor: colors.sheet, padding: 8 }]}>
          <Press onPress={() => { setSheet(false); router.push('/new-playlist'); }} scaleTo={0.98} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 14, padding: 12 }}>
            <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="musical-notes-outline" size={24} color={colors.text} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T weight="bold" size={16}>{t('playlistOption')}</T>
              <T muted size={13}>{t('playlistOptionHint')}</T>
            </View>
          </Press>
        </Animated.View>
        <Press onPress={() => setSheet(false)} scaleTo={0.9} style={{ position: 'absolute', bottom: insets.bottom + 8, alignSelf: 'center', width: 44, height: 44, borderRadius: 22, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="close" size={24} color={colors.text} />
        </Press>
      </Modal>
      <LinearGradient pointerEvents="none" colors={[clear(colors.bg, 0), clear(colors.bg, 0.6)]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: -30 }} />
      <MiniPlayer />
      <BottomBar live dark={!colors.theme} inset={insets.bottom} items={[
        // Settings › Content and display can hide the Create button, like Spotify.
        ...state.routes.filter((r) => !(r.name === 'create' && wavesOn) && !(r.name === 'waves' && !wavesOn)).map((route) => {
          const focused = state.routes[state.index]?.key === route.key; const [icon, iconOn] = ICONS[route.name] ?? ['w-circle', 'w-dot-on'];
          // Messages live in Waves › Inbox: a dot when one is unread.
          return { key: route.key, icon, iconOn, label: String(descriptors[route.key].options.title ?? route.name), on: focused, dot: route.name === 'waves' && Boolean(unread), onPress: () => (route.name === 'create' ? create() : !focused && navigateToTab(route.key)) } as BarItem;
        }),
        // Signed in as an artist: Studio sits with the tabs (browse and listen as usual, manage from here).
        ...(partner ? [{ key: 'studio', icon: 'w-grid', iconOn: 'w-grid-on', label: t('studioTab'), on: false, onPress: () => router.push('/panel') } as BarItem] : artistMode ? [{ key: 'studio', icon: 'w-bars', iconOn: 'w-bars', label: t('studioTab'), on: false, onPress: () => router.push('/studio') } as BarItem] : []),
      ]} />
    </View>
  );
}
