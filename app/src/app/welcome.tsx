// The first screen for anyone not signed in: LuKa's mark, two lines, sign up or log in.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LookSwitch } from '../components/LookSwitch';
import { Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';

export default function Welcome() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  // Back arrow while signed in (adding another account), or to "Who's listening?" when accounts are saved.
  const signedIn = Boolean(account.listener) || account.saved.length > 0;
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingHorizontal: 28, paddingBottom: insets.bottom + 26 }}>
      <Animated.View entering={FadeIn.duration(700)} style={{ paddingTop: insets.top + 10, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: signedIn ? 'space-between' : 'center' }}>
        {/* Adding another account while signed in: a way back to the app. */}
        {signedIn ? (
          <Press haptic onPress={() => (router.canGoBack() ? router.back() : router.replace(account.listener ? '/' : '/who'))} hitSlop={10} accessibilityLabel={t('back')}
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="chevron-back" size={22} flip />
          </Press>
        ) : null}
        <LookSwitch />
        {signedIn ? <View style={{ width: 40 }} /> : null}
      </Animated.View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 26, paddingTop: 40 }}>
        <Animated.View entering={FadeIn.duration(600)}>
          <Image source={require('../../assets/luka-mark.jpg')} style={{ width: 120, height: 120, borderRadius: 60, borderWidth: 1, borderColor: colors.faint }} contentFit="cover" />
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
