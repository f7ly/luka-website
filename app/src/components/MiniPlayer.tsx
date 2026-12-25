// The playing song's bar, like Spotify's: tinted by the cover, cover, title, add, play, thin progress line.
// Swipe it sideways for the next song or the one before.
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeOutDown, runOnJS, SlideInDown, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { useCatalog, type Track } from '../lib/catalog';
import { settle } from '../lib/motion';
import { usePlayer, useProgress } from '../lib/player';
import { useSettings } from '../lib/settings';
import { PlayIcon, Pop, Swap } from './Moving';
import { smallCover, Cover, Icon, Press, T, useRow } from './ui';

/** The thin line: only this redraws as the song plays, and it glides between one second and the next. */
function Line() {
  const { position, duration } = useProgress();
  const p = useSharedValue(0);
  useEffect(() => {
    const to = duration ? Math.min(1, position / duration) : 0;
    p.value = Math.abs(to - p.value) > 0.03 ? to : withTiming(to, { duration: 300, easing: Easing.linear });
  }, [position, duration]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  return (
    <View style={{ position: 'absolute', left: 8, right: 8, bottom: 0, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.25)', direction: 'ltr' } as any}>
      <Animated.View style={[{ height: '100%', backgroundColor: '#fff', borderRadius: 1 }, style]} />
    </View>
  );
}

export function MiniPlayer() {
  const { current } = usePlayer();
  return current ? <Bar track={current} /> : null;
}

function Bar({ track }: { track: Track }) {
  const player = usePlayer();
  const account = useAccount();
  const { artistOf } = useCatalog();
  const { t } = useSettings();
  const row = useRow();
  const artist = artistOf(track);
  const liked = account.isLiked(track.id);
  const x = useSharedValue(0);
  const go = (on: boolean) => { if (on) player.next(); else player.previous(); };
  // To the left: the next song, to the right: the one before (like the cover in the full player).
  const swipe = Gesture.Pan().activeOffsetX([-14, 14]).failOffsetY([-12, 12])
    .onUpdate((e) => { x.value = e.translationX * 0.6; })
    .onEnd((e) => {
      const far = Math.abs(e.translationX) > 70 || Math.abs(e.velocityX) > 650;
      if (!far) { x.value = withSpring(0, settle); return; }
      const left = e.translationX < 0;
      x.value = withTiming(left ? -180 : 180, { duration: 130 }, () => { runOnJS(go)(left); x.value = left ? 120 : -120; x.value = withSpring(0, settle); });
    });
  const words = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.abs(x.value) / 150), transform: [{ translateX: x.value }] }));
  return (
    <Animated.View entering={SlideInDown.duration(320).easing(Easing.out(Easing.cubic))} exiting={FadeOutDown.duration(200)} style={{ paddingHorizontal: 22, marginBottom: 8 }}>
      <GestureDetector gesture={swipe}>
        <View collapsable={false}>
          <Press onPress={() => router.push('/player')} scaleTo={0.98} style={{ borderRadius: 20, overflow: 'hidden', backgroundColor: '#2a2b2f' }}>
            {track.cover ? <Image source={{ uri: smallCover(track.cover) }} style={StyleSheet.absoluteFill} blurRadius={40} contentFit="cover" transition={400} /> : null}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(20,20,22,0.55)' }]} />
            <View style={[row, { gap: 10, padding: 8, paddingBottom: 9 }]}>
              <Animated.View style={[row, { flex: 1, gap: 10 }, words]}>
                <Swap k={track.id} from={0}><Cover uri={track.cover} ratio={track.coverRatio} size={40} radius={12} /></Swap>
                <Swap k={track.id} style={{ flex: 1 }}>
                  <T weight="bold" size={13} numberOfLines={1} style={{ color: '#fff' }}>{track.title}</T>
                  <T size={12} numberOfLines={1} style={{ color: 'rgba(255,255,255,0.7)' }}>{artist.name}</T>
                </Swap>
              </Animated.View>
              <Press haptic onPress={() => account.toggleLike(track.id)} hitSlop={8} scaleTo={0.8} accessibilityLabel={t('like')} style={{ padding: 6 }}>
                <Pop on={liked}><Icon name={liked ? 'checkmark-circle' : 'add-circle-outline'} size={26} color="#fff" /></Pop>
              </Press>
              <Press haptic onPress={player.toggle} hitSlop={8} scaleTo={0.85} accessibilityLabel={player.playing ? t('pause') : t('play')} style={{ padding: 6 }}>
                <PlayIcon playing={player.playing} size={26} color="#fff" />
              </Press>
              {/* Done with it: the song stops and the bar goes, until another one is played. */}
              <Press haptic onPress={player.close} hitSlop={8} scaleTo={0.8} accessibilityLabel={t('closePlayer')} style={{ padding: 6 }}>
                <Icon name="close" size={24} color="rgba(255,255,255,0.85)" />
              </Press>
            </View>
            <Line />
          </Press>
        </View>
      </GestureDetector>
    </Animated.View>
  );
}
