// The first page for anyone not signed in: waves drifting behind, the logo, two lines, sign up or log in. Black by night, white by day.
import { goHome } from '../lib/goBack';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, interpolateColor, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MainButton } from '../components/kit';
import { LookSwitch, OVER } from '../components/LookSwitch';
import { MovingLogo } from '../components/MovingLogo';
import { Icon, Press, T } from '../components/ui';
import { StartColumns } from '../components/StartColumns';
import { BOX, DISC } from '../lib/logoWave';
import { useAccount } from '../lib/account';
import { Night, useSettings, Wearing } from '../lib/settings';
import { light as plainLight } from '../lib/theme';
import { useWays } from '../lib/config';
import { askWay, isOutside, phoneEarly, phoneReady, WAY, type Outside } from '../lib/ways';

/** Night's page and day's are one page: the pictures behind go on as they are, and what's over them fades from one to the other. */
export default function Welcome() {
  const { colors } = useSettings(); const day = !colors.dark; const focused = useIsFocused();
  const p = useSharedValue(day ? 1 : 0);
  useEffect(() => { p.value = withTiming(day ? 1 : 0, { duration: 300, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.Never }); }, [day]); // eslint-disable-line react-hooks/exhaustive-deps
  // They open in the browser, and what went wrong on the way back is said over the buttons.
  const { lang, t } = useSettings(); const { said, phone } = useLocalSearchParams<{ said?: string; phone?: string }>(); const [busy, setBusy] = useState<Outside | null>(null); const [error, setError] = useState<string | null>(null);
  const come = async (way: Outside) => { if (busy) return; setBusy(way); setError(''); try { await askWay(way, lang); } catch (e: any) { setError(e?.message || t('somethingWrong')); } finally { setBusy(null); } };
  // Told to a phone by its own link before the number is for everyone.
  const [early, setEarly] = useState(false); useEffect(() => { phoneEarly(phone).then(setEarly); }, [phone]);
  const open = useWays().includes('phone'); useEffect(() => { if (open) phoneReady().catch(() => {}); }, [open]);
  const all = { focused, busy, wrong: error ?? (said || ''), come, byPhone: early || open };
  const ground = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(p.value, [0, 1], ['#000', '#fff']) }));
  // (The one going leaves late, so the pictures don't come through between them.)
  const night = useAnimatedStyle(() => ({ opacity: 1 - p.value ** 6 })); const light = useAnimatedStyle(() => ({ opacity: p.value }));
  return (
    <Animated.View style={[{ flex: 1 }, ground]}>
      <StartColumns on={focused} day={day} />
      <Animated.View pointerEvents={day ? 'none' : 'auto'} accessibilityElementsHidden={day} importantForAccessibility={day ? 'no-hide-descendants' : 'auto'} aria-hidden={day} style={[StyleSheet.absoluteFill, night]}><Night><Start {...all} /></Night></Animated.View>
      <Animated.View pointerEvents={day ? 'auto' : 'none'} accessibilityElementsHidden={!day} importantForAccessibility={day ? 'auto' : 'no-hide-descendants'} aria-hidden={!day} style={[StyleSheet.absoluteFill, light]}><Wearing colors={plainLight}><Start {...all} /></Wearing></Animated.View>
    </Animated.View>
  );
}

function Start({ focused, busy, wrong, come, byPhone }: { byPhone: boolean; focused: boolean; busy: Outside | null; wrong: string; come: (way: Outside) => void }) {
  const { t, rtl, colors } = useSettings(); const account = useAccount(); const insets = useSafeAreaInsets(); const { height } = useWindowDimensions();
  // An ✕ while signed in (adding another account), or back to the accounts saved here.
  const signedIn = Boolean(account.listener) || account.saved.length > 0; const size = height < 700 ? 64 : 80; const disc = (size * DISC.radius * 2) / BOX.size;
  const ways = useWays().filter(isOutside); const dark = colors.dark;
  // The more ways in, the higher the ground under them goes; on a short phone they're a little lower each.
  const count = 2 + (byPhone ? 1 : 0) + ways.length; const tight = height < 700 && count > 5;
  const row = { marginTop: tight ? 7 : 10, ...(tight ? { height: 50 } : {}) }; const solid = Math.max(0.24, Math.min(0.58, 1 - (count * (tight ? 57 : 68) + 150) / height));
  // By day what's written is black on the pictures: they've gone white enough by the logo, wherever it stands on this screen.
  const [stands, setStands] = useState(height * 0.28); let last = 0;
  const white = [0, 0.1, (stands - 80) / height, (stands + disc * 0.45) / height, (stands + disc + 8) / height, (stands + disc + 130) / height].map((n) => (last = Math.min(1, Math.max(last, n)))) as unknown as [number, number, ...number[]];
  return (
    <View style={{ flex: 1, paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 20) + 10 }}>
      {/* By day the pictures stay as they are: only behind the phone's clock, and from the logo down. */}
      <LinearGradient pointerEvents="none" colors={dark ? ['rgba(0,0,0,0.72)', 'rgba(0,0,0,0.12)', 'rgba(0,0,0,0.2)', '#000'] : ['rgba(255,255,255,0.8)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0.62)', 'rgba(255,255,255,0.9)', '#fff']} locations={dark ? [0, solid * 0.41, solid * 0.62, solid] : white} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <View style={{ paddingTop: insets.top + 6, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: signedIn ? 'space-between' : 'flex-end' }}>
        {signedIn ? <Press onPress={() => (router.canGoBack() ? router.back() : account.listener ? goHome() : router.replace('/who'))} scaleTo={0.92} accessibilityLabel={t('closeWord')} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: OVER(dark), alignItems: 'center', justifyContent: 'center' }}><Icon name="w-close" size={22} /></Press> : null}
        <LookSwitch over />
      </View>
      <View style={{ flex: 1 }} />
      <Animated.View onLayout={(e) => setStands(e.nativeEvent.layout.y)} entering={FadeIn.duration(500)} style={{ alignItems: 'center' }}>
        {/* Its cuts are drawn in black, so it's kept to its own circle over the pictures. */}
        <View style={{ width: disc, height: disc, borderRadius: disc / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}><MovingLogo size={size} back={dark ? '#000' : '#fff'} sway={focused} /></View>
        <T weight="bold" size={34} maxFontSizeMultiplier={1.15} style={{ marginTop: 12, letterSpacing: -1.3 }}>LuKaWaves</T>
        <T size={17} maxFontSizeMultiplier={1.3} style={{ marginTop: 7, marginBottom: tight ? 16 : 24, lineHeight: 25, textAlign: 'center', color: dark ? '#B9BCC4' : '#000' }}>{t('welcomeLine1') + '\n' + t('welcomeLine2')}</T>
      </Animated.View>
      {wrong ? <T size={15} style={{ color: colors.danger, textAlign: 'center', marginBottom: 14, paddingHorizontal: 12 }}>{wrong}</T> : null}
      <MainButton label={t('signUpFree')} onPress={() => router.push({ pathname: '/account', params: { mode: 'signup' } })} style={tight ? { height: 50 } : undefined} />
      <MainButton quiet label={t('logIn')} onPress={() => router.push('/account')} style={row} />
      {byPhone ? <MainButton quiet icon="w-phone" label={t('withPhone')} onPress={() => router.push('/phone' as any)} style={row} /> : null}
      {ways.map((way) => <MainButton key={way} quiet image={WAY[way].logo} label={t('withWay', { way: WAY[way].name })} busy={busy === way} onPress={() => come(way)} style={row} />)}
      {/* For Artists: artists open their own page with the code from the Studio. */}
      <Press onPress={() => router.push('/for-artists')} scaleTo={0.96} hitSlop={6} style={{ alignSelf: 'center', paddingTop: 16, paddingBottom: 6, paddingHorizontal: 16 }}><T weight="semi" size={15} muted>{t('forArtists')}</T></Press>
    </View>
  );
}
