// Around the app in the browser: on a tablet or a computer the side menu and the app's column beside it; on a phone (and in
// the app itself) nothing at all.
import { router, usePathname } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { useAccount } from '../lib/account';
import { myPicture } from '../lib/myProfile';
import { useFit } from '../lib/screenFit';
import { useSettings } from '../lib/settings';
import { useUnread } from '../lib/social';
import { startWave } from '../lib/waveDraft';
import { useBadge } from '../lib/waves';
import { goWaves, useWavesPlace } from '../lib/wavesNav';
import { Logo } from './Logo';
import { usePartner } from '../lib/panel';
import { Avatar, Icon, Press, T } from './ui';

function Rail({ width }: { width: number }) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount(); const me = account.listener;
  const at = usePathname(); const place = useWavesPlace(); const badge = useBadge(); const unread = useUnread();
  const wide = width > 100; const partner = usePartner();
  const waiting = badge.activity + badge.requests + badge.system.unread + (Number(unread) || 0);
  const open = (to: string) => { if (at === to) return; router.dismissAll?.(); router.navigate(to as any); };
  const waves = (to: 'feed' | 'inbox' | 'profile') => { goWaves(to); open('/waves'); };
  const row = (icon: any, label: string, on: boolean, go: () => void, n = 0) => (
    <Press key={label} onPress={go} scaleTo={0.97} accessibilityRole="link" accessibilityLabel={n ? `${label}, ${n}` : label} accessibilityState={{ selected: on }}
      style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: wide ? 'flex-start' : 'center', gap: 16, height: 50, paddingHorizontal: wide ? 14 : 0, borderRadius: 12, backgroundColor: on ? colors.raised : 'transparent' }}>
      <View><Icon name={on ? icon : `${icon}-outline`} size={25} />
        {n ? <View style={{ position: 'absolute', top: -7, left: 14, minWidth: 19, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={11} style={{ color: colors.brandText, lineHeight: 15 }}>{n > 99 ? '99+' : n}</T></View> : null}
      </View>
      {wide ? <T weight={on ? 'bold' : 'medium'} size={16} numberOfLines={1} style={{ flex: 1 }}>{label}</T> : null}
    </Press>
  );
  const onWaves = at === '/waves';
  return (
    <View style={{ width, height: '100%', paddingHorizontal: wide ? 14 : 12, paddingVertical: 22, [rtl ? 'borderLeftWidth' : 'borderRightWidth']: 1, borderColor: colors.line }}>
      <Press onPress={() => open('/')} scaleTo={0.98} accessibilityLabel="LuKaWaves" style={{ height: 40, justifyContent: 'center', alignItems: wide ? (rtl ? 'flex-end' : 'flex-start') : 'center', paddingHorizontal: wide ? 14 : 0, marginBottom: 18 }}>
        {wide ? <T weight="bold" size={22}>LuKaWaves</T> : <Logo size={34} />}
      </Press>
      <View style={{ gap: 4 }}>
        {row('home', t('home'), at === '/', () => open('/'))}
        {row('search', t('search'), at === '/search', () => open('/search'))}
        {row('pulse', t('wavesTab'), onWaves && place === 'feed', () => waves('feed'))}
        {row('chatbubble-ellipses', t('inboxWord'), onWaves && place === 'inbox', () => waves('inbox'), waiting)}
        {row('library', t('yourLibrary'), at === '/library', () => open('/library'))}
        {partner ? row('grid', t('studioTab'), at === '/panel', () => open('/panel')) : account.asArtist && me?.artist ? row('stats-chart', t('studioTab'), at === '/studio', () => open('/studio')) : null}
        {row('settings', t('settings'), at === '/settings', () => open('/settings'))}
      </View>
      <Press onPress={() => startWave(router.push)} scaleTo={0.97} accessibilityLabel={t('postWave')} style={{ marginTop: 18, height: 46, borderRadius: 23, backgroundColor: colors.solid, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <Icon name="add" size={23} color={colors.solidText} />{wide ? <T weight="bold" size={15} style={{ color: colors.solidText }}>{t('postWave')}</T> : null}
      </Press>
      <View style={{ flex: 1 }} />
      {me ? (
        <Press onPress={() => waves('profile')} scaleTo={0.97} accessibilityLabel={t('profile')} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: wide ? 'flex-start' : 'center', gap: 12, padding: wide ? 10 : 6, borderRadius: 12, backgroundColor: onWaves && place === 'profile' ? colors.raised : 'transparent' }}>
          <Avatar name={me.name} uri={myPicture(me)} size={38} />
          {wide ? <View style={{ flex: 1 }}><T weight="bold" size={14.5} numberOfLines={1}>{me.name}</T>{me.username ? <T muted size={13} numberOfLines={1}>{'\u2066@' + me.username + '\u2069'}</T> : null}</View> : null}
        </Press>
      ) : null}
    </View>
  );
}

function Wide({ children }: { children: ReactNode }) {
  const { colors, rtl, lang } = useSettings(); const { token } = useAccount();
  const fit = useFit(); const at = usePathname();
  const outside = !token || /^\/(welcome|who|account|for-artists)/.test(at);
  const rail = outside ? 0 : fit.rail;
  // Sheets and full pages that open over everything stay on the column too.
  useEffect(() => {
    const root = document.documentElement; root.lang = lang;
    const whole = document.body.clientWidth; const left = Math.floor((whole - rail - fit.column) / 2) + (rtl ? 0 : rail);
    root.style.setProperty('--at', fit.rail ? left + 'px' : '0px'); root.style.setProperty('--col', fit.rail ? fit.column + 'px' : '100%');
    root.style.background = document.body.style.background = colors.bg; root.style.colorScheme = colors.dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors.bg);
  }, [fit, rail, rtl, lang, colors.bg]);
  return (
    <View style={{ flex: 1, flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'center', backgroundColor: colors.bg }}>
      {rail ? <Rail width={rail} /> : null}
      <View style={{ width: fit.rail ? fit.column : '100%', height: '100%', overflow: 'hidden' }}>{children}{rail ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, width: 1, [rtl ? 'left' : 'right']: 0, backgroundColor: colors.line }} /> : null}</View>
    </View>
  );
}
export const WideFrame = ({ children }: { children: ReactNode }) => (Platform.OS === 'web' ? <Wide>{children}</Wide> : <>{children}</>);
