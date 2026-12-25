// While a wave goes up: its cover with a ring filling round the percentage, at the corner of the feed.
// Once it's out: "Posted, everyone can watch it", with your people and apps to share it to, like TikTok's.
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Share, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeOutUp, runOnJS, SlideInUp, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { API_BASE, api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { loadInbox, useInbox } from '../lib/social';
import { reportShare, type Wave } from '../lib/waves';
import { ask } from '../lib/ask';
import { dismissUpload, retryUpload, uploadToCancel, useUpload } from '../lib/waveUpload';
import { whenLabel } from './WhenPicker';
import { Avatar, Icon, Press, T } from './ui';
import { RowScroll, toast } from './WaveSheets';

const SIZE = 34, LINE = 3;
/** A ring drawn from two halves, each turning into view. */
function Ring({ part }: { part: number }) {
  const p = useSharedValue(part);
  useEffect(() => { p.value = withTiming(part, { duration: 350, easing: Easing.out(Easing.quad) }); }, [part]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = useAnimatedStyle(() => ({ transform: [{ rotate: `${-135 + Math.min(0.5, p.value) * 360}deg` }] }));
  const second = useAnimatedStyle(() => ({ transform: [{ rotate: `${-135 + Math.max(0, p.value - 0.5) * 360}deg` }] }));
  const arc = { width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: LINE, borderColor: 'transparent' } as const;
  return (
    <View style={{ width: SIZE, height: SIZE }}>
      <View style={{ position: 'absolute', width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: LINE, borderColor: 'rgba(255,255,255,0.28)' }} />
      <View style={{ position: 'absolute', left: SIZE / 2, width: SIZE / 2, height: SIZE, overflow: 'hidden' }}><Animated.View style={[arc, { position: 'absolute', left: -SIZE / 2, borderTopColor: '#fff', borderRightColor: '#fff' }, first]} /></View>
      <View style={{ position: 'absolute', left: 0, width: SIZE / 2, height: SIZE, overflow: 'hidden' }}><Animated.View style={[arc, { position: 'absolute', left: 0, borderBottomColor: '#fff', borderLeftColor: '#fff' }, second]} /></View>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={9.5} style={{ color: '#fff' }}>{Math.round(part * 100)}%</T></View>
    </View>
  );
}

/** From where it was on the post page, big, to its corner. */
function Fly({ children }: { children: React.ReactNode }) {
  const p = useSharedValue(0);
  useEffect(() => { p.value = withDelay(120, withTiming(1, { duration: 420, easing: Easing.bezier(0.3, 0, 0.1, 1) })); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - p.value) * 28 }, { translateY: (1 - p.value) * 34 }, { scale: 1 + (1 - p.value) * 1.1 }] as any }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

export function PostedCard({ top, bannerTop }: { top: number; bannerTop: number }) {
  const { t, lang } = useSettings();
  const job = useUpload();
  // Up, and being checked behind the scenes: nothing on the corner, it's already playing.
  if (!job || job.state === 'checking') return null;
  if (job.state === 'done' && job.wave && !job.scheduled) return <Banner key={job.id} wave={job.wave} top={bannerTop} />;
  const said = job.state === 'failed' ? [t('wavePostFailed'), t('tryAgain')] : job.state === 'blocked' ? [t('waveBlocked'), t('tapToView')] : job.scheduled ? [t('scheduledFor', { when: whenLabel(job.scheduled, lang) }), t('tapToView')] : null;
  const stop = () => {
    const cancel = uploadToCancel(); if (!cancel) return;
    ask(t('cancelUploadQ'), t('cancelUploadHint'), t('cancelUpload'), t('keepUploading')).then((yes) => { if (yes) cancel(); });
  };
  const open = () => {
    if (job.state === 'up') stop();
    else if (job.state === 'failed') retryUpload();
    else if (job.state === 'blocked' && job.wave) { dismissUpload(); router.push({ pathname: '/wave', params: { id: String(job.wave.id) } }); }
    else if (job.scheduled) { dismissUpload(); router.push('/wave-scheduled'); }
  };
  return (
    <View key={job.id} style={{ position: 'absolute', top, left: 12, zIndex: 30 }}>
      <Fly>
      <Press onPress={open} scaleTo={0.96} style={said ? { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 4, paddingRight: 12, borderRadius: 12, backgroundColor: '#1c1c1e' } : undefined}>
        <View style={{ width: 44, height: 58, borderRadius: 7, overflow: 'hidden', backgroundColor: '#222' }}>
          {job.cover ? <Image source={typeof job.cover === 'string' ? { uri: job.cover } : job.cover} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.4)' }}>
            {said ? <Icon name={job.scheduled ? 'time' : 'alert-circle'} size={22} color={job.scheduled ? '#fff' : '#fe2c55'} /> : <Ring part={job.progress} />}
          </View>
        </View>
        {said ? <View style={{ gap: 2 }}><T weight="bold" size={13} style={{ color: '#fff' }}>{said[0]}</T><T size={12} style={{ color: 'rgba(255,255,255,0.75)' }}>{said[1]}</T></View> : null}
        {said ? <Press onPress={dismissUpload} hitSlop={10}><Icon name="close" size={16} color="#fff" /></Press> : null}
      </Press>
      {said ? null : <Press onPress={stop} hitSlop={10} accessibilityLabel={t('cancelUpload')} style={{ position: 'absolute', top: -7, right: -7, width: 22, height: 22, borderRadius: 11, backgroundColor: '#1c1c1e', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={13} color="#fff" /></Press>}
      </Fly>
    </View>
  );
}

function Banner({ wave, top }: { wave: Wave; top: number }) {
  const { t, rtl, colors } = useSettings();
  const { token } = useAccount();
  const chats = useInbox();
  const [sent, setSent] = useState<number[]>([]);
  const [held, setHeld] = useState(false);
  useEffect(() => { if (!chats) loadInbox(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Goes by itself, unless you're using it.
  useEffect(() => { if (held) return; const id = setTimeout(dismissUpload, 7000); return () => clearTimeout(id); }, [held, sent.length]);
  const y = useSharedValue(0);
  const look = useAnimatedStyle(() => ({ transform: [{ translateY: Math.min(0, y.value) }] }));
  const up = Gesture.Pan().activeOffsetY([-8, 8]).failOffsetX([-14, 14]).onUpdate((e) => { y.value = e.translationY; }).onEnd((e) => { if (e.translationY < -24) runOnJS(dismissUpload)(); else y.value = withTiming(0); });
  const link = `${API_BASE}/wave?id=${wave.id}`;
  const text = encodeURIComponent((wave.title || wave.caption || '').slice(0, 120) + '\n' + link);
  const counted = () => reportShare(wave.id, token);
  const send = (id: number) => { if (sent.includes(id)) return; setSent((l) => [...l, id]); api(`/api/app/s/messages/${id}`, { method: 'POST', body: { body: link }, token }).then(() => { counted(); loadInbox(); }).catch((e: any) => { setSent((l) => l.filter((x) => x !== id)); toast(e?.message || t('somethingWrong')); }); };
  const who = wave.visibility === 'followers' ? 'postedFollowers' : wave.visibility === 'friends' ? 'postedFriends' : wave.visibility === 'me' ? 'postedMe' : 'postedEveryone';
  const apps: [any, string, string, () => void][] = [
    ['link', t('copyLink'), '#5b6cf0', () => { Clipboard.setStringAsync(link).catch(() => {}); counted(); toast(t('copied')); }],
    ['logo-whatsapp', 'WhatsApp', '#25d366', () => { Linking.openURL(`whatsapp://send?text=${text}`).then(counted).catch(() => {}); }],
    ['paper-plane', 'Telegram', '#2aa3df', () => { Linking.openURL(`tg://msg?text=${text}`).then(counted).catch(() => {}); }],
    ['share-outline', t('moreOptions'), '#4a4a4e', () => { Share.share({ message: link, url: link }).then((r) => { if ((r as any)?.action !== 'dismissedAction') counted(); }).catch(() => {}); }],
  ];
  const item = (key: string, face: any, label: string, go: () => void) => (
    <Press key={key} onPress={() => { setHeld(true); go(); }} scaleTo={0.92} style={{ width: 64, alignItems: 'center', gap: 5 }}>{face}<T size={11} numberOfLines={1} style={{ color: 'rgba(255,255,255,0.8)' }}>{label}</T></Press>
  );
  return (
    <GestureDetector gesture={up}>
      <Animated.View entering={SlideInUp.duration(320).easing(Easing.out(Easing.cubic))} exiting={FadeOutUp.duration(200)} style={[{ position: 'absolute', top, left: 8, right: 8, zIndex: 40, borderRadius: 14, backgroundColor: 'rgba(38,38,40,0.97)', paddingVertical: 12, gap: 10 }, look]}>
        <T weight="bold" size={15} style={{ color: '#fff', paddingHorizontal: 14, textAlign: rtl ? 'right' : 'left' }}>{t(who as any)}</T>
        {wave.visibility === 'me' ? null : (
          <RowScroll onScrollBeginDrag={() => setHeld(true)} contentContainerStyle={{ paddingHorizontal: 8, flexDirection: rtl ? 'row-reverse' : 'row' }}>
            {(chats || []).slice(0, 8).map((x) => item('p' + x.person.id, (
              <View><Avatar name={x.person.name} uri={x.person.avatar || undefined} size={46} />
                <View style={{ position: 'absolute', right: -3, bottom: -1, width: 19, height: 19, borderRadius: 10, backgroundColor: colors.brand, borderWidth: 2, borderColor: '#262628', alignItems: 'center', justifyContent: 'center' }}><Icon name={sent.includes(x.person.id) ? 'checkmark' : 'paper-plane'} size={9} color="#fff" /></View></View>
            ), sent.includes(x.person.id) ? t('sentWord') : x.person.name, () => send(x.person.id)))}
            {apps.map(([icon, label, color, go]) => item(label, <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={22} color="#fff" /></View>, label, go))}
          </RowScroll>
        )}
      </Animated.View>
    </GestureDetector>
  );
}
