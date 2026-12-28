// The timeline of a video wave: the picture small on top, its clips along a line that runs under a mark that stays in
// the middle, the sound and the words under them, and the tools along the foot. Tap a clip for what can be done to it.
import { Image } from 'expo-image';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, FadeOut, scrollTo, SlideInDown, SlideOutDown, useAnimatedRef, useAnimatedStyle, useDerivedValue, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import type { EdgeInsets } from 'react-native-safe-area-context';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { WordKey } from '../lib/i18n';
import { useSettings } from '../lib/settings';
import { fileAt, MOST_FILES, startsOf, secondsOf } from '../lib/clipFiles';
import { lineFrames } from '../lib/joinedPlayer';
import { change, clipSeconds, type Clip, type Crop, cropTo, CURVES, doubled, frozen, type Mask, MASKS, pictureBox, placeAt, pulled, speedFrom, speedPlace, splitAt, srcAt, startOf, totalSeconds, without } from '../lib/waveClips';
import type { Media, Overlay } from '../lib/waveDraft';
import { type Cuts, loopStyle, moveStyle } from './ClipPlayer';
import { Bar } from './Bar';
import { Main, Round } from './EditorParts';
import { clock } from '../lib/waves';
import { Icon, Press, T } from './ui';
import { pictureUri } from '../lib/movingStickers';

const PX = 43; // one second along the line
const STRIP = 64; const ROW = 42; const TOOLS = 73;
const tick = () => { if (Platform.OS === 'ios') require('../lib/haptics').selectionAsync().catch(() => {}); };
/** Where the picture stands, and what's under it. `rows`: words on it, each with a row of its own (two are seen at once). */
export function timelineStage(height: number, insets: EdgeInsets, rows = 0) {
  const top = insets.top; const foot = height - Math.max(8, insets.bottom + 4) - 25 - TOOLS; const more = Math.min(2, rows) * ROW;
  return { top, height: foot - 196 - more - top, line: foot - 144 - more, foot };
}

export const MOVE_WORDS: [string, WordKey][] = [['fade', 'wordsFade'], ['slide', 'moveSlide'], ['rise', 'wordsRise'], ['drop', 'moveDrop'], ['zoom', 'moveZoom'], ['spin', 'moveSpin'], ['swoosh', 'moveSwoosh'], ['shake', 'moveShake'], ['fold', 'moveFold']];
export const LOOP_WORDS: [string, WordKey][] = [['pulse', 'wordsBeat'], ['sway', 'wordsSwing'], ['tremble', 'moveShake'], ['drift', 'moveDrift'], ['flash', 'moveFlash'], ['breathe', 'moveBreathe']];
const CURVE_WORDS: Record<string, WordKey> = { montage: 'curveMontage', hero: 'curveHero', bullet: 'curveBullet', jump: 'curveJump', flashIn: 'curveFlashIn', flashOut: 'curveFlashOut' };
const RATIOS: [string, number][] = [['9:16', 9 / 16], ['1:1', 1], ['3:4', 3 / 4], ['4:3', 4 / 3], ['16:9', 16 / 9]];
const BACKS = ['', '#ffffff', '#3a3a3c', '#fe2c55', '#ff8a00', '#facd00', '#20d56b', '#19b7c9', '#3b82f6', '#a855f7', '#f472b6'];

type Panel = '' | 'speed' | 'moves' | 'volume' | 'opacity' | 'crop' | 'back' | 'mask';
export function Timeline({ player, files, each, onMore, shape, clips, onClips, onLive, card, cuts, playing, onPlay, words, onWords, onEditWords, sound, onSound, onText, onStickers, onFilters, onTune, tuned, muted, onMute, back, onBack, undo, redo, onClose, onNext, onFull, note }: {
  player: any; /** What it's made of, and each one's own player. */ files: Media[]; each: any[]; /** Another video or photo: put in before clip `at`, or in the place of one. */ onMore: (where: { at: number } | { instead: number }) => void; shape: { width: number; height: number }; clips: Clip[]; /** Says whether it was done (it may be too long). */ onClips: (next: Clip[], what: string) => boolean; /** As a finger moves, after the step was kept. */ onLive: (next: Clip[]) => void; /** The picture's page, and how small it's shown. */ card: { w: number; h: number; k: number; fill: boolean }; cuts: Cuts; playing: boolean; onPlay: (on: boolean) => void;
  words: Overlay[]; onWords: (next: Overlay[], what: string) => void; onEditWords: (i: number) => void; sound: string; onSound: () => void; onText: () => void; onStickers: () => void; onFilters: () => void; onTune: () => void; tuned?: boolean;
  muted: boolean; onMute: () => void; back?: string; onBack: (color: string) => void; undo?: () => void; redo?: () => void; onClose: () => void; onNext: () => void; onFull: () => void; /** What a step back just undid. */ note: string;
}) {
  const { t, colors, rtl } = useSettings(); const insets = useSafeAreaInsets(); const { width, height } = useWindowDimensions(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const stage = timelineStage(height, insets, words.length); const half = width / 2; const total = totalSeconds(clips);
  const [picked, setPicked] = useState<number | null>(null); const [word, setWord] = useState<number | null>(null); const [panel, setPanel] = useState<Panel>('');
  const [at, setAt] = useState(0);
  useEffect(() => { const id = setInterval(() => { const n = Math.floor(cuts.now() * 10) / 10; setAt((v) => (v === n ? v : n)); }, 100); return () => clearInterval(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (picked !== null && picked >= clips.length) { setPicked(null); setPanel(''); } }, [clips.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (word !== null && word >= words.length) setWord(null); }, [words.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // One small picture for each second of each file.
  const [frames, setFrames] = useState<Record<string, any>>({}); const asked = useRef(new Map<string, () => void>()).current;
  useEffect(() => {
    const starts = startsOf(files);
    for (const [i, m] of files.entries()) {
      if (asked.has(m.uri)) continue; const count = m.type === 'photo' ? 1 : Math.max(1, Math.min(120, Math.ceil(m.duration)));
      asked.set(m.uri, lineFrames(files, each, Array.from({ length: count }, (_, k) => starts[i] + Math.min(Math.max(0, secondsOf(m) - 0.05), k + 0.4)), (k, p) => setFrames((f) => ({ ...f, [m.uri + k]: p }))));
    }
  }, [files]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { asked.forEach((off) => off()); asked.clear(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const frameAt = (src: number) => { const { i, at: s } = fileAt(files, src); const m = files[i]; if (!m) return null; const k = m.type === 'photo' ? 0 : Math.max(0, Math.min(119, Math.ceil(m.duration) - 1, Math.floor(s))); return frames[m.uri + k] || frames[m.uri + (k - 1)] || null; };
  /** How far the file a clip is from goes. */
  const reach = (c: Clip) => fileAt(files, c.a);

  // The line runs with the video; a finger on it moves the video.
  const line = useAnimatedRef<Animated.ScrollView>(); const hand = useRef(false); const held = useSharedValue(false);
  useDerivedValue(() => { if (!held.value) scrollTo(line, cuts.time.value * PX, 0, false); });
  const letGo = () => { hand.current = false; held.value = false; };
  const seekTo = (s: number) => cuts.seek(Math.max(0, Math.min(total - 0.02, s)));
  const scrolled = (x: number) => { if (!hand.current) return; seekTo(x / PX); };

  // An end of a clip being pulled: the line stays still under the finger until it's let go.
  const [pull, setPull] = useState<{ i: number; side: 'a' | 'b'; clip: Clip } | null>(null);
  const shown = pull ? clips.map((c, i) => (i === pull.i ? pull.clip : c)) : clips;
  const shift = pull?.side === 'a' ? (clipSeconds(clips[pull.i]) - clipSeconds(pull.clip)) * PX : 0;
  const puller = (i: number, side: 'a' | 'b') => Gesture.Pan().runOnJS(true).minDistance(0).hitSlop(12)
    .onBegin(() => { onPlay(false); tick(); setPull({ i, side, clip: clips[i] }); })
    .onUpdate((e) => { const r = reach(clips[i]); const c = pulled(clips[i], side, e.translationX / PX, r.end, r.start); setPull({ i, side, clip: c }); try { if (!c.hold) player.currentTime = side === 'a' ? c.a : Math.max(c.a, c.b - 0.05); } catch { /* gone */ } })
    .onFinalize((e) => {
      const r = reach(clips[i]); const c = pulled(clips[i], side, (e.translationX || 0) / PX, r.end, r.start); setPull(null); if (c.a === clips[i].a && c.b === clips[i].b && c.hold === clips[i].hold) return;
      const next = change(clips, i, c); if (!onClips(next, t('trim'))) return; const s = startOf(next, i); setTimeout(() => cuts.seek(side === 'a' ? s : Math.max(s, s + clipSeconds(next[i]) - 0.05)), 30);
    });
  // The same for when words come on and go.
  const [timing, setTiming] = useState<{ i: number; from: number; to: number } | null>(null);
  const span = (o: Overlay, i: number) => (timing?.i === i ? timing : Number(o.to) > 0 ? { from: Math.min(o.from || 0, total - 0.3), to: Math.min(Number(o.to), total) } : { from: 0, to: total });
  const wordPuller = (i: number, side: 'from' | 'to') => {
    const was = span(words[i], -1); const now = (dx: number) => { const by = dx / PX; const r = (n: number) => Math.round(n * 10) / 10; return side === 'from' ? { i, to: was.to, from: r(Math.max(0, Math.min(was.to - 0.5, was.from + by))) } : { i, from: was.from, to: r(Math.min(total, Math.max(was.from + 0.5, was.to + by))) }; };
    return Gesture.Pan().runOnJS(true).minDistance(0).hitSlop(12).onBegin(() => { onPlay(false); tick(); setTiming({ i, ...was }); }).onUpdate((e) => setTiming(now(e.translationX)))
      .onFinalize((e) => { const n = now(e.translationX || 0); setTiming(null); if (n.from === was.from && n.to === was.to) return; const all = n.from <= 0.05 && n.to >= total - 0.05; onWords(words.map((o, k) => (k === i ? { ...o, from: all ? undefined : n.from, to: all ? undefined : n.to } : o)), t('textDuration')); });
  };

  const clip = picked !== null ? clips[picked] : null;
  const pick = (i: number | null) => { setPicked(i); setWord(null); setPanel(''); };
  const edit = () => pick(placeAt(clips, cuts.now()).i);
  const set = (by: Partial<Clip>, what: string) => { if (picked !== null) onClips(change(clips, picked, by), what); };
  /** From the clip's start, to see what changed. */
  const replay = () => { const i = picked ?? 0; setTimeout(() => { cuts.seek(startOf(clipsNow.current, i)); onPlay(true); }, 60); };
  const clipsNow = useRef(clips); clipsNow.current = clips;
  const cut = () => { const next = splitAt(clips, cuts.now()); if (next === clips) return; tick(); onClips(next, t('splitWord')); setPicked(placeAt(next, cuts.now() + 0.05).i); };
  const open = (p: Panel) => { onPlay(false); setPanel(p); };

  const button = (icon: any, label: string, onPress: () => void, o: { off?: boolean; dot?: boolean } = {}) => (
    <Press key={label} onPress={onPress} disabled={o.off} scaleTo={0.94} accessibilityLabel={label} style={{ minWidth: 61, height: TOOLS, paddingHorizontal: 3, alignItems: 'center', gap: 6, opacity: o.off ? 0.4 : 1 }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={23} color={colors.text} />{o.dot ? <View style={{ position: 'absolute', bottom: 6, width: 5, height: 5, borderRadius: 2.5, backgroundColor: colors.over }} /> : null}</View>
      <T weight="medium" size={12} numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ color: colors.text, lineHeight: 15 }}>{label}</T>
    </Press>
  );
  const closer = <Press onPress={() => pick(null)} scaleTo={0.94} accessibilityLabel={t('closeWord')} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.over, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-down" size={22} color={colors.overText} /></Press>;
  const long = clip ? clipSeconds(clip) : 0;
  const tools = clip && picked !== null ? [
    ...(clips.length < 30 ? [button('git-commit-outline', t('splitWord'), cut, { off: splitAt(clips, at) === clips })] : []),
    button('swap-horizontal-outline', t('replaceWord'), () => { onPlay(false); onMore({ instead: picked }); }),
    button('trash-outline', t('delete'), () => { const s = startOf(clips, picked); onClips(without(clips, picked), t('delete')); setPicked(null); setTimeout(() => cuts.seek(Math.max(0, s - 0.01)), 30); }, { off: clips.length < 2 }),
    ...(clip.hold ? [] : [button('speedometer-outline', t('speedWord'), () => open('speed'), { dot: Boolean(clip.speed || clip.curve) })]),
    button('crop-outline', t('crop'), () => open('crop'), { dot: Boolean(clip.crop) }),
    button('sparkles-outline', t('moveWord'), () => open('moves'), { dot: Boolean(clip.in || clip.out || clip.combo) }),
    button('color-fill-outline', t('backgroundWord'), () => open('back'), { dot: Boolean(back) }),
    ...(clip.hold ? [] : [button(clip.volume === 0 ? 'volume-mute-outline' : 'volume-high-outline', t('volume'), () => open('volume'), { dot: clip.volume !== undefined })]),
    button('refresh-outline', t('rotateWord'), () => set({ turn: (((clip.turn || 0) + 90) % 360) as Clip['turn'] }, t('rotateWord')), { dot: Boolean(clip.turn) }),
    button('color-filter-outline', t('filters'), onFilters),
    button('options-outline', t('tuneWord'), onTune, { dot: tuned }),
    button('copy-outline', t('copyWord'), () => { if (!onClips(doubled(clips, picked), t('copyWord'))) return; setPicked(picked + 1); setTimeout(() => cuts.seek(startOf(clips, picked) + long), 30); }, { off: clips.length >= 30 }),
    ...(clip.hold ? [] : [button('snow-outline', t('freezeWord'), () => { const s = cuts.now(); const next = frozen(clips, s); if (!onClips(next, t('freezeWord'))) return; const i = next.findIndex((c, k) => c.hold && !clips[k]?.hold); setPicked(i < 0 ? null : i); if (i >= 0) setTimeout(() => cuts.seek(startOf(next, i)), 30); }, { off: clips.length > 28 })]),
    button('aperture-outline', t('maskWord'), () => open('mask'), { dot: Boolean(clip.mask) }),
    button('contrast-outline', t('opacityWord'), () => open('opacity'), { dot: clip.opacity !== undefined }),
  ] : word !== null && words[word] ? [
    ...(words[word].style !== 'emoji' ? [button('create-outline', t('editWord'), () => onEditWords(word))] : []),
    button('copy-outline', t('copyWord'), () => onWords([...words, { ...words[word], y: Math.min(0.9, words[word].y + 0.08) }], t('copyWord')), { off: words.length >= 10 }),
    button('trash-outline', t('delete'), () => { onWords(words.filter((_, k) => k !== word), t('delete')); setWord(null); }),
  ] : [
    button('w-cut', t('editWord'), edit), button('w-song', t('soundWord'), onSound), button('w-text', t('text'), onText), button('w-smile', t('stickers'), onStickers), button('w-filters', t('filters'), onFilters), button('w-adjust', t('tuneWord'), onTune, { dot: tuned }),
  ];

  const under = placeAt(clips, at).i; const bar = stage.line + 86;
  const grip = (side: 'a' | 'b') => ({ width: 16, height: STRIP, backgroundColor: colors.over, alignItems: 'center' as const, justifyContent: 'center' as const, ...(side === 'a' ? { borderTopLeftRadius: 14, borderBottomLeftRadius: 14 } : { borderTopRightRadius: 14, borderBottomRightRadius: 14 }) });
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {panel ? null : (
        <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} pointerEvents="box-none" style={{ position: 'absolute', top: stage.top + 14, left: 16, right: 16, flexDirection: dir, justifyContent: 'space-between' }}>
          <Round icon="w-back" flip label={t('back')} onPress={onClose} />
          <Main label={t('next')} wide={62} onPress={onNext}><Icon name="w-next-b" size={21} color={colors.overText} flip /></Main>
        </Animated.View>
      )}
      {note ? <Animated.View key={note} entering={FadeIn.duration(120)} exiting={FadeOut.duration(200)} pointerEvents="none" style={{ position: 'absolute', top: stage.top + stage.height - 116, left: 0, right: 0, alignItems: 'center' }}><View style={{ paddingHorizontal: 16, height: 36, borderRadius: 18, justifyContent: 'center', backgroundColor: colors.veil }}><T weight="bold" size={13} style={{ color: colors.text }}>{note}</T></View></Animated.View> : null}
      {/* Play, and back and forward through the changes, on the picture's foot; where it is under it. */}
      {panel === 'mask' || panel === 'crop' ? null : <View pointerEvents="box-none" style={{ position: 'absolute', top: stage.top + stage.height - 70, left: 16, right: 16, height: 54, flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'center' }}>
        <Round icon="w-undo" glyph={22} label={t('undoWord')} off={!undo} onPress={() => undo?.()} />
        <Round icon={playing ? 'w-pause' : 'w-play'} size={54} glyph={24} label={t(playing ? 'pauseWord' : 'playWord')} onPress={() => onPlay(!playing)} />
        <Round icon="w-redo" glyph={22} label={t('redoWord')} off={!redo} onPress={() => redo?.()} />
        <View style={{ position: 'absolute', [rtl ? 'left' : 'right']: 0 }}><Round icon="w-expand" glyph={20} label={t('fullScreen')} onPress={onFull} /></View>
      </View>}
      <View pointerEvents="none" style={{ position: 'absolute', top: stage.top + stage.height + 8, left: 0, right: 0, height: 32, flexDirection: 'row', justifyContent: 'center', alignItems: 'baseline' }}><T weight="bold" size={24} maxFontSizeMultiplier={1.1} style={{ color: colors.text, letterSpacing: -0.7, fontVariant: ['tabular-nums'] }}>{clock(at)}</T><T size={15} maxFontSizeMultiplier={1.1} style={{ color: colors.muted, fontVariant: ['tabular-nums'] }}>{' / ' + clock(total)}</T></View>
      <View style={{ position: 'absolute', top: stage.line, left: 0, right: 0, height: stage.foot - stage.line - 8 }}>
        <Animated.ScrollView ref={line} horizontal showsHorizontalScrollIndicator={false} scrollEventThrottle={16} scrollEnabled={!pull && !timing} bounces={false} decelerationRate="fast"
          onScrollBeginDrag={() => { hand.current = true; held.value = true; onPlay(false); }} onScrollEndDrag={(e) => { if (Math.abs(e.nativeEvent.velocity?.x || 0) < 0.05) letGo(); }} onMomentumScrollEnd={letGo}
          onScroll={(e) => scrolled(e.nativeEvent.contentOffset.x)} contentContainerStyle={{ paddingHorizontal: half }}>
          <Pressable onPress={() => pick(null)} style={{ width: total * PX, height: stage.foot - stage.line - 8 }}>
            <View style={{ height: STRIP, marginTop: 8 }}>
              {shown.map((c, i) => {
                const left = startOf(shown, i) * PX + (pull && i >= pull.i ? (pull.side === 'a' ? shift : 0) : 0); const wide = clipSeconds(c) * PX; const on = picked === i; const lit = on || (picked === null && word === null && under === i);
                return (
                  <View key={i} style={{ position: 'absolute', left, top: 0, width: Math.max(2, wide - (i < shown.length - 1 && !on ? 7 : 0)), height: STRIP, zIndex: on ? 2 : 1 }}>
                    <Pressable onPress={() => pick(on ? null : i)} accessibilityLabel={t('clipWord') + ' ' + (i + 1)} style={{ flex: 1, borderRadius: on ? 0 : 18, overflow: 'hidden', flexDirection: 'row', opacity: lit || pull ? 1 : 0.6, backgroundColor: colors.card }}>
                      {Array.from({ length: Math.min(200, Math.ceil(wide / PX)) }, (_, k) => <Image key={k} source={frameAt(srcAt(c, Math.min(clipSeconds(c), k + 0.4)))} style={{ width: PX, height: '100%' }} contentFit="cover" />)}
                      {lit ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: on ? 0 : 18, borderWidth: 3, borderLeftWidth: on ? 0 : 3, borderRightWidth: on ? 0 : 3, borderColor: colors.over }} /> : null}
                      <View pointerEvents="none" style={{ position: 'absolute', top: 6, left: on ? 5 : 11, flexDirection: 'row', gap: 6 }}>
                        {on || pull?.i === i ? <T weight="medium" size={10} style={{ color: colors.text, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 2 }}>{clipSeconds(c).toFixed(1)}s</T> : null}
                        {c.hold ? files[reach(c).i]?.type === 'photo' ? null : <Icon name="snow" size={11} color={colors.text} /> : c.curve || c.speed ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}><Icon name="speedometer" size={11} color={colors.text} />{c.speed ? <T weight="medium" size={10} style={{ color: colors.text }}>{c.speed}x</T> : null}</View> : null}
                        {muted || c.volume === 0 ? <Icon name="volume-mute" size={11} color={colors.text} /> : null}
                      </View>
                    </Pressable>
                    {on ? <>
                      <GestureDetector gesture={puller(i, 'a')}><View collapsable={false} accessibilityLabel={t('textStarts')} style={[grip('a'), { position: 'absolute', left: -16, top: 0 }]}><Icon name="chevron-back" size={14} color={colors.overText} /></View></GestureDetector>
                      <GestureDetector gesture={puller(i, 'b')}><View collapsable={false} accessibilityLabel={t('textEnds')} style={[grip('b'), { position: 'absolute', right: -16, top: 0 }]}><Icon name="chevron-forward" size={14} color={colors.overText} /></View></GestureDetector>
                    </> : null}
                  </View>
                );
              })}
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1, marginTop: 60, overflow: 'visible' }} contentContainerStyle={{ gap: 4 }} nestedScrollEnabled>
              {words.map((o, i) => { const s = span(o, i); const on = word === i; return (
                <View key={'w' + i} style={{ height: ROW - 4 }}>
                  <View style={{ position: 'absolute', left: s.from * PX, width: Math.max(4, (s.to - s.from) * PX), top: 0, bottom: 0 }}>
                    <Pressable onPress={() => { setPicked(null); setPanel(''); setWord(on ? null : i); }} style={{ flex: 1, borderRadius: on ? 0 : 14, paddingHorizontal: 13, justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.inSheet, borderTopWidth: on ? 2.5 : 0, borderBottomWidth: on ? 2.5 : 0, borderColor: colors.over }}>{o.pic ? <Image source={{ uri: pictureUri(o.pic.u) }} autoplay={false} style={{ width: 24, height: 24 }} contentFit="contain" /> : <T weight="bold" size={13} numberOfLines={1} style={{ color: colors.text, textAlign: 'left' }}>{o.text}</T>}</Pressable>
                    {on ? <>
                      <GestureDetector gesture={wordPuller(i, 'from')}><View collapsable={false} style={[grip('a'), { position: 'absolute', left: -16, top: 0, bottom: 0, height: undefined }]}><Icon name="chevron-back" size={13} color={colors.overText} /></View></GestureDetector>
                      <GestureDetector gesture={wordPuller(i, 'to')}><View collapsable={false} style={[grip('b'), { position: 'absolute', right: -16, top: 0, bottom: 0, height: undefined }]}><Icon name="chevron-forward" size={13} color={colors.overText} /></View></GestureDetector>
                    </> : null}
                  </View>
                </View>
              ); })}
            </ScrollView>
          </Pressable>
          {/* The video's own sound, on or off, before its first clip. */}
          <Press onPress={onMute} hitSlop={10} accessibilityLabel={t(muted ? 'videoSoundOn' : 'videoSoundOff')} style={{ position: 'absolute', left: half - 58, top: 8 + STRIP / 2 - 20, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised }}><Icon name={muted ? 'w-volume-off' : 'w-volume'} size={20} color={colors.text} /></Press>
        </Animated.ScrollView>
        <View pointerEvents="none" style={{ position: 'absolute', left: half - 1.5, top: -2, bottom: 0, width: 3, borderRadius: 1.5, backgroundColor: colors.over }} />
        {/* Another video or photo, by the nearer end of the clip under the mark. */}
        {pull || clips.length >= 30 || files.length >= MOST_FILES ? null : (
          <Press onPress={() => { onPlay(false); const p = placeAt(clips, cuts.now()); onMore({ at: p.into < clipSeconds(clips[p.i]) / 2 ? p.i : p.i + 1 }); }} hitSlop={10} scaleTo={0.92} accessibilityLabel={t('addClip')} style={{ position: 'absolute', right: 16, top: 8, width: 52, height: STRIP, borderRadius: 18, backgroundColor: colors.over, alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 8px rgba(0,0,0,0.4)' }}><Icon name="w-plus-b" size={22} color={colors.overText} /></Press>
        )}
        <Press onPress={onSound} scaleTo={0.98} accessibilityLabel={sound || t('addSound')} style={{ position: 'absolute', left: 16, right: 16, top: bar - stage.line, height: 42, borderRadius: 21, paddingHorizontal: 20, gap: 8, flexDirection: dir, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised }}><Icon name="w-song" size={19} color={colors.text} /><T weight="bold" size={14.5} numberOfLines={1} style={{ color: colors.text, flexShrink: 1 }}>{sound || t('addSound')}</T></Press>
      </View>
      {panel ? null : (
        <Animated.View key={clip ? 'clip' : word !== null ? 'word' : 'all'} entering={SlideInDown.duration(220)} style={{ position: 'absolute', left: 0, right: 0, top: stage.foot, flexDirection: 'row', paddingLeft: clip || word !== null ? 14 : 0, gap: 4 }}>
          {clip || word !== null ? closer : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: clip || word !== null ? 4 : 13, flexGrow: 1, justifyContent: clip || word !== null ? 'flex-start' : 'space-between' }}>{tools}</ScrollView>
        </Animated.View>
      )}
      {panel && clip && picked !== null ? (
        panel === 'crop' ? <CropScreen clip={clip} shape={shape} picture={(ready) => lineFrames(files, each, [placeAt(clips, cuts.now()).src], (_i, p) => ready(p), 900)} onCancel={() => setPanel('')} onDone={(crop) => { set({ crop }, t('crop')); setPanel(''); }} /> : (
          <Fragment>
          {panel === 'mask' && clip.mask ? <MaskPad clip={clip} shape={shape} card={card} top={stage.top} height={stage.height} onBegin={() => onClips(clips, t('maskWord'))} onMove={(mask) => onLive(change(clips, picked, { mask }))} /> : null}
          <Animated.View entering={SlideInDown.duration(240)} exiting={SlideOutDown.duration(180)} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: Math.max(insets.bottom, 14), borderTopLeftRadius: 32, borderTopRightRadius: 32, backgroundColor: colors.sheet }}>
            {panel === 'speed' ? <SpeedPanel clip={clip} onSet={(by) => { set(by, t('speedWord')); replay(); }} onDone={() => setPanel('')} />
              : panel === 'moves' ? <MovesPanel clip={clip} picture={frameAt(clip.a)} onSet={(by) => { set(by, t('moveWord')); replay(); }} onDone={() => setPanel('')} />
              : panel === 'mask' ? <MaskPanel clip={clip} onPick={(mask) => set({ mask }, t('maskWord'))} onBegin={() => onClips(clips, t('maskWord'))} onSize={(size) => { if (clip.mask) onLive(change(clips, picked, { mask: { ...clip.mask, size } })); }} onDone={() => setPanel('')} />
              : panel === 'back' ? <Head title={t('backgroundWord')} onDone={() => setPanel('')}><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, padding: 16 }}>{BACKS.map((c) => <Press key={c} onPress={() => onBack(c)} accessibilityLabel={t('backgroundWord') + ' ' + c} style={{ width: 38, height: 38, borderRadius: 19, borderWidth: (back || '') === c ? 3 : 1, borderColor: (back || '') === c ? colors.brandOver : 'rgba(255,255,255,0.35)', backgroundColor: c || '#000', alignItems: 'center', justifyContent: 'center' }}>{c ? null : <Icon name="ban-outline" size={18} color={colors.text} />}</Press>)}</ScrollView></Head>
              : <Head title={t(panel === 'volume' ? 'volume' : 'opacityWord')} onDone={() => setPanel('')}><Bar value={(panel === 'volume' ? clip.volume : clip.opacity) ?? 1} say={(v) => Math.round(v * 100) + '%'} onEnd={(v) => { set(panel === 'volume' ? { volume: Math.round(v * 100) / 100 } : { opacity: Math.round(v * 100) / 100 }, t(panel === 'volume' ? 'volume' : 'opacityWord')); }} /></Head>}
          </Animated.View>
          </Fragment>
        )
      ) : null}
    </View>
  );
}

const MASK_WORDS: Record<Mask['kind'], WordKey> = { circle: 'maskCircle', box: 'maskBox', band: 'maskBand', pillar: 'maskPillar' };
/** Which shape of the picture shows, and how big. */
function MaskPanel({ clip, onPick, onBegin, onSize, onDone }: { clip: Clip; onPick: (m: Mask | undefined) => void; onBegin: () => void; onSize: (size: number) => void; onDone: () => void }) {
  const { t, colors } = useSettings(); const m = clip.mask;
  const tile = (kind: Mask['kind'] | '') => { const on = (m?.kind || '') === kind; const look = kind === 'circle' ? { width: 30, height: 30, borderRadius: 15 } : kind === 'box' ? { width: 24, height: 34, borderRadius: 5 } : kind === 'band' ? { width: 56, height: 20 } : { width: 20, height: 56 }; return (
    <Press key={kind || 'none'} onPress={() => { if (!on) onPick(kind ? { kind, x: m?.x ?? 0.5, y: m?.y ?? 0.5, size: m?.size ?? 0.6 } : undefined); }} accessibilityLabel={t(kind ? MASK_WORDS[kind] : 'noneWord')} style={{ width: 66, alignItems: 'center', gap: 6 }}>
      <View style={{ width: 60, height: 60, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.card, borderWidth: 2, borderColor: on ? colors.brandOver : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{kind ? <View style={{ backgroundColor: colors.over, ...look }} /> : <Icon name="ban-outline" size={24} color={colors.text} />}</View>
      <T size={11} numberOfLines={1} style={{ color: colors.text }}>{t(kind ? MASK_WORDS[kind] : 'noneWord')}</T>
    </Press>
  ); };
  return (
    <Head title={t('maskWord')} onDone={onDone}>
      {m ? <Bar value={(m.size - 0.1) / 0.9} say={(v) => Math.round((0.1 + v * 0.9) * 100) + '%'} onBegin={onBegin} onMove={(v) => onSize(Math.round((0.1 + v * 0.9) * 100) / 100)} onEnd={(v) => onSize(Math.round((0.1 + v * 0.9) * 100) / 100)} /> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 14, paddingTop: m ? 0 : 16, paddingBottom: 16 }}>{tile('')}{MASKS.map(tile)}</ScrollView>
    </Head>
  );
}
/** Over the small picture: a finger on it takes the shape along. */
function MaskPad({ clip, shape, card, top, height, onBegin, onMove }: { clip: Clip; shape: { width: number; height: number }; card: { w: number; h: number; k: number; fill: boolean }; top: number; height: number; onBegin: () => void; onMove: (m: Mask) => void }) {
  const live = useRef({ clip, onBegin, onMove, w: 1, h: 1 }); const o = pictureBox(shape, clip, card.w, card.h, card.fill && !clip.crop && !clip.turn).outer; const side = clip.turn === 90 || clip.turn === 270;
  live.current = { clip, onBegin, onMove, w: (side ? o.height : o.width) * card.k, h: (side ? o.width : o.height) * card.k };
  const pan = useMemo(() => { let was: Mask | undefined; return PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { was = undefined; },
    onPanResponderMove: (_e, g) => {
      const l = live.current; if (!l.clip.mask) return; if (!was) { if (Math.abs(g.dx) + Math.abs(g.dy) < 3) return; was = l.clip.mask; tick(); l.onBegin(); }
      const at = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 1000) / 1000; l.onMove({ ...l.clip.mask, x: at(was.x + g.dx / l.w), y: at(was.y + g.dy / l.h) });
    },
  }); }, []);
  return <View {...pan.panHandlers} style={{ position: 'absolute', left: 0, right: 0, top, height }} />;
}

function Head({ title, onDone, children, tabs }: { title?: string; tabs?: React.ReactNode; onDone: () => void; children: React.ReactNode }) {
  const { t, colors, rtl } = useSettings();
  return <View><View style={{ height: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>{tabs || <T weight="bold" size={17} style={{ color: colors.text }}>{title}</T>}<Press onPress={onDone} hitSlop={10} accessibilityLabel={t('done')} style={{ position: 'absolute', [rtl ? 'left' : 'right']: 14, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.over }}><Icon name="w-check-b" size={18} color={colors.overText} /></Press></View>{children}</View>;
}

const level = (s: number) => (Math.log10(s) + 1) / 2; // 0.1x → 0, 1x → 0.5, 10x → 1
function SpeedPanel({ clip, onSet, onDone }: { clip: Clip; onSet: (by: Partial<Clip>) => void; onDone: () => void }) {
  const { t, colors } = useSettings(); const [tab, setTab] = useState<'one' | 'curve'>(clip.curve ? 'curve' : 'one');
  const is = clip.curve ? Object.keys(CURVES).find((k) => CURVES[k].join() === clip.curve!.join()) || 'own' : ''; const [own, setOwn] = useState(is === 'own' ? clip.curve! : [1, 1, 1, 1, 1]);
  const tile = (key: string, label: string, onPress: () => void, node: React.ReactNode) => (
    <Press key={key || 'none'} onPress={onPress} style={{ width: 66, alignItems: 'center', gap: 6 }}>
      <View style={{ width: 60, height: 60, borderRadius: 20, backgroundColor: colors.card, borderWidth: 2, borderColor: is === key ? colors.brandOver : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{node}</View><T size={11} numberOfLines={1} style={{ color: colors.text }}>{label}</T>
    </Press>
  );
  const shape = (list: number[]) => <View style={{ width: 40, height: 32, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>{list.map((s, i) => <View key={i} style={{ flex: 1, height: 4 + level(s) * 28, borderRadius: 2, backgroundColor: colors.over }} />)}</View>;
  const area = useRef({ w: 1, h: 1 }); const drag = (x: number, y: number) => { const i = Math.max(0, Math.min(own.length - 1, Math.floor((x / area.current.w) * own.length))); const s = Math.max(0.1, Math.min(10, Math.round(10 ** ((1 - y / area.current.h) * 2 - 1) * 10) / 10)); setOwn((l) => (l[i] === s ? l : l.map((v, k) => (k === i ? s : v)))); };
  return (
    <Head onDone={onDone} tabs={<View style={{ flexDirection: 'row', padding: 3, borderRadius: 20, backgroundColor: colors.card }}>{(['one', 'curve'] as const).map((k) => <Press key={k} onPress={() => setTab(k)} style={{ width: 92, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === k ? colors.over : 'transparent' }}><T weight="bold" size={13.5} style={{ color: tab === k ? colors.overText : colors.text }}>{t(k === 'one' ? 'sizeNormal' : 'curveWord')}</T></Press>)}</View>}>
      {tab === 'one' ? <Bar value={speedPlace(clip.curve ? 1 : clip.speed || 1)} say={(v) => speedFrom(v).toFixed(1) + 'x'} marks={['0.1x', '1x', '2x', '5x', '10x']} onEnd={(v) => onSet({ speed: speedFrom(v), curve: undefined })} /> : (
        <View>
          {is === 'own' ? (
            <View onLayout={(e) => { area.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false} onResponderGrant={(e) => drag(e.nativeEvent.locationX, e.nativeEvent.locationY)} onResponderMove={(e) => drag(e.nativeEvent.locationX, e.nativeEvent.locationY)} onResponderRelease={() => onSet({ curve: own, speed: undefined })}
              style={{ marginHorizontal: 20, height: 96, borderRadius: 22, backgroundColor: colors.card, flexDirection: 'row' }}>
              <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 1, backgroundColor: colors.inSheet }} />
              {own.map((s, i) => <View key={i} pointerEvents="none" style={{ flex: 1, alignItems: 'center' }}><View style={{ position: 'absolute', top: `${(1 - level(s)) * 78 + 2}%`, alignItems: 'center' }}><View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: colors.over }} /><T size={9.5} style={{ color: colors.muted }}>{s}x</T></View></View>)}
            </View>
          ) : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 14, paddingVertical: 16 }}>
            {tile('', t('noneWord'), () => onSet({ curve: undefined, speed: undefined }), <Icon name="ban-outline" size={24} color={colors.text} />)}
            {tile('own', t('customWord'), () => { const flat = [1, 1, 1, 1, 1.1]; setOwn(flat); onSet({ curve: flat, speed: undefined }); }, <Icon name="options-outline" size={24} color={colors.text} />)}
            {Object.keys(CURVES).map((k) => tile(k, t(CURVE_WORDS[k]), () => onSet({ curve: CURVES[k], speed: undefined }), shape(CURVES[k])))}
          </ScrollView>
        </View>
      )}
    </Head>
  );
}

function MoveTile({ kind, loop, run, picture }: { kind: string; loop: boolean; run: SharedValue<number>; picture: any }) {
  const { colors } = useSettings();
  const look = useAnimatedStyle(() => {
    if (loop) { const l = loopStyle(kind, run.value * 1.8, 1.8, 62); return { opacity: l.o, transform: [{ translateX: l.x * 2 }, { translateY: l.y * 2 }, { rotate: l.r + 'deg' }, { scale: l.s }] as any }; }
    const a = moveStyle(kind, Math.min(1, run.value * 1.9), 62, 62); return { opacity: a.o, transform: [{ perspective: 300 }, { translateX: a.x }, { translateY: a.y }, { rotateY: a.f + 'deg' }, { rotate: a.r + 'deg' }, { scale: a.s }] as any };
  });
  return <Animated.View style={[{ width: '100%', height: '100%', backgroundColor: colors.inSheet }, look]}><Image source={picture} style={{ width: '100%', height: '100%' }} contentFit="cover" /></Animated.View>;
}
function MovesPanel({ clip, picture, onSet, onDone }: { clip: Clip; picture: any; onSet: (by: Partial<Clip>) => void; onDone: () => void }) {
  const { t, colors } = useSettings(); const [tab, setTab] = useState<'in' | 'out' | 'combo'>(clip.combo ? 'combo' : clip.out && !clip.in ? 'out' : 'in'); const { width } = useWindowDimensions();
  const run = useSharedValue(0); useEffect(() => { run.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.linear }), -1); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const list = tab === 'combo' ? LOOP_WORDS : MOVE_WORDS; const has = clip[tab] || ''; const size = (width - 32 - 36) / 4;
  return (
    <Head onDone={onDone} tabs={<View style={{ flexDirection: 'row', gap: 26 }}>{([['in', 'moveIn'], ['out', 'moveOut'], ['combo', 'moveCombo']] as const).map(([k, word]) => <Press key={k} onPress={() => setTab(k)} style={{ height: 44, justifyContent: 'center', borderBottomWidth: 2, borderColor: tab === k ? colors.over : 'transparent' }}><T weight="bold" size={14} style={{ color: tab === k ? colors.text : colors.muted }}>{t(word)}</T></Press>)}</View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={{ height: size * 2 + 78 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}>
        {([['', 'noneWord'], ...list] as [string, WordKey][]).map(([k, word]) => (
          <Press key={k || 'none'} onPress={() => onSet({ [tab]: k || undefined })} style={{ width: size, alignItems: 'center', gap: 5 }}>
            <View style={{ width: size - 8, height: size - 8, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: has === k ? colors.brandOver : 'transparent' }}>{k ? <MoveTile kind={k} loop={tab === 'combo'} run={run} picture={picture} /> : <Icon name="ban-outline" size={24} color={colors.text} />}</View>
            <T size={11} numberOfLines={1} style={{ color: colors.text }}>{t(word)}</T>
          </Press>
        ))}
      </ScrollView>
    </Head>
  );
}

/** Which part of the picture shows: drag the window, or pull it by a corner. */
function CropScreen({ clip, shape, picture, onCancel, onDone }: { clip: Clip; shape: { width: number; height: number }; picture: (ready: (p: any) => void) => () => void; onCancel: () => void; onDone: (c: Crop | undefined) => void }) {
  const { t, colors } = useSettings(); const insets = useSafeAreaInsets(); const { width, height } = useWindowDimensions();
  const [still, setStill] = useState<any>(null); useEffect(() => picture(setStill), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [crop, setCrop] = useState<Crop>(clip.crop || { x: 0, y: 0, w: 1, h: 1 }); const [ratio, setRatio] = useState(0);
  const k = Math.min((width - 40) / (shape.width || 9), (height - insets.top - insets.bottom - 210) / (shape.height || 16)); const W = (shape.width || 9) * k; const H = (shape.height || 16) * k;
  const live = useRef({ crop, ratio }); live.current = { crop, ratio };
  const mover = (cx: 0 | 1 | null, cy: 0 | 1 | null) => { let was = live.current.crop; return PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false, onPanResponderGrant: () => { was = live.current.crop; tick(); },
    onPanResponderMove: (_e, g) => {
      const dx = g.dx / W; const dy = g.dy / H;
      if (cx === null || cy === null) { setCrop({ ...was, x: Math.max(0, Math.min(1 - was.w, was.x + dx)), y: Math.max(0, Math.min(1 - was.h, was.y + dy)) }); return; }
      const fx = cx ? was.x : was.x + was.w; const fy = cy ? was.y : was.y + was.h; // the corner across stays put
      let w = Math.max(0.15, Math.min(cx ? 1 - fx : fx, was.w + (cx ? dx : -dx))); let h = Math.max(0.15, Math.min(cy ? 1 - fy : fy, was.h + (cy ? dy : -dy)));
      if (live.current.ratio) { const r = was.h / was.w; h = w * r; const most = cy ? 1 - fy : fy; if (h > most) { h = most; w = h / r; } }
      setCrop({ x: cx ? fx : fx - w, y: cy ? fy : fy - h, w, h });
    },
  }); };
  const pans = useMemo(() => ({ all: mover(null, null), tl: mover(0, 0), tr: mover(1, 0), bl: mover(0, 1), br: mover(1, 1) }), [W, H]); // eslint-disable-line react-hooks/exhaustive-deps
  const chip = (label: string, r: number) => <Press key={label} onPress={() => { setRatio(r); setCrop((c) => cropTo(r, shape, c)); }} style={{ paddingHorizontal: 15, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: ratio === r ? colors.over : colors.raised }}><T weight="bold" size={13} style={{ color: ratio === r ? colors.overText : colors.text }}>{label}</T></Press>;
  const box = { left: crop.x * W, top: crop.y * H, width: crop.w * W, height: crop.h * H }; const dim = { position: 'absolute' as const, backgroundColor: 'rgba(0,0,0,0.62)' };
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000', paddingTop: insets.top + 10, paddingBottom: insets.bottom + 14 }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: W, height: H }}>
          <Image source={still} style={{ width: W, height: H, backgroundColor: colors.raised }} contentFit="fill" />
          <View pointerEvents="none" style={[dim, { left: 0, right: 0, top: 0, height: box.top }]} /><View pointerEvents="none" style={[dim, { left: 0, right: 0, top: box.top + box.height, bottom: 0 }]} />
          <View pointerEvents="none" style={[dim, { left: 0, top: box.top, width: box.left, height: box.height }]} /><View pointerEvents="none" style={[dim, { left: box.left + box.width, right: 0, top: box.top, height: box.height }]} />
          <View {...pans.all.panHandlers} style={{ position: 'absolute', ...box, borderWidth: 1.5, borderColor: '#fff' }} />
          {(['tl', 'tr', 'bl', 'br'] as const).map((c) => <View key={c} {...pans[c].panHandlers} style={{ position: 'absolute', width: 40, height: 40, left: (c[1] === 'l' ? box.left : box.left + box.width) - 20, top: (c[0] === 't' ? box.top : box.top + box.height) - 20, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: colors.over }} /></View>)}
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 14, flexGrow: 1, justifyContent: 'center' }}>{chip(t('originalSize'), 0)}{RATIOS.map(([l, r]) => chip(l, r))}</ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20 }}>
        <Round icon="w-close-b" size={52} label={t('cancel')} onPress={onCancel} />
        <Main tall={52} label={t('done')} onPress={() => onDone(crop.w > 0.995 && crop.h > 0.995 ? undefined : crop)} />
      </View>
    </Animated.View>
  );
}
