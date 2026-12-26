// The song of a wave, over it: what's playing there shows here from the same moment, and its line and its button move the wave
// itself. It can be saved, heard in full or used in a wave.
// Its name opens the sound's own page.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { Sign } from './Moving';
import { peek } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { originalOf, originalTrack } from '../lib/originals';
import { usePlayer } from '../lib/player';
import { calmly } from '../lib/seeking';
import { useSettings } from '../lib/settings';
import { useDeck, usePlaying } from '../lib/waveDeck';
import { startWave } from '../lib/waveDraft';
import { clock, saveSound, soundsList, type Sounds, type Wave } from '../lib/waves';
import { FloatPanel } from './FloatPanel';
import { Icon, Press, T, tight } from './ui';

export function SongPanel({ wave, onClose }: { wave: Wave; onClose: () => void }) {
  const catalog = useCatalog();
  const track = (wave.trackId ? catalog.byId(wave.trackId) : undefined) || (wave.matchedTrackId ? catalog.byId(wave.matchedTrackId) : undefined) || originalTrack(wave.original);
  if (!track) return null;
  return <FloatPanel onClose={onClose}>{(close) => <Song waveId={wave.id} track={track} face={wave.author.avatar} close={close} />}</FloatPanel>;
}

function Song({ waveId, track, face, close }: { waveId: number; track: any; face?: string; close: (after?: () => void) => void }) {
  const { t, colors, rtl } = useSettings(); const { token } = useAccount(); const catalog = useCatalog(); const player = usePlayer();
  const own = track.id < 0; const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = rtl ? 'right' as const : 'left' as const;
  const title = own ? t('originalSound') : track.title; const by = own ? track.title : catalog.artistOf(track).name; const cover = track.cover || face;
  const deck = useDeck(waveId); const wave = usePlaying(waveId); const on = Boolean(wave && !wave.paused);
  const [now, setNow] = useState(() => ({ at: deck?.at() || 0, length: deck?.length() || 0 }));
  useEffect(() => { if (!deck) return; const look = () => { try { const at = deck.at(), length = deck.length(); setNow((x) => (Math.abs(x.at - at) > 0.04 || x.length !== length ? { at, length } : x)); } catch { /* gone */ } }; look(); const id = setInterval(look, 200); return () => clearInterval(id); }, [deck]);
  useEffect(() => { if (!deck) return; deck.hold(true); return () => deck.hold(false); }, [deck]);
  // Stopped from here, it goes on when the panel is closed.
  const stopped = useRef(false); const state = useRef(wave); if (wave) state.current = wave;
  const toggle = () => { if (!wave) return; stopped.current = !wave.paused; wave.set(!wave.paused); };
  useEffect(() => () => { if (stopped.current && state.current?.paused) state.current.set(false); }, []);
  const [saved, setSaved] = useState(Boolean(peek<Sounds>('/api/app/w/sounds', token)?.saved.includes(track.id)));
  useEffect(() => { let on = true; if (token && !own) soundsList(token).then((r) => { if (on) setSaved(r.saved.includes(track.id)); }).catch(() => {}); return () => { on = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const signed = (go: () => void) => () => { if (token) go(); else close(() => router.push('/account')); };
  const length = now.length; const at = Math.min(length, now.at);
  const wide = useSharedValue(1); const part = useSharedValue(0); const held = useSharedValue(false); const [moving, setMoving] = useState<number | null>(null);
  const share = length ? at / length : 0; useEffect(() => { if (!held.value && moving === null) part.value = share; }, [share, moving]); // eslint-disable-line react-hooks/exhaustive-deps
  // The wave follows a few times a second while the line keeps up with the finger, and lands exactly when it lifts.
  const hand = useRef({ deck, length }); hand.current = { deck, length }; const slide = useRef(calmly(90, (p: number) => hand.current.deck?.move(p * hand.current.length))).current; const held2 = useRef(false);
  const grab = (p: number) => { held2.current = true; setMoving(p); hand.current.deck?.grab(); slide.call(p); };
  const move = (p: number) => { setMoving(p); slide.call(p); };
  const drop = (p: number) => { slide.stop(); held2.current = false; const { deck: d, length: l } = hand.current; d?.drop(p * l); setNow({ at: p * l, length: l }); setTimeout(() => setMoving(null), 250); };
  useEffect(() => () => { slide.stop(); if (held2.current) { const { deck: d } = hand.current; d?.drop(d.at()); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const line = useMemo(() => {
    const to = (x: number) => { 'worklet'; const p = Math.max(0, Math.min(1, x / wide.value)); return rtl ? 1 - p : p; };
    return Gesture.Pan().minDistance(0)
      .onBegin((e) => { held.value = true; part.value = to(e.x); runOnJS(grab)(part.value); })
      .onUpdate((e) => { part.value = to(e.x); runOnJS(move)(part.value); })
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
        <Press song onPress={toggle} disabled={!deck} accessibilityLabel={t(on ? 'pause' : 'play')} style={{ width: 78, height: 78, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.inSheet, alignItems: 'center', justifyContent: 'center' }}>
          {cover ? <Image source={{ uri: cover }} style={{ position: 'absolute', width: 78, height: 78 }} contentFit="cover" /> : <Icon name="w-song" size={34} color={colors.muted} />}
          {deck && !on ? <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' }}><Sign name="play" size={20} color="#fff" /></View> : null}
        </Press>
        <Press onPress={page} scaleTo={0.98} accessibilityLabel={title + ', ' + by} style={{ flex: 1, minWidth: 0 }}>
          <T weight="bold" size={21} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left', letterSpacing: tight(title, -0.6) }}>{title}</T>
          <T muted size={15} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left', marginTop: 1 }}>{by}</T>
        </Press>
        {own ? null : <Press haptic onPress={signed(() => { setSaved(!saved); saveSound(track.id, !saved, token); })} scaleTo={0.9} accessibilityLabel={t(saved ? 'soundSaved' : 'saveSound')} accessibilityState={{ selected: saved }} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.inSheet, alignItems: 'center', justifyContent: 'center' }}><Icon name={saved ? 'w-save-on' : 'w-save'} size={23} /></Press>}
      </View>
      {deck && length ? <View style={{ marginTop: 4, marginHorizontal: 4, marginBottom: 14 }}>
        <GestureDetector gesture={line}><View collapsable={false} onLayout={(e) => { wide.value = e.nativeEvent.layout.width || 1; }} accessibilityLabel={title} style={{ height: 26, justifyContent: 'center' }}>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: rtl ? 'flex-end' : 'flex-start' }}><Animated.View style={[{ height: 4, borderRadius: 2, backgroundColor: colors.solid }, fill]} /></View>
          <Animated.View style={[{ position: 'absolute', top: 7, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.solid }, knob]} />
        </View></GestureDetector>
        <View style={{ flexDirection: dir, justifyContent: 'space-between' }}><T muted weight="medium" size={12.5}>{clock(shown)}</T><T muted weight="medium" size={12.5}>{length ? clock(length) : ' '}</T></View>
      </View> : <View style={{ height: 16 }} />}
      <View style={{ flexDirection: dir, gap: 8 }}>
        {own ? button('w-song', t('originalSound'), page, !open) : button('w-play', t('fullTrdd'), () => { /* (Waves quiets the music while it's the page you're on.) */ close(() => { router.push('/player'); setTimeout(() => player.playList([track], track.id), 350); }); }, true)}
        {open ? button('w-video', t('useSoundWord'), signed(() => close(() => startWave(router.push, { sound: String(track.id) }))), own) : null}
      </View>
    </>
  );
}
