// The website's opening, in the app: the floating disc with "Music is Life ...",
// then "Made By who? LuKa | لوكـا", then it fades into the app. A tap skips it.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { fonts } from '../lib/theme';

const SCENE_ONE = 2600;
const SCENE_TWO = 2400;

export function Intro() {
  const [gone, setGone] = useState(false);
  const all = useSharedValue(1);
  const first = useSharedValue(0);
  const second = useSharedValue(0);
  const float = useSharedValue(0);

  const leave = () => { all.value = withTiming(0, { duration: 800, easing: Easing.out(Easing.cubic) }, (done) => { if (done) runOnJS(setGone)(true); }); };

  useEffect(() => {
    const ease = Easing.bezier(0.2, 0.75, 0.25, 1);
    first.value = withSequence(withTiming(1, { duration: 700, easing: ease }), withDelay(SCENE_ONE - 1350, withTiming(0, { duration: 650 })));
    second.value = withDelay(SCENE_ONE, withTiming(1, { duration: 800, easing: ease }));
    float.value = withRepeat(withTiming(1, { duration: 2000, easing: Easing.inOut(Easing.sin) }), -1, true);
    const id = setTimeout(leave, SCENE_ONE + SCENE_TWO);
    return () => clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const wrap = useAnimatedStyle(() => ({ opacity: all.value }));
  const one = useAnimatedStyle(() => ({ opacity: first.value, transform: [{ scale: 0.97 + first.value * 0.03 }] }));
  const two = useAnimatedStyle(() => ({ opacity: second.value, transform: [{ translateY: (1 - second.value) * 14 }] }));
  const disc = useAnimatedStyle(() => ({ transform: [{ translateY: -9 * float.value }, { rotate: `${-1.5 + 3 * float.value}deg` }] as const }));

  if (gone) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#030303', zIndex: 100 }, wrap]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={leave}>
        <View pointerEvents="none" style={[styles.ring, { transform: [{ scaleX: 1.35 }, { rotate: '-18deg' }] }]} />
        <View pointerEvents="none" style={[styles.ring, { top: '24%', bottom: '24%', left: '15%', right: '15%', borderColor: 'rgba(255,255,255,0.035)', transform: [{ scaleX: 0.8 }, { rotate: '28deg' }] }]} />

        <Animated.View style={[styles.center, one]}>
          <Animated.View style={disc}>
            <Image source={require('../../assets/intro-disc.png')} style={{ width: 220, height: 220 }} contentFit="contain" />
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
