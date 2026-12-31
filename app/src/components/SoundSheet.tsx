// The sound of a wave, over it: the wave grows small above it and goes on playing. Drawn down, or a tap over it, closes it.
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSound } from '../app/sound';
import { useCatalog, type Track } from '../lib/catalog';
import { originalTrack } from '../lib/originals';
import { InSheet, Night, useSettings } from '../lib/settings';
import { useDeck, usePlaying } from '../lib/waveDeck';
import type { Wave } from '../lib/waves';
import { Sign } from './Moving';
import { Icon, Press } from './ui';

/** How much of the screen it takes. */
export const SOUND_PART = 0.73;
/** How small the wave over it is. */
export const SOUND_SMALL = 0.352;

type Way = { wave: Wave; tall: number; onClose: () => void; /** 0 closed, 1 open: the wave behind follows it. */ calm: SharedValue<number>; /** Its page is the one on screen. */ here: boolean };
export function SoundSheet(p: Way) {
  const catalog = useCatalog(); const { wave } = p;
  const track = (wave.trackId ? catalog.byId(wave.trackId) : undefined) || (wave.matchedTrackId ? catalog.byId(wave.matchedTrackId) : undefined) || originalTrack(wave.original);
  const none = !track; useEffect(() => { if (none) p.onClose(); }, [none]); // eslint-disable-line react-hooks/exhaustive-deps
  return track ? <Night><InSheet><Sheet {...p} track={track} /></InSheet></Night> : null;
}

function Sheet({ wave, tall, track, onClose, calm, here }: Way & { track: Track }) {
  const { t, colors, rtl } = useSettings();
  const deck = useDeck(wave.id); const playing = usePlaying(wave.id); const on = Boolean(playing && !playing.paused);
  useEffect(() => { if (!deck) return; deck.hold(true); return () => deck.hold(false); }, [deck]);
  // Stopped from here, it goes on when this is closed.
  const stopped = useRef(false); const now = useRef(playing); if (playing) now.current = playing;
  useEffect(() => () => { if (stopped.current && now.current?.paused) now.current.set(false); }, []);
  const toggle = () => { if (!playing) return; stopped.current = !playing.paused; playing.set(!playing.paused); };
  const sound = useSound(track.id, { given: track, face: wave.author.avatar, sheet: true, cover: { onPress: toggle, label: t(on ? 'pause' : 'play'), over: deck && playing && !on ? <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' }}><Sign name="play" size={20} color="#fff" /></View> : null } });
  const y = useSharedValue(tall); const going = useRef(false); const [, setUp] = useState(false);
  const close = () => { if (going.current) return; going.current = true; y.value = withTiming(tall, { duration: 240, easing: Easing.in(Easing.cubic) }, () => { runOnJS(onClose)(); }); };
  useEffect(() => { y.value = withTiming(0, { duration: 300, easing: Easing.out(Easing.cubic) }, () => { runOnJS(setUp)(true); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!here) return; const key = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; }); return () => key.remove(); }, [here]); // eslint-disable-line react-hooks/exhaustive-deps
  useAnimatedReaction(() => 1 - y.value / tall, (v) => { calm.value = Math.max(0, Math.min(1, v)); }, [tall]);
  useEffect(() => () => { calm.value = 0; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const listY = useSharedValue(0); const from = useSharedValue(0); const moving = useSharedValue(false);
  const onList = useAnimatedScrollHandler((e) => { listY.value = e.contentOffset.y; });
  const list = Gesture.Native();
  // Anywhere on it, once what's in it is at its top.
  const pull = Gesture.Pan().activeOffsetY([-8, 8]).failOffsetX([-20, 20]).simultaneousWithExternalGesture(list)
    .onStart(() => { moving.value = false; })
    .onUpdate((e) => { if (!moving.value) { if (listY.value > 0.5 || e.translationY <= 0) return; moving.value = true; from.value = e.translationY; } y.value = Math.max(0, e.translationY - from.value); })
    .onEnd((e) => { if (moving.value) { if (y.value > 110 || e.velocityY > 900) runOnJS(close)(); else y.value = withTiming(0, { duration: 200, easing: Easing.out(Easing.cubic) }); } moving.value = false; });
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 40 }}>
      <Pressable accessibilityLabel={t('closeWord')} onPress={close} style={{ flex: 1 }} />
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: tall, backgroundColor: colors.sheet, borderTopLeftRadius: 12, borderTopRightRadius: 12, overflow: 'hidden' }, move]}>
        <GestureDetector gesture={Gesture.Simultaneous(pull, list)}>
          <Animated.ScrollView onScroll={onList} scrollEventThrottle={16} bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 20, paddingBottom: sound.foot ? sound.under : 20 }}>
            {sound.head}{sound.grid}
          </Animated.ScrollView>
        </GestureDetector>
        <View pointerEvents="none" style={{ position: 'absolute', top: 5, left: 0, right: 0, alignItems: 'center' }}><View style={{ width: 44, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)' }} /></View>
        {sound.share ? <Press onPress={sound.share} hitSlop={10} scaleTo={0.9} accessibilityLabel={t('share')} style={{ position: 'absolute', top: 20, [rtl ? 'left' : 'right']: 16 }}><Icon name="w-share" size={24} flip /></Press> : null}
        {sound.foot}
      </Animated.View>
    </View>
  );
}
