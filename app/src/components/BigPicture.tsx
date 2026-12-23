// A profile's picture opened big, like TikTok's: the round one grows out of where it was, the background comes up whole.
// Yours: change it or share the page. Someone else's: send the page on. Pull it down, or X, to go back.
import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, Share, useWindowDimensions, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { absolute } from '../lib/api';
import { useSettings } from '../lib/settings';
import { keepPicture } from '../lib/profilePhotos';
import { SendRow } from './SendRow';
import { useVideoPlayer, VideoView } from 'expo-video';
import { toast, ToastHost } from './WaveSheets';
import { Avatar, Icon, Press, T } from './ui';

export type Big = { kind: 'face' | 'back'; uri: string; /** A background that moves. */ video?: string; name: string; /** Where the round one is on the page. */ from?: { x: number; y: number; size: number } };
function Film({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = true; p.muted = true; p.audioMixingMode = 'mixWithOthers'; p.play(); });
  return <VideoView player={player} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" nativeControls={false} />;
}
export function BigPicture({ open, mine, link, onClose, onChange }: { open: Big | null; mine: boolean; link: string; onClose: () => void; onChange: () => void }) {
  const { t, colors, rtl } = useSettings();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const go = useSharedValue(0); const y = useSharedValue(0);
  const [people, setPeople] = useState(false);
  useEffect(() => { if (open) { setPeople(false); y.value = 0; go.value = 0; go.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) }); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = (then?: () => void) => { const end = () => { onClose(); then?.(); }; go.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }, (d) => { if (d) runOnJS(end)(); }); };
  const shut = () => close();
  const BIG = Math.min(width * 0.84, 420);
  const top = height * 0.4 - BIG / 2;
  const f = open?.from || { x: width / 2 - 58, y: height * 0.4 - 58, size: 116 };
  const pan = Gesture.Pan().activeOffsetY([-14, 14]).onUpdate((e) => { y.value = e.translationY; })
    .onEnd((e) => { if (Math.abs(e.translationY) > 110 || Math.abs(e.velocityY) > 900) runOnJS(shut)(); else y.value = withTiming(0, { duration: 180 }); });
  const shade = useAnimatedStyle(() => ({ opacity: go.value * interpolate(Math.abs(y.value), [0, 320], [1, 0.4], 'clamp') }));
  const face = useAnimatedStyle(() => ({ transform: [
    { translateX: interpolate(go.value, [0, 1], [f.x + f.size / 2 - width / 2, 0]) },
    { translateY: interpolate(go.value, [0, 1], [f.y + f.size / 2 - (top + BIG / 2), 0]) + y.value },
    { scale: interpolate(go.value, [0, 1], [f.size / BIG, 1]) }] as any }));
  // The background is there whole from the first moment, at the top where it was, and comes down to the middle as the page
  // behind goes dark; back up the same way.
  const [shape, setShape] = useState(9 / 16);
  const tall = Math.min(width * shape, height * 0.7); const rest = height * 0.47 - tall / 2;
  const back = useAnimatedStyle(() => ({ opacity: interpolate(go.value, [0, 0.12], [0, 1], 'clamp'), transform: [{ translateY: interpolate(go.value, [0, 1], [-rest, 0]) + y.value }] as any }));
  if (!open) return null;
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const text = encodeURIComponent(open.name + '\n' + link);
  const apps: [any, string, string, () => void][] = [
    ['link', t('copyLink'), '#5b6cf0', () => { Clipboard.setStringAsync(link).catch(() => {}); toast(t('copied')); }],
    ['paper-plane', t('friends'), '#fe2c55', () => setPeople(true)],
    ['logo-whatsapp', 'WhatsApp', '#25d366', () => { Linking.openURL(`whatsapp://send?text=${text}`).catch(() => {}); }],
    ['paper-plane-outline', 'Telegram', '#2aa3df', () => { Linking.openURL(`tg://msg?text=${text}`).catch(() => {}); }],
    ['chatbubble', 'SMS', '#34c759', () => { Linking.openURL(`sms:&body=${text}`).catch(() => {}); }],
    ['ellipsis-horizontal', t('moreOptions'), '#5f7f9f', () => { Share.share({ message: open.name + '\n' + link, url: link }).catch(() => {}); }],
  ];
  const line = (icon: any, label: string, press: () => void) => (
    <Press key={icon} onPress={press} style={{ flexDirection: dir, alignItems: 'center', gap: 14, height: 54, paddingHorizontal: 18 }}><Icon name={icon} size={21} color="#fff" /><T weight="medium" size={16} style={{ color: '#fff' }}>{label}</T></Press>
  );
  const save = () => { keepPicture(absolute(open.video || open.uri)).then((ok) => { if (ok) toast(t('savedToPhotos')); }).catch(() => toast(t('somethingWrong'))); };
  return (
    <Modal visible transparent animationType="none" onRequestClose={shut}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }, shade]}><Pressable onPress={shut} accessibilityLabel={t('closeWord')} style={{ flex: 1 }} /></Animated.View>
        <GestureDetector gesture={pan}>
          {open.kind === 'face'
            ? <Animated.View style={[{ position: 'absolute', top, left: (width - BIG) / 2, width: BIG, height: BIG, borderRadius: BIG / 2, overflow: 'hidden' }, face]}><Avatar name={open.name} uri={open.uri || undefined} size={BIG} /></Animated.View>
            : <Animated.View style={[{ position: 'absolute', top: rest, left: 0, width, height: tall, overflow: 'hidden' }, back]}>
                <Image source={{ uri: absolute(open.uri) }} onLoad={(e) => { const p = e.source; if (p?.width && p?.height) setShape(p.height / p.width); }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                {open.video ? <Film uri={absolute(open.video)} /> : null}
              </Animated.View>}
        </GestureDetector>
        <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', top: insets.top + 8, left: 0, right: 0, bottom: insets.bottom + 16, justifyContent: 'space-between' }, shade]}>
          <Press onPress={shut} hitSlop={12} accessibilityLabel={t('closeWord')} style={{ width: 44, height: 44, marginHorizontal: 10, alignSelf: rtl ? 'flex-end' : 'flex-start', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={29} color="#fff" /></Press>
          {open.kind === 'back' ? (mine ? (
            <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 12, paddingTop: 12, borderTopWidth: 0.5, borderTopColor: 'rgba(255,255,255,0.16)' }}>
              <Press onPress={save} style={{ flex: 1, height: 50, borderRadius: 25, backgroundColor: '#2c2c2e', alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={16} style={{ color: '#fff' }}>{t('download')}</T></Press>
              <Press onPress={() => close(onChange)} style={{ flex: 1, height: 50, borderRadius: 25, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={16} style={{ color: '#fff' }}>{t('changeWord')}</T></Press>
            </View>
          ) : null) : mine && !people ? (
            <View style={{ marginHorizontal: 14, borderRadius: 16, backgroundColor: '#232325', paddingVertical: 6 }}>
              {line('pencil-outline', t('changePhotoWord'), () => close(onChange))}
              {line('arrow-redo-outline', t('shareProfile'), () => { Share.share({ message: open.name + '\n' + link, url: link }).catch(() => {}); })}
            </View>
          ) : people ? (
            <View style={{ marginHorizontal: 10, borderRadius: 18, backgroundColor: colors.bg, paddingVertical: 14 }}><SendRow what={{ body: link }} /></View>
          ) : (
            <View style={{ gap: 14 }}>
              <T size={14} style={{ color: 'rgba(255,255,255,0.7)', textAlign: 'center' }}>{t('shareProfile')}</T>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: dir, gap: 8, paddingHorizontal: 14, flexGrow: 1, justifyContent: 'center' }}>
                {apps.map(([icon, label, color, press]) => (
                  <Press key={label} onPress={press} scaleTo={0.92} style={{ width: 66, alignItems: 'center', gap: 7 }}>
                    <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={24} color="#fff" /></View>
                    <T size={11.5} numberOfLines={1} style={{ color: 'rgba(255,255,255,0.75)' }}>{label}</T>
                  </Press>
                ))}
              </ScrollView>
            </View>
          )}
        </Animated.View>
        <ToastHost />
      </GestureHandlerRootView>
    </Modal>
  );
}
