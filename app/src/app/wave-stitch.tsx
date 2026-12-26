// Stitch, first step: which part of their wave yours opens with (up to five seconds). Then the camera.
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { GlassIcon, Press, T } from '../components/ui';
import { fitFor } from '../components/WaveLook';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { startWave } from '../lib/waveDraft';
import { stashedWave, type Wave } from '../lib/waves';

const LONGEST = 5;
export default function WaveStitch() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { token } = useAccount();
  const [wave, setWave] = useState<Wave | null>(() => stashedWave(Number(id)));
  useEffect(() => { if (!wave) api<{ wave: Wave }>('/api/app/w/waves/' + Number(id), { token }).then((r) => setWave(r.wave)).catch(() => goBack()); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return wave ? <Part wave={wave} /> : <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View>;
}
function Part({ wave }: { wave: Wave }) {
  const { t, colors } = useSettings(); const insets = useSafeAreaInsets(); const { width, height } = useWindowDimensions();
  const e = wave.edits || {}; const first = Number(e.trimStart) || 0; const speed = Number(e.speed) || 1;
  const length = Math.max(1, wave.duration || 1); const least = Math.min(1, length);
  const [part, setPart] = useState({ from: Math.max(0, length - Math.min(LONGEST, length)), to: length });
  const now = useRef(part); now.current = part; const wide = useRef(1); const hand = useRef<'from' | 'to' | 'both'>('both'); const grabbed = useRef({ x: 0, from: 0, to: 0 });
  const player = useVideoPlayer(wave.video, (p) => { p.loop = true; p.playbackRate = speed; p.currentTime = first + part.from * speed; p.play(); });
  useEffect(() => { const w = setInterval(() => { try { const at = (player.currentTime - first) / speed; if (at >= now.current.to || at < now.current.from - 0.25) { player.currentTime = first + now.current.from * speed; player.play(); } } catch { /* gone */ } }, 100); return () => clearInterval(w); }, [player]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = (x: number) => {
    const by = ((x - grabbed.current.x) / wide.current) * length; const { from, to } = grabbed.current; const r1 = (n: number) => Math.round(n * 10) / 10;
    if (hand.current === 'both') { const d = Math.max(-from, Math.min(length - to, by)); setPart({ from: r1(from + d), to: r1(to + d) }); }
    else if (hand.current === 'from') setPart({ to, from: r1(Math.max(0, to - LONGEST, Math.min(to - least, from + by))) });
    else setPart({ from, to: r1(Math.min(length, from + LONGEST, Math.max(from + least, to + by))) });
  };
  const next = () => { try { player.pause(); } catch { /* gone */ } startWave(router.replace, { stitch: JSON.stringify({ id: wave.id, from: part.from, seconds: Math.round((part.to - part.from) * 10) / 10, name: wave.author.name }), caption: '#stitch ' + (wave.author.username ? '@' + wave.author.username + ' ' : '') }); };
  const at = (s: number) => `${(s / length) * 100}%` as any; const stage = height - insets.top - insets.bottom - 210;
  return (
    <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top + 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, height: 46 }}><GlassIcon icon="close" onPress={() => goBack()} label={t('cancel')} /><T weight="bold" size={16} style={{ flex: 1, textAlign: 'center', color: '#fff' }}>{t('stitchWord')}</T><View style={{ width: 44 }} /></View>
      <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ width, height: stage }} contentFit={fitFor(wave.width, wave.height, width, stage)} nativeControls={false} />
      <View style={{ flex: 1, justifyContent: 'center', gap: 16, paddingHorizontal: 22 }}>
        <T size={13.5} style={{ color: 'rgba(255,255,255,0.8)', textAlign: 'center' }}>{t('stitchHint')} · {(part.to - part.from).toFixed(1)}s</T>
        <View accessibilityLabel={t('stitchHint')} style={{ height: 50, justifyContent: 'center' }} onLayout={(v) => { wide.current = v.nativeEvent.layout.width || 1; }} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
          onResponderGrant={(v) => { const x = v.nativeEvent.locationX; const s = (x / wide.current) * length; const near = (20 / wide.current) * length; hand.current = Math.abs(s - part.from) < near ? 'from' : Math.abs(s - part.to) < near ? 'to' : 'both'; grabbed.current = { x: v.nativeEvent.pageX, ...part }; }}
          onResponderMove={(v) => move(v.nativeEvent.pageX)} onResponderRelease={() => { try { player.currentTime = first + now.current.from * speed; player.play(); } catch { /* gone */ } }}>
          <View pointerEvents="none" style={{ height: 40, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.2)' }} />
          <View pointerEvents="none" style={{ position: 'absolute', height: 46, left: at(part.from), width: at(part.to - part.from), borderRadius: 9, borderWidth: 3, borderLeftWidth: 11, borderRightWidth: 11, borderColor: colors.brandOver, backgroundColor: colors.theme ? colors.brandSoft : 'rgba(255,255,255,0.25)' }} />
        </View>
        <Press onPress={next} scaleTo={0.97} style={{ height: 48, borderRadius: 24, backgroundColor: colors.over, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={16} style={{ color: colors.overText }}>{t('next')}</T></Press>
      </View>
    </View>
  );
}
