// The like and save buttons down a wave's side, what comes up once it's saved, and the faces of whoever liked a wave of
// yours floating up over it.
import { router } from 'expo-router';
import { memo, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOutDown, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { LIKED } from '../lib/theme';
import type { Wave } from '../lib/waves';
import { Avatar, Icon, Press, T } from './ui';

const WHITE = 'rgba(255,255,255,0.94)'; const SPARK = '#fff';
/** Under the shape itself. A browser would draw it under the whole square, so there it's asked for another way. */
export const shadow = (Platform.OS === 'web' ? { filter: 'drop-shadow(0px 1px 2.5px rgba(0,0,0,0.3))' } : { shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } }) as any;
const Under = ({ label }: { label: string }) => <T weight="semi" size={13} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: '#fff', lineHeight: 17, marginTop: 1, textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 2 }}>{label}</T>;

/** Turned on, the heart jumps up bigger, comes down past its place smaller, and settles. */
export function LikeButton({ on, label, says, onPress }: { on: boolean; label: string; says: string; onPress: () => void }) {
  const y = useSharedValue(0); const s = useSharedValue(1); const was = useRef(on);
  useEffect(() => {
    const now = on && !was.current; was.current = on;
    if (now) {
      y.value = withSequence(withTiming(-10, { duration: 100, easing: Easing.out(Easing.quad) }), withTiming(4, { duration: 140, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 130, easing: Easing.out(Easing.quad) }));
      s.value = withSequence(withTiming(1.16, { duration: 100, easing: Easing.out(Easing.quad) }), withTiming(0.88, { duration: 140, easing: Easing.inOut(Easing.quad) }), withTiming(1, { duration: 130, easing: Easing.out(Easing.quad) }));
    } else if (!on) { y.value = withTiming(0, { duration: 100 }); s.value = withTiming(1, { duration: 100 }); }
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }, { scale: s.value }] as any }));
  return (
    <Press haptic onPress={onPress} scaleTo={0.94} accessibilityLabel={says + ' ' + label} accessibilityState={{ selected: on }} style={{ alignItems: 'center', width: 68, height: 64 }}>
      <Animated.View style={[{ height: 37, alignItems: 'center', justifyContent: 'center' }, shadow, look]}><Icon name="w-heart-on" size={37} color={on ? LIKED : WHITE} /></Animated.View>
      <Under label={label} />
    </Press>
  );
}

const DOTS = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2 + 0.3);
/** Turned on, the bookmark fills as a disc behind it opens into a ring that thins away, with a few sparks. */
export function SaveButton({ on, label, says, onPress }: { on: boolean; label: string; says: string; onPress: () => void }) {
  const p = useSharedValue(1); const was = useRef(on);
  useEffect(() => { const now = on && !was.current; was.current = on; if (now) { p.value = 0; p.value = withTiming(1, { duration: 330, easing: Easing.linear }); } }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const mark = useAnimatedStyle(() => { const k = Math.min(1, p.value / 0.32); return { transform: [{ scaleX: 1.1 - 0.1 * k }, { scaleY: 0.82 + 0.18 * k }] as any }; });
  const ring = useAnimatedStyle(() => {
    const v = p.value; const r = v < 0.2 ? 9 + v * 30 : 15 + (v - 0.2) * 3.2;
    const thick = v < 0.2 ? r : v < 0.32 ? r - ((v - 0.2) / 0.12) * (r - 3.6) : 3.6 * Math.pow(1 - (v - 0.32) / 0.68, 1.6);
    return { width: r * 2, height: r * 2, borderRadius: r, borderWidth: Math.max(0, thick), opacity: v >= 1 ? 0 : 1 };
  });
  return (
    <Press haptic onPress={onPress} scaleTo={0.94} accessibilityLabel={says + ' ' + label} accessibilityState={{ selected: on }} style={{ alignItems: 'center', width: 68, height: 64 }}>
      <View style={{ width: 56, height: 37, alignItems: 'center', justifyContent: 'center' }}>
        <View pointerEvents="none" style={{ position: 'absolute', width: 56, height: 36, alignItems: 'center', justifyContent: 'center' }}><Animated.View style={[{ borderColor: SPARK }, ring]} /></View>
        {DOTS.map((a, i) => <Spark key={i} p={p} angle={a} big={i % 2 === 0} />)}
        <Animated.View style={[shadow, mark]}><Icon name={on ? 'w-save-on' : 'w-save'} size={35} color={WHITE} /></Animated.View>
      </View>
      <Under label={label} />
    </Press>
  );
}
function Spark({ p, angle, big }: { p: { value: number }; angle: number; big: boolean }) {
  const look = useAnimatedStyle(() => { const v = p.value; const r = 15 + v * 6; return { opacity: v < 0.18 || v >= 1 ? 0 : 1 - Math.max(0, (v - 0.6) / 0.4), transform: [{ translateX: Math.cos(angle) * r }, { translateY: Math.sin(angle) * r }] as any }; });
  const d = big ? 2.4 : 1.6;
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 28 - d / 2, top: 18 - d / 2, width: d, height: d, borderRadius: d, backgroundColor: SPARK }, look]} />;
}

/** "Saved · View", over the name for three seconds. */
export function SavedBar({ bottom, onView }: { bottom: number; onView: () => void }) {
  const { t, rtl } = useSettings();
  return (
    <Animated.View entering={FadeInDown.duration(180).withInitialValues({ transform: [{ translateY: 18 }] })} exiting={FadeOutDown.duration(150)} style={{ position: 'absolute', left: 8, right: 8, bottom, height: 50, borderRadius: 12, backgroundColor: '#3a3a3c', flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', paddingHorizontal: 16, gap: 9, zIndex: 30 }}>
      <Icon name="checkmark-circle" size={21} color="#fff" />
      <T weight="medium" size={15.5} style={{ color: '#fff', flex: 1, textAlign: rtl ? 'right' : 'left' }}>{t('savedShort')}</T>
      <Press onPress={onView} hitSlop={14} accessibilityLabel={t('viewWord')} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 3 }}>
        <T weight="medium" size={15.5} style={{ color: '#fff' }}>{t('viewWord')}</T><Icon name="chevron-forward" flip size={16} color="#fff" />
      </Press>
    </Animated.View>
  );
}

export type Liker = { id: number; artistId?: number; name: string; username: string; avatar: string; verified?: boolean; at: string; me: boolean; following: boolean; here: boolean };
export const likersOf = (id: number, token: string | null, skip = 0, limit = 40) => api<{ total: number; items: Liker[]; more: boolean }>(`/api/app/w/waves/${id}/likers?skip=${skip}&limit=${limit}`, { token });

const RISE = 190, SPEED = 40, APART = 1550, HOLD = 800;
/** One after another, the newest first, each with a heart on its picture: they come in by the name, rise and fade. */
export const LikerFaces = memo(function LikerFaces({ wave, active, bottom }: { wave: Wave; active: boolean; bottom: number }) {
  const { token } = useAccount();
  const { rtl } = useSettings();
  const [people, setPeople] = useState<Liker[]>([]);
  const [up, setUp] = useState<{ key: number; who: Liker; first: boolean }[]>([]);
  const next = useRef(0); const shown = useRef(up); shown.current = up;
  // Asked again when its likes move, so a new one joins in.
  useEffect(() => { if (!active || !token || !wave.likes) { if (!wave.likes) setPeople([]); return; } const id = setTimeout(() => likersOf(wave.id, token, 0, 12).then((r) => setPeople(r.items)).catch(() => {}), 500); return () => clearTimeout(id); }, [active, wave.id, wave.likes, token]);
  const ids = people.map((p) => p.id).join();
  useEffect(() => {
    if (!active || !people.length) { setUp([]); return; }
    next.current = 0;
    const add = () => { const who = people[next.current % people.length]; if (shown.current.some((x) => x.who.id === who.id)) return; const n = next.current++; setUp((l) => [...l, { key: Date.now(), who, first: n === 0 }]); };
    // The first stands still a moment; the next comes once it's well on its way.
    let id: ReturnType<typeof setTimeout>;
    const turn = () => { add(); id = setTimeout(turn, next.current === 1 ? HOLD + APART : APART); };
    id = setTimeout(turn, 350);
    return () => clearTimeout(id);
  }, [active, ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const gone = (key: number) => setUp((l) => l.filter((x) => x.key !== key));
  if (!active || !up.length) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', bottom, [rtl ? 'right' : 'left']: 22, width: 50, height: RISE + 60 }}>{up.map((x) => <Face key={x.key} who={x.who} wait={x.first ? HOLD : 0} onDone={() => gone(x.key)} />)}</View>;
});
function Face({ who, wait, onDone }: { who: Liker; wait: number; onDone: () => void }) {
  const { colors } = useSettings(); const p = useSharedValue(0); const o = useSharedValue(0);
  const life = (RISE / SPEED) * 1000;
  useEffect(() => {
    p.value = withDelay(wait, withTiming(1, { duration: life, easing: Easing.linear }, (done) => { if (done) runOnJS(onDone)(); }));
    o.value = withSequence(withTiming(1, { duration: 300 }), withDelay(wait + life - 700, withTiming(0, { duration: 400 })));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: -RISE * p.value }] as any }));
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, bottom: 0, width: 47, height: 47, borderRadius: 23.5, backgroundColor: 'rgba(255,255,255,0.26)', alignItems: 'center', justifyContent: 'center' }, look]}>
      <Avatar name={who.name} uri={who.avatar || undefined} size={40} />
      <View style={{ position: 'absolute', left: 30, top: 24, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.over, alignItems: 'center', justifyContent: 'center' }}><Icon name="heart" size={12.5} color={colors.overText} /></View>
    </Animated.View>
  );
}
/** To the ones you saved, on your own page. */
export const openSaved = (me: { id: number; artist?: { id: number } | null } | null, kept?: 'sounds') => { if (me) router.push({ pathname: '/wave-profile', params: { ...(me.artist ? { kind: 'artist', id: String(me.artist.id) } : { kind: 'person', id: String(me.id) }), tab: 'saved', ...(kept ? { kept } : {}) } }); };
