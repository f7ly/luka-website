// A photo as a story's sticker, like Instagram's: cut to a shape, and the page where a tap changes that
// shape and two fingers crop and turn the photo inside it.
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSettings } from '../lib/settings';
import { dashes, heartPieces, moveCut, nextShape, photoIn, shapeBox, type PhotoCut } from '../lib/photoShape';
import type { StorySticker } from './StoryLayers';
import { Press, T } from './ui';

type Photo = Extract<StorySticker, { type: 'photo' }>;

/** The photo, cut to its shape (a tap on it is a tap on the story). */
export function CutPhoto({ s, k }: { s: PhotoCut & { photo: string }; k: number }) {
  const box = shapeBox(s); const w = box.w * k, h = box.h * k; const p = photoIn(s, w, h);
  // (Moved by transforms: a place is rounded to a whole pixel, and the heart's two pieces would show their seam.)
  // In a piece whose middle is (mx, my) from the shape's, itself turned by `lean`.
  const inside = (pw: number, ph: number, mx: number, my: number, lean: number) => {
    const a = (-lean * Math.PI) / 180; const vx = p.x - mx, vy = p.y - my;
    return <Image source={{ uri: s.photo }} contentFit="fill" style={{ position: 'absolute', width: p.w, height: p.h, left: 0, top: 0, transform: [{ translateX: pw / 2 + vx * Math.cos(a) - vy * Math.sin(a) - p.w / 2 }, { translateY: ph / 2 + vx * Math.sin(a) + vy * Math.cos(a) - p.h / 2 }, { rotate: p.turn - lean + 'deg' }] }} />;
  };
  if (s.shape === 'heart') {
    return (
      <View pointerEvents="none" style={{ width: w, height: h }}>
        {heartPieces(w).map((q) => (
          <View key={q.turn} style={{ position: 'absolute', width: q.w, height: q.h, left: 0, top: 0, borderTopLeftRadius: q.w / 2, borderTopRightRadius: q.w / 2, overflow: 'hidden', transform: [{ translateX: w / 2 + q.x - q.w / 2 }, { translateY: h / 2 + q.y - q.h / 2 }, { rotate: q.turn + 'deg' }] }}>{inside(q.w, q.h, q.x, q.y, q.turn)}</View>
        ))}
      </View>
    );
  }
  return <View pointerEvents="none" style={{ width: w, height: h, borderRadius: s.shape === 'circle' ? w / 2 : 6 * k, overflow: 'hidden', backgroundColor: '#222' }}>{inside(w, h, 0, 0, 0)}</View>;
}

/** Changing its shape: a tap goes on to the next one; fingers move, pinch and turn the photo inside it. */
export function PhotoCutter({ s, k, top, h, onDone, onCancel }: { s: Photo; k: number; /** The story's frame. */ top: number; h: number; onDone: (s: Photo) => void; onCancel: () => void }) {
  const { t, rtl } = useSettings();
  const [cut, setCut] = useState<Photo>(s);
  const [by, setBy] = useState({ x: 0, y: 0, scale: 1, turn: 0 });
  const box = shapeBox(cut); const bw = box.w * k, bh = box.h * k;
  const now = by.x || by.y || by.scale !== 1 || by.turn ? moveCut(cut, by, bw, bh) : cut;
  const whole = photoIn(now, bw, bh);
  const edge = useMemo(() => dashes(cut.shape, bw, bh), [cut.shape, bw, bh]);
  // Each finger movement is kept as it ends (one may end before the others).
  const none = { x: 0, y: 0, scale: 1, turn: 0 };
  const keep = (part: Partial<typeof none>) => { setCut((c) => moveCut(c, { ...none, ...part }, bw, bh)); setBy((v) => ({ ...v, ...Object.fromEntries(Object.keys(part).map((n) => [n, none[n as keyof typeof none]])) })); };
  const fingers = Gesture.Simultaneous(
    Gesture.Pan().runOnJS(true).averageTouches(true).minDistance(4).onUpdate((e) => setBy((v) => ({ ...v, x: e.translationX, y: e.translationY }))).onEnd((e) => keep({ x: e.translationX, y: e.translationY })),
    Gesture.Pinch().runOnJS(true).onUpdate((e) => setBy((v) => ({ ...v, scale: e.scale }))).onEnd((e) => keep({ scale: e.scale })),
    Gesture.Rotation().runOnJS(true).onUpdate((e) => setBy((v) => ({ ...v, turn: (e.rotation * 180) / Math.PI }))).onEnd((e) => keep({ turn: (e.rotation * 180) / Math.PI })),
  );
  const touch = Gesture.Race(fingers, Gesture.Tap().runOnJS(true).maxDuration(300).onEnd((_e, ok) => { if (ok) setCut((c) => ({ ...c, shape: nextShape(c.shape), zoom: 1, dx: 0, dy: 0, turn: 0 })); }));
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.62)' }}>
      <GestureDetector gesture={touch}>
        <View collapsable={false} accessible accessibilityLabel={t('photoShapeHint')} style={{ position: 'absolute', left: 0, right: 0, top, height: h, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          <Image source={{ uri: cut.photo }} contentFit="fill" style={{ position: 'absolute', width: whole.w, height: whole.h, opacity: 0.3, transform: [{ translateX: whole.x }, { translateY: whole.y }, { rotate: whole.turn + 'deg' }] }} />
          <CutPhoto s={now} k={k} />
          <View pointerEvents="none" style={{ position: 'absolute', width: 0, height: 0 }}>
            {edge.map((d, i) => <View key={i} style={{ position: 'absolute', left: d.x - 2.75, top: d.y - 0.75, width: 5.5, height: 1.5, borderRadius: 1, backgroundColor: '#fff', transform: [{ rotate: d.turn + 'deg' }] }} />)}
          </View>
        </View>
      </GestureDetector>
      <View pointerEvents="box-none" style={{ position: 'absolute', top: top + 8, left: 18, right: 18, height: 36, flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>
        <Press onPress={onCancel} hitSlop={12}><T weight="bold" size={16} style={{ color: '#fff' }}>{t('cancel')}</T></Press>
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, alignItems: 'center' }}><Image source={{ uri: cut.photo }} contentFit="cover" style={{ width: 34, height: 34, borderRadius: 7, borderWidth: 1.5, borderColor: '#fff' }} /></View>
        <Press onPress={() => onDone(now)} hitSlop={12}><T weight="bold" size={16} style={{ color: '#fff' }}>{t('done')}</T></Press>
      </View>
      <T size={12.5} pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, top: top + h + 12, textAlign: 'center', color: '#fff' }}>{t('photoShapeHint')}</T>
    </View>
  );
}
