// A menu growing out of a word at the top of the page like Instagram's.
import { Fragment, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import type { IconName } from './icons';
import { Icon, Press, T } from './ui';

export type GlassItem = { icon: IconName; label: string; on?: boolean; danger?: boolean; /** A line over it: another kind of thing starts here. */ line?: boolean; onPress: () => void };

export function GlassMenu({ open, onClose, top, from, items, wide: WIDE = 208, scheme = 'dark', page }: { /** On a page of the app's: it wears the theme too. */ page?: boolean; /** Dark over a video; on a page, the app's own look. */ scheme?: 'dark' | 'light'; wide?: number; open: boolean; onClose: () => void; top: number; /** The word it comes from: its left and its width on the page. */ from: { x: number; width: number }; items: GlassItem[] }) {
  const { t, rtl, colors } = useSettings(); const own = page && colors.theme;
  const { width, height } = useWindowDimensions();
  const [shown, setShown] = useState(open);
  const p = useSharedValue(0);
  useEffect(() => {
    if (open) { setShown(true); p.value = withSpring(1, { damping: 19, stiffness: 280, mass: 0.8 }); }
    else if (shown) p.value = withTiming(0, { duration: 150, easing: Easing.in(Easing.quad) }, (done) => { if (done) runOnJS(setShown)(false); });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const left = Math.max(10, Math.min(width - WIDE - 10, rtl ? from.x + from.width + 26 - WIDE : from.x - 26));
  const middle = from.x + from.width / 2 - left - WIDE / 2;
  const ink = own ? colors.text : scheme === 'dark' ? '#fff' : '#111'; const red = ink;
  const whole = items.length * 48 + 12 + items.filter((x) => x.line).length * 13;
  const tall = Math.min(whole, height - top - 30); // more than fits: it scrolls
  const look = useAnimatedStyle(() => { const s = 0.12 + 0.88 * p.value; return { opacity: Math.min(1, p.value * 3), transform: [{ translateX: middle * (1 - s) }, { translateY: (-tall / 2) * (1 - s) }, { scale: s }] as any }; }, [middle, tall]);
  if (!shown) return null;
  return (
    <View pointerEvents={open ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { zIndex: 30 }]}>
      <Pressable onPress={onClose} accessibilityLabel={t('closeWord')} style={StyleSheet.absoluteFill} />
      <Animated.View style={[{ position: 'absolute', top, left, width: WIDE }, look]}>
        <View style={{ paddingVertical: 6, borderRadius: 26, overflow: 'hidden', backgroundColor: own || page ? colors.sheet : scheme === 'dark' ? '#17181c' : '#ffffff', boxShadow: '0px 10px 30px rgba(0,0,0,0.28)' }}>
          <ScrollView style={{ maxHeight: tall - 12 }} scrollEnabled={whole > tall} bounces={false} showsVerticalScrollIndicator={false}>{items.map((x) => (<Fragment key={x.label}>
            {x.line ? <View style={{ height: 1, marginVertical: 6, marginHorizontal: 18, backgroundColor: own ? colors.line : scheme === 'dark' ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.1)' }} /> : null}
            <Press scaleTo={0.97} accessibilityState={{ selected: x.on }} onPress={() => { onClose(); x.onPress(); }} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 13, paddingHorizontal: 18, height: 48 }}>
              <Icon name={x.icon} size={22} color={x.danger ? red : ink} />
              <T weight="medium" size={16.5} numberOfLines={1} style={{ flex: 1, color: x.danger ? red : ink }}>{x.label}</T>
              {x.on ? <Icon name="checkmark" size={18} color={ink} /> : null}
            </Press>
          </Fragment>))}</ScrollView>
        </View>
      </Animated.View>
    </View>
  );
}
