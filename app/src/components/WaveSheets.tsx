// Sheets shared by the wave post and edit screens: a bottom sheet, and the place picker.
import { useAccount } from '../lib/account';
import { afterGone } from '../lib/afterGone';
import { api } from '../lib/api';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import { Glass, Icon, liquid, Press, T } from './ui';

type Vis = 'everyone' | 'followers' | 'friends' | 'me';

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const { colors } = useSettings();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingHorizontal: 18, paddingTop: 10, paddingBottom: insets.bottom + 14 }}>
          <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.faint, marginBottom: 10 }} />
          <T weight="bold" size={16} style={{ textAlign: 'center', marginBottom: 8 }}>{title}</T>
          {children}
        </View>
      </KeyboardAvoidingView>
      {open ? <ToastHost /> : null}
    </Modal>
  );
}

export function LocationPicker({ value, recent, onPick }: { value: string; recent: string[]; onPick: (v: string) => void }) {
  const { t, colors, font } = useSettings();
  const [q, setQ] = useState(value);
  const { token } = useAccount(); const [near, setNear] = useState<{ here: string[]; places: { name: string; n: number }[] }>({ here: [], places: [] });
  useEffect(() => { const id = setTimeout(() => { api<typeof near>('/api/app/w/places?q=' + encodeURIComponent(q.trim()), { token }).then(setNear).catch(() => {}); }, q ? 260 : 0); return () => clearTimeout(id); }, [q, token]);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 42, borderRadius: 8, backgroundColor: colors.surface }}>
        <Icon name="search" size={16} color={colors.faint} />
        <TextInput autoFocus value={q} onChangeText={setQ} placeholder={t('searchLocation')} placeholderTextColor={colors.faint} returnKeyType="done" onSubmitEditing={() => onPick(q.trim())}
          style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15 } as any} />
      </View>
      {q.trim() ? (
        <Press onPress={() => onPick(q.trim())} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
          <Icon name="location" size={18} color={colors.brandInk} /><T weight="bold" size={15}>{q.trim()}</T>
        </Press>
      ) : null}
      {recent.filter((p) => !q || p.toLowerCase().includes(q.toLowerCase())).map((p) => (
        <Press key={p} onPress={() => onPick(p)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
          <Icon name="time-outline" size={18} /><T size={15}>{p}</T>
        </Press>
      ))}
      {near.here.concat(near.places.map((p) => p.name)).filter((p) => !recent.includes(p) && p !== q.trim()).slice(0, 10).map((p) => (
        <Press key={'n' + p} onPress={() => onPick(p)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
          <Icon name={near.here.includes(p) ? 'navigate-outline' : 'location-outline'} size={18} /><T size={15} style={{ flex: 1 }}>{p}</T>
        </Press>
      ))}
      {value ? <Press onPress={() => onPick('')} style={{ paddingVertical: 10 }}><T weight="bold" size={14} style={{ color: colors.red }}>{t('removeLocation')}</T></Press> : null}
    </View>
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

/** Apple's own grey over glass: the same on light and dark. */
const FILL = 'rgba(120,120,128,0.32)';
export type MenuItem = { icon?: any; label: string; onPress: () => void; danger?: boolean; hint?: string; on?: boolean };
/** A menu from the bottom on Apple's Liquid Glass, floating off the edges like the sheets of iOS 26: slides up, follows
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
  const gone = () => { setShown(false); next.closing(Boolean(inside) || Platform.OS !== 'ios'); };
  useEffect(() => {
    if (open) { setShown(true); y.value = 600; y.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }); }
    else if (shown) y.value = withTiming(600, { duration: 200, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(gone)(); });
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
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: liquid ? 'rgba(0,0,0,0.2)' : 'rgba(0,0,0,0.35)' }, shade]}><Pressable style={{ flex: 1 }} onPress={close} /></Animated.View>
      <GestureDetector gesture={drag}>
        <Animated.View onLayout={(e) => { height.value = e.nativeEvent.layout.height; }} style={[{ position: 'absolute', left: 8, right: 8, bottom: Platform.OS === 'android' ? insets.bottom + 8 : 8 }, sheet]}>
          <Glass radius={36} intensity={90} style={{ paddingTop: 7, paddingBottom: 16, ...(Platform.OS === 'android' ? { backgroundColor: colors.bg } : {}) }}>
          <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: FILL, marginBottom: 6 }} />
          {title ? <T muted size={13} numberOfLines={2} style={{ textAlign: 'center', paddingHorizontal: 24, paddingVertical: 8 }}>{title}</T> : null}
          {header}
          {kept.current.map((x) => (
            <Press key={x.label} scaleTo={0.98} onPress={() => { next.then(x.onPress); onClose(); }} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, minHeight: 52, paddingVertical: 8 }}>
              {x.icon ? <Icon name={x.icon} size={22} color={x.danger ? colors.red : colors.text} /> : null}
              <View style={{ flex: 1, gap: 1 }}>
                <T weight="medium" size={16} style={{ color: x.danger ? colors.red : colors.text }}>{x.label}</T>
                {x.hint ? <T muted size={12}>{x.hint}</T> : null}
              </View>
              {radio ? <Icon name={x.on ? 'radio-button-on' : 'radio-button-off'} size={24} color={x.on ? colors.text : colors.muted} /> : x.on ? <Icon name="checkmark" size={20} color={colors.solidInk} /> : null}
            </Press>
          ))}
          <Press onPress={close} style={{ marginTop: 8, marginHorizontal: 16, height: 50, borderRadius: 25, backgroundColor: FILL, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={16}>{t('cancel')}</T></Press>
          </Glass>
        </Animated.View>
      </GestureDetector>
    </View>
  );
  return inside ? body : <Modal visible={shown} transparent animationType="none" onRequestClose={close} onDismiss={next.gone}><GestureHandlerRootView style={{ flex: 1 }}>{body}</GestureHandlerRootView></Modal>;
}

/** The report reasons, for a menu. */
export const reportReasons = (t: (k: any) => string, send: (reason: string) => void): MenuItem[] => ([['spam', 'reportSpam'], ['abuse', 'reportAbuse'], ['nudity', 'reportNudity'], ['violence', 'reportViolence'], ['rights', 'reportRights'], ['other', 'reportOther']] as const).map(([k, label]) => ({ label: t(label), onPress: () => send(k) }));

/** A short word that shows for a moment and goes by itself (Copied, Reported), in place of an alert. */
const hosts: ((text: string) => void)[] = [];
export const toast = (text: string) => hosts[hosts.length - 1]?.(text);
export function ToastHost() {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const o = useSharedValue(0);
  const timer = useRef<any>(null);
  useEffect(() => {
    const say = (s: string) => { setText(s); o.value = withTiming(1, { duration: 160 }); clearTimeout(timer.current); timer.current = setTimeout(() => { o.value = withTiming(0, { duration: 260 }); }, 1700); };
    // The newest one on screen speaks (a sheet's own, over the page's).
    hosts.push(say);
    return () => { const i = hosts.indexOf(say); if (i >= 0) hosts.splice(i, 1); clearTimeout(timer.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: (1 - o.value) * -10 }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: insets.top + 54, left: 30, right: 30, alignItems: 'center', zIndex: 999 }, style]}>
      {text ? <View style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 22, backgroundColor: 'rgba(40,40,42,0.96)' }}><T weight="bold" size={14} style={{ color: '#fff', textAlign: 'center' }}>{text}</T></View> : null}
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
