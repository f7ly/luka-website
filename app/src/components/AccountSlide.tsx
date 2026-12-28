// The other account's Waves profile coming in over the one you're leaving, then "Switched to …" under the camera.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ground } from './Backdrop';
import WaveProfile from '../app/wave-profile';
import { dipped, leaving, onSlide, settling, type SlideTo } from '../lib/accountSlide';
import { AsAccount, inWaves, useAccount } from '../lib/account';
import { coloursOf, savedLook, useSettings, Wearing } from '../lib/settings';
import { wornAs } from '../lib/themes';
import { cover } from '../lib/awake';
import { ClockOver } from '../lib/clock';
import { goHome } from '../lib/goBack';
import { Avatar, T } from './ui';
import { WavesBar } from './WavesBar';

/** Everything on screen: steps back behind the accounts, slides off when you pick one. */
export function PageHold({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions();
  const style = useAnimatedStyle(() => (dipped.value === 0 && leaving.value === 0 && settling.value === 1 ? { transform: [], borderRadius: 0 } : {
    transform: [{ translateX: -leaving.value * width }, { scale: (1 - dipped.value * 0.08) * settling.value }], borderRadius: dipped.value * 34,
  }) as any);
  return <View style={{ flex: 1, backgroundColor: '#000' }}><Animated.View style={[{ flex: 1, overflow: 'hidden' }, style]}>{children}</Animated.View></View>;
}

export function AccountSlide() {
  const { colors: here, t, rtl, phone } = useSettings();
  const account = useAccount();
  const now = useRef(account); now.current = account;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [to, setTo] = useState<SlideTo | null>(null);
  const [said, setSaid] = useState<SlideTo | null>(null);
  const into = useSharedValue(0); const grown = useSharedValue(0); const fade = useSharedValue(1); const pill = useSharedValue(0);
  const [there, setThere] = useState(false);
  const busy = useRef(false);
  useEffect(() => onSlide((next) => {
    if (busy.current) return;
    busy.current = true;
    into.value = 0; grown.value = 0; fade.value = 1;
    setTo(next);
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!to) return;
    const ids: ReturnType<typeof setTimeout>[] = [];
    const later = (ms: number, f: () => void) => { ids.push(setTimeout(f, ms)); };
    // A moment for the page to be drawn, then both move together.
    later(60, () => {
      const go = { duration: 400, easing: Easing.bezier(0.25, 0.1, 0.2, 1) };
      leaving.value = withTiming(1, go); into.value = withTiming(1, go);
      grown.value = withDelay(260, withTiming(1, { duration: 340, easing: Easing.out(Easing.cubic) }));
      setSaid(to); pill.value = 0; pill.value = withDelay(120, withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) }));
    });
    // Covered: the app itself becomes that account underneath, on For You (heard once this is gone).
    later(400, () => setThere(true));
    later(680, async () => {
      cover(true);
      await now.current.switchTo(to.token, Boolean(to.listener.artist), true);
      try { goHome(); } catch { /* already there */ }
      leaving.value = 0;
    });
    later(1750, () => { fade.value = withTiming(0, { duration: 160 }); });
    later(1930, () => { busy.current = false; setThere(false); setTo(null); cover(false); });
    return () => { ids.forEach(clearTimeout); cover(false); };
  }, [to]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!said) return;
    const a = setTimeout(() => { pill.value = withTiming(0, { duration: 260, easing: Easing.in(Easing.cubic) }); }, 2500);
    const b = setTimeout(() => setSaid(null), 2800);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [said]); // eslint-disable-line react-hooks/exhaustive-deps
  const page = useAnimatedStyle(() => ({ opacity: fade.value, borderRadius: (1 - grown.value) * 34, transform: [{ translateX: (1 - into.value) * width }, { scale: interpolate(grown.value, [0, 1], [0.9, 1]) }] as any }));
  const drop = useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(pill.value, [0, 1], [-(insets.top + 60), 0]) }], opacity: Math.min(1, pill.value * 3) }));
  const colors = to ? coloursOf(wornAs(to.listener.theme) || savedLook(), phone) : here;
  const face = (x: SlideTo) => (x.listener.artist ? inWaves(x.listener.artist) : x.listener);
  return (
    <>
      {to && there ? <ClockOver dark={colors.dark} /> : null}
      {to ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Animated.View style={[{ flex: 1, overflow: 'hidden', backgroundColor: colors.bg }, page]}>
            {/* In the theme of the account coming in. */}
            <Wearing colors={colors}>
            <AsAccount token={to.token} listener={to.listener}>
              <Ground><WaveProfile me={to.listener.artist ? { kind: 'artist', id: String(to.listener.artist.id) } : { kind: 'person', id: String(to.listener.id) }} /></Ground>
              <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}><WavesBar inset={insets.bottom} on="profile" /></View>
            </AsAccount>
            </Wearing>
          </Animated.View>
        </View>
      ) : null}
      {said ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: insets.top + 6, alignSelf: 'center' }, drop]}>
          <View style={{ height: 50, borderRadius: 25, backgroundColor: here.raised, borderWidth: StyleSheet.hairlineWidth, borderColor: here.line }}>
            <View style={{ height: 50, paddingLeft: rtl ? 22 : 10, paddingRight: rtl ? 10 : 22, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={face(said).name} uri={face(said).avatar || undefined} size={32} />
              <T weight="bold" size={14.5} numberOfLines={1} style={{ maxWidth: width - 150 }}>{t('switchedTo', { name: face(said).username || face(said).name })}</T>
            </View>
          </View>
        </Animated.View>
      ) : null}
    </>
  );
}
