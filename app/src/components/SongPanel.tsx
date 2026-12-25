// The song of a wave, over it: it plays from here, its line can be moved, it can be saved, heard in full or used in a wave.
// Its name opens the sound's own page.
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { peek } from '../lib/api';
import { useQuietAway } from '../lib/awake';
import { useCatalog } from '../lib/catalog';
import { originalOf, originalTrack } from '../lib/originals';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { startWave } from '../lib/waveDraft';
import { clock, saveSound, soundsList, type Sounds, type Wave } from '../lib/waves';
import { FloatPanel } from './FloatPanel';
import { Icon, Press, T, tight } from './ui';

export function SongPanel({ wave, onClose }: { wave: Wave; onClose: () => void }) {
  const catalog = useCatalog();
  const track = (wave.trackId ? catalog.byId(wave.trackId) : undefined) || (wave.matchedTrackId ? catalog.byId(wave.matchedTrackId) : undefined) || originalTrack(wave.original);
  if (!track) return null;
  return <FloatPanel onClose={onClose}>{(close) => <Song track={track} from={wave.trackId === track.id ? wave.soundStart || 0 : 0} face={wave.author.avatar} close={close} />}</FloatPanel>;
}

function Song({ track, from, face, close }: { track: any; /** The moment the wave took. */ from: number; face?: string; close: (after?: () => void) => void }) {
  const { t, colors, rtl } = useSettings(); const { token } = useAccount(); const catalog = useCatalog(); const player = usePlayer();
  const own = track.id < 0; const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = rtl ? 'right' as const : 'left' as const;
  const title = own ? t('originalSound') : track.title; const by = own ? track.title : catalog.artistOf(track).name; const cover = track.cover || face;
  const audio = useAudioPlayer(track.audioUrl ? { uri: track.audioUrl } : null, { updateInterval: 200 }); const now = useAudioPlayerStatus(audio); useQuietAway(audio);
  useEffect(() => { if (!track.audioUrl) return; if (player.playing) player.hush(); try { audio.loop = true; if (from) audio.seekTo(from); audio.play(); } catch { /* not ready */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [saved, setSaved] = useState(Boolean(peek<Sounds>('/api/app/w/sounds', token)?.saved.includes(track.id)));
  useEffect(() => { let on = true; if (token && !own) soundsList(token).then((r) => { if (on) setSaved(r.saved.includes(track.id)); }).catch(() => {}); return () => { on = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const signed = (go: () => void) => () => { if (token) go(); else close(() => router.push('/account')); };
  const length = now.duration || Number(track.durationSeconds || track.duration) || 0; const at = Math.min(length || 0, now.currentTime || 0);
  const wide = useSharedValue(1); const part = useSharedValue(0); const held = useSharedValue(false); const [moving, setMoving] = useState<number | null>(null);
  const share = length ? at / length : 0; useEffect(() => { if (!held.value && moving === null) part.value = share; }, [share, moving]); // eslint-disable-line react-hooks/exhaustive-deps
  const land = useRef((_: number) => {}); land.current = (p) => { Promise.resolve(audio.seekTo(p * length)).catch(() => {}).finally(() => setMoving(null)); };
  const drop = (p: number) => land.current(p);
  const line = useMemo(() => {
    const to = (x: number) => { 'worklet'; const p = Math.max(0, Math.min(1, x / wide.value)); return rtl ? 1 - p : p; };
    return Gesture.Pan().minDistance(0)
      .onBegin((e) => { held.value = true; part.value = to(e.x); runOnJS(setMoving)(part.value); })
      .onUpdate((e) => { part.value = to(e.x); runOnJS(setMoving)(part.value); })
      .onFinalize(() => { if (!held.value) return; held.value = false; runOnJS(drop)(part.value); });
  }, [rtl]); // eslint-disable-line react-hooks/exhaustive-deps
  const fill = useAnimatedStyle(() => ({ width: `${part.value * 100}%` })); const knob = useAnimatedStyle(() => ({ [side]: part.value * wide.value - 6 }) as any);
  const page = () => close(() => router.push({ pathname: '/sound', params: { id: String(track.id) } }));
  const open = !own || Boolean(originalOf(track.id)?.open); const shown = moving === null ? at : moving * length;
  const button = (icon: any, label: string, go: () => void, main: boolean) => (
    <Press haptic onPress={go} scaleTo={0.97} accessibilityLabel={label} style={{ flex: 1, height: 54, borderRadius: 27, paddingHorizontal: 10, backgroundColor: main ? colors.solid : colors.inSheet, flexDirection: dir, alignItems: 'center', justifyContent: 'center', gap: 7 }}><Icon name={icon} size={22} color={main ? colors.solidText : colors.text} /><T weight="bold" size={16.5} numberOfLines={1} style={{ flexShrink: 1, color: main ? colors.solidText : colors.text }}>{label}</T></Press>
  );
  return (
    <>
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 14 }}>
        <Press onPress={() => { if (now.playing) audio.pause(); else audio.play(); }} disabled={!track.audioUrl} scaleTo={0.95} accessibilityLabel={t(now.playing ? 'pause' : 'play')} style={{ width: 78, height: 78, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.inSheet, alignItems: 'center', justifyContent: 'center' }}>
          {cover ? <Image source={{ uri: cover }} style={{ position: 'absolute', width: 78, height: 78 }} contentFit="cover" /> : <Icon name="w-song" size={34} color={colors.muted} />}
          {track.audioUrl && !now.playing && now.isLoaded ? <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' }}><Icon name="w-play" size={20} color="#fff" /></View> : null}
        </Press>
        <Press onPress={page} scaleTo={0.98} accessibilityLabel={title + ', ' + by} style={{ flex: 1, minWidth: 0 }}>
          <T weight="bold" size={21} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left', letterSpacing: tight(title, -0.6) }}>{title}</T>
          <T muted size={15} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left', marginTop: 1 }}>{by}</T>
        </Press>
        {own ? null : <Press haptic onPress={signed(() => { setSaved(!saved); saveSound(track.id, !saved, token); })} scaleTo={0.9} accessibilityLabel={t(saved ? 'soundSaved' : 'saveSound')} accessibilityState={{ selected: saved }} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.inSheet, alignItems: 'center', justifyContent: 'center' }}><Icon name={saved ? 'w-save-on' : 'w-save'} size={23} /></Press>}
      </View>
      {track.audioUrl ? <View style={{ marginTop: 4, marginHorizontal: 4, marginBottom: 14 }}>
        <GestureDetector gesture={line}><View collapsable={false} onLayout={(e) => { wide.value = e.nativeEvent.layout.width || 1; }} accessibilityLabel={title} style={{ height: 26, justifyContent: 'center' }}>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: rtl ? 'flex-end' : 'flex-start' }}><Animated.View style={[{ height: 4, borderRadius: 2, backgroundColor: colors.solid }, fill]} /></View>
          <Animated.View style={[{ position: 'absolute', top: 7, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.solid }, knob]} />
        </View></GestureDetector>
        <View style={{ flexDirection: dir, justifyContent: 'space-between' }}><T muted weight="medium" size={12.5}>{clock(shown)}</T><T muted weight="medium" size={12.5}>{length ? clock(length) : ' '}</T></View>
      </View> : <View style={{ height: 16 }} />}
      <View style={{ flexDirection: dir, gap: 8 }}>
        {own ? button('w-song', t('originalSound'), page, !open) : button('w-play', t('fullTrdd'), () => { audio.pause(); /* (Waves quiets the music while it's the page you're on.) */ close(() => { router.push('/player'); setTimeout(() => player.playList([track], track.id), 350); }); }, true)}
        {open ? button('w-video', t('useSoundWord'), signed(() => close(() => startWave(router.push, { sound: String(track.id) }))), own) : null}
      </View>
    </>
  );
}
