// The song of the day sings: its name, then the line being sung in the name's place and letters, each word lighting as it's sung.
// It stands in a place of its own height, so nothing around it moves.
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { usePlayer, useProgress } from '../lib/player';
import { useSettings } from '../lib/settings';
import { useSongText } from '../lib/songWords';
import { changeAfter, lineAt, sungLines, type Sung } from '../lib/sungLines';
import { ARABIC, T, tight } from './ui';

const GOES = 160; const COMES = 320; const LIGHTS = 300; const DIM = 0.22;
const SIZES = [46, 44, 42, 40, 36, 32, 28, 24, 21, 18, 16, 14]; const LINES = 3;
const high = (text: string) => (ARABIC.test(text) ? 1.42 : 1.05);
/** Three lines of an Arabic name. */
export const SUNG_TALL = Math.round(32 * 1.42) * LINES;

type Clock = { now: () => number; running: boolean; /** Goes up when the song jumps somewhere else. */ jump: number };

function Word({ text, size, tall, at, clock }: { text: string; size: number; tall: number; at?: number; clock?: Clock }) {
  const v = useSharedValue(at === undefined || !clock || clock.now() >= at + LIGHTS / 1000 ? 1 : 0);
  useEffect(() => {
    if (at === undefined || !clock) return;
    const left = at - clock.now(); cancelAnimation(v);
    if (left <= -LIGHTS / 1000 || !clock.running) v.value = left <= 0 ? 1 : 0;
    else if (left <= 0) v.value = withTiming(1, { duration: LIGHTS });
    else { v.value = 0; v.value = withDelay(left * 1000, withTiming(1, { duration: LIGHTS })); }
  }, [at, clock?.running, clock?.jump]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: DIM + (1 - DIM) * v.value }));
  return <Animated.View style={style}><T weight="bold" size={size} style={{ lineHeight: tall, letterSpacing: tight(text, size * -0.055) }}>{text}</T></Animated.View>;
}

/** Words as big as they fit in three lines: `most` is the name's own size, a longer line gets smaller. */
function Words({ text, room, most, words, clock }: { text: string; room: number; most: number; words?: Sung['words']; clock?: Clock }) {
  const { rtl, bigger } = useSettings(); const arabic = ARABIC.test(text);
  const [less, setLess] = useState(0);
  const from = SIZES.indexOf(sizeFor(text, room / bigger, most)); const size = SIZES[Math.min(SIZES.length - 1, from + less)]; const tall = Math.round(size * high(text));
  const parts: { text: string; at?: number }[] = words || text.split(/\s+/).filter(Boolean).map((w) => ({ text: w }));
  return (
    <View accessible accessibilityLabel={text} onLayout={(e) => { const h = e.nativeEvent.layout.height; if ((h > SUNG_TALL * bigger + 2 || h > tall * bigger * LINES + 2) && size > SIZES[SIZES.length - 1]) setLess(less + 1); }}
      style={{ width: room, flexDirection: arabic ? 'row-reverse' : 'row', flexWrap: 'wrap', justifyContent: arabic === rtl ? 'flex-start' : 'flex-end', columnGap: size * bigger * (arabic ? 0.24 : 0.2) }}>
      {parts.map((w, i) => <Word key={i} text={w.text} at={w.at} clock={clock} size={size} tall={tall} />)}
    </View>
  );
}
function sizeFor(text: string, room: number, most = 46) {
  const each = ARABIC.test(text) ? 0.52 : 0.57; const longest = Math.max(...text.split(/\s+/).map((w) => w.length));
  return SIZES.find((n) => { const lines = Math.ceil((text.length * each * n) / room); return n <= most && longest * each * n <= room && lines <= LINES && lines * Math.round(n * high(text)) <= SUNG_TALL; }) ?? SIZES[SIZES.length - 1];
}

/** `on`: it's the song in the player. */
export function SungName({ name, trackId, on, room }: { name: string; trackId: number; on: boolean; room: number }) {
  const { bigger } = useSettings();
  return <View style={{ height: SUNG_TALL * bigger, justifyContent: 'center', overflow: 'visible' }}>{on ? <Singing key={trackId} name={name} trackId={trackId} room={room} /> : <Words key={name} text={name} room={room} most={46} />}</View>;
}

function Singing({ name, trackId, room }: { name: string; trackId: number; room: number }) {
  const { bigger } = useSettings(); const { playing, buffering } = usePlayer(); const { position } = useProgress(); const { synced } = useSongText(trackId);
  const lines = useMemo(() => (synced ? sungLines(synced) : []), [synced]);
  const running = playing && !buffering; const [jump, setJump] = useState(0);
  // The player says where it is four times a second; in between it's counted on from there.
  const spot = useRef({ at: position, when: Date.now(), running });
  const now = () => spot.current.at + (spot.current.running ? (Date.now() - spot.current.when) / 1000 : 0);
  if (spot.current.running !== running) spot.current = { at: now(), when: Date.now(), running };
  useEffect(() => {
    const far = Math.abs(position - now()) > 0.6;
    spot.current = { at: position, when: Date.now(), running: spot.current.running }; if (far) setJump((n) => n + 1);
  }, [position]); // eslint-disable-line react-hooks/exhaustive-deps
  const [want, setWant] = useState(() => lineAt(lines, now()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The one before leaves just ahead of the next one's time, so the next is there as it's sung.
    const step = () => {
      const ahead = now() + GOES / 1000; setWant(lineAt(lines, ahead)); const next = changeAfter(lines, ahead);
      if (running && next < Infinity) timer = setTimeout(step, Math.max(30, (next - ahead) * 1000 + 5));
    };
    step();
    return () => { if (timer) clearTimeout(timer); };
  }, [lines, running, jump]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shown, setShown] = useState(want); const seen = useSharedValue(1);
  useEffect(() => {
    if (want === shown) { seen.value = withTiming(1, { duration: COMES }); return undefined; }
    seen.value = withTiming(0, { duration: GOES }); const t = setTimeout(() => setShown(want), GOES + 15);
    return () => clearTimeout(t);
  }, [want, shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: seen.value }));
  const line = lines[shown]; const most = sizeFor(name, room / bigger);
  return (
    <Animated.View style={style}>
      {line ? <Words key={shown} text={line.text} words={line.words} clock={{ now, running, jump }} room={room} most={most} /> : <Words key="name" text={name} room={room} most={46} />}
    </Animated.View>
  );
}
