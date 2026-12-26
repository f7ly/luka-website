// The first page for anyone not signed in: waves drifting behind, the logo, two lines, sign up or log in. Always black.
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MainButton } from '../components/kit';
import { LookSwitch } from '../components/LookSwitch';
import { MovingLogo } from '../components/MovingLogo';
import { Icon, Press, T } from '../components/ui';
import { StartColumns } from '../components/StartColumns';
import { BOX, DISC } from '../lib/logoWave';
import { useAccount } from '../lib/account';
import { Night, useSettings } from '../lib/settings';
import { useWays } from '../lib/config';
import { askWay, isOutside, phoneEarly, phoneReady, WAY, type Outside } from '../lib/ways';

export default function Welcome() { const { colors } = useSettings(); return <Night><Start dark={colors.dark} /></Night>; }

function Start({ dark }: { /** What the app itself wears. */ dark: boolean }) {
  const { t, rtl, lang, colors } = useSettings(); const account = useAccount(); const insets = useSafeAreaInsets(); const { height } = useWindowDimensions();
  // An ✕ while signed in (adding another account), or back to the accounts saved here.
  const signedIn = Boolean(account.listener) || account.saved.length > 0; const focused = useIsFocused(); const size = height < 700 ? 64 : 80; const disc = (size * DISC.radius * 2) / BOX.size;
  // They open in the browser, and what went wrong on the way back is said over the buttons.
  const { said, phone } = useLocalSearchParams<{ said?: string; phone?: string }>(); const [busy, setBusy] = useState<Outside | null>(null); const ways = useWays(); const [error, setError] = useState<string | null>(null); const wrong = error ?? (said || '');
  const come = async (way: Outside) => { if (busy) return; setBusy(way); setError(''); try { await askWay(way, lang); } catch (e: any) { setError(e?.message || t('somethingWrong')); } finally { setBusy(null); } };
  const [early, setEarly] = useState(false); useEffect(() => { phoneEarly(phone).then(setEarly); }, [phone]);
  const open = ways.includes('phone'); useEffect(() => { if (open) phoneReady().catch(() => {}); }, [open]);
  // The more ways in, the higher the black under them goes; on a short phone they're a little lower each.
  const byPhone = early || open; const count = 2 + (byPhone ? 1 : 0) + ways.filter(isOutside).length; const tight = height < 700 && count > 5;
  const row = { marginTop: tight ? 7 : 10, ...(tight ? { height: 50 } : {}) }; const solid = Math.max(0.24, Math.min(0.58, 1 - (count * (tight ? 57 : 68) + 150) / height));
  return (
    <View style={{ flex: 1, backgroundColor: '#000', paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 20) + 10 }}>
      <StartColumns on={focused} />
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.72)', 'rgba(0,0,0,0.12)', 'rgba(0,0,0,0.2)', '#000']} locations={[0, solid * 0.41, solid * 0.62, solid]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <View style={{ paddingTop: insets.top + 6, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: signedIn ? 'space-between' : 'flex-end' }}>
        {signedIn ? <Press onPress={() => (router.canGoBack() ? router.back() : router.replace(account.listener ? '/' : '/who'))} scaleTo={0.92} accessibilityLabel={t('closeWord')} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(16,17,20,0.75)', alignItems: 'center', justifyContent: 'center' }}><Icon name="w-close" size={22} /></Press> : null}
        <LookSwitch over dark={dark} />
      </View>
      <View style={{ flex: 1 }} />
      <Animated.View entering={FadeIn.duration(500)} style={{ alignItems: 'center' }}>
        {/* Its cuts are drawn in black, so it's kept to its own circle over the pictures. */}
        <View style={{ width: disc, height: disc, borderRadius: disc / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}><MovingLogo size={size} back="#000" sway={focused} /></View>
        <T weight="bold" size={34} maxFontSizeMultiplier={1.15} style={{ marginTop: 12, letterSpacing: -1.3 }}>LuKaWaves</T>
        <T size={17} maxFontSizeMultiplier={1.3} style={{ marginTop: 7, marginBottom: tight ? 16 : 24, lineHeight: 25, textAlign: 'center', color: '#B9BCC4' }}>{t('welcomeLine1') + '\n' + t('welcomeLine2')}</T>
      </Animated.View>
      {wrong ? <T size={15} style={{ color: colors.danger, textAlign: 'center', marginBottom: 14, paddingHorizontal: 12 }}>{wrong}</T> : null}
      <MainButton label={t('signUpFree')} onPress={() => router.push({ pathname: '/account', params: { mode: 'signup' } })} style={tight ? { height: 50 } : undefined} />
      <MainButton quiet label={t('logIn')} onPress={() => router.push('/account')} style={row} />
      {byPhone ? <MainButton quiet icon="w-phone" label={t('withPhone')} onPress={() => router.push('/phone' as any)} style={row} /> : null}
      {ways.filter(isOutside).map((way) => <MainButton key={way} quiet image={WAY[way].logo} label={t('withWay', { way: WAY[way].name })} busy={busy === way} onPress={() => come(way)} style={row} />)}
      {/* For Artists: artists open their own page with the code from the Studio. */}
      <Press onPress={() => router.push('/for-artists')} scaleTo={0.96} hitSlop={6} style={{ alignSelf: 'center', paddingTop: 16, paddingBottom: 6, paddingHorizontal: 16 }}><T weight="semi" size={15} muted>{t('forArtists')}</T></Press>
    </View>
  );
}
