// A message held down: it stays where it is with everything else dark, the emoji over it and what can be done under it.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Keyboard, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import type { Msg } from '../lib/social';
import type { Box } from './ChatMessage';
import { QUICK_REACTIONS } from './MessageParts';
import { Icon, Press, T } from './ui';
import type { MenuItem } from './WaveSheets';

const MORE = '😍 🥰 😘 🥹 😊 😁 😆 🤣 🤩 😎 🤔 🫡 😳 🙄 😴 🤯 😭 😤 😡 💀 👍 👎 🙌 🤝 🙏 💪 👀 🫶 🤍 💔 💯 🎉 ✨ ⭐ 🌹 🎧'.split(' ');
const ROW = 46, WIDE = 236, EMOJI = 56, GAP = 9;

export function MessageMenu({ held, line, onClose, onReact, items, children }: { held: { m: Msg; box: Box } | null; /** When it was sent, under it. */ line?: string; onClose: () => void; /** Left out: no emoji. */ onReact?: (emoji: string) => void; items: MenuItem[]; /** The message, drawn again. */ children: ReactNode }) {
  const { t, colors, rtl } = useSettings(); const insets = useSafeAreaInsets(); const { width: W, height: H } = useWindowDimensions();
  const go = useSharedValue(0); const [more, setMore] = useState(false); const root = useRef<any>(null); const [off, setOff] = useState({ x: 0, y: 0 });
  const open = Boolean(held);
  useEffect(() => {
    if (!open) return; Keyboard.dismiss(); setMore(false); go.value = 0; go.value = withTiming(1, { duration: 210, easing: Easing.out(Easing.cubic) });
    root.current?.measureInWindow?.((x: number, y: number) => setOff({ x: x || 0, y: y || 0 }));
    const back = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; }); return () => back.remove();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = insets.top + 8, foot = H - insets.bottom - 10; const box = held?.box || { x: 0, y: 0, w: 0, h: 0 }; const mine = Boolean(held?.m.mine);
  const parts = items.filter((x) => x.apart).length; const full = items.length * ROW + parts * 7; const lead = onReact ? EMOJI + GAP : 0; const under = line ? 17 + GAP : 0;
  // A tall one is drawn smaller, so the list under it always has its place.
  const room = foot - top - lead - under - GAP; const menu = Math.min(full, Math.max(ROW * 4, room - 60)); const k = Math.min(1, Math.max(0.3, (room - menu) / Math.max(1, box.h))); const h = box.h * k;
  const y = Math.max(top + lead, Math.min(box.y - off.y, foot - menu - under - GAP - h)); const from = box.y - off.y;
  const shade = useAnimatedStyle(() => ({ opacity: go.value })); const move = useAnimatedStyle(() => ({ transform: [{ translateY: (from - y) * (1 - go.value) }, { scale: 1 + (k - 1) * go.value }] as const }), [from, y, k]);
  const pop = useAnimatedStyle(() => ({ opacity: go.value, transform: [{ scale: 0.86 + 0.14 * go.value }] }));
  if (!held) return null;
  const chosen = held.m.reactions?.find((r) => r.mine)?.emoji; const edge = mine ? { right: W - (box.x - off.x) - box.w } : { left: box.x - off.x };
  const wide = 6 * 39 + 40 + 24; const emojiSide = mine ? { right: Math.max(8, Math.min(edge.right!, W - wide - 8)) } : { left: Math.max(8, Math.min(edge.left!, W - wide - 8)) };
  const pick = (e: string) => { onClose(); onReact?.(e); };
  return (
    <View ref={root} collapsable={false} style={{ position: 'absolute', top: 0, left: 0, width: W, height: H, zIndex: 50 }}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.dark ? 'rgba(0,0,0,0.78)' : 'rgba(255,255,255,0.82)' }, shade]}><Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('closeWord')} /></Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: y, ...edge, width: box.w, transformOrigin: mine ? 'top right' : 'top left' } as any, move]}>{children}</Animated.View>
      {onReact ? (
        <Animated.View style={[{ position: 'absolute', top: y - lead, ...emojiSide, height: EMOJI, borderRadius: EMOJI / 2, backgroundColor: colors.dark ? colors.raised : colors.sheet, flexDirection: 'row', alignItems: 'center', paddingLeft: 11, paddingRight: 8, transformOrigin: mine ? 'bottom right' : 'bottom left', ...(colors.dark ? {} : { boxShadow: '0px 6px 24px rgba(0,0,0,0.14)' }) } as any, pop]}>
          {QUICK_REACTIONS.map((e) => <Press key={e} haptic scaleTo={0.8} onPress={() => pick(e)} accessibilityLabel={e} style={{ width: 39, height: 44, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: chosen === e ? colors.inSheet : 'transparent' }}><T maxFontSizeMultiplier={1} style={{ fontSize: 28, lineHeight: 36 }}>{e}</T></Press>)}
          <Press onPress={() => setMore((x) => !x)} accessibilityLabel={t('more')} style={{ width: 40, height: 40, borderRadius: 20, marginLeft: 5, backgroundColor: colors.inSheet, alignItems: 'center', justifyContent: 'center' }}><Icon name={more ? 'w-close' : 'w-plus'} size={21} /></Press>
        </Animated.View>
      ) : null}
      <Animated.View style={[{ position: 'absolute', top: y + h + GAP, ...(mine ? { right: Math.max(8, edge.right!) } : { left: Math.max(8, Math.min(edge.left!, W - WIDE - 8)) }), alignItems: mine ? 'flex-end' : 'flex-start', gap: GAP, transformOrigin: mine ? 'top right' : 'top left' } as any, pop]}>
        {line ? <T weight="medium" muted size={13} maxFontSizeMultiplier={1.2} style={{ lineHeight: 17 }}>{line}</T> : null}
        <View style={{ width: more ? 300 : WIDE, maxHeight: menu, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.dark ? colors.raised : colors.sheet, ...(colors.dark ? {} : { boxShadow: '0px 10px 34px rgba(0,0,0,0.16)' }) } as any}>
          <ScrollView bounces={false} scrollEnabled={more || menu < full} showsVerticalScrollIndicator={false}>
            {more ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', padding: 6 }}>{MORE.map((e) => <Press key={e} haptic scaleTo={0.8} onPress={() => pick(e)} accessibilityLabel={e} style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: chosen === e ? colors.inSheet : 'transparent' }}><T maxFontSizeMultiplier={1} style={{ fontSize: 28, lineHeight: 36 }}>{e}</T></Press>)}</View>
              : items.map((x, i) => (
              <View key={x.label}>
                {x.apart ? <View style={{ height: 7, backgroundColor: colors.dark ? 'rgba(0,0,0,0.45)' : colors.band }} /> : null}
                <Press onPress={() => { onClose(); x.onPress(); }} scaleTo={0.98} accessibilityHint={x.hint} style={{ height: ROW, paddingHorizontal: 16, gap: 13, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', ...(i < items.length - 1 && !items[i + 1].apart ? { borderBottomWidth: 0.5, borderBottomColor: colors.line } : {}) }}>
                  <Icon name={x.icon} flip={x.icon === 'w-reply' || x.icon === 'w-forward' || x.icon === 'w-unsend'} size={22} color={x.danger ? colors.red : colors.text} />
                  <T weight="medium" size={16.5} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ flex: 1, textAlign: rtl ? 'right' : 'left', color: x.danger ? colors.red : colors.text }}>{x.label}</T>
                </Press>
              </View>
            ))}
          </ScrollView>
        </View>
      </Animated.View>
    </View>
  );
}
