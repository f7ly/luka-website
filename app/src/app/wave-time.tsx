// Screen time in Waves, live: today counts by the second inside a ring of sixty lines, the week stands under it, then the rules
// you set for yourself. It stays on this phone.
import { router, useFocusEffect } from 'expo-router';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Band, PageHead, Pills } from '../components/kit';
import { Icon, T } from '../components/ui';
import { dayKey, setRules, tick, useScreenTime, weekOf } from '../lib/screenTime';
import { useSettings } from '../lib/settings';

const SIZE = 250; const OPEN = 1500; const quart = Easing.out(Easing.poly(4));
/** One of the sixty: it stretches as it lights, and as a wave passes when a minute is done (`wave`: its number). */
const Tick = memo(function Tick({ i, on, now, wave, color, off }: { i: number; on: boolean; now: boolean; wave: number; color: string; off: string }) {
  const h = useSharedValue(1);
  useEffect(() => { if (now) { h.value = 1.75; h.value = withSpring(1, { damping: 9, stiffness: 130 }); } }, [now]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (wave) h.value = withDelay(i * 11, withSequence(withTiming(1.55, { duration: 90 }), withTiming(1, { duration: 170 }))); }, [wave]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ transform: [{ scaleY: h.value }] }));
  return <View style={{ position: 'absolute', left: SIZE / 2 - 2, top: 0, width: 4, height: SIZE, transform: [{ rotate: i * 6 + 'deg' }] }}><Animated.View style={[{ position: 'absolute', top: 4, width: 4, height: 15, borderRadius: 2, backgroundColor: on ? color : off, transformOrigin: 'bottom' }, look]} /></View>;
});
/** A digit: the new one comes from below as the old one leaves upwards. */
function Digit({ n, big, still }: { n: string; big: number; still: boolean }) {
  const p = useSharedValue(1); const [pair, setPair] = useState({ was: n, is: n });
  if (pair.is !== n) setPair({ was: pair.is, is: n });
  useEffect(() => { if (still) { p.value = 1; return; } p.value = 0; p.value = withTiming(1, { duration: 420, easing: quart }); }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  const far = big * 0.55;
  const old = useAnimatedStyle(() => ({ opacity: Math.pow(1 - p.value, 1.6), transform: [{ translateY: -p.value * far }] }));
  const next = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * far }] }));
  const face = { fontSize: big, lineHeight: big * 1.2, fontVariant: ['tabular-nums' as const], textAlign: 'center' as const };
  return <View style={{ width: big * 0.62, height: big * 1.2 }}><Animated.View style={[{ position: 'absolute', left: 0, right: 0 }, old]}><T weight="bold" size={big} maxFontSizeMultiplier={1} style={face}>{pair.was}</T></Animated.View><Animated.View style={[{ position: 'absolute', left: 0, right: 0 }, next]}><T weight="bold" size={big} maxFontSizeMultiplier={1} style={face}>{pair.is}</T></Animated.View></View>;
}
function Colon({ big, beat }: { big: number; beat: number }) {
  const o = useSharedValue(1); useEffect(() => { o.value = withSequence(withTiming(1, { duration: 60 }), withTiming(0.35, { duration: 800 })); }, [beat]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={look}><T weight="bold" size={big} maxFontSizeMultiplier={1} style={{ fontSize: big, lineHeight: big * 1.12 }}>:</T></Animated.View>;
}
function Bar({ height, color, delay }: { height: number; color: string; delay: number }) {
  const h = useSharedValue(5); const first = useRef(true);
  useEffect(() => { h.value = first.current ? withDelay(150 + delay, withSpring(height, { damping: 14, stiffness: 90 })) : withSpring(height, { damping: 9, stiffness: 120 }); first.current = false; }, [height]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ height: Math.max(5, h.value) }));
  return <Animated.View style={[{ alignSelf: 'stretch', borderRadius: 9, backgroundColor: color }, look, height <= 5 ? { borderRadius: 3 } : null]} />;
}
const clock = (s: number) => { const two = (n: number) => String(n).padStart(2, '0'); const h = Math.floor(s / 3600); const m = Math.floor(s / 60) % 60; return h ? `${h}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`; };

export default function WaveTime() {
  const { t, colors, rtl, lang } = useSettings(); const insets = useSafeAreaInsets(); const { days, opens, rules } = useScreenTime();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const today = Math.floor(days[dayKey()] || 0);
  // It counts while you watch it, and stops when you leave the page or the app.
  useFocusEffect(useCallback(() => { const id = setInterval(() => { const s = AppState.currentState; if (!s || s === 'active' || s === 'unknown') tick(); }, 1000); return () => clearInterval(id); }, []));
  // As it opens it runs up to where it stands.
  const [up, setUp] = useState(0); const began = useRef(Date.now());
  useEffect(() => { if (up >= 1) return; const id = setInterval(() => { const x = Math.min(1, (Date.now() - began.current) / OPEN); setUp(x >= 1 ? 1 : 1 - Math.pow(1 - x, 4)); }, 33); return () => clearInterval(id); }, [up >= 1]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = up < 1; const shown = open ? Math.floor(today * up) : today; const sec = shown % 60; const lit = open ? up * (today % 60) : sec;
  const minute = Math.floor(today / 60); const last = useRef(minute); const [wave, setWave] = useState(0);
  const pop = useSharedValue(1); const popped = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  useEffect(() => { if (open || minute === last.current) { last.current = minute; return; } last.current = minute; setWave((n) => n + 1); pop.value = withSequence(withTiming(1.05, { duration: 110 }), withSpring(1, { damping: 8, stiffness: 160 })); }, [minute, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const words = clock(shown); const big = words.length > 5 ? 46 : 62; const off = colors.dark ? '#2b2d33' : '#dfe1e6';
  const left = rules.limit ? Math.max(0, rules.limit * 60 - today) : -1;
  const week = weekOf(days); const top = Math.max(60, ...week.map((x) => x.seconds)); const lived = week.filter((x) => x.seconds > 0); const usual = lived.length ? lived.reduce((n, x) => n + x.seconds, 0) / lived.length : 0;
  const long = (m: number) => (m < 60 ? t('minutesN', { n: m }) : m % 60 ? t('hoursMinutes', { h: Math.floor(m / 60), m: m % 60 }) : m === 60 ? t('oneHour') : t('hoursN', { n: m / 60 }));
  const letter = (day: string) => { const [y, m, d] = day.split('-').map(Number); try { return new Date(y, m - 1, d).toLocaleDateString(lang === 'ar' ? 'ar' : 'en-US', { weekday: 'narrow' }); } catch { return ''; } };
  const hour = (h: number) => { try { return new Date(2026, 0, 1, h).toLocaleTimeString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { hour: 'numeric' }); } catch { return h + ':00'; } };
  const mins = (n: number) => ({ key: n, label: long(n) }); const none = (key: number) => ({ key, label: t('off') });
  const choose = (icon: any, title: string, value: number, items: { key: number; label: string }[], pick: (n: number) => void) => (
    <>
      <Band />
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 18, paddingHorizontal: 20, paddingTop: 7, paddingBottom: 11 }}><Icon name={icon} size={25} /><T weight="medium" size={17.5} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{title}</T></View>
      <Pills<number> pad={20} value={value} items={items} onPick={pick} style={{ marginBottom: 5 }} />
    </>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={t('screenTime')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/waves' as any))} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 10, paddingBottom: insets.bottom + 40 }}>
        <View style={{ width: SIZE, height: SIZE, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={long(minute)}>
          {Array.from({ length: 60 }, (_, i) => <Tick key={i} i={i} on={!open && sec === 0 && today > 0 ? false : i < lit} now={!open && i === sec - 1} wave={wave} color={colors.solid} off={off} />)}
          <Animated.View style={[{ flexDirection: 'row', alignItems: 'center' }, popped]}>
            {words.split('').map((c, i, all) => { const k = all.length - i; return c === ':' ? <Colon key={'c' + k} big={big} beat={shown} /> : <Digit key={'d' + k} n={c} big={big} still={open} />; })}
          </Animated.View>
          <View style={{ height: 22, alignSelf: 'stretch' }}><Animated.View key={left >= 0 ? 'left' : 'today'} entering={FadeIn.duration(300)} exiting={FadeOut.duration(160)} style={{ position: 'absolute', left: 0, right: 0, alignItems: 'center' }}><T muted size={16} maxFontSizeMultiplier={1.1} style={{ fontVariant: ['tabular-nums'] }}>{left >= 0 ? t('timeLeftToday', { time: clock(left) }) : t('todayWord')}</T></Animated.View></View>
        </View>
        <View style={{ flexDirection: dir, alignItems: 'flex-end', gap: 9, paddingHorizontal: 20, marginTop: 12 }}>
          {week.map((x, i) => (
            <View key={x.day} style={{ flex: 1, alignItems: 'center', gap: 7 }} accessibilityLabel={long(Math.round(x.seconds / 60))}>
              <View style={{ alignSelf: 'stretch', height: 88, justifyContent: 'flex-end' }}><Bar height={x.seconds ? Math.max(8, (Math.round(x.seconds / 60) * 60 / top) * 80) : 5} delay={i * 50} color={i === 6 ? colors.solid : x.seconds ? (colors.dark ? '#62656D' : '#B4B7BE') : off} /></View>
              <T size={13} weight={i === 6 ? 'bold' : undefined} muted={i !== 6} maxFontSizeMultiplier={1.2}>{letter(x.day)}</T>
            </View>
          ))}
        </View>
        <T muted size={13.5} style={{ textAlign: 'center', marginTop: 10, marginBottom: 8, paddingHorizontal: 20 }}>{t('usualDay')} {long(Math.round(usual / 60))} · {t('opensToday', { n: opens[dayKey()] || 0 })}</T>
        {choose('w-timer', t('dailyLimit'), rules.limit, [none(0), ...[20, 40, 60, 90, 120].map(mins)], (n) => setRules({ limit: n }))}
        {choose('w-pause', t('restEvery'), rules.rest, [none(0), ...[10, 20, 30, 60].map(mins)], (n) => setRules({ rest: n }))}
        {choose('w-moon', t('sleepFrom'), rules.sleep, [none(-1), ...[21, 22, 23, 0, 1, 2].map((h) => ({ key: h, label: hour(h) }))], (n) => setRules({ sleep: n }))}
      </ScrollView>
    </View>
  );
}
