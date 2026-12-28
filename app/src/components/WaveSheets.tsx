// Sheets shared by the wave post and edit screens: a bottom sheet, and the place picker.
import { afterGone } from '../lib/afterGone';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InSheet, useSettings } from '../lib/settings';
import { Switch } from './Switch';
import { Handle, Panel, SHADE, SHEET_ROUND } from './Panel';
import { Icon, Press, T } from './ui';

export type Vis = 'everyone' | 'followers' | 'friends' | 'me';

export function Sheet({ open, onClose, title, children, flush }: { /** What's in it keeps its own sides. */ flush?: boolean; open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  return (
    <Panel open={open} onClose={onClose} over={open ? <ToastHost /> : null} head={<T weight="bold" size={18} numberOfLines={2} style={{ textAlign: 'center', paddingTop: 13, paddingBottom: 10, paddingHorizontal: 24 }}>{title}</T>}>
      <View style={{ flexShrink: 1, paddingHorizontal: flush ? 0 : 18 }}>{children}</View>
    </Panel>
  );
}

/** Who can watch a wave: everyone, followers, or only you. */
export function VisibilityChoices({ value, onPick }: { value: Vis; onPick: (v: Vis) => void }) {
  const { t, colors, rtl } = useSettings();
  const options: [Vis, string, string, any][] = [
    ['everyone', t('everyone'), t('visEveryoneHint'), 'earth-outline'],
    ['followers', t('followersOnly'), t('visFollowersHint'), 'people-outline'],
    ['friends', t('closeFriends'), t('visFriendsHint'), 'star-outline'],
    ['me', t('onlyMe'), '', 'lock-closed-outline'],
  ];
  return (
    <>
      {options.map(([k, label, hint, icon]) => (
        <Press key={k} onPress={() => onPick(k)} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, paddingVertical: 13 }}>
          <Icon name={icon} size={21} />
          <View style={{ flex: 1, gap: 2 }}><T weight="medium" size={15}>{label}</T>{hint ? <T muted size={12}>{hint}</T> : null}</View>
          <Icon name={value === k ? 'radio-button-on' : 'radio-button-off'} size={22} color={value === k ? colors.brandInk : colors.faint} />
        </Press>
      ))}
    </>
  );
}

export type MenuItem = { /** A switch at its end; the sheet stays. `undefined` on: not known yet. */ onSwitch?: (on: boolean) => void; /** Starts another part of the list. */ apart?: boolean; icon?: any; label: string; onPress: () => void; danger?: boolean; hint?: string; on?: boolean };
/** A menu from the bottom: slides up, follows
 *  the finger down, and closes with a tap outside. `inside` when it's already over another sheet. */
export function MenuSheet({ open, onClose, title, items, inside, header, radio }: { /** One of these is chosen: a circle at the end of each. */ radio?: boolean; open: boolean; onClose: () => void; title?: string; items: MenuItem[]; inside?: boolean; /** Something over the rows. */ header?: React.ReactNode }) {
  const { colors, rtl, t } = useSettings();
  const insets = useSafeAreaInsets();
  const [shown, setShown] = useState(open);
  const kept = useRef(items); if (open) kept.current = items;
  const y = useSharedValue(600);
  const height = useSharedValue(400);
  // What's picked happens once the sheet is really gone (see afterGone.ts).
  const next = useRef(afterGone()).current;
  // (By the clock: its own movement stops in another app, or under a finger.)
  const leaving = useRef<any>(null);
  const gone = () => { setShown(false); next.closing(Boolean(inside) || Platform.OS !== 'ios'); };
  useEffect(() => {
    clearTimeout(leaving.current);
    if (open) { setShown(true); y.value = 600; y.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }); }
    else if (shown) { y.value = withTiming(600, { duration: 200, easing: Easing.in(Easing.cubic) }); leaving.current = setTimeout(gone, 210); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => onClose();
  const drag = Gesture.Pan().activeOffsetY(8)
    .onUpdate((e) => { y.value = Math.max(0, e.translationY); })
    .onEnd((e) => { if (e.translationY > height.value * 0.3 || e.velocityY > 800) runOnJS(close)(); else y.value = withTiming(0, { duration: 180 }); });
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, 400], [1, 0], Extrapolation.CLAMP) }));
  // (On the iPhone it says when it's gone, so it stays here, closed.)
  if (!shown && (inside || Platform.OS !== 'ios')) return null;
  const body = (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 60 }}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: SHADE }, shade]}><Pressable style={{ flex: 1 }} onPress={close} accessibilityRole="button" accessibilityLabel={t('closeWord')} /></Animated.View>
      <GestureDetector gesture={drag}>
        <Animated.View onLayout={(e) => { height.value = e.nativeEvent.layout.height; }} style={[{ position: 'absolute', left: 8, right: 8, bottom: Platform.OS === 'android' ? insets.bottom + 8 : 8 }, sheet]}>
          <View style={{ borderRadius: SHEET_ROUND, overflow: 'hidden', backgroundColor: colors.sheet, paddingBottom: 16 }}><InSheet>
          <Handle /><View style={{ height: 8 }} />
          {title ? <T muted size={13} numberOfLines={2} style={{ textAlign: 'center', paddingHorizontal: 24, paddingVertical: 8 }}>{title}</T> : null}
          {header}
          {kept.current.map((x) => (
            <Press key={x.label} scaleTo={0.98} accessibilityRole={x.onSwitch ? 'switch' : 'button'} accessibilityState={x.onSwitch ? { checked: Boolean(x.on) } : undefined} onPress={() => { if (x.onSwitch) { if (x.on !== undefined) x.onSwitch(!x.on); return; } next.then(x.onPress); onClose(); }} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, minHeight: 54, paddingVertical: 8 }}>
              {x.icon ? <Icon name={x.icon} size={25} color={x.danger ? colors.red : colors.text} /> : null}
              <View style={{ flex: 1, gap: 1 }}>
                <T weight="medium" size={17} style={{ color: x.danger ? colors.red : colors.text }}>{x.label}</T>
                {x.hint ? <T muted size={13}>{x.hint}</T> : null}
              </View>
              {x.onSwitch ? <View pointerEvents="none" style={{ opacity: x.on === undefined ? 0 : 1 }}><Switch value={Boolean(x.on)} /></View> : radio ? <Icon name={x.on ? 'radio-button-on' : 'radio-button-off'} size={24} color={x.on ? colors.text : colors.muted} /> : x.on ? <Icon name="checkmark" size={20} color={colors.solidInk} /> : null}
            </Press>
          ))}
          </InSheet></View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
  return inside ? body : <Modal visible={shown} transparent animationType="none" onRequestClose={close} onDismiss={next.gone}><GestureHandlerRootView style={{ flex: 1 }}>{body}</GestureHandlerRootView></Modal>;
}

/** The report reasons, for a menu. */
/** (`fake`: someone passing for another, for a whole account.) */
export const reportReasons = (t: (k: any) => string, send: (reason: string) => void, fake?: boolean): MenuItem[] => ([...(fake ? [['fake', 'reportFake']] as const : []), ['spam', 'reportSpam'], ['abuse', 'reportAbuse'], ['nudity', 'reportNudity'], ['violence', 'reportViolence'], ['rights', 'reportRights'], ['other', 'reportOther']] as const).map(([k, label]) => ({ label: t(label), onPress: () => send(k) }));

/** A short word that shows for a moment and goes by itself (Copied, Reported), in place of an alert. */
const hosts: ((text: string, done?: boolean) => void)[] = [];
/** `done`: with a tick before it. */
export const toast = (text: string, done?: boolean) => hosts[hosts.length - 1]?.(text, done);
export function ToastHost() {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(''); const [tick, setTick] = useState(false); const { rtl } = useSettings();
  const o = useSharedValue(0);
  const timer = useRef<any>(null);
  useEffect(() => {
    const say = (s: string, done?: boolean) => { setText(s); setTick(Boolean(done)); o.value = withTiming(1, { duration: 160 }); clearTimeout(timer.current); timer.current = setTimeout(() => { o.value = withTiming(0, { duration: 260 }); }, 1700); };
    // The newest one on screen speaks (a sheet's own, over the page's).
    hosts.push(say);
    return () => { const i = hosts.indexOf(say); if (i >= 0) hosts.splice(i, 1); clearTimeout(timer.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: (1 - o.value) * -10 }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: insets.top + 54, left: 30, right: 30, alignItems: 'center', zIndex: 999 }, style]}>
      {text ? <View style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 22, backgroundColor: 'rgba(40,40,42,0.96)', flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 9 }}>{tick ? <Icon name="w-check-circle" size={20} color="#fff" /> : null}<T weight="bold" size={14} style={{ color: '#fff', textAlign: 'center', flexShrink: 1 }}>{text}</T></View> : null}
    </Animated.View>
  );
}

/** A row that scrolls sideways and starts where reading starts: in Arabic, at the right end. */
export function RowScroll({ children, ...rest }: ComponentProps<typeof ScrollView>) {
  const { rtl } = useSettings();
  const ref = useRef<any>(null);
  const placed = useRef(false);
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} {...rest} style={[{ flexGrow: 0 }, rest.style]}
      onContentSizeChange={(w) => { if (rtl && w && !placed.current) { ref.current?.scrollToEnd({ animated: false }); setTimeout(() => { placed.current = true; }, 400); } }}>{children}</ScrollView>
  );
}
