// The photo before it's sent: use it, take it again, or draw over the number. What's drawn becomes part of the picture here on
// the phone, and that picture is the only one that's sent.
import { Image } from 'expo-image';
import { useMemo, useRef, useState } from 'react';
import { PanResponder, ScrollView, useWindowDimensions, View } from 'react-native';
import { ID_SHAPE, forget, isCovered, type IdPhoto } from '../lib/idPhoto';
import { useSettings } from '../lib/settings';
import { shotOf } from '../lib/shot';
import { Drawing, type Stroke } from './StoryDraw';
import { Press, T } from './ui';
import { Big, Cards, Foot, Head, Line, useLook } from './VerifyParts';
import { toast } from './WaveSheets';

const PEN = 26;
export function IdCheck({ photo, onUse, onRetake, onCovering }: { photo: IdPhoto; /** With the file to send. */ onUse: (uri: string) => Promise<void>; onRetake: () => void; onCovering: (on: boolean) => void }) {
  const { t } = useSettings(); const look = useLook(); const { width: W } = useWindowDimensions(); const width = Math.min(W - 52, 460), height = Math.round(width / ID_SHAPE);
  const [strokes, setStrokes] = useState<Stroke[]>([]); const [live, setLive] = useState<Stroke | null>(null); const [covering, setCovering] = useState(false); const [busy, setBusy] = useState(false); const view = useRef<any>(null); const line = useRef<Stroke | null>(null);
  const cover = (on: boolean) => { setCovering(on); onCovering(on); };
  const inside = (e: any): [number, number] => [Math.max(0, Math.min(width, e.nativeEvent.locationX)), Math.max(0, Math.min(height, e.nativeEvent.locationY))];
  const pan = useMemo(() => {
    const end = () => { const done = line.current; line.current = null; setLive(null); if (done) setStrokes((list) => [...list, done]); };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => { line.current = { brush: 'pen', color: '#000', size: PEN, points: inside(e) }; setLive({ ...line.current }); },
      onPanResponderMove: (e) => { const s = line.current; if (!s) return; const [x, y] = inside(e); const n = s.points.length; if (Math.hypot(x - s.points[n - 2], y - s.points[n - 1]) < 3) return; s.points = [...s.points, x, y]; setLive({ ...s }); },
      onPanResponderRelease: end, onPanResponderTerminate: end,
    });
  }, [width, height]); // eslint-disable-line react-hooks/exhaustive-deps
  const use = async () => {
    if (busy) return; setBusy(true); let made = '';
    try {
      if (!strokes.length) { await onUse(photo.uri); return; }
      made = await shotOf(view.current, 1600, Math.round(1600 / ID_SHAPE));
      // Looked at before it goes: every place drawn over has to be black in it, or it isn't sent.
      const places = strokes.flatMap((s) => s.points.flatMap((x, i) => (i % 2 ? [] : [[x / width, s.points[i + 1] / height] as [number, number]])));
      if (!(await isCovered(made, places))) { toast(t('coverFailed')); return; }
      await onUse(made);
    } catch { toast(t('somethingWrong')); } finally { if (made) forget(made); setBusy(false); }
  };
  const bad = photo.look !== 'fine' && !covering;
  return (
    <View style={{ flex: 1 }}>
      <Head onBack={() => (covering ? cover(false) : onRetake())} />
      <ScrollView scrollEnabled={!covering} contentContainerStyle={{ paddingBottom: 20 }} showsVerticalScrollIndicator={false}>
        <Big title={t('isItClear')} more={t(bad ? (photo.look === 'dark' ? 'photoDark' : 'photoBlurry') : 'needBirthDate')} style={{ marginTop: 20 }} />
        <View style={{ alignSelf: 'center', marginTop: 30, width, height, borderRadius: 18, overflow: 'hidden', backgroundColor: look.card }}>
          <View ref={view} collapsable={false} style={{ width, height, backgroundColor: '#000' }}>
            <Image source={{ uri: photo.uri }} style={{ width, height }} contentFit="cover" allowDownscaling={false} cachePolicy="none" accessibilityLabel={t('yourId')} />
            <Drawing strokes={live ? [...strokes, live] : strokes} />
          </View>
          {covering ? <View {...pan.panHandlers} style={{ position: 'absolute', left: 0, top: 0, width, height }} /> : null}
        </View>
        <Cards style={{ marginTop: 31 }}>
          <Line tall={68} icon="w-pen" title={t('coverNumber')} more={t('coverNumberHow')} onPress={covering ? undefined : () => cover(true)} go={!covering} end={covering && strokes.length ? <Press onPress={() => setStrokes((l) => l.slice(0, -1))} hitSlop={12} scaleTo={0.94}><T weight="semi" size={16}>{t('undoWord')}</T></Press> : undefined} />
        </Cards>
      </ScrollView>
      {covering ? <Foot label={t('done')} onPress={() => cover(false)} /> : bad ? <Foot busy={busy} label={t('retakePhoto')} onPress={onRetake} second={t('usePhoto')} onSecond={use} /> : <Foot busy={busy} label={t('usePhoto')} onPress={use} second={t('retakePhoto')} onSecond={onRetake} />}
    </View>
  );
}
