// The wave you were making when the app closed: a card drops over Waves to carry on with it or keep it as a draft. It
// stays while you watch; a push upward puts it away.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fileAt } from '../lib/clipFiles';
import { settle } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { stillOf } from '../lib/videoStill';
import { noteUnsaved, saveDraft, type Draft } from '../lib/waveDraft';
import { Icon, Press, T } from './ui';
import { toast } from './WaveSheets';

const TALL = 90;
export function CarryOnCard({ draft, onEdit, onGone }: { draft: Draft; onEdit: () => void; onGone: () => void }) {
  const { t, colors } = useSettings(); const insets = useSafeAreaInsets(); const away = -(insets.top + TALL + 16); const y = useSharedValue(away);
  const first = draft.media[0]; const [still, setStill] = useState(draft.cover ? draft.cover.split('#')[0] : first?.type === 'photo' ? first.uri : '');
  useEffect(() => { let on = true; const p = first ? fileAt(draft.media, draft.edits?.clips?.[0]?.a || draft.edits?.trimStart || 0.1) : null; const m = p ? draft.media[p.i] : null; if (!still && m?.type === 'photo') setStill(m.uri); else if (!still && m && p) stillOf(m.uri, p.at || 0.1, 200).then((u) => { if (on && u) setStill(u); }); return () => { on = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const id = setTimeout(() => { y.value = withTiming(0, { duration: 340, easing: Easing.out(Easing.cubic) }); }, 700); return () => clearTimeout(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = (then: () => void) => { y.value = withTiming(away, { duration: 220, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(then)(); }); };
  const push = Gesture.Pan().activeOffsetY([-6, 6]).failOffsetX([-20, 20]).onUpdate((e) => { y.value = e.translationY < 0 ? e.translationY : e.translationY * 0.12; })
    .onEnd((e) => { if (e.translationY < -24 || e.velocityY < -400) runOnJS(leave)(onGone); else y.value = withSpring(0, settle); });
  const drop = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const keep = async () => {
    try { await saveDraft(draft, undefined, false); } catch (e: any) { Alert.alert(t(e?.message === 'draftsFull' ? 'draftsFull' : 'somethingWrong')); return; }
    noteUnsaved(null); toast(t('draftKept')); leave(onGone);
  };
  const button = (label: string, onPress: () => void, back: string) => <Press onPress={onPress} scaleTo={0.96} style={{ flex: 1, height: 31, borderRadius: 15.5, backgroundColor: back, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={13} numberOfLines={1} style={{ color: '#fff' }}>{label}</T></Press>;
  return (
    <GestureDetector gesture={push}>
      <Animated.View style={[{ position: 'absolute', zIndex: 40, left: 8, right: 8, top: insets.top + 1, height: TALL, borderRadius: 14, backgroundColor: '#2b2b2c', flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 12, paddingRight: 12 }, drop]}>
        <View style={{ width: 48, height: 58, borderRadius: 5, overflow: 'hidden', backgroundColor: '#444', alignItems: 'center', justifyContent: 'center' }}>{still ? <Image source={{ uri: still }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="film-outline" size={20} color="#bbb" />}</View>
        <View style={{ flex: 1, gap: 9 }}>
          <T weight="medium" size={14.5} numberOfLines={1} style={{ color: '#fff' }}>{t('unsavedTitle')}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>{button(t('saveDraft'), keep, 'rgba(255,255,255,0.13)')}{button(t('editWord'), () => leave(onEdit), colors.over)}</View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}
