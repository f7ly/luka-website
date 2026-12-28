// What's behind the three lines on your profile: your accounts, what's yours, what you make with, and the way to
// Settings. It comes in from that side over the whole page, and leaves with its ✕ or a swipe back.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, ScrollView, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inWaves, useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { api, peek } from '../lib/api';
import { addAccount, readyOthers } from '../lib/accountsReady';
import { slideTo } from '../lib/accountSlide';
import { Band, MainButton, MenuRow, PageHead } from './kit';
import { Avatar, Icon, Press } from './ui';
import { usePartner } from '../lib/panel';

export function WaveMenu({ open, onClose, songs }: { open: boolean; onClose: () => void; /** An artist with trdds of their own. */ songs?: boolean }) {
  const { t, colors, rtl, lang } = useSettings();
  const account = useAccount(); const me = account.listener; const SOON = '/api/app/w/scheduled'; const [soon, setSoon] = useState(0);
  const insets = useSafeAreaInsets(); const partner = usePartner();
  const { width } = useWindowDimensions();
  const wide = width; const away = rtl ? -1 : 1;
  const [shown, setShown] = useState(false);
  const p = useSharedValue(0);
  useEffect(() => { if (!open || !account.token) return; setSoon(peek<{ waves: unknown[] }>(SOON, account.token)?.waves?.length || 0); api<{ waves: unknown[] }>(SOON, { token: account.token }).then((r) => setSoon(r.waves?.length || 0)).catch(() => {}); account.refreshSaved().catch(() => {}); readyOthers(account.saved, account.listener?.id || 0, 45000); }, [open, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (open) { setShown(true); p.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) }); }
    else p.value = withTiming(0, { duration: 220, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(setShown)(false); });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const dim = useAnimatedStyle(() => ({ opacity: p.value }));
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - p.value) * wide * away }] }));
  const pull = Gesture.Pan().activeOffsetX([-14, 14]).failOffsetY([-14, 14])
    .onUpdate((e) => { p.value = 1 - Math.max(0, Math.min(1, (e.translationX * away) / wide)); })
    .onEnd((e) => { if (p.value < 0.65 || e.velocityX * away > 600) runOnJS(onClose)(); else p.value = withTiming(1, { duration: 160 }); });
  if (!shown || !me) return null;
  const go = (to: any) => () => { onClose(); setTimeout(() => router.push(to), 230); };
  const mine = me.artist ? inWaves(me.artist) : null;
  const qr = { pathname: '/wave-qr', params: mine ? { kind: 'artist', id: String(me.artist!.id), name: mine.name, username: mine.username || me.username || '', avatar: mine.avatar || '', verified: '1' } : { id: String(me.id), name: me.name, username: me.username || '', avatar: me.avatar || '' } };
  const row = (icon: any, label: string, to: any, value?: string) => <MenuRow key={label} icon={icon} label={label} value={value} onPress={go(to)} />;
  const others = account.saved.filter((x) => x.listener.id !== me.id);
  const face = (x: typeof me) => (x.artist ? inWaves(x.artist) : x);
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' }, dim]} />
        <GestureDetector gesture={pull}>
          <Animated.View accessibilityViewIsModal style={[{ position: 'absolute', top: 0, bottom: 0, [rtl ? 'left' : 'right']: 0, width: wide, backgroundColor: colors.page }, slide]}>
            <PageHead close title={t('menuTitle')} onBack={onClose} />
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, transform: [{ scaleX: rtl ? -1 : 1 }] }} contentContainerStyle={{ height: 84, alignItems: 'center', gap: 15, paddingHorizontal: 14 }}>
                <Press onPress={onClose} scaleTo={0.95} accessibilityLabel={face(me).name} style={{ padding: 2.8, borderWidth: 2.2, borderColor: colors.solid, borderRadius: 30, transform: [{ scaleX: rtl ? -1 : 1 }] }}><Avatar name={face(me).name} uri={face(me).avatar || undefined} size={48} /></Press>
                {others.map((x) => <Press key={x.listener.id} haptic scaleTo={0.93} accessibilityLabel={face(x.listener).name} onPress={() => { onClose(); setTimeout(() => { if (x.token) slideTo({ token: x.token, listener: x.listener }); else router.push('/welcome'); }, 230); }} style={{ opacity: 0.6, transform: [{ scaleX: rtl ? -1 : 1 }] }}><Avatar name={face(x.listener).name} uri={face(x.listener).avatar || undefined} size={48} /></Press>)}
                <Press onPress={() => { onClose(); setTimeout(() => addAccount(account.saved, lang, () => router.push('/welcome')), 230); }} scaleTo={0.93} accessibilityLabel={t('addAccount')} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-plus-b" size={20} /></Press>
              </ScrollView>
              <Band />
              {partner ? <>{row('w-frame', t('studioTab'), '/panel')}<Band /></> : null}
              {row('w-history', t('activityCenter'), { pathname: '/wave-settings', params: { page: 'activity' } })}
              {row('w-save', t('savedWaves'), { pathname: '/wave', params: { list: 'saved' } })}
              {row('w-archive', t('storyArchive'), '/story-archive')}
              {row('w-cloud-down', t('offlineWaves'), '/wave-offline')}
              {row('w-qr', t('qrCode'), qr)}
              <Band />
              {row('w-analytics', t('wavesInsights'), '/wave-insights')}
              {row('w-posts', t('managePosts'), { pathname: '/wave-settings', params: { page: 'manage' } })}
              {row('w-schedule', t('scheduledWaves'), '/wave-scheduled', soon ? String(soon) : undefined)}
              {songs && me.artist ? <>
                <Band />
                {row('w-song', t('uploadTrdd'), { pathname: '/studio-track', params: { id: 'new' } })}
                {row('w-sliders', t(partner ? 'pnMyPage' : 'studioTab'), '/studio')}
                {row('w-person', t('artistPageWord'), { pathname: '/artist', params: { id: String(me.artist.id) } })}
              </> : null}
              <MainButton icon="w-settings" label={t('privacyTitle')} onPress={go('/wave-settings')} style={{ marginHorizontal: 12, marginTop: 11 }} />
            </ScrollView>
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}
