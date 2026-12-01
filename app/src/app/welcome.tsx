// The first screen for anyone not signed in: LuKa's mark, two lines, sign up or log in.
import { router } from 'expo-router';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Press, T } from '../components/ui';
import { useSettings } from '../lib/settings';

export default function Welcome() {
  const { t, colors } = useSettings();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingHorizontal: 28, paddingBottom: insets.bottom + 26 }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 26, paddingTop: 120 }}>
        <Animated.View entering={FadeIn.duration(600)} style={{ width: 66, height: 66, borderRadius: 33, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={20} style={{ color: colors.accentText, textAlign: 'center' }}>LuKa</T>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(150).duration(500)}>
          <T weight="bold" size={32} style={{ textAlign: 'center', lineHeight: 42 }}>{t('welcomeLine1')}</T>
          <T weight="bold" size={32} style={{ textAlign: 'center', lineHeight: 42 }}>{t('welcomeLine2')}</T>
        </Animated.View>
      </View>
      <Animated.View entering={FadeInDown.delay(300).duration(500)} style={{ gap: 12 }}>
        <Press onPress={() => router.push({ pathname: '/account', params: { mode: 'signup' } })} scaleTo={0.96}
          style={{ height: 54, borderRadius: 27, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={16} style={{ color: colors.accentText, textAlign: 'center' }}>{t('signUpFree')}</T>
        </Press>
        <Press onPress={() => router.push('/account')} scaleTo={0.96}
          style={{ height: 54, borderRadius: 27, borderWidth: 1, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={16} style={{ textAlign: 'center' }}>{t('logIn')}</T>
        </Press>
      </Animated.View>
    </View>
  );
}
