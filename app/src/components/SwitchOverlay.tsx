// Moving to another account, like Spotify: the screen dims and three dots breathe in the middle
// until the other account's Home is ready.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { T } from './ui';

function Dot({ delay }: { delay: number }) {
  const k = useSharedValue(0);
  useEffect(() => {
    k.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 360, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 360, easing: Easing.in(Easing.quad) })), -1));
    return () => cancelAnimation(k);
  }, [delay, k]);
  const style = useAnimatedStyle(() => ({ opacity: 0.45 + 0.55 * k.value, transform: [{ scale: 0.8 + 0.35 * k.value }] }));
  return <Animated.View style={[{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff' }, style]} />;
}

export function SwitchOverlay() {
  const account = useAccount();
  const { switching } = account;
  const { t, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const [shown, setShown] = useState(false);
  const [note, setNote] = useState('');
  const a = useSharedValue(0);
  const dots = useSharedValue(1);
  const toast = useSharedValue(0);
  const was = useState({ on: false })[0];
  useEffect(() => {
    if (switching) { was.on = true; setShown(true); dots.value = 1; a.value = withSequence(withTiming(0.62, { duration: 180 }), withDelay(230, withTiming(0.95, { duration: 140 }))); return; }
    if (!was.on) return;
    was.on = false;
    // Like Spotify: the dots go, the screen goes dark for a breath, then the other account's Home,
    // and a note at the bottom says whose account it is now.
    dots.value = withTiming(0, { duration: 160 });
    a.value = withSequence(withTiming(0.95, { duration: 120 }), withDelay(200, withTiming(0, { duration: 340 }, (done) => { if (done) runOnJS(setShown)(false); })));
    const me = account.listener;
    const name = (account.asArtist && me?.artist?.name) || me?.name || '';
    if (name) {
      setNote(t('nowLoggedInAs', { name }));
      toast.value = withDelay(650, withSequence(withTiming(1, { duration: 260 }), withDelay(2800, withTiming(0, { duration: 260 }))));
    }
  }, [switching]); // eslint-disable-line react-hooks/exhaustive-deps
  const fade = useAnimatedStyle(() => ({ backgroundColor: `rgba(0,0,0,${a.value})` }));
  const dotStyle = useAnimatedStyle(() => ({ opacity: dots.value }));
  const toastStyle = useAnimatedStyle(() => ({ opacity: toast.value, transform: [{ translateY: (1 - toast.value) * 16 }] }));
  return (
    <>
      {shown ? (
        <Animated.View pointerEvents="auto" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 2000, elevation: 2000, alignItems: 'center', justifyContent: 'center' }, fade]}>
          <Animated.View style={[{ flexDirection: 'row', gap: 10 }, dotStyle]}>
            <Dot delay={0} /><Dot delay={150} /><Dot delay={300} />
          </Animated.View>
        </Animated.View>
      ) : null}
      {note ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 12, right: 12, bottom: insets.bottom + 140, zIndex: 2001, elevation: 2001, borderRadius: 10, backgroundColor: '#e9e9ec', paddingHorizontal: 16, paddingVertical: 13 }, toastStyle]}>
          <T size={14} weight="medium" numberOfLines={1} style={{ color: '#111', textAlign: rtl ? 'right' : 'left' }}>{note}</T>
        </Animated.View>
      ) : null}
    </>
  );
}
