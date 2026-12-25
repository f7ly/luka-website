// A theme up close: a sheet in its own colours with your chats wearing it, and the button that puts it on the app.
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { coloursOf, useSettings, Wearing } from '../lib/settings';
import { ago, useInbox } from '../lib/social';
import { Backdrop } from './Backdrop';
import { Count, InboxRow, InboxShapes } from './InboxRow';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

/** The chats as they'd look: yours, as they are now. */
function Chats({ height }: { height: number }) {
  const { colors, t, rtl } = useSettings();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const threads = (useInbox() || []).slice(0, 5);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height, borderRadius: 26, overflow: 'hidden', backgroundColor: colors.bg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line }}>
      <Backdrop colors={colors} />
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 14 }}>
        <Icon name="options-outline" size={20} />
        <T weight="bold" size={19} style={{ flex: 1, textAlign: 'center' }}>{t('messages')}</T>
        <Icon name="create-outline" size={20} />
      </View>
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 8, height: 38, marginHorizontal: 16, marginTop: 12, marginBottom: 4, paddingHorizontal: 13, borderRadius: 19, backgroundColor: colors.raised }}>
        <Icon name="search" size={16} color={colors.muted} /><T muted size={14}>{t('searchMessages')}</T>
      </View>
      <View style={{ flex: 1, paddingHorizontal: 16, overflow: 'hidden' }}>
        {threads.length ? threads.map((x) => (
          <InboxRow key={x.person.id} title={x.person.name} bold={x.unread > 0} onPress={() => {}} face={<Avatar name={x.person.name} uri={x.person.avatar || undefined} size={52} />}
            marks={x.person.verified ? <VerifiedBadge tone={x.person.verified} size={14} owner={x.person.owner} /> : null}
            line={(x.mine ? t('youWord') + ': ' : '') + (x.media || x.story || x.trackId ? '🎵' : x.body) + ' · ' + ago(x.at)} end={x.unread ? <Count n={x.unread} /> : <Icon name="camera-outline" size={23} color={colors.muted} />} />
        )) : <InboxShapes />}
      </View>
      <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-around', height: 50, marginHorizontal: 16, marginBottom: 12, borderRadius: 25, backgroundColor: colors.raised }}>
        <Icon name="home-outline" size={21} /><Icon name="people-outline" size={21} />
        <View style={{ width: 24, height: 24, borderRadius: 8, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={18} color="#fff" /></View>
        <Icon name="chatbubble-ellipses" size={21} color={colors.brandInk} /><Icon name="person-outline" size={21} />
      </View>
    </View>
  );
}

export function ThemeSheet({ id, name, onClose, onWear }: { /** Which one; null: closed. */ id: string | null; name: string; onClose: () => void; /** After the sheet has gone. */ onWear: (id: string) => void }) {
  const { phone, t } = useSettings();
  const { height: H } = useWindowDimensions(); const insets = useSafeAreaInsets();
  const [shown, setShown] = useState<{ id: string; name: string } | null>(null);
  const y = useSharedValue(H); const from = useSharedValue(0);
  const gone = (then?: string) => { setShown(null); onClose(); if (then) onWear(then); };
  const leave = (then?: string) => { y.value = withTiming(H, { duration: 240, easing: Easing.in(Easing.quad) }, (done) => { if (done) runOnJS(gone)(then); }); };
  useEffect(() => { if (id) { setShown({ id, name }); y.value = H; y.value = withSpring(0, { damping: 28, stiffness: 260, mass: 0.9 }); } }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const drag = Gesture.Pan().activeOffsetY([-8, 8]).failOffsetX([-18, 18])
    .onStart(() => { from.value = y.value; })
    .onUpdate((e) => { const n = from.value + e.translationY; y.value = n < 0 ? -Math.sqrt(-n) * 2 : n; })
    .onEnd((e) => { if (y.value > 120 || e.velocityY > 900) runOnJS(leave)(); else y.value = withSpring(0, { damping: 28, stiffness: 260, mass: 0.9 }); });
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const shade = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.max(0, y.value) / H) }));
  if (!shown) return null;
  const colors = coloursOf(shown.id, phone);
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 20 }]} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.5)' }, shade]}><Pressable style={{ flex: 1 }} onPress={() => leave()} accessibilityRole="button" accessibilityLabel={t('closeWord')} /></Animated.View>
      <Wearing colors={colors}>
        <GestureDetector gesture={drag}>
          <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: colors.surface, paddingHorizontal: 18, paddingBottom: insets.bottom + 14 }, sheet]}>
            {/* Pulled up past its place, there's no gap under it. */}
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: -60, height: 60, backgroundColor: colors.surface }} />
            <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: colors.faint, marginTop: 9 }} />
            <T weight="bold" size={20} style={{ textAlign: 'center', marginTop: 12, marginBottom: 14 }}>{shown.name}</T>
            <View style={{ width: '100%', maxWidth: 420, gap: 16 }}>
              <Chats height={Math.min(470, H - insets.top - insets.bottom - 230)} />
              <Press haptic onPress={() => leave(shown.id)} scaleTo={0.97} style={{ height: 54, borderRadius: 27, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" size={17} style={{ color: colors.solidText }}>{t('wearTheme')}</T>
              </Press>
            </View>
          </Animated.View>
        </GestureDetector>
      </Wearing>
    </View>
  );
}
