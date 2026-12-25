// Bottom tabs like Spotify's: a dark fade with Home, Search, Your Library and Create,
// and the playing song's bar sitting just above.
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
import { useSettings } from '../lib/settings';
import type { IconName } from './icons';
import { TabIcon } from './Moving';
import { MiniPlayer } from './MiniPlayer';
import { WavesBar } from './WavesBar';
import { sideAt, UNDER } from '../lib/wavesNav';
import { Glass, Icon, liquid, Press, T } from './ui';
import { clear } from '../lib/themes';

const ICONS: Record<string, [IconName, IconName]> = {
  index: ['home', 'home-outline'],
  search: ['search', 'search-outline'],
  library: ['library', 'library-outline'],
  create: ['add', 'add'],
  waves: ['pulse', 'pulse-outline'],
};

// LuKa Waves: on the phones and the web.
export const wavesOn = true;

export function TabBar({ state, descriptors, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  // It stands over every page, so a maker's profile coming in "over" it is its right side cut away as far as the profile has come.
  const { width: across } = useWindowDimensions();
  const cut = useAnimatedStyle(() => ({ transform: [{ translateX: -sideAt.value * across }], overflow: sideAt.value > 0 ? 'hidden' : 'visible' }));
  const aside = useAnimatedStyle(() => ({ transform: [{ translateX: sideAt.value * across * (1 - UNDER) }] }));
  const { colors, rtl, t, flags } = useSettings();
  const account = useAccount();
  const artistMode = account.asArtist && Boolean(account.listener?.artist);
  const unread = useUnread(); const fit = useFit();
  const onWaves = state.routes[state.index]?.name === 'waves';
  // Over the Waves videos the tabs are white on black, like TikTok.
  const on1 = onWaves ? '#fff' : colors.text;
  const off1 = onWaves ? 'rgba(255,255,255,0.6)' : colors.muted;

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
  if (onWaves) return <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0 }, cut]}><Animated.View pointerEvents="box-none" style={aside}><WavesBar inset={insets.bottom} /></Animated.View></Animated.View>;
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
      {onWaves ? null : <LinearGradient
        // Like Spotify: content fades out above the song bar and nothing shows through behind the tabs.
        colors={[clear(colors.bg, 0), clear(colors.bg, colors.dark ? 0.85 : 0.9), colors.bg, colors.bg]}
        locations={[0, 0.28, 0.52, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: -36 }}
        pointerEvents="none"
      />}
      <Modal visible={sheetShown} transparent animationType="none" onRequestClose={() => setSheet(false)}>
        <Animated.View style={[{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }, sheetDim]}>
          <Pressable style={{ flex: 1 }} onPress={() => setSheet(false)} />
        </Animated.View>
        <Animated.View style={[sheetUp, { position: 'absolute', left: 10, right: 10, bottom: insets.bottom + 64, borderRadius: 16, backgroundColor: colors.raised, padding: 8 }]}>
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
      {onWaves ? null : <MiniPlayer />}
      {/* iOS 26: the tabs sit on Apple's Liquid Glass, floating above the content. */}
      {liquid ? (
        <Glass radius={32} interactive style={{ marginHorizontal: 16, marginBottom: Math.max(insets.bottom - 12, 8) }}>
          <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', paddingVertical: 6 }}>
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          // Settings › Content and display can hide the Create button, like Spotify.
          if (route.name === 'create' && (!flags.createButton || wavesOn)) return null;
          if (route.name === 'waves' && !wavesOn) return null;
          const [on, off] = ICONS[route.name] ?? ['ellipse', 'ellipse-outline'];
          const label = String(descriptors[route.key].options.title ?? route.name);
          return (
            <Press haptic
              key={route.key}
              style={{ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4 }}
              scaleTo={0.86}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              onPress={() => (route.name === 'create' ? create() : !focused && navigateToTab(route.key))}
            >
              <View>
                <TabIcon on={focused} name={on} off={off} size={route.name === 'create' ? 28 : 25} color={focused ? on1 : off1} />
                {/* Messages live in Waves › Inbox: a dot when one is unread. */}
                {route.name === 'waves' && unread && !focused ? <View pointerEvents="none" style={{ position: 'absolute', top: -1, right: -4, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.brand }} /> : null}
              </View>
              <T size={10} weight={focused ? 'bold' : 'regular'} style={{ textAlign: 'center', color: focused ? on1 : off1 }}>{label}</T>
            </Press>
          );
        })}
        {/* Signed in as an artist: Studio sits with the tabs (browse and listen as usual, manage from here). */}
        {artistMode ? (
          <Press haptic style={{ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4 }} scaleTo={0.86} accessibilityRole="button" onPress={() => router.push('/studio')}>
            <Icon name="stats-chart-outline" size={24} color={off1} />
            <T size={10} weight="regular" style={{ textAlign: 'center', color: off1 }}>{t('studioTab')}</T>
          </Press>
        ) : null}
          </View>
        </Glass>
      ) : (
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', paddingTop: 6, paddingBottom: Math.max(insets.bottom - 6, 8), backgroundColor: onWaves ? '#000' : 'transparent' }}>
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          // Settings › Content and display can hide the Create button, like Spotify.
          if (route.name === 'create' && (!flags.createButton || wavesOn)) return null;
          if (route.name === 'waves' && !wavesOn) return null;
          const [on, off] = ICONS[route.name] ?? ['ellipse', 'ellipse-outline'];
          const label = String(descriptors[route.key].options.title ?? route.name);
          return (
            <Press haptic
              key={route.key}
              style={{ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4 }}
              scaleTo={0.86}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              onPress={() => (route.name === 'create' ? create() : !focused && navigateToTab(route.key))}
            >
              <View>
                <TabIcon on={focused} name={on} off={off} size={route.name === 'create' ? 28 : 25} color={focused ? on1 : off1} />
                {/* Messages live in Waves › Inbox: a dot when one is unread. */}
                {route.name === 'waves' && unread && !focused ? <View pointerEvents="none" style={{ position: 'absolute', top: -1, right: -4, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.brand }} /> : null}
              </View>
              <T size={10} weight={focused ? 'bold' : 'regular'} style={{ textAlign: 'center', color: focused ? on1 : off1 }}>{label}</T>
            </Press>
          );
        })}
        {/* Signed in as an artist: Studio sits with the tabs (browse and listen as usual, manage from here). */}
        {artistMode ? (
          <Press haptic style={{ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4 }} scaleTo={0.86} accessibilityRole="button" onPress={() => router.push('/studio')}>
            <Icon name="stats-chart-outline" size={24} color={off1} />
            <T size={10} weight="regular" style={{ textAlign: 'center', color: off1 }}>{t('studioTab')}</T>
          </Press>
        ) : null}
      </View>
      )}
    </View>
  );
}
