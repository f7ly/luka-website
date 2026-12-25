// Search filters, like TikTok's: the order, how long ago, and only ones not watched yet.
import { useEffect, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import { Press, T } from './ui';

export type Filters = { sort: '' | 'likes' | 'new'; days: number; fresh: boolean };

export function SearchFilters({ open, value, onClose, onChange }: { open: boolean; value: Filters; onClose: () => void; onChange: (f: Filters) => void }) {
  const { t, colors, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const [shown, setShown] = useState(open);
  const y = useSharedValue(500);
  useEffect(() => {
    if (open) { setShown(true); y.value = 500; y.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }); }
    else if (shown) y.value = withTiming(500, { duration: 200, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(setShown)(false); });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const drag = Gesture.Pan().activeOffsetY(8).onUpdate((e) => { y.value = Math.max(0, e.translationY); })
    .onEnd((e) => { if (e.translationY > 90 || e.velocityY > 800) runOnJS(onClose)(); else y.value = withTiming(0, { duration: 180 }); });
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, 400], [1, 0], 'clamp') }));
  if (!shown) return null;
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const group = (title: string, items: [string, boolean, Partial<Filters>][]) => (
    <View style={{ gap: 10 }}>
      <T weight="bold" size={14} muted>{title}</T>
      <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8 }}>
        {items.map(([label, on, patch]) => (
          <Press key={label} onPress={() => onChange({ ...value, ...patch })} style={{ paddingHorizontal: 16, height: 38, borderRadius: 19, justifyContent: 'center', backgroundColor: on ? colors.solid : colors.raised }}>
            <T weight="bold" size={13} style={{ color: on ? colors.solidText : colors.text }}>{label}</T>
          </Press>
        ))}
      </View>
    </View>
  );
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' }, shade]}><Pressable style={{ flex: 1 }} onPress={onClose} /></Animated.View>
        <GestureDetector gesture={drag}>
          <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, paddingTop: 8, paddingBottom: insets.bottom + 18, gap: 20 }, sheet]}>
            <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.faint }} />
            <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'center' }}>
              <T weight="bold" size={18}>{t('filterWord')}</T>
              <Press onPress={() => onChange({ sort: '', days: 0, fresh: false })} hitSlop={10}><T weight="bold" size={14} style={{ color: colors.red }}>{t('resetWord')}</T></Press>
            </View>
            {group(t('sortBy'), [[t('sortTop'), !value.sort, { sort: '' }], [t('sortLikes'), value.sort === 'likes', { sort: 'likes' }], [t('sortNew'), value.sort === 'new', { sort: 'new' }]])}
            {group(t('datePosted'), [[t('dateAll'), !value.days, { days: 0 }], [t('dateDay'), value.days === 1, { days: 1 }], [t('dateWeek'), value.days === 7, { days: 7 }], [t('dateMonth'), value.days === 30, { days: 30 }]])}
            {group(t('watchedWord'), [[t('watchAll'), !value.fresh, { fresh: false }], [t('watchNew'), value.fresh, { fresh: true }]])}
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}
