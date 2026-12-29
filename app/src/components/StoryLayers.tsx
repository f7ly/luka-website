// What sits on a story: its words and its stickers (mention, poll, question, link, hashtag, place),
// placed the same way in the maker and when watching. Both use the same frame (9:16 under the
// status bar, the bar below it), so a word dragged to a spot is in that spot for everyone.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { makeMutable, runOnJS, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import type { EdgeInsets } from 'react-native-safe-area-context';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import type { Overlay } from '../lib/waveDraft';
import type { PhotoCut } from '../lib/photoShape';
import { CutPhoto } from './PhotoCut';
import { OverlayText } from './WaveOverlays';
import { Avatar, Icon, Press, T } from './ui';

/** Sizes are kept for a frame this tall (a 6.1" iPhone's) and scaled to each phone. */
export const STORY_REF_H = 693;
export const STORY_BAR = 64;
export const STORY_GRADIENT = ['#f7b24a', '#ee5a6f', '#b34fd8'] as const;
export const CLOSE_GREEN = '#1fbf4f';

type At = { x: number; y: number; scale?: number; rotate?: number };
export type StorySticker = At & (
  | { type: 'poll'; question: string; options: string[]; voted?: number | null; results?: number[] | null }
  | { type: 'quiz'; question: string; options: string[]; /** The right one (told once you've answered). */ answer?: number; voted?: number | null; results?: number[] | null }
  | { type: 'slider'; question: string; emoji: string; voted?: number | null; average?: number | null; count?: number }
  | { type: 'question'; prompt: string }
  | { type: 'add'; prompt: string; /** Its number, once it's up. */ chain?: number }
  | { type: 'mention'; username: string; id?: number }
  | { type: 'link'; url: string; label?: string }
  | { type: 'hashtag'; tag: string }
  | { type: 'place'; place: string }
  | { type: 'music'; trackId: number }
  | ({ type: 'photo'; /** Where it's shown from: this phone, then its address. */ photo: string; /** Its file, once it's up. */ path?: string } & PhotoCut)
  | { type: 'countdown'; title: string; at: string }
  | { type: 'story'; storyId: number; cover?: string; by?: string }
  | { type: 'wave'; waveId: number; cover?: string; by?: string }
);

/** Where the picture sits in a story and what's behind it (like Instagram): filling the frame or
 *  fitted inside it, moved, zoomed and turned; behind it a blurred copy of it, a colour or a gradient. */
export type StoryLayout = {
  fit: 'cover' | 'contain'; ratio: number; x: number; y: number; scale: number; rotate: number;
  /** A long video plays just this part (seconds). */ trim?: { from: number; to: number };
  back: { type: 'blur' } | { type: 'color'; colors: string[] };
};

/** A picture of this shape (width / height): fills the frame if it's about the frame's shape, else fits inside it. */
export function firstLayout(ratio: number, w: number, h: number): StoryLayout {
  const close = Math.abs(ratio / (w / h) - 1) < 0.12;
  return { fit: close ? 'cover' : 'contain', ratio: ratio || w / h, x: 0, y: 0, scale: 1, rotate: 0, back: { type: 'blur' } };
}

/** The box the picture takes in a w × h frame (its own shape, then moved, turned and zoomed). */
export function placedBox(l: StoryLayout | null | undefined, w: number, h: number) {
  const r = l?.ratio || w / h;
  const cover = !l || l.fit !== 'contain';
  const wide = r > w / h;
  const bw = cover ? (wide ? h * r : w) : (wide ? w : h * r);
  const bh = cover ? (wide ? h : w / r) : (wide ? w / r : h);
  return {
    position: 'absolute' as const, left: (w - bw) / 2, top: (h - bh) / 2, width: bw, height: bh,
    transform: [{ translateX: (l?.x || 0) * w }, { translateY: (l?.y || 0) * h }, { rotate: (l?.rotate || 0) + 'deg' }, { scale: l?.scale || 1 }] as any,
  };
}

/** What's behind the picture: a plain dark one, or the colour / gradient picked. */
export function StoryBackdrop({ layout }: { layout?: StoryLayout | null; still?: string | null }) {
  const back = layout?.back;
  const fill = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 };
  if (back?.type === 'color') {
    const c = back.colors.length > 1 ? back.colors : [back.colors[0], back.colors[0]];
    return <LinearGradient colors={c as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={fill} />;
  }
  return <View style={[fill, { backgroundColor: '#111' }]} />;
}

export function storyFrame(width: number, height: number, insets: EdgeInsets) {
  const room = height - insets.top - Math.max(insets.bottom, 8) - STORY_BAR;
  const h = Math.max(300, Math.min(Math.round((width * 16) / 9), room));
  return { top: insets.top, w: width, h, k: h / STORY_REF_H };
}

const domainOf = (url: string) => url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0];

/** A sticker as it looks (the same in the tray, the maker and the story). */
export function StickerLook({ s, k, face, onVote, onAsk, onOpen, editing }: {
  s: StorySticker; k: number; face?: { name: string; avatar?: string | null };
  onVote?: (option: number) => void; onAsk?: () => void; onOpen?: () => void; editing?: boolean;
}) {
  const { t, font } = useSettings();
  const catalog = useCatalog();
  const f = (n: number) => Math.round(n * k * 10) / 10;
  const word = (size: number, color: string, extra: object = {}) => ({ ...font.bold, fontSize: f(size), color, ...extra });
  const pill = { backgroundColor: '#fff', borderRadius: f(10), paddingHorizontal: f(12), paddingVertical: f(7), flexDirection: 'row' as const, alignItems: 'center' as const, gap: f(5), shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: f(8), shadowOffset: { width: 0, height: f(2) } };
  if (s.type === 'mention') {
    return <Press disabled={!onOpen} onPress={onOpen} scaleTo={0.96} style={pill}><T allowFontScaling={false} style={word(21, '#c2399b')}>@{s.username.toUpperCase()}</T></Press>;
  }
  if (s.type === 'hashtag') {
    return <Press disabled={!onOpen} onPress={onOpen} scaleTo={0.96} style={pill}><T allowFontScaling={false} style={word(21, '#f2762e')}>#{s.tag.toUpperCase()}</T></Press>;
  }
  if (s.type === 'place') {
    return (
      <Press disabled={!onOpen} onPress={onOpen} scaleTo={0.96} style={pill}>
        <Icon name="location" size={f(20)} color="#8a3ab9" />
        <T allowFontScaling={false} numberOfLines={1} style={word(20, '#8a3ab9')}>{s.place.toUpperCase()}</T>
      </Press>
    );
  }
  if (s.type === 'link') {
    return (
      <Press disabled={!onOpen} onPress={onOpen} scaleTo={0.96} style={pill}>
        <Icon name="link" size={f(20)} color="#2f6fde" />
        <T allowFontScaling={false} numberOfLines={1} style={word(18, '#2f6fde', { maxWidth: f(230) })}>{(s.label || domainOf(s.url)).toUpperCase()}</T>
      </Press>
    );
  }
  if (s.type === 'countdown') return <CountdownLook s={s} k={k} />;
  if (s.type === 'quiz') return <QuizLook s={s} k={k} onVote={onVote} editing={editing} />;
  if (s.type === 'slider') return <SliderLook s={s} k={k} onVote={onVote} />;
  if (s.type === 'wave' || s.type === 'story') {
    // A wave (or a story you're in) shared to the story: its cover as a card (tap to watch it), with who made it.
    return (
      <Press disabled={!onOpen} onPress={onOpen} scaleTo={0.97} style={{ width: f(190), borderRadius: f(16), overflow: 'hidden', backgroundColor: '#111', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: f(12) }}>
        <View style={{ width: '100%', aspectRatio: 9 / 16, backgroundColor: '#222' }}>
          {s.cover ? <Image source={{ uri: s.cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
          <View style={{ position: 'absolute', top: f(8), left: f(8), width: f(26), height: f(26), borderRadius: f(13), backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={s.type === 'story' ? 'at' : 'play'} size={f(13)} color="#fff" />
          </View>
        </View>
        {s.by ? <T allowFontScaling={false} numberOfLines={1} style={{ ...font.bold, fontSize: f(13), color: '#fff', padding: f(8) }}>@{s.by}</T> : null}
      </Press>
    );
  }
  if (s.type === 'photo') return <CutPhoto s={s} k={k} />;
  if (s.type === 'music') {
    // The song's card: its cover, name and artist (tap it to open the song).
    const tr = catalog.byId(s.trackId);
    if (!tr) return null;
    return (
      <Press disabled={!onOpen} onPress={onOpen} scaleTo={0.96} style={{ ...pill, paddingHorizontal: f(8), paddingVertical: f(8), gap: f(10), maxWidth: f(280) }}>
        {tr.cover ? <Image source={{ uri: tr.cover }} style={{ width: f(48), height: f(48), borderRadius: f(8) }} contentFit="cover" /> : <View style={{ width: f(48), height: f(48), borderRadius: f(8), backgroundColor: '#eee', alignItems: 'center', justifyContent: 'center' }}><Icon name="musical-notes" size={f(22)} color="#555" /></View>}
        <View style={{ flexShrink: 1, paddingRight: f(6) }}>
          <T allowFontScaling={false} numberOfLines={1} style={word(16, '#111')}>{tr.title}</T>
          <T allowFontScaling={false} numberOfLines={1} style={{ ...font.regular, fontSize: f(13), color: '#6b6b6b' }}>{catalog.artistOf(tr).name}</T>
        </View>
        <Icon name="musical-notes" size={f(16)} color="#111" />
      </Press>
    );
  }
  if (s.type === 'add') {
    // Add yours: tap to see everyone's, and add your own.
    return (
      <Press disabled={!onOpen} onPress={onOpen} scaleTo={0.96} style={{ width: f(230), borderRadius: f(18), backgroundColor: '#fff', padding: f(14), paddingTop: f(24), alignItems: 'center', gap: f(10), shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: f(10) }}>
        <View style={{ position: 'absolute', top: -f(18), width: f(36), height: f(36), borderRadius: f(18), borderWidth: f(2.5), borderColor: '#fff', overflow: 'hidden' }}>
          <LinearGradient colors={[...STORY_GRADIENT]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name="camera" size={f(17)} color="#fff" /></LinearGradient>
        </View>
        <T allowFontScaling={false} style={word(18, '#111', { textAlign: 'center' })}>{s.prompt}</T>
        <View style={{ alignSelf: 'stretch', borderRadius: f(10), backgroundColor: '#efefef', paddingVertical: f(9), alignItems: 'center' }}><T allowFontScaling={false} style={word(14, '#111')}>{t('addYours')}</T></View>
      </Press>
    );
  }
  if (s.type === 'question') {
    return (
      <View style={{ width: f(260), alignItems: 'center' }}>
        <View style={{ width: '100%', borderRadius: f(18), backgroundColor: '#fff', overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: f(10) }}>
          <LinearGradient colors={[...STORY_GRADIENT]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: f(30), paddingBottom: f(14), paddingHorizontal: f(16), alignItems: 'center' }}>
            <T allowFontScaling={false} style={word(18, '#fff', { textAlign: 'center' })}>{s.prompt || t('askMeQuestion')}</T>
          </LinearGradient>
          <Press disabled={!onAsk} onPress={onAsk} scaleTo={0.98} style={{ margin: f(10), borderRadius: f(10), backgroundColor: '#efefef', paddingVertical: f(11), alignItems: 'center' }}>
            <T allowFontScaling={false} style={{ ...font.regular, fontSize: f(14), color: '#8e8e8e' }}>{editing ? t('viewersRespondHere') : t('typeSomething')}</T>
          </Press>
        </View>
        {face ? <View style={{ position: 'absolute', top: -f(20), borderRadius: f(24), borderWidth: f(3), borderColor: '#fff', backgroundColor: '#fff' }}><Avatar name={face.name} uri={face.avatar || undefined} size={f(38)} /></View> : null}
      </View>
    );
  }
  // A poll: tap an answer; after that (and always for its owner) the split shows.
  const results = s.results;
  const total = results ? results.reduce((a, b) => a + b, 0) : 0;
  const shown = Boolean(results) && !editing;
  return (
    <View style={{ width: f(270), borderRadius: f(18), backgroundColor: '#fff', padding: f(12), gap: f(8), shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: f(10) }}>
      {s.question ? <T allowFontScaling={false} style={word(18, '#111', { textAlign: 'center', marginBottom: f(2) })}>{s.question}</T> : null}
      {s.options.map((o, i) => {
        const part = shown && total ? (results![i] || 0) / total : 0;
        const mine = s.voted === i;
        return (
          <Press key={i} disabled={!onVote || shown} onPress={() => onVote?.(i)} scaleTo={0.97} style={{ height: f(44), borderRadius: f(12), backgroundColor: '#f1f1f1', overflow: 'hidden', justifyContent: 'center' }}>
            {shown ? (
              <LinearGradient colors={mine ? [...STORY_GRADIENT] : ['#d9d9d9', '#d9d9d9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.round(part * 100)}%` }} />
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: f(14) }}>
              <T allowFontScaling={false} numberOfLines={1} style={word(16, shown && mine && part > 0.35 ? '#fff' : '#111', { flex: 1, textAlign: shown ? 'left' : 'center' })}>{o}</T>
              {shown ? <T allowFontScaling={false} style={word(15, shown && mine && part > 0.9 ? '#fff' : '#111')}>{Math.round(part * 100)}%</T> : null}
            </View>
          </Press>
        );
      })}
      {shown && total ? <T allowFontScaling={false} style={{ ...font.regular, fontSize: f(12), color: '#8e8e8e', textAlign: 'center' }}>{t('votesCount', { n: total })}</T> : null}
    </View>
  );
}

/** A quiz, like Instagram's: pick one, then the right one goes green (and yours red when it wasn't). */
function QuizLook({ s, k, onVote, editing }: { s: Extract<StorySticker, { type: 'quiz' }>; k: number; onVote?: (i: number) => void; editing?: boolean }) {
  const { font, colors } = useSettings();
  const f = (n: number) => Math.round(n * k * 10) / 10;
  const open = !editing && s.answer !== undefined && (s.voted != null || Boolean(s.results));
  const shake = useSharedValue(0); const grow = useSharedValue(1);
  const right = open && s.voted != null && s.voted === s.answer; const wrong = open && s.voted != null && s.voted !== s.answer;
  const was = useRef(open);
  useEffect(() => { if (open && !was.current) { if (right) grow.value = withSequence(withTiming(1.07, { duration: 140 }), withSpring(1, { damping: 7, stiffness: 220 })); if (wrong) shake.value = withSequence(...[8, -8, 6, -6, 0].map((v) => withTiming(v, { duration: 55 }))); } was.current = open; }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }, { scale: grow.value }] as const }));
  return (
    <Animated.View style={[{ width: f(270), borderRadius: f(18), overflow: 'hidden', backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: f(10) }, move]}>
      <LinearGradient colors={['#5b51d8', '#833ab4']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: f(13) }}><T allowFontScaling={false} style={{ ...font.bold, fontSize: f(18), color: '#fff', textAlign: 'center' }}>{s.question}</T></LinearGradient>
      <View style={{ padding: f(11), gap: f(8) }}>
        {s.options.map((o, i) => {
          const good = open && s.answer === i; const bad = open && s.voted === i && !good;
          return (
            <Press key={i} disabled={!onVote || open || s.voted != null} onPress={() => onVote?.(i)} scaleTo={0.97} style={{ minHeight: f(42), borderRadius: f(21), borderWidth: f(1.5), borderColor: good ? '#1fbf4f' : bad ? '#111' : '#dcdce2', backgroundColor: good ? '#1fbf4f' : bad ? '#111' : '#fff', flexDirection: 'row', alignItems: 'center', gap: f(10), paddingHorizontal: f(10) }}>
              <View style={{ width: f(24), height: f(24), borderRadius: f(12), backgroundColor: good || bad ? 'rgba(255,255,255,0.3)' : '#f0eef9', alignItems: 'center', justifyContent: 'center' }}>{good || bad ? <Icon name={good ? 'checkmark' : 'close'} size={f(15)} color="#fff" /> : <T allowFontScaling={false} style={{ ...font.bold, fontSize: f(12), color: '#5b51d8' }}>{'ABCD'[i]}</T>}</View>
              <T allowFontScaling={false} numberOfLines={1} style={{ ...font.bold, fontSize: f(15), color: good || bad ? '#fff' : '#111', flex: 1 }}>{o}</T>
              {open && s.results ? <T allowFontScaling={false} style={{ ...font.bold, fontSize: f(12), color: good || bad ? '#fff' : '#8e8e8e' }}>{s.results[i] || 0}</T> : null}
            </Press>
          );
        })}
      </View>
    </Animated.View>
  );
}

/** A finger is on a slider: the story under it stays still. */
export const sliding = makeMutable(0);
/** An emoji to slide, like Instagram's: how much, from nothing to all of it; then where everyone stands. */
function SliderLook({ s, k, onVote }: { s: Extract<StorySticker, { type: 'slider' }>; k: number; onVote?: (v: number) => void }) {
  const { font, t } = useSettings();
  const f = (n: number) => Math.round(n * k * 10) / 10;
  const W = f(214); const E = f(34);
  const done = s.voted != null; const can = Boolean(onVote) && !done;
  const x = useSharedValue(done ? s.voted! / 100 : s.average != null ? s.average / 100 : 0.08); const big = useSharedValue(1);
  useEffect(() => { if (done) x.value = withTiming(s.voted! / 100, { duration: 160 }); }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
  const give = (v: number) => onVote?.(Math.round(v * 100));
  const start = useSharedValue(0);
  const drag = Gesture.Pan().enabled(can).minDistance(0).onBegin(() => { sliding.value = 1; start.value = x.value; big.value = withSpring(1.35); })
    .onUpdate((e) => { x.value = Math.max(0, Math.min(1, start.value + e.translationX / (W - E))); })
    .onEnd(() => { runOnJS(give)(x.value); })  .onFinalize(() => { sliding.value = 0; big.value = withSpring(1); });
  const face = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * (W - E) }, { scale: big.value * (0.85 + x.value * 0.4) }] as const }));
  const fill = useAnimatedStyle(() => ({ width: E / 2 + x.value * (W - E) }));
  return (
    <View style={{ width: f(250), borderRadius: f(18), backgroundColor: '#fff', padding: f(16), gap: f(12), alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: f(10) }}>
      {s.question ? <T allowFontScaling={false} style={{ ...font.bold, fontSize: f(18), color: '#111', textAlign: 'center' }}>{s.question}</T> : null}
      <GestureDetector gesture={drag}>
        <View collapsable={false} style={{ width: W, height: f(46), justifyContent: 'center', direction: 'ltr' } as any}>
          <View style={{ height: f(9), borderRadius: f(5), backgroundColor: '#ececf0', overflow: 'hidden' }}><Animated.View style={[{ height: f(9) }, fill]}><LinearGradient colors={[...STORY_GRADIENT]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} /></Animated.View></View>
          {done && s.average != null ? <View style={{ position: 'absolute', left: (s.average / 100) * (W - E) + E / 2 - f(6), width: f(12), height: f(12), borderRadius: f(6), backgroundColor: '#fff', borderWidth: f(3), borderColor: '#b34fd8' }} /> : null}
          <Animated.View style={[{ position: 'absolute', left: 0, width: E, height: E, alignItems: 'center', justifyContent: 'center' }, face]}><T allowFontScaling={false} style={{ fontSize: f(28), lineHeight: f(34) }}>{s.emoji}</T></Animated.View>
        </View>
      </GestureDetector>
      {s.count ? <T allowFontScaling={false} style={{ ...font.regular, fontSize: f(12), color: '#8e8e8e' }}>{t('sliderAverage', { a: s.average ?? 0, n: s.count })}</T> : null}
    </View>
  );
}

/** A countdown, like Instagram's: its name and the days, hours and minutes left (counting down live). */
function CountdownLook({ s, k }: { s: { title: string; at: string }; k: number }) {
  const { t, font } = useSettings();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(id); }, []);
  const f = (n: number) => Math.round(n * k * 10) / 10;
  const left = Math.max(0, Date.parse(s.at) - now);
  const parts = [[Math.floor(left / 864e5), t('daysShort')], [Math.floor((left % 864e5) / 36e5), t('hoursShort')], [Math.floor((left % 36e5) / 6e4), t('minutesShort')]] as const;
  return (
    <LinearGradient colors={[...STORY_GRADIENT]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: f(260), borderRadius: f(18), padding: f(14), gap: f(10), alignItems: 'center' }}>
      <T allowFontScaling={false} numberOfLines={2} style={{ ...font.bold, fontSize: f(17), color: '#fff', textAlign: 'center' }}>{s.title || t('countdownWord')}</T>
      {left > 0 ? (
        <View style={{ flexDirection: 'row', gap: f(8) }}>
          {parts.map(([n, label]) => (
            <View key={label} style={{ alignItems: 'center', gap: f(2) }}>
              <View style={{ minWidth: f(54), paddingVertical: f(6), borderRadius: f(10), backgroundColor: 'rgba(255,255,255,0.95)', alignItems: 'center' }}>
                <T allowFontScaling={false} style={{ ...font.bold, fontSize: f(24), color: '#111' }}>{String(n).padStart(2, '0')}</T>
              </View>
              <T allowFontScaling={false} style={{ ...font.regular, fontSize: f(11), color: '#fff' }}>{label}</T>
            </View>
          ))}
        </View>
      ) : <T allowFontScaling={false} style={{ ...font.bold, fontSize: f(15), color: '#fff' }}>{t('countdownDone')}</T>}
    </LinearGradient>
  );
}

/** One thing on the story, centred on its spot (turned by `rotate` degrees). With `move`, it follows
 *  the fingers on the UI thread, like Instagram: drag, pinch and turn at once (two fingers anywhere on
 *  it), it lifts a little while held, snaps straight with a tick, and drops into the bin with a shrink.
 *  The new spot is handed back once, when the fingers let go (then it's drawn again at its size, sharp). */
export function Placed({ x, y, w, h, scale = 1, rotate = 0, children, move, wide }: {
  /** May be wider than the picture (its own width is set). */ wide?: boolean;
  x: number; y: number; w: number; h: number; /** Its size, for pinching (1 = as made). */ scale?: number; rotate?: number; children: ReactNode;
  move?: { top: number; onMove: (at: { x: number; y: number; scale: number; rotate: number }) => void; onTap?: () => void; onDrag?: (on: boolean) => void; onOver?: (over: boolean) => void; onDrop?: () => void; /** Stops in the middle, with a line there ('both': up and down too). */ guide?: boolean | 'both'; min?: number; max?: number; /** Hold still (a sheet is open over it). */ off?: boolean;
    /** Whether something on the story is in hand: one at a time, so what's under it stays where it is. */ hand?: SharedValue<number> };
}) {
  const [height, setHeight] = useState(0);
  if (wide) {
    // Round its spot from the start, with nothing to measure first.
    return (
      <View pointerEvents="none" style={{ position: 'absolute', left: -2 * w, width: 5 * w, top: -h, height: 3 * h, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: (x - 0.5) * w }, { translateY: (y - 0.5) * h }, { rotate: (rotate || 0) + 'deg' }] }}>
        <View>{children}</View>
      </View>
    );
  }
  if (!move) {
    const dx = (x - 0.5) * w; const top = (y - 0.5) * h + h / 2 - height / 2;
    return (
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, width: w, alignItems: 'center', opacity: height ? 1 : 0, transform: [{ translateX: dx }, { translateY: top }] }}>
        <View onLayout={(e) => { setHeight(e.nativeEvent.layout.height); }} style={{ maxWidth: w * 0.92, transform: [{ rotate: (rotate || 0) + 'deg' }] }}>{children}</View>
      </View>
    );
  }
  return <Movable x={x} y={y} w={w} h={h} scale={scale} rotate={rotate} move={move} height={height} setHeight={setHeight}>{children}</Movable>;
}

function Movable({ x, y, w, h, scale, rotate, move, children, height, setHeight }: {
  x: number; y: number; w: number; h: number; scale: number; rotate: number; children: ReactNode; height: number; setHeight: (n: number) => void;
  move: NonNullable<Parameters<typeof Placed>[0]['move']>;
}) {
  const tx = useSharedValue(0), ty = useSharedValue(0), sc = useSharedValue(1), rot = useSharedValue(0);
  const lift = useSharedValue(1), fade = useSharedValue(1), over = useSharedValue(0), held = useSharedValue(0), straight = useSharedValue(1), middle = useSharedValue(0), level = useSharedValue(0);
  const dragging = useSharedValue(0), pinching = useSharedValue(0), turning = useSharedValue(0);
  const latest = useRef(move); latest.current = move;
  // Once the new spot is drawn, the finger offsets go back to nothing (no jump).
  useLayoutEffect(() => { tx.value = 0; ty.value = 0; sc.value = 1; rot.value = 0; }, [x, y, scale, rotate]); // eslint-disable-line react-hooks/exhaustive-deps
  const tick = () => { if (Platform.OS === 'ios') require('../lib/haptics').selectionAsync().catch(() => {}); };
  const drag = (on: boolean) => latest.current.onDrag?.(on);
  const setOver = (on: boolean) => latest.current.onOver?.(on);
  const tap = () => latest.current.onTap?.();
  const drop = () => { const m = latest.current; m.onOver?.(false); m.onDrag?.(false); m.onDrop?.(); };
  const finish = (dx: number, dy: number, k: number, r: number) => {
    const m = latest.current;
    m.onDrag?.(false);
    let turn = rotate + r; turn = ((turn + 540) % 360) - 180;
    const size = Math.max(m.min ?? 0.4, Math.min(m.max ?? 3, scale * k));
    m.onMove({ x: Math.max(0.03, Math.min(0.97, x + dx / w)), y: Math.max(0.04, Math.min(0.96, y + dy / h)), scale: size, rotate: Math.round(turn * 10) / 10 });
  };
  const min = move.min ?? 0.4, max = move.max ?? 3, binX = w / 2, binY = move.top + h - 60;

  const guide = Boolean(move.guide), both = move.guide === 'both', hand = move.hand;
  // Gone while in hand: the hand is free again.
  useEffect(() => () => { if (held.value && hand) hand.value = 0; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // `held` counts the fingers' moves under way (drag, pinch, turn): it's put down when the last one ends.
  const start = () => { 'worklet'; if (!held.value && hand?.value) return false; held.value += 1; if (hand) hand.value = 1; if (held.value === 1) { lift.value = withSpring(1.06, { damping: 14, stiffness: 260 }); runOnJS(drag)(true); } return true; };
  const end = () => {
    'worklet';
    if (!held.value) return;
    held.value -= 1; if (held.value) return;
    if (hand) hand.value = 0;
    middle.value = 0; level.value = 0;
    lift.value = withSpring(1, { damping: 14, stiffness: 260 });
    if (over.value) {
      over.value = 0;
      fade.value = withTiming(0, { duration: 160 }, (done) => { if (done) runOnJS(drop)(); });
      return;
    }
    runOnJS(finish)(tx.value, ty.value, sc.value, rot.value);
  };
  const pan = Gesture.Pan().averageTouches(true).minDistance(3)
    .onStart(() => { dragging.value = start() ? 1 : 0; })
    .onUpdate((e) => {
      if (!dragging.value) return;
      const off = x * w + e.translationX - w / 2; const mid = guide && Math.abs(off) < 7 ? 1 : 0;
      tx.value = mid ? w / 2 - x * w : e.translationX; ty.value = e.translationY;
      if (mid !== middle.value) { middle.value = mid; if (mid) runOnJS(tick)(); }
      const flat = both && Math.abs(y * h + e.translationY - h / 2) < 7 ? 1 : 0; if (flat) ty.value = h / 2 - y * h;
      if (flat !== level.value) { level.value = flat; if (flat) runOnJS(tick)(); }
      const near = Math.abs(e.absoluteX - binX) < 50 && Math.abs(e.absoluteY - binY) < 50 ? 1 : 0;
      if (near !== over.value) { over.value = near; runOnJS(setOver)(Boolean(near)); }
    })
    .onEnd(() => { if (dragging.value) { dragging.value = 0; end(); } });
  const pinch = Gesture.Pinch()
    .onStart(() => { pinching.value = start() ? 1 : 0; })
    .onUpdate((e) => { if (pinching.value) sc.value = Math.max(min / scale, Math.min(max / scale, e.scale)); })
    .onEnd(() => { if (pinching.value) { pinching.value = 0; end(); } });
  const turn = Gesture.Rotation()
    .onStart(() => { turning.value = start() ? 1 : 0; })
    .onUpdate((e) => {
      if (!turning.value) return;
      let r = (e.rotation * 180) / Math.PI;
      const total = rotate + r; const near = Math.round(total / 90) * 90;
      const snap = Math.abs(total - near) < 4;
      if (snap) r = near - rotate;
      if ((snap ? 1 : 0) !== straight.value) { straight.value = snap ? 1 : 0; if (snap) runOnJS(tick)(); }
      rot.value = r;
    })
    .onEnd(() => { if (turning.value) { turning.value = 0; end(); } });
  const press = Gesture.Tap().maxDuration(400).onEnd((_e, ok) => { if (ok) runOnJS(tap)(); });
  const on = !move.off;
  const gesture = Gesture.Race(Gesture.Simultaneous(pan.enabled(on), pinch.enabled(on), turn.enabled(on)), press.enabled(on));

  const look = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { rotate: rotate + rot.value + 'deg' }, { scale: sc.value * lift.value * (over.value ? 0.6 : 1) }] as any,
  }));
  const line = useAnimatedStyle(() => ({ opacity: middle.value }));
  const across = useAnimatedStyle(() => ({ opacity: level.value }));
  return (
    <>
    {guide ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: w / 2 - 0.75, top: 0, width: 1.5, height: h, backgroundColor: '#25c4c9' }, line]} /> : null}
    {both ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: h / 2 - 0.75, left: 0, height: 1.5, width: w, backgroundColor: '#25c4c9' }, across]} /> : null}
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, width: w, alignItems: 'center', opacity: height ? 1 : 0, transform: [{ translateX: (x - 0.5) * w }, { translateY: y * h - height / 2 }] }}>
      <GestureDetector gesture={gesture}>
        <Animated.View onLayout={(e) => setHeight(e.nativeEvent.layout.height)} hitSlop={14} style={[{ maxWidth: w * 0.92 }, look]}>
          {children}
        </Animated.View>
      </GestureDetector>
    </View>
    </>
  );
}

/** A story's words, scaled to this phone's frame. */
export function StoryWord({ o, k }: { o: Overlay; k: number }) {
  return <OverlayText o={{ ...o, size: o.size * k }} />;
}

/** Everything on a story, as watched (stickers answer taps; words let taps through). */
export function StoryLayers({ overlays, stickers, w, h, k, face, onVote, onAsk, onOpen }: {
  overlays?: Overlay[]; stickers?: StorySticker[]; w: number; h: number; k: number; face?: { name: string; avatar?: string | null };
  onVote?: (sticker: number, option: number) => void; onAsk?: (sticker: number) => void; onOpen?: (sticker: number) => void;
}) {
  if (!overlays?.length && !stickers?.length) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }}>
      {(overlays || []).map((o, i) => (
        <View key={'o' + i} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }}>
          <Placed x={o.x} y={o.y} w={w} h={h} rotate={o.rotate}><StoryWord o={o} k={k} /></Placed>
        </View>
      ))}
      {(stickers || []).map((s, i) => (
        <Placed key={'s' + i} x={s.x} y={s.y} w={w} h={h} rotate={s.rotate}>
          <StickerLook s={s} k={k * (s.scale || 1)} face={face} onVote={onVote ? (o) => onVote(i, o) : undefined} onAsk={onAsk ? () => onAsk(i) : undefined} onOpen={onOpen ? () => onOpen(i) : undefined} />
        </Placed>
      ))}
    </View>
  );
}

/** The bin that shows at the bottom while something is dragged. */
export function StoryBin({ over, w, h, words }: { over: boolean; w: number; h: number; /** What it's for, over it. */ words?: string }) {
  const size = over ? 64 : 50;
  return (
    <>
    {words && !over ? <T weight="bold" size={13} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: h - 114, textAlign: 'center', color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 }}>{words}</T> : null}
    <View pointerEvents="none" style={{ position: 'absolute', left: w / 2 - size / 2, top: h - 60 - size / 2, width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: '#fff', backgroundColor: over ? 'rgba(255,255,255,0.95)' : 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="trash-outline" size={over ? 28 : 22} color={over ? '#000' : '#fff'} />
    </View>
    </>
  );
}

/** A short-lived name in the middle (the filter you swiped to). */
export function Flash({ text }: { text: string }) {
  const [shown, setShown] = useState(text);
  useEffect(() => { setShown(text); if (!text) return; const id = setTimeout(() => setShown(''), 900); return () => clearTimeout(id); }, [text]);
  if (!shown) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '42%', alignItems: 'center' }}>
      <T weight="bold" size={26} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 8 }}>{shown}</T>
    </View>
  );
}
