// Counts the time in Waves while they're on screen, and covers them when it's time to stop: the
// daily limit, a rest, or sleep. Carrying on is always one tap away.
import { useEffect } from 'react';
import { AppState, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { router } from 'expo-router';
import { part } from '../lib/motion';
import { carryOn, dayKey, spend, useScreenTime } from '../lib/screenTime';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';

export function useResting() { return Boolean(useScreenTime().pause); }

export function WaveRest({ active }: { active: boolean }) {
  const { t } = useSettings();
  const { pause, days, rules } = useScreenTime();
  useEffect(() => {
    if (!active) return;
    spend(0);
    const id = setInterval(() => { if (AppState.currentState === 'active' || AppState.currentState === undefined) spend(5); }, 5000);
    return () => clearInterval(id);
  }, [active]);
  const breath = useSharedValue(0);
  useEffect(() => { if (pause) { breath.value = 0; breath.value = withRepeat(withTiming(1, { duration: 4000, easing: Easing.inOut(Easing.sin) }), -1, true); } }, [pause]); // eslint-disable-line react-hooks/exhaustive-deps
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: 1 + breath.value * 0.35 }], opacity: 0.16 + breath.value * 0.16 }));
  if (!pause) return null;
  const spent = Math.round((days[dayKey()] || 0) / 60);
  return (
    <Animated.View entering={FadeIn.duration(260)} exiting={FadeOut.duration(200)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,10,14,0.97)', alignItems: 'center', justifyContent: 'center', padding: 34, gap: 14 }}>
      <Animated.View entering={part(0)} style={{ width: 130, height: 130, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
        <Animated.View style={[{ position: 'absolute', width: 110, height: 110, borderRadius: 55, backgroundColor: '#fff' }, ring]} />
        <Icon name={pause === 'sleep' ? 'moon' : pause === 'limit' ? 'hourglass' : 'leaf'} size={46} color="#fff" />
      </Animated.View>
      <T weight="bold" size={22} style={{ color: '#fff', textAlign: 'center' }}>{t(pause === 'limit' ? 'restLimit' : pause === 'sleep' ? 'restSleep' : 'restBreak')}</T>
      <T size={15} style={{ color: 'rgba(255,255,255,0.7)', textAlign: 'center' }}>{pause === 'limit' ? t('restLimitHint', { n: spent }) : pause === 'sleep' ? t('restSleepHint') : t('restBreakHint', { n: rules.rest })}</T>
      <Press onPress={() => router.navigate('/' as any)} style={{ marginTop: 14, height: 48, minWidth: 220, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
        <T weight="bold" size={15} style={{ color: '#111' }}>{t('restListen')}</T>
      </Press>
      <Press onPress={carryOn} hitSlop={10} style={{ padding: 10 }}><T weight="bold" size={14} style={{ color: 'rgba(255,255,255,0.75)' }}>{t(pause === 'limit' ? 'rest15' : 'restCarryOn')}</T></Press>
      <Press onPress={() => router.push('/wave-time' as any)} hitSlop={10}><T size={13} style={{ color: 'rgba(255,255,255,0.5)' }}>{t('screenTime')}</T></Press>
      <View />
    </Animated.View>
  );
}
