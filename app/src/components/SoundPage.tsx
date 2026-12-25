// Add Trdd: the picture fills the screen and the song plays on it. The covers slide to try another, a finger on the bars
// chooses the part, and Use keeps it. The word at the top is another list; the lens looks for one by name.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Extrapolation, FadeIn, FadeOut, interpolate, runOnJS, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCatalog, type Track } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { clock, short } from '../lib/waves';
import { apart } from '../lib/words';
import { DropList, Main, Round } from './EditorParts';
import { LevelsSheet } from './EditorSheets';
import { SearchBox } from './kit';
import { useSounds, type SoundTab } from './SoundPicker';
import { Cover, Icon, Press, T } from './ui';

const BARS = 52; const COVER = 116; const SHELF = 40;
const FULL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

function Slide({ x, i, step, wide, track, onPress }: { x: SharedValue<number>; i: number; step: number; wide: number; track: Track; onPress: () => void }) {
  const look = useAnimatedStyle(() => { const d = Math.min(1, Math.abs(x.value / step - i)); return { opacity: 1 - d * 0.45, transform: [{ scale: interpolate(d, [0, 1], [1, 84 / COVER], Extrapolation.CLAMP) }] }; });
  const edge = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.abs(x.value / step - i) * 2) }));
  const { colors } = useSettings();
  return (
    <View style={{ width: step, height: COVER + 6, marginLeft: i ? 0 : (wide - step) / 2, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={look}><Press onPress={onPress} scaleTo={0.97} accessibilityLabel={track.title}>
        <Cover uri={track.cover} size={COVER} radius={34} />
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: -3, left: -3, right: -3, bottom: -3, borderRadius: 37, borderWidth: 3, borderColor: colors.over }, edge]} />
      </Press></Animated.View>
    </View>
  );
}

export function SoundPage({ track, onTrack, start, onStart, length, seconds, video, videoVol, soundVol, onVideoVol, onSoundVol, onUse, onBack }: {
  track: Track | null; onTrack: (x: Track | null) => void; start: number; onStart: (s: number) => void; /** How long the wave is, and the song when it's known. */ length: number; seconds: number;
  /** A video, with a sound of its own. */ video: boolean; videoVol: number; soundVol: number; onVideoVol: (v: number) => void; onSoundVol: (v: number) => void; onUse: () => void; /** As it was before it opened. */ onBack: () => void;
}) {
  const { t, colors, rtl } = useSettings(); const insets = useSafeAreaInsets(); const { width: W } = useWindowDimensions(); const catalog = useCatalog(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const { tab, setTab, q, setQ, rows, saved, toggleSave, counts, lengths, waiting } = useSounds(true);
  const [lists, setLists] = useState(false); const [seeking, setSeeking] = useState(false); const [loud, setLoud] = useState(false);
  // The one it opened with (or one that was looked for) comes first, and the row stays as it is while they're tried.
  const [front, setFront] = useState<Track | null>(track); const kept = useRef<Track[]>([]);
  const list = useMemo(() => { if (seeking) return kept.current; kept.current = [...(front ? [front] : []), ...rows.filter((x) => x.id !== front?.id)].slice(0, SHELF); return kept.current; }, [front, rows, seeking]);
  const step = Math.round(W * 0.48); const x = useSharedValue(0); const line = useAnimatedRef<Animated.ScrollView>(); const at = useRef(0);
  const last = useRef<Track | null>(track); if (track) last.current = track; const heard = useRef(1); if (videoVol > 0.01) heard.current = videoVol;
  const take = (i: number) => { const n = Math.max(0, Math.min(list.length - 1, i)); at.current = n; const next = list[n]; if (next && next.id !== track?.id) { onStart(0); onTrack(next); } };
  const latest = useRef(take); latest.current = take; const settled = (i: number) => latest.current(i);
  const moved = useAnimatedScrollHandler({ onScroll: (e) => { const was = Math.round(x.value / step); x.value = e.contentOffset.x; const now = Math.round(e.contentOffset.x / step); if (now !== was) runOnJS(near)(now); } }, [step]);
  // The one in the middle plays once the row rests on it.
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null); useEffect(() => () => { if (wait.current) clearTimeout(wait.current); }, []);
  function near(i: number) { if (wait.current) clearTimeout(wait.current); wait.current = setTimeout(() => settled(i), 180); }
  const go = (i: number, animated = true) => line.current?.scrollTo({ x: i * step, animated });
  // Nothing on it yet, or another list: its first.
  const fresh = useRef(!track); useEffect(() => { if (!fresh.current || !list.length) return; fresh.current = false; go(0, false); take(0); }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  const names: [SoundTab, string][] = [['foryou', t('forYou')], ['hot', t('soundsHot')], ['saved', t('soundsFavorites')], ['recent', t('soundsRecent')]];

  const shown = track || last.current; const long = (track && seconds) || Number(shown && lengths[String(shown.id)]) || 0;
  // The bars: the whole song, white where the wave plays it.
  const part = long ? Math.min(1, Math.max(0.08, length / long)) : 1; const most = long ? Math.max(0, long - length) : 0; const [live, setLive] = useState<number | null>(null); const from = live ?? start; const wide = W - 44; const begun = useRef(0);
  const first = most ? (from / most) * (1 - part) : 0; const seed = shown?.id || 1;
  const to = (dx: number) => Math.round(Math.max(0, Math.min(most, begun.current + (dx / (wide * Math.max(0.05, 1 - part))) * most)) * 10) / 10;
  const slide = Gesture.Pan().runOnJS(true).enabled(most > 0).minDistance(2).hitSlop({ top: 14, bottom: 14 })
    .onStart(() => { begun.current = start; setLive(start); }).onUpdate((e) => setLive(to(e.translationX))).onFinalize((e, ok) => { if (ok) onStart(to(e.translationX)); setLive(null); });
  const foot = Math.max(insets.bottom, 14) - 34;
  const by = shown ? catalog.artistOf(shown).name.split(' | ').map(apart).join(' | ') : '';
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={FULL}>
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0)']} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '20%' }} />
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.88)', 'rgba(0,0,0,0.88)']} locations={[0, 0.55, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 452 + foot }} />
      <View style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, height: 42, flexDirection: dir, justifyContent: 'space-between', alignItems: 'center' }}>
        <Round icon="w-back" flip label={t('back')} onPress={onBack} />
        <Press onPress={() => setLists(true)} scaleTo={0.95} accessibilityLabel={names.find((n) => n[0] === tab)![1]} style={{ height: 42, borderRadius: 21, paddingHorizontal: 17, gap: 7, flexDirection: dir, alignItems: 'center', backgroundColor: colors.veil }}><T weight="bold" size={15} style={{ color: colors.text }}>{names.find((n) => n[0] === tab)![1]}</T><Icon name="w-down" size={17} color={colors.text} /></Press>
        <Round icon="w-search" label={t('searchSounds')} onPress={() => setSeeking(true)} />
      </View>
      {waiting || !list.length ? <View style={{ position: 'absolute', left: 30, right: 30, bottom: 260 + foot, alignItems: 'center' }}>{waiting ? <ActivityIndicator color={colors.text} /> : <T size={15} style={{ color: colors.muted, textAlign: 'center' }}>{t(tab === 'saved' ? 'noSavedSounds' : 'nothingYet')}</T>}</View> : (
        <Animated.ScrollView ref={line} horizontal showsHorizontalScrollIndicator={false} snapToInterval={step} decelerationRate="fast" scrollEventThrottle={16} onScroll={moved} style={{ position: 'absolute', left: 0, right: 0, bottom: 233 + foot, height: COVER + 6, flexGrow: 0 }} contentContainerStyle={{ paddingRight: (W - step) / 2 }}>
          {list.map((s, i) => <Slide key={s.id} x={x} i={i} step={step} wide={W} track={s} onPress={() => go(i)} />)}
        </Animated.ScrollView>
      )}
      {shown && list.length ? <>
        <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, bottom: 166 + foot, alignItems: 'center', gap: 3, opacity: track ? 1 : 0.4 }}>
          <T weight="bold" size={28} numberOfLines={1} style={{ color: colors.text, letterSpacing: -1 }}>{shown.title}</T>
          <T size={15} numberOfLines={1} style={{ color: colors.muted }}>{by + (long ? ' · ' + apart(clock(long)) : '')}</T>
        </View>
        <GestureDetector gesture={slide}><View collapsable={false} accessibilityLabel={t('soundFrom', { at: clock(from) })} style={{ position: 'absolute', left: 22, right: 22, bottom: 104 + foot, height: 44, flexDirection: 'row', alignItems: 'center', gap: 3, opacity: track ? 1 : 0.4 }}>
          {Array.from({ length: BARS }, (_, i) => { const p = (i + 0.5) / BARS; return <View key={i} style={{ flex: 1, height: 8 + Math.abs(Math.sin(i * 0.9 + seed) * Math.cos(i * 0.23 + seed * 2)) * 34, borderRadius: 2, backgroundColor: colors.over, opacity: p >= first && p <= first + part ? 1 : 0.35 }} />; })}
        </View></GestureDetector>
      </> : null}
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: 31 + foot, height: 56, flexDirection: dir, alignItems: 'center', gap: 8 }}>
        {video ? <Round size={52} glyph={23} icon="w-mic" on={videoVol <= 0.01} label={t('originalVolume')} onPress={() => onVideoVol(videoVol <= 0.01 ? heard.current : 0)} /> : null}
        <Round size={52} glyph={23} icon="w-no-song" on={!track} label={t('soundVolume')} onPress={() => onTrack(track ? null : last.current || list[0] || null)} />
        <Round size={52} glyph={23} icon="w-volume" label={t('volumeLevel')} onPress={() => setLoud(true)} />
        <View style={{ flex: 1 }} />
        <Main tall={56} wide={110} label={t('useSound')} onPress={onUse} />
      </View>
      {lists ? <DropList items={names} value={tab} top={insets.top + 56} onClose={() => setLists(false)} onPick={(k) => { if (k === tab) return; setFront(null); fresh.current = true; setTab(k); }} /> : null}
      {seeking ? (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={{ ...FULL, paddingTop: insets.top + 8, backgroundColor: colors.page }}>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 8 }}>
            <SearchBox autoFocus value={q} onChange={setQ} placeholder={t('searchSounds')} style={{ flex: 1 }} />
            <Press onPress={() => { setQ(''); setSeeking(false); }} hitSlop={10}><T weight="bold" size={15}>{t('cancel')}</T></Press>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 30 }}>
            {!rows.length ? <T muted size={15} style={{ textAlign: 'center', marginTop: 40 }}>{t('nothingYet')}</T> : rows.map((s) => { const n = Number(counts[String(s.id)] || 0); const time = Number(lengths[String(s.id)]) || 0; return (
              <Press key={s.id} onPress={() => { setFront(s); onStart(0); onTrack(s); setQ(''); setSeeking(false); requestAnimationFrame(() => go(0, false)); }} style={{ minHeight: 68, flexDirection: dir, alignItems: 'center', gap: 13, paddingHorizontal: 16 }}>
                <Cover uri={s.cover} size={52} radius={16} />
                <View style={{ flex: 1, gap: 3, alignItems: rtl ? 'flex-end' : 'flex-start' }}><T weight="bold" size={16} numberOfLines={1}>{s.title}</T><T muted size={13.5} numberOfLines={1}>{[catalog.artistOf(s).name.split(' | ').map(apart).join(' | '), n ? t(n === 1 ? 'soundPostOne' : 'soundPosts', { n: short(n) }) : '', time ? apart(clock(time)) : ''].filter(Boolean).join(' · ')}</T></View>
                <Press onPress={() => toggleSave(s)} hitSlop={10} accessibilityLabel={t('soundsFavorites')}><Icon name={saved.includes(s.id) ? 'w-save-on' : 'w-save'} size={23} /></Press>
              </Press>
            ); })}
          </ScrollView>
        </Animated.View>
      ) : null}
      <LevelsSheet open={loud} onClose={() => setLoud(false)} video={video} videoVol={videoVol} soundVol={soundVol} track={Boolean(track)} onVideoVol={onVideoVol} onSoundVol={onSoundVol} />
    </Animated.View>
  );
}
