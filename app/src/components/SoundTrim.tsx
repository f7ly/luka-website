// Which part of the sound plays on the wave, like TikTok's: the whole song as bars you slide under a
// window as long as the wave; let go and it plays from there.
import { useEffect, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { clock } from '../lib/waves';
import { Press, T } from './ui';

const STEP = 5; // one bar and its gap

export function SoundTrim({ duration, length, start, seed, onChange, onDone }: { /** The song's length and the wave's (seconds). */ duration: number; length: number; start: number; seed: number; onChange: (start: number) => void; onDone: () => void }) {
  const { t, rtl, colors } = useSettings();
  const { width } = useWindowDimensions();
  const box = Math.min(width - 120, 240);
  const span = Math.max(3, Math.min(length, duration || length));
  // The window is `span` seconds wide, so the whole song is this many pixels.
  const px = box / span;
  const total = Math.max(box, (duration || span) * px);
  const bars = Math.min(1600, Math.floor(total / STEP));
  const side = (width - box) / 2;
  const list = useRef<any>(null);
  const [at, setAt] = useState(start);
  const ready = useRef(false);
  useEffect(() => { const id = setTimeout(() => { list.current?.scrollTo({ x: start * px, animated: false }); ready.current = true; }, 60); return () => clearTimeout(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const value = (x: number) => Math.round(Math.max(0, Math.min(Math.max(0, duration - span), x / px)) * 10) / 10;
  const settle = (x: number) => { if (!ready.current) return; const v = value(x); setAt(v); onChange(v); };
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingHorizontal: 16 }}>
        <T weight="bold" size={13} style={{ color: '#fff' }}>{t('soundFrom', { at: clock(at) })}</T>
        <Press onPress={onDone} hitSlop={10}><T weight="bold" size={15} style={{ color: colors.brandOver }}>{t('done')}</T></Press>
      </View>
      <View style={{ height: 64, justifyContent: 'center' }}>
        <ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: side, alignItems: 'center', height: 64 }} scrollEventThrottle={32} decelerationRate="fast"
          onScroll={(e) => setAt(value(e.nativeEvent.contentOffset.x))}
          onScrollEndDrag={(e) => { if (Math.abs(e.nativeEvent.velocity?.x || 0) < 0.05) settle(e.nativeEvent.contentOffset.x); }} onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}>
          <View style={{ width: total, flexDirection: 'row', alignItems: 'center', gap: STEP - 3 }}>
            {Array.from({ length: bars }, (_, i) => <View key={i} style={{ width: 3, height: 10 + Math.abs(Math.sin(i * 0.9 + seed) * Math.cos(i * 0.23 + seed * 2)) * 38, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.55)' }} />)}
          </View>
        </ScrollView>
        <View pointerEvents="none" style={{ position: 'absolute', left: side - 3, width: box + 6, top: 2, bottom: 2, borderRadius: 10, borderWidth: 3, borderColor: colors.brandOver, backgroundColor: colors.theme ? colors.brandSoft : 'rgba(255,255,255,0.16)' }} />
      </View>
    </View>
  );
}
