// Someone wrote to you while the app is open: a card drops from the top over anything on screen, with
// their picture, name and streak, what they sent and a small picture of it. A tap opens the chat, a
// push upward puts it away, and it goes by itself after a few seconds.
import * as Haptics from '../lib/haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { useCatalog } from '../lib/catalog';
import type { WordKey } from '../lib/i18n';
import { bannerHost, type Said } from '../lib/messageBanner';
import { useSettings } from '../lib/settings';
import { appLocked } from './AppLock';
import { Streak } from './Streak';
import { Avatar, Icon, Press, smallCover, T } from './ui';

const TALL = 72, STAYS = 4500;

/** What the server's one line says, in the app's language. */
export function saidLine(t: (k: WordKey, v?: any) => string, body: string) {
  const one: Record<string, WordKey> = { '🎬 Sent you a wave': 'sentAWave', '🎬': 'sentAWave', 'Sent you a story': 'sentAStory', 'Wants to send you a message': 'wantsToMessage', '📷 Photo': 'sentAPhoto', '📷': 'sentAPhoto', '🎥 Video': 'sentAVideo', '📊 Poll': 'sentAPoll', '📊': 'sentAPoll', '🎥': 'sentAVideo', '🎤 Voice note': 'sentAVoice', '🎤': 'sentAVoice', '🎵': 'sentASong' };
  if (one[body]) return t(one[body]);
  const m = body.match(/^Reacted (\S+) to your (message|story)$/);
  if (m) return t(m[2] === 'story' ? 'reactedStory' : 'reactedMessage', { emoji: m[1] });
  for (const [start, key] of [['Replied to your story: ', 'repliedStory'], ['Answered your question: ', 'answeredYou']] as [string, WordKey][]) if (body.startsWith(start)) return t(key, { text: body.slice(start.length) });
  if (/^Added you to a group/.test(body)) return t('addedToGroup');
  return body;
}

export function MessageBanner() {
  const { t, rtl, colors } = useSettings();
  const insets = useSafeAreaInsets();
  const catalog = useCatalog();
  const [said, setSaid] = useState<Said | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null); const last = useRef(0);
  const away = -(insets.top + TALL + 20);
  const y = useSharedValue(away);
  const gone = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; setSaid(null); };
  const leave = () => { y.value = withTiming(away, { duration: 220, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(gone)(); }); };
  const wait = () => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(leave, STAYS); };
  const hold = () => { if (timer.current) clearTimeout(timer.current); };
  useEffect(() => {
    const off = bannerHost((next) => {
      // Behind the Face ID lock nobody's words show.
      if (appLocked()) return;
      // More about the one already said (its picture): it joins that card, unless it's gone or another took its place.
      if (last.current === next.key) { setSaid((now) => (now?.key === next.key ? next : now)); return; }
      last.current = next.key;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setSaid(next);
    });
    return () => { off(); if (timer.current) clearTimeout(timer.current); };
  }, []);
  useEffect(() => {
    if (!said) return;
    y.value = withTiming(0, { duration: 340, easing: Easing.out(Easing.cubic) });
    wait();
  }, [said?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const drop = useAnimatedStyle(() => ({ transform: [{ translateY: Math.min(0, y.value) }] }));
  const push = Gesture.Pan().activeOffsetY([-6, 6]).failOffsetX([-20, 20])
    .onStart(() => { runOnJS(hold)(); })
    .onUpdate((e) => { y.value = Math.min(0, e.translationY); })
    .onEnd((e) => { if (e.translationY < -18 || e.velocityY < -400) runOnJS(leave)(); else { y.value = withTiming(0, { duration: 160 }); runOnJS(wait)(); } });
  if (!said) return null;
  const open = () => { const to = said.link; leave(); router.push(to as any); };
  const track = said.trackId ? catalog.byId(said.trackId) : undefined;
  const thumb = said.thumb || (track ? smallCover(track.cover) : '');
  const row = rtl ? 'row-reverse' as const : 'row' as const;
  const name = said.title || said.person?.name || 'LuKaWaves';
  // Only as big as the card, so the rest of the screen stays yours to touch.
  const card = (
    <GestureHandlerRootView style={{ flex: undefined, position: 'absolute', top: insets.top, left: 8, right: 8, height: TALL, zIndex: 900 }}>
      <GestureDetector gesture={push}>
        <Animated.View style={[{ height: TALL, borderRadius: 14, backgroundColor: 'rgba(40,40,42,0.97)', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }, drop]}>
          <Press onPress={open} scaleTo={0.985} accessibilityLabel={`${name}. ${saidLine(t, said.body)}`} style={{ height: TALL, flexDirection: row, alignItems: 'center', gap: 11, paddingHorizontal: 11 }}>
            <View>
              <Avatar name={said.person?.name || name} uri={said.person?.avatar || undefined} size={48} />
              <View style={{ position: 'absolute', right: -3, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.theme ? colors.solid : '#fff', borderWidth: 2, borderColor: '#28282a', alignItems: 'center', justifyContent: 'center' }}><Icon name="paper-plane" size={9} color={colors.theme ? colors.solidText : '#000'} /></View>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: row, alignItems: 'center', gap: 5 }}>
                <T weight="bold" size={15} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{name}</T>
                <Streak s={said.streak} name={name} size={14} still />
              </View>
              <T size={14.5} numberOfLines={1} style={{ color: 'rgba(255,255,255,0.82)', textAlign: rtl ? 'right' : 'left' }}>{saidLine(t, said.body)}</T>
            </View>
            {thumb ? <Image source={{ uri: thumb }} style={{ width: 42, height: 42, borderRadius: 7, backgroundColor: '#3a3a3c' }} contentFit="cover" /> : null}
          </Press>
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
  return Platform.OS === 'ios' ? <FullWindowOverlay>{card}</FullWindowOverlay> : card;
}
