// The first screen for anyone not signed in: the app's logo, two lines, sign up or log in.
import { router, useIsFocused } from 'expo-router';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LookSwitch } from '../components/LookSwitch';
import { MovingLogo } from '../components/MovingLogo';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';

export default function Welcome() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  // Back arrow while signed in (adding another account), or to "Who's listening?" when accounts are saved.
  const signedIn = Boolean(account.listener) || account.saved.length > 0;
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingHorizontal: 28, paddingBottom: insets.bottom + 26 }}>
      {/* Back on one side, language and light/dark on the other (like the log-in screen). */}
      <Animated.View entering={FadeIn.duration(700)} style={{ paddingTop: insets.top + 10, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: signedIn ? 'space-between' : 'flex-end', height: insets.top + 54 }}>
        {signedIn ? (
          <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace(account.listener ? '/' : '/who'))} label={t('back')} />
        ) : null}
        <LookSwitch />
      </Animated.View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 26, paddingTop: 40 }}>
        <Animated.View entering={FadeIn.duration(600)} style={{ alignItems: 'center', gap: 14 }}>
          <MovingLogo size={120} back={colors.bg} sway={focused} />
          <T weight="bold" size={22} style={{ textAlign: 'center' }}>LuKaWaves</T>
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
        {/* LuKa for Artists: artists open their own page with the code from LuKa Studio. */}
        <Press onPress={() => router.push('/for-artists')} scaleTo={0.96} hitSlop={8} style={{ alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16, marginTop: 4 }}>
          <T weight="bold" size={14} muted style={{ textAlign: 'center' }}>{t('forArtists')}</T>
        </Press>
      </Animated.View>
    </View>
  );
}
