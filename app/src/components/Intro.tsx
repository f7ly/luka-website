// The opening: the logo comes in, "Music Makes Waves" under it, then the logo's own waves wash up the screen and uncover
// the app, which is already there under them. The first time on a phone it's longer: who made it, with a sound.
// One clock runs all of it off the JavaScript thread; it's only pictures and words being moved (see lib/opening.ts).
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, ReduceMotion, runOnJS, type SharedValue, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { appLocked } from './AppLock';
import { openingJustPlayed, passingBy } from '../lib/app-updates';
import { cameHome, inBrowser } from '../lib/browser';
import { settling } from '../lib/accountSlide';
import { cover } from '../lib/awake';
import { cameAt, FLAG, FLAG_AT, FLAG_SIZE, type Kind, leanAt, leftAt, letterAt, liftAt, LINES, LOGO, restAt, runAt, SEA, SEAM, stillOne, stillPage, TIMES, unitOf, washAt, WORDS, zoomAt } from '../lib/opening';
import { endOpeningSound, playOpeningSound, readyOpeningSound, whenOpeningSoundEnds } from '../lib/openingSound';
import { onSkipOpening } from '../lib/openingSkip';
import { useSettings } from '../lib/settings';
import Storage, { readNow } from '../lib/storage';
import { fonts } from '../lib/theme';
import { MovingLogo, useStill } from './MovingLogo';

const SEEN = 'luka.openingSeen';
type Clock = SharedValue<number>;
const never = ReduceMotion.Never;

/** Where a line of this size stands: its box, from where its letters stand. */
const boxOf = (size: number, stands: number) => ({ top: stands - size * 1.01, height: size * 1.3 });

function Letter({ t, letter, index, start, ride, size, style }: { t: Clock; letter: string; index: number; start: number; ride: number; size: number; style: any }) {
  const moving = useAnimatedStyle(() => { const l = letterAt(t.value, start, index, ride); return { opacity: l.clear, transform: [{ translateY: l.down * size }] }; });
  return <Animated.Text allowFontScaling={false} style={[style, moving]}>{letter === ' ' ? '\u00a0' : letter}</Animated.Text>;
}

/** The logo and "Music Makes Waves". */
function Opening({ t, lean, kind, still, u, height, back, ink, onReady }: { t: Clock; lean: Clock; kind: Kind; still: boolean; u: number; height: number; back: string; ink: string; onReady: () => void }) {
  const times = TIMES[kind]; const drive = useDerivedValue(() => t.value * times.logo);
  const up = useAnimatedStyle(() => (still ? { opacity: stillOne(t.value, kind), transform: [{ translateY: 0 }] } : { opacity: 1, transform: [{ translateY: -WORDS.rise * u * liftAt(t.value, kind) }] }), [still, u, kind]);
  const size = WORDS.size * u; const middle = height * LOGO.at;
  const look = { color: ink, fontSize: size, lineHeight: size * 1.3, marginRight: -size * 0.05 };
  const word = (text: string, start: number, ride: number, style: any) => (still ? <Text allowFontScaling={false} style={[style, { letterSpacing: -size * 0.05, marginRight: 0 }]}>{text}</Text>
    : [...text].map((c, i) => <Letter key={i} t={t} letter={c} index={i} start={start} ride={ride} size={size} style={style} />));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, up]}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: middle - LOGO.size * u / 2, alignItems: 'center' }}>
        <MovingLogo size={LOGO.size * u} back={back} drive={{ t: drive, lean }} onReady={onReady} />
      </View>
      <View style={[{ position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', direction: 'ltr' }, boxOf(size, middle + WORDS.under * u)]}>
        {word('Music ', times.music, 0, { ...fonts.bold, ...look })}
        <View style={{ flexDirection: 'row', opacity: 0.72 }}>{word('Makes Waves', times.waves, 0.16, { ...fonts.regular, ...look })}</View>
      </View>
    </Animated.View>
  );
}

function Line({ t, line, stands, u, ink, still }: { t: Clock; line: (typeof LINES)[number]; stands: number; u: number; ink: string; still: boolean }) {
  const size = line.size * u;
  const moving = useAnimatedStyle(() => { const o = cameAt(t.value, line.start); return { opacity: o * leftAt(t.value) * line.clear, transform: [{ translateY: still ? 0 : (1 - o) * 22 * u }] }; }, [still, u]);
  return <Animated.Text allowFontScaling={false} numberOfLines={1} style={[{ position: 'absolute', left: 0, right: 0, textAlign: 'center', writingDirection: /^[\u0600-\u06ff]/.test(line.text) ? 'rtl' : 'ltr', ...fonts[line.weight], fontSize: size, color: ink, top: stands - size * 1.18, lineHeight: size * 1.64 }, moving]}>{line.text}</Animated.Text>;
}

/** The flag, and who made it. */
function Maker({ t, u, width, height, ink, still }: { t: Clock; u: number; width: number; height: number; ink: string; still: boolean }) {
  const top = height * 0.33; const flag = useAnimatedStyle(() => ({ opacity: cameAt(t.value, FLAG_AT) * leftAt(t.value) }));
  // Without the flag the words stand in the middle of where the two were.
  const from = top + (FLAG ? FLAG_SIZE.height * u : FLAG_SIZE.height * u * 0.35);
  return (
    <>
      {FLAG ? <Animated.View style={[{ position: 'absolute', top, left: (width - FLAG_SIZE.width * u) / 2, width: FLAG_SIZE.width * u, height: FLAG_SIZE.height * u, borderRadius: FLAG_SIZE.round * u, overflow: 'hidden' }, flag]}>
        <Image source={require('../../assets/flag-sa.svg')} style={StyleSheet.absoluteFill} contentFit="fill" />
      </Animated.View> : null}
      {LINES.map((line) => <Line key={line.text} t={t} line={line} stands={from + line.under * u} u={u} ink={ink} still={still} />)}
    </>
  );
}

/** The waves, wherever `y` puts their first line. */
function Sea({ t, y, u, width, height, back, ink }: { t: Clock; y: Clock; u: number; width: number; height: number; back: string; ink: string }) {
  const wave = width * SEA.wave;
  const moving = useAnimatedStyle(() => ({ opacity: y.value > height + 40 * u || y.value < -(SEA.tall + 40) * u ? 0 : 1, transform: [{ translateX: runAt(t.value, wave) }, { translateY: y.value - SEA.above * u }] as const }), [wave, height, u]);
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: width + wave, height: SEA.height * u }, moving]}>
      <Image source={require('../../assets/opening-back.svg')} tintColor={back} style={StyleSheet.absoluteFill} contentFit="fill" priority="high" />
      <Image source={require('../../assets/opening-bands.svg')} tintColor={ink} style={StyleSheet.absoluteFill} contentFit="fill" priority="high" />
    </Animated.View>
  );
}

/** What's over the waves: it ends in a straight line behind them. */
function Above({ y, u, width, height, fill, children }: { y: Clock; u: number; width: number; height: number; fill?: string; children: React.ReactNode }) {
  const outer = useAnimatedStyle(() => ({ transform: [{ translateY: Math.min(0, y.value + SEAM * u - height) }] }), [height, u]);
  const inner = useAnimatedStyle(() => ({ transform: [{ translateY: -Math.min(0, y.value + SEAM * u - height) }] }), [height, u]);
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'hidden', backgroundColor: fill }, outer]}>
      <Animated.View style={[{ width, height }, inner]}>{children}</Animated.View>
    </Animated.View>
  );
}

/** `onStart`: it's running, the app can be put under it. `onLeave`: the app is about to show. `onGone`: nothing of the opening is left. */
export function Intro({ onStart, onLeave, onGone }: { onStart: () => void; onLeave: () => void; onGone: () => void }) {
  const { colors, t: say } = useSettings();
  const back = colors.bg; const ink = colors.dark ? '#ffffff' : '#000000';
  const size = useWindowDimensions(); const [box, setBox] = useState({ width: size.width, height: size.height });
  const { width, height } = box; const u = unitOf(width);
  // Just started on new code: straight into the app.
  const [skipped] = useState(() => openingJustPlayed() || (inBrowser && !cameHome));
  // The long one once on each phone; the short one after that.
  const [kind] = useState<Kind>(() => (readNow(SEEN) === '1' ? 'daily' : 'first'));
  const [gone, setGone] = useState(skipped); const [through, setThrough] = useState(false);
  const still = useStill();
  const t = useSharedValue(0); const all = useSharedValue(1);
  const lean = useDerivedValue(() => leanAt(t.value));
  const first = kind === 'first';
  const wash = useDerivedValue(() => washAt(t.value, kind, height, u), [kind, height, u]);
  const rest = useDerivedValue(() => (first ? restAt(t.value, height, u) : washAt(t.value, kind, height, u)), [first, kind, height, u]);

  const state = useRef({ began: false, left: false, gone: false }).current;
  const leave = () => { if (state.left) return; state.left = true; setThrough(true); onLeave(); };
  const finish = () => { if (state.gone) return; leave(); state.gone = true; settling.value = 1; setGone(true); onGone(); whenOpeningSoundEnds(() => { if (!passingBy()) cover(false); }); };
  const skip = () => {
    if (state.left || !state.began) return;
    leave(); endOpeningSound(); settling.value = 1;
    all.value = withTiming(0, { duration: 420, easing: Easing.out(Easing.quad), reduceMotion: never }, (done) => { if (done) runOnJS(finish)(); });
  };
  const begin = () => {
    if (state.began) return;
    // Behind the lock nobody would see it.
    if (first && appLocked()) { setTimeout(begin, 120); return; }
    state.began = true;
    if (first) { Storage.setItem(SEEN, '1').catch(() => {}); playOpeningSound(); }
    const end = TIMES[kind].end;
    t.value = withTiming(end, { duration: end * 1000, easing: Easing.linear, reduceMotion: never }, (done) => { if (done) runOnJS(finish)(); });
    requestAnimationFrame(onStart);
  };
  useEffect(() => {
    cover(true);
    if (skipped) { finish(); return undefined; } if (first) readyOpeningSound();
    // Whatever happens to a picture, it starts.
    const late = setTimeout(begin, 1600); const off = onSkipOpening(skip);
    return () => { clearTimeout(late); off(); cancelAnimation(t); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useAnimatedReaction(() => t.value >= TIMES[kind].open, (open, was) => { if (open && !was) runOnJS(leave)(); });
  useAnimatedReaction(() => (still || all.value < 1 ? 1 : zoomAt(t.value, kind)), (z, was) => { if (z !== was) settling.value = z; }, [still, kind]);
  const page = useAnimatedStyle(() => ({ opacity: all.value * (still ? stillPage(t.value, kind) : 1) }), [still, kind]);

  if (gone) return null;
  const sea = { t, u, width, height, back, ink };
  const opening = <Opening t={t} lean={lean} kind={kind} still={still} u={u} height={height} back={back} ink={ink} onReady={begin} />;
  const maker = first ? <Maker t={t} u={u} width={width} height={height} ink={ink} still={still} /> : null;
  return (
    <Animated.View pointerEvents={through ? 'none' : 'auto'} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (w && h && (Math.abs(w - width) > 1 || Math.abs(h - height) > 1)) setBox({ width: w, height: h }); }} style={[StyleSheet.absoluteFill, { zIndex: 100, overflow: 'hidden' }, page]}>
      <StatusBar style={colors.dark ? 'light' : 'dark'} />
      {still ? <View style={[StyleSheet.absoluteFill, { backgroundColor: back }]}>{maker}{opening}</View> : (
        <>
          <Above y={rest} u={u} width={width} height={height} fill={back}>
            {maker}
            {first ? <><Above y={wash} u={u} width={width} height={height}>{opening}</Above><Sea {...sea} y={wash} /></> : opening}
          </Above>
          <Sea {...sea} y={rest} />
        </>
      )}
      <Pressable style={StyleSheet.absoluteFill} onPress={skip} accessibilityRole="button" accessibilityLabel={say('skipWord')} />
    </Animated.View>
  );
}
