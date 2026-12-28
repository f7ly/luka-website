// The row of photos at the bottom of the editor, like TikTok's: tap one to see it, press and hold to
// pick it up — drag it left or right to change the order, or down onto Delete to take it out — and +
// to add more. Laid over the whole editor (touches pass through everywhere else).
import * as Haptics from '../lib/haptics';
import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import { placeInRow } from '../lib/waveEdit';
import { Icon, Press, T } from './ui';

const W = 42; const H = 42; const GAP = 6; const PAD = 16;

export function PhotoStrip({ photos, current, onGo, onMove, onDelete, onAdd, canAdd, bottom, onDragging, away = false, onAway }: {
  photos: string[]; current: number; onGo: (i: number) => void; onMove: (from: number, to: number) => void; onDelete: (i: number) => void;
  onAdd: () => void; canAdd: boolean; bottom: number; /** Folded away, to see the whole picture. */ away?: boolean; onAway?: (away: boolean) => void; onDragging: (on: boolean) => void;
}) {
  const { t } = useSettings();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const x = useSharedValue(0); const y = useSharedValue(0);
  const [held, setHeld] = useState<number | null>(null);
  const deleteTop = screen.height - insets.bottom - 84;
  const contentW = PAD * 2 + photos.length * (W + GAP) - GAP + (canAdd ? W + GAP : 0);
  const left = Math.max(0, (screen.width - contentW) / 2) + PAD;
  // (Many photos: the row may have been moved along.)
  const along = useRef(0);
  const indexAt = (px: number) => placeInRow(px, left, contentW > screen.width ? along.current : 0, W, GAP, photos.length);

  const pick = (i: number) => { setHeld(i); onDragging(true); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); };
  const drop = (i: number, px: number, py: number) => {
    setHeld(null); onDragging(false);
    if (py > deleteTop) { if (photos.length > 1) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); onDelete(i); } return; }
    const to = indexAt(px);
    if (to !== i) onMove(i, to);
  };
  const gestureFor = (i: number) => Gesture.Exclusive(
    Gesture.Pan().activateAfterLongPress(220)
      .onStart((e) => { x.value = e.absoluteX; y.value = e.absoluteY; runOnJS(pick)(i); })
      .onUpdate((e) => { x.value = e.absoluteX; y.value = e.absoluteY; })
      .onEnd((e) => { runOnJS(drop)(i, e.absoluteX, e.absoluteY); })
      .onFinalize((_e, ok) => { if (!ok) runOnJS(setHeld)(null); }),
    Gesture.Tap().onEnd(() => { runOnJS(onGo)(i); }),
  );

  const floating = useAnimatedStyle(() => ({ transform: [{ translateX: x.value - (W * 1.3) / 2 }, { translateY: y.value - (H * 1.3) / 2 }] as any }));
  const bin = useAnimatedStyle(() => ({ backgroundColor: y.value > deleteTop ? '#77777d' : 'rgba(20,20,22,0.92)' }));
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom, alignItems: 'center' }}>
        {onAway ? <Press onPress={() => onAway(!away)} hitSlop={12} accessibilityLabel={t(away ? 'photos' : 'closeWord')} style={{ width: 44, height: 22, alignItems: 'center', justifyContent: 'center' }}><Icon name={away ? 'chevron-up' : 'chevron-down'} size={17} color="#fff" /></Press> : null}
        {away ? null : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} onScroll={(e) => { along.current = e.nativeEvent.contentOffset.x; }} scrollEventThrottle={16} scrollEnabled={held === null} style={{ maxWidth: '100%' }} contentContainerStyle={{ gap: GAP, paddingHorizontal: PAD, alignItems: 'center' }}>
          {photos.map((uri, i) => (
            <GestureDetector key={uri + i} gesture={gestureFor(i)} touchAction="pan-x">
              <View style={{ width: W, height: H, borderRadius: 9, overflow: 'hidden', borderWidth: 2, borderColor: i === current ? '#fff' : 'transparent', opacity: held === i ? 0.25 : i === current ? 1 : 0.75 }}>
                <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
              </View>
            </GestureDetector>
          ))}
          {canAdd ? (
            <Press onPress={onAdd} style={{ width: W, height: H, borderRadius: 9, backgroundColor: 'rgba(80,80,84,0.85)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="add" size={24} color="#fff" />
            </Press>
          ) : null}
        </ScrollView>
        )}
      </View>
      {held !== null ? (
        <>
          {/* Drop here to take the photo out. */}
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: insets.bottom + 84, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }, bin]}>
            <Icon name="trash-outline" size={20} color="#fff" />
            <T weight="bold" size={15} style={{ color: '#fff' }}>{t('delete')}</T>
          </Animated.View>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, width: W * 1.3, height: H * 1.3, borderRadius: 8, overflow: 'hidden', borderWidth: 2, borderColor: '#fff' }, floating]}>
            <Image source={{ uri: photos[held] }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}
