// Several photos in one picture: pick how they sit, tap two to swap them, then on to the editor.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { toast, ToastHost } from '../components/WaveSheets';
import { GlassIcon, Press, T } from '../components/ui';
import { useSettings } from '../lib/settings';
import { shotOf } from '../lib/shot';
import { handOver, takeHandOver } from '../lib/waveDraft';

/** Each place: left, top, width, height, as parts of the whole. */
type Place = [number, number, number, number];
const H = 1 / 2, S = 1 / 3, L = 2 / 3;
export const LAYOUTS: Record<number, Place[][]> = {
  2: [[[0, 0, 1, H], [0, H, 1, H]], [[0, 0, H, 1], [H, 0, H, 1]], [[0, 0, 1, L], [0, L, 1, S]]],
  3: [[[0, 0, 1, H], [0, H, H, H], [H, H, H, H]], [[0, 0, 1, S], [0, S, 1, S], [0, L, 1, S]], [[0, 0, H, 1], [H, 0, H, H], [H, H, H, H]]],
  4: [[[0, 0, H, H], [H, 0, H, H], [0, H, H, H], [H, H, H, H]], [[0, 0, 1, H], [0, H, S, H], [S, H, S, H], [L, H, S, H]], [[0, 0, 1, 0.25], [0, 0.25, 1, 0.25], [0, 0.5, 1, 0.25], [0, 0.75, 1, 0.25]]],
  5: [[[0, 0, H, H], [H, 0, H, H], [0, H, S, H], [S, H, S, H], [L, H, S, H]], [[0, 0, 1, S], [0, S, H, S], [H, S, H, S], [0, L, H, S], [H, L, H, S]]],
  6: [[[0, 0, H, S], [H, 0, H, S], [0, S, H, S], [H, S, H, S], [0, L, H, S], [H, L, H, S]], [[0, 0, 1, H], [0, H, S, 0.25], [S, H, S, 0.25], [L, H, S, 0.25], [0, 0.75, H, 0.25], [H, 0.75, H, 0.25]]],
};
export default function WaveLayout() {
  const params = useLocalSearchParams<Record<string, string>>(); const { t, colors } = useSettings(); const insets = useSafeAreaInsets(); const screen = useWindowDimensions();
  const [photos, setPhotos] = useState(() => (takeHandOver() || []).filter((m) => m.type === 'photo').slice(0, 6));
  const [which, setWhich] = useState(0); const [gap, setGap] = useState(true); const [picked, setPicked] = useState<number | null>(null); const [busy, setBusy] = useState(false); const card = useRef<any>(null);
  const kinds = LAYOUTS[photos.length] || []; const places = kinds[which] || [];
  const height = Math.min(screen.height - insets.top - insets.bottom - 220, (screen.width - 24) * 16 / 9); const width = height * 9 / 16; const g = gap ? 2 : 0;
  const tap = (i: number) => { if (picked === null) { setPicked(i); return; } if (picked !== i) setPhotos((l) => { const n = [...l]; [n[i], n[picked]] = [n[picked], n[i]]; return n; }); setPicked(null); };
  const next = async () => {
    if (busy || !places.length) return; setBusy(true); setPicked(null);
    try { await new Promise((ok) => setTimeout(ok, 120)); const uri = await shotOf(card.current, 1440, 2560); handOver([{ uri, type: 'photo', width: 1440, height: 2560, duration: 0 }]); router.replace({ pathname: '/wave-post', params }); }
    catch (e: any) { toast(e?.message || t('somethingWrong')); setBusy(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top + 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, height: 46 }}><GlassIcon icon="close" onPress={() => goBack()} label={t('cancel')} /><T weight="bold" size={16} style={{ flex: 1, textAlign: 'center', color: '#fff' }}>{t('layoutWord')}</T><View style={{ width: 44 }} /></View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
        <View ref={card} collapsable={false} style={{ width, height, backgroundColor: '#fff', overflow: 'hidden' }}>
          {places.map(([x, y, w, h], i) => (
            <Press key={i} onPress={() => tap(i)} scaleTo={1} accessibilityLabel={t('photoOne') + ' ' + (i + 1)} style={{ position: 'absolute', left: x * width + (x ? g / 2 : 0), top: y * height + (y ? g / 2 : 0), width: w * width - (x ? g / 2 : 0) - (x + w < 0.99 ? g / 2 : 0), height: h * height - (y ? g / 2 : 0) - (y + h < 0.99 ? g / 2 : 0), overflow: 'hidden' }}>
              <Image source={{ uri: photos[i]?.uri }} allowDownscaling={false} style={{ width: '100%', height: '100%' }} contentFit="cover" />
              {picked === i ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 4, borderColor: colors.brandOver }} /> : null}
            </Press>
          ))}
        </View>
        <T size={12.5} style={{ color: 'rgba(255,255,255,0.65)' }}>{t('layoutHint')}</T>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 14, padding: 12, flexGrow: 1, justifyContent: 'center', alignItems: 'center' }}>
        {kinds.map((k, n) => <Press key={n} onPress={() => { setWhich(n); setPicked(null); }} accessibilityLabel={t('layoutWord') + ' ' + (n + 1)} style={{ width: 34, height: 56, borderRadius: 5, borderWidth: 2, borderColor: n === which ? colors.brandOver : 'rgba(255,255,255,0.4)', overflow: 'hidden' }}>{k.map(([x, y, w, h], i) => <View key={i} style={{ position: 'absolute', left: x * 30, top: y * 52, width: w * 30, height: h * 52, borderWidth: 0.7, borderColor: 'rgba(255,255,255,0.75)' }} />)}</Press>)}
        <Press onPress={() => setGap((v) => !v)} style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: gap ? '#fff' : 'rgba(255,255,255,0.18)', justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: gap ? '#000' : '#fff' }}>{t('layoutLines')}</T></Press>
      </ScrollView>
      <Press onPress={next} disabled={busy || !places.length} scaleTo={0.97} style={{ marginHorizontal: 16, marginBottom: insets.bottom + 10, height: 48, borderRadius: 24, backgroundColor: colors.over, alignItems: 'center', justifyContent: 'center' }}>{busy ? <ActivityIndicator color={colors.overText} /> : <T weight="bold" size={16} style={{ color: colors.overText }}>{t('next')}</T>}</Press>
      <ToastHost />
    </View>
  );
}
