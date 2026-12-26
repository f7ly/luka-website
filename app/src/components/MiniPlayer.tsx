// The playing song: a pill over the bar in the page's opposite colour. Swipe it sideways for the next song or the one before,
// hold it for everything else (closing it too).
import { router } from 'expo-router';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeOutDown, runOnJS, SlideInDown, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useCatalog, type Track } from '../lib/catalog';
import { settle } from '../lib/motion';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { opposite } from '../lib/themes';
import { PlayButton, Sign, Swap } from './Moving';
import { useTrackMenu } from './TrackMenu';
import { Icon, Press, T, tight, useRow, WholeCover } from './ui';

export function MiniPlayer() {
  const { current } = usePlayer();
  return current ? <Bar track={current} /> : null;
}

function Bar({ track }: { track: Track }) {
  const player = usePlayer();
  const { artistOf } = useCatalog();
  const { t, colors, rtl } = useSettings(); const other = opposite(colors); const menu = useTrackMenu();
  const row = useRow();
  const artist = artistOf(track);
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
  // Always at the pill's far end.
  const close = <Press haptic song onPress={player.close} hitSlop={8} accessibilityLabel={t('closePlayer')}><Icon name="w-t-close" size={21} color={other.muted} /></Press>;
  return (
    <Animated.View entering={SlideInDown.duration(320).easing(Easing.out(Easing.cubic))} exiting={FadeOutDown.duration(200)} style={{ paddingHorizontal: 22, marginBottom: 8 }}>
      <GestureDetector gesture={swipe}>
        <View collapsable={false}>
          <Press onPress={() => router.push('/player')} onLongPress={() => menu.open(track, { first: [{ icon: 'close', label: t('closePlayer'), onPress: player.close }] })} scaleTo={0.98} style={[row, { height: 60, borderRadius: 30, overflow: 'hidden', backgroundColor: other.bg, paddingHorizontal: 8, gap: 12, alignItems: 'center' }]}>
            <Animated.View style={[row, { flex: 1, gap: 12, alignItems: 'center' }, words]}>
              <Swap k={track.id} from={0}><WholeCover track={track} room={{ width: 78, height: 44 }} radius={14} round /></Swap>
              <Swap k={track.id} style={{ flex: 1 }}>
                <T weight="semi" size={15.5} numberOfLines={1} style={{ color: other.text, lineHeight: 20, letterSpacing: tight(track.title, -0.39) }}>{track.title}</T>
                <T size={13} numberOfLines={1} style={{ color: other.muted, lineHeight: 17 }}>{artist.name}</T>
              </Swap>
            </Animated.View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, direction: 'ltr' } as any}>
              {rtl ? close : null}
              <PlayButton playing={player.playing} size={26} color={other.text} onPress={player.toggle} hitSlop={8} />
              <Press haptic song onPress={player.next} hitSlop={8} accessibilityLabel={t('next')}><Sign name="next" size={26} color={other.text} /></Press>
              {rtl ? null : close}
            </View>
          </Press>
        </View>
      </GestureDetector>
    </Animated.View>
  );
}
