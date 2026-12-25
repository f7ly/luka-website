// What's behind the three lines on your profile: a panel that slides in from that side, with your tools, what's yours to
// make with, and the way to Settings and privacy. It closes with a tap beside it or a swipe back.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inWaves, useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';
import { ground } from '../lib/themes';

export function WaveMenu({ open, onClose, songs }: { open: boolean; onClose: () => void; /** An artist with trdds of their own. */ songs?: boolean }) {
  const { t, colors, rtl } = useSettings();
  const { listener: me } = useAccount();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = Math.min(width * 0.85, 360); const away = rtl ? -1 : 1;
  const [shown, setShown] = useState(false);
  const p = useSharedValue(0);
  useEffect(() => {
    if (open) { setShown(true); p.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) }); }
    else p.value = withTiming(0, { duration: 220, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(setShown)(false); });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const dim = useAnimatedStyle(() => ({ opacity: p.value }));
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - p.value) * wide * away }] }));
  const pull = Gesture.Pan().activeOffsetX([-14, 14]).failOffsetY([-14, 14])
    .onUpdate((e) => { p.value = 1 - Math.max(0, Math.min(1, (e.translationX * away) / wide)); })
    .onEnd((e) => { if (p.value < 0.65 || e.velocityX * away > 600) runOnJS(onClose)(); else p.value = withTiming(1, { duration: 160 }); });
  if (!shown || !me) return null;
  const go = (to: any) => () => { onClose(); setTimeout(() => router.push(to), 230); };
  const mine = me.artist ? inWaves(me.artist) : null;
  const qr = { pathname: '/wave-qr', params: mine ? { kind: 'artist', id: String(me.artist!.id), name: mine.name, username: mine.username || me.username || '', avatar: mine.avatar || '', verified: '1' } : { id: String(me.id), name: me.name, username: me.username || '', avatar: me.avatar || '' } };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const row = (icon: any, label: string, to: any) => (
    <Press key={label} onPress={go(to)} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 13, height: 50 }}>
      <Icon name={icon} size={22} /><T weight="medium" size={16} numberOfLines={1} style={{ flex: 1 }}>{label}</T><Icon name="chevron-forward" flip size={17} color={colors.muted} />
    </Press>
  );
  const title = (words: string) => <T muted size={14} style={{ marginTop: 14, marginBottom: 4 }}>{words}</T>;
  const line = <View style={{ height: 1, backgroundColor: colors.line, marginTop: 10 }} />;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' }, dim]}><Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={t('closeWord')} /></Animated.View>
        <GestureDetector gesture={pull}>
          <Animated.View accessibilityViewIsModal style={[{ position: 'absolute', top: 0, bottom: 0, [rtl ? 'left' : 'right']: 0, width: wide, backgroundColor: ground(colors, '#1c1c1e', colors.surface, 'surface') }, slide]}>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + 4, paddingBottom: insets.bottom + 20 }}>
              {title(t('personalTools'))}
              {row('notifications-outline', t('activity'), '/wave-activity')}
              {row('time-outline', t('activityCenter'), { pathname: '/wave-settings', params: { page: 'activity' } })}
              {row('archive-outline', t('storyArchive'), '/story-archive')}
              {row('cloud-download-outline', t('offlineWaves'), '/wave-offline')}
              {row('bookmark-outline', t('savedWaves'), { pathname: '/wave', params: { list: 'saved' } })}
              {row('qr-code-outline', t('qrCode'), qr)}
              {line}
              {title(t('creatorTools'))}
              {row('stats-chart-outline', t('wavesInsights'), '/wave-insights')}
              {row('albums-outline', t('managePosts'), { pathname: '/wave-settings', params: { page: 'manage' } })}
              {row('calendar-outline', t('scheduledWaves'), '/wave-scheduled')}
              {songs && me.artist ? <>
                {row('cloud-upload-outline', t('uploadTrdd'), { pathname: '/studio-track', params: { id: 'new' } })}
                {row('options-outline', t('studioTab'), '/studio')}
                {row('person-circle-outline', t('artistPageWord'), { pathname: '/artist', params: { id: String(me.artist.id) } })}
              </> : null}
              {line}
              <View style={{ height: 6 }} />
              {row('settings-outline', t('privacyTitle'), '/wave-settings')}
            </ScrollView>
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}
