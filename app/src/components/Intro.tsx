// The website's opening, in the app: the floating disc with "Music is Life ...",
// then "Made By who? LuKa | لوكـا", then it fades into the app. A tap skips it.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { openingJustPlayed } from '../lib/app-updates';
import { fonts } from '../lib/theme';

const SCENE_ONE = 3600;
const SCENE_TWO = 3200;

export function Intro({ onLeave }: { onLeave: () => void }) {
  // Just started on new code from the opening: straight into the app.
  const [skipped] = useState(() => openingJustPlayed() || (Platform.OS === 'web' && location.pathname !== '/' && !/^\/luka/.test(location.pathname)));
  const [gone, setGone] = useState(skipped);
  // Start only once the disc picture is ready, so the disc and "Music is Life" come in together.
  const [discReady, setDiscReady] = useState(false);
  useEffect(() => { const id = setTimeout(() => setDiscReady(true), 1500); return () => clearTimeout(id); }, []);
  const all = useSharedValue(1);
  const first = useSharedValue(0);
  const second = useSharedValue(0);
  const float = useSharedValue(0);

  // The app is put in place behind the intro only now, so it opens fresh as the intro fades away.
  const leaving = useSharedValue(skipped);
  useEffect(() => { if (skipped) onLeave(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = () => {
    if (leaving.value) return;
    leaving.value = true;
    onLeave();
    all.value = withDelay(150, withTiming(0, { duration: 1300, easing: Easing.inOut(Easing.cubic) }, (done) => { if (done) runOnJS(setGone)(true); }));
  };

  useEffect(() => {
    if (!discReady) return undefined;
    const ease = Easing.bezier(0.2, 0.75, 0.25, 1);
    first.value = withSequence(withTiming(1, { duration: 1400, easing: ease }), withDelay(SCENE_ONE - 2500, withTiming(0, { duration: 1100, easing: Easing.inOut(Easing.cubic) })));
    second.value = withDelay(SCENE_ONE - 300, withTiming(1, { duration: 1400, easing: ease }));
    float.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }), -1, true);
    const id = setTimeout(leave, SCENE_ONE + SCENE_TWO);
    return () => clearTimeout(id);
  }, [discReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const wrap = useAnimatedStyle(() => ({ opacity: all.value }));
  const one = useAnimatedStyle(() => ({ opacity: first.value, transform: [{ scale: 0.95 + first.value * 0.05 }] }));
  const two = useAnimatedStyle(() => ({ opacity: second.value, transform: [{ translateY: (1 - second.value) * 18 }, { scale: 0.97 + second.value * 0.03 }] as const }));
  const disc = useAnimatedStyle(() => ({ transform: [{ translateY: -9 * float.value }, { rotate: `${-1.5 + 3 * float.value}deg` }] as const }));

  if (gone) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#030303', zIndex: 100 }, wrap]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={leave}>
        <View pointerEvents="none" style={[styles.ring, { transform: [{ scaleX: 1.35 }, { rotate: '-18deg' }] }]} />
        <View pointerEvents="none" style={[styles.ring, { top: '24%', bottom: '24%', left: '15%', right: '15%', borderColor: 'rgba(255,255,255,0.035)', transform: [{ scaleX: 0.8 }, { rotate: '28deg' }] }]} />

        <Animated.View style={[styles.center, one]}>
          <Animated.View style={disc}>
            <Image source={require('../../assets/intro-disc.png')} style={{ width: 220, height: 220 }} contentFit="contain" priority="high" onLoad={() => setDiscReady(true)} onDisplay={() => setDiscReady(true)} />
          </Animated.View>
          <Text style={styles.tagline}>
            <Text style={{ color: '#f5f5f5', fontFamily: fonts.latin.bold }}>Music</Text>
            <Text> is Life</Text>
            <Text style={{ color: 'rgba(255,255,255,0.32)' }}> ...</Text>
          </Text>
        </Animated.View>

        <Animated.View style={[styles.center, two]}>
          <Image source={require('../../assets/intro-portrait.png')} style={styles.portrait} contentFit="cover" />
          <Text style={styles.question}>Made By who?</Text>
          <Text style={styles.name}>
            <Text style={{ fontFamily: fonts.latin.bold }}>LuKa</Text>
            <Text> | </Text>
            <Text style={{ fontFamily: fonts.arabic.medium, fontSize: 30 }}>لوكـا</Text>
          </Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', top: '12%', bottom: '12%', left: '7%', right: '7%', borderRadius: 1000, borderWidth: 1, borderColor: 'rgba(255,255,255,0.055)' },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 18 },
  tagline: { color: 'rgba(255,255,255,0.48)', fontFamily: fonts.latin.regular, fontSize: 40, letterSpacing: -2.4, textAlign: 'center' },
  portrait: { width: 126, height: 126, borderRadius: 63, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', marginBottom: 4 },
  question: { color: 'rgba(255,255,255,0.5)', fontFamily: fonts.latin.regular, fontSize: 26, letterSpacing: -1.1 },
  name: { color: '#f5f5f5', fontFamily: fonts.latin.regular, fontSize: 36, letterSpacing: -1.8, writingDirection: 'ltr' },
});
