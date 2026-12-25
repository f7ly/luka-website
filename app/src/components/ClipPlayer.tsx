// Plays a video that was cut into clips: goes from one to the next in the file, each at its own speed and loudness,
// holds still pictures, keeps the sound in step, and draws each clip's look (its part of the picture, turned,
// see-through, and how it comes on and goes). The same in the editor and in the feed.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { clipSeconds, follows, intoClip, maskBox, pictureBox, placeAt, speedAt, startOf, totalSeconds, wentRound, type Clip } from '../lib/waveClips';

const TICK = 50;
const linear = { duration: TICK + 15, easing: Easing.linear };
export type Cuts = { /** Where it is, in seconds as it plays. */ time: SharedValue<number>; /** The same inside the clip that's on. */ within: SharedValue<number>; /** Which clip is on. */ index: number; now: () => number; seek: (t: number) => void };

/** `on`: playing. `sound`: a song that goes with it, from `soundStart`. Told each time it comes round to the start, and where it is. */
export function useCuts(player: any, clips: Clip[], { on, volume = 1, muted = false, rate = 1, sound, soundStart = 0, soundOn = true, onRound, onTime, off = false, loose }: {
  on: boolean; volume?: number; muted?: boolean; rate?: number; sound?: any; soundStart?: number; soundOn?: boolean; onRound?: () => void; onTime?: (t: number) => void; /** Not cut into clips: does nothing. */ off?: boolean;
  /** `panel`: the song's own panel is up, so it goes on past the end instead of starting over; `alone`: it has. */ loose?: { current: { panel: boolean; alone: boolean } };
}): Cuts {
  const time = useSharedValue(0); const within = useSharedValue(0); const [index, setIndex] = useState(0);
  const me = useRef({ i: 0, was: -1, held: 0, last: 0, target: -1, until: 0, t: 0, moved: 0, rate: 0, volume: -1 }).current;
  const live = useRef({ clips, volume, muted, rate, sound, soundStart, soundOn, onRound, onTime, on }); live.current = { clips, volume, muted, rate, sound, soundStart, soundOn, onRound, onTime, on };
  const show = (t: number, into: number, smooth: boolean) => {
    me.t = t; time.value = smooth ? withTiming(t, linear) : t; within.value = smooth ? withTiming(into, linear) : into;
    live.current.onTime?.(t);
  };
  const song = (t: number) => { const l = live.current; if (!l.sound || loose?.current.alone) return; try { l.sound.seekTo(l.soundStart + t); me.moved = Date.now(); } catch { /* not ready */ } };
  /** Onto this clip, at this moment of the file. */
  const go = (i: number, src: number, into: number, jump: boolean) => {
    me.i = i; me.was = -1; me.held = live.current.clips[i]?.hold ? into : 0; me.last = Date.now(); setIndex(i);
    if (jump) { me.target = src; me.until = Date.now() + 900; try { player.currentTime = src; } catch { /* gone */ } }
  };
  const fit = () => {
    const l = live.current; const c = l.clips[me.i]; if (!c) return;
    try {
      const pace = speedAt(c, player.currentTime || 0) * l.rate; if (Math.abs(pace - me.rate) > 0.001 || Math.abs((player.playbackRate || 0) - pace) > 0.01) { me.rate = pace; player.playbackRate = pace; }
      const loud = l.volume * (c.volume ?? 1); const quiet = l.muted || loud <= 0.01;
      if (loud !== me.volume) { me.volume = loud; player.volume = loud; } if (player.muted !== quiet) player.muted = quiet;
    } catch { /* gone */ }
  };
  const seek = (t: number) => {
    const list = live.current.clips; if (!list.length) return;
    const p = placeAt(list, Math.max(0, Math.min(totalSeconds(list), t))); go(p.i, p.src, p.into, true); fit(); show(p.start + p.into, p.into, false); song(p.start + p.into);
  };
  const next = () => {
    const l = live.current; const was = l.clips[me.i]; const i = me.i + 1;
    if (i >= l.clips.length) { l.onRound?.(); const f = l.clips[0]; go(0, f.a, 0, true); show(0, 0, false); if (loose) loose.current.alone = Boolean(loose.current.panel && l.sound); song(0); fit(); return; }
    const c = l.clips[i]; const jump = !follows(was, c); go(i, c.a, 0, jump); fit(); show(startOf(l.clips, i), 0, false);
  };
  const step = () => {
    const l = live.current; const c = l.clips[me.i]; if (!c) { if (l.clips.length) seek(0); return; }
    const passed = (Date.now() - me.last) / 1000; me.last = Date.now(); const start = startOf(l.clips, me.i);
    try {
      if (c.hold) { if (player.playing) player.pause(); me.held += Math.min(0.5, passed) * l.rate; if (me.held >= c.hold) { next(); return; } show(start + me.held, me.held, true); }
      else {
        if (!player.playing) player.play();
        const at = Number(player.currentTime) || 0;
        // Just sent somewhere: where it was before that doesn't count.
        if (me.target >= 0) { if (Math.abs(at - me.target) < 0.6 || Date.now() > me.until) me.target = -1; else return; }
        const was = me.was; me.was = at;
        if (at >= c.b - 0.03 || at < c.a - 0.4 || player.over || wentRound(c, was, at, me.rate)) { next(); return; }
        fit(); const into = intoClip(c, at); show(start + into, into, true);
      }
      if (l.sound && l.soundOn) {
        if (!l.sound.playing) l.sound.play();
        const long = Number(l.sound.duration) || 0; const want = l.soundStart + me.t;
        if (Math.abs((l.sound.currentTime || 0) - want) > 0.35 && (!long || want < long) && Date.now() - me.moved > 1500) song(me.t);
      }
    } catch { /* going away */ }
  };
  useEffect(() => {
    if (off) return;
    if (!on) { cancelAnimation(time); cancelAnimation(within); try { player.pause(); live.current.sound?.pause(); } catch { /* gone */ } return; }
    me.last = Date.now(); fit(); if (soundOn) song(me.t);
    // (Said outright: in the browser the player still says it's playing after its video was loaded again.)
    try { if (!live.current.clips[me.i]?.hold) player.play(); } catch { /* gone */ }
    const id = setInterval(step, TICK); return () => clearInterval(id);
  }, [on, off, player, sound]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!off) fit(); }, [volume, muted, rate, clips]); // eslint-disable-line react-hooks/exhaustive-deps
  return { time, within, index: Math.min(index, Math.max(0, clips.length - 1)), now: () => me.t, seek };
}

const FULL = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 };
/** How long coming on and going take. */
export const moveSeconds = (long: number) => Math.min(0.6, long / 2);
/** One way of coming on (p: 0 → 1); going is the same backwards. */
export function moveStyle(kind: string | undefined, p: number, w: number, h: number): { o: number; x: number; y: number; s: number; r: number; f: number } {
  'worklet';
  const q = 1 - (1 - p) * (1 - p) * (1 - p); const away = 1 - q; const out = { o: 1, x: 0, y: 0, s: 1, r: 0, f: 0 };
  if (kind === 'fade') out.o = p;
  else if (kind === 'slide') out.x = away * w;
  else if (kind === 'rise') out.y = away * h;
  else if (kind === 'drop') out.y = -away * h;
  else if (kind === 'zoom') { out.s = 0.3 + 0.7 * q; out.o = Math.min(1, p * 2); }
  else if (kind === 'spin') { out.r = -away * 180; out.s = 0.2 + 0.8 * q; }
  else if (kind === 'swoosh') { out.x = -away * w; out.r = -away * 18; out.s = 1 + away * 0.4; }
  else if (kind === 'shake') { out.x = Math.sin(p * 38) * (1 - p) * w * 0.07; out.s = 1 + (1 - p) * 0.12; }
  else if (kind === 'fold') { out.f = away * 88; out.o = Math.min(1, p * 3); }
  return out;
}
/** Moving all through a clip, by how far in it is. */
export function loopStyle(kind: string | undefined, t: number, long: number, w: number) {
  'worklet';
  const out = { o: 1, x: 0, y: 0, s: 1, r: 0 };
  if (kind === 'pulse') { const b = (t % 0.6) / 0.6; out.s = 1 + 0.08 * (1 - b) * (1 - b); }
  else if (kind === 'sway') { out.r = Math.sin(t * 2.6) * 3; out.s = 1.06; }
  else if (kind === 'tremble') { out.x = Math.sin(t * 47) * w * 0.008; out.y = Math.cos(t * 41) * w * 0.008; out.s = 1.03; }
  else if (kind === 'drift') { out.s = 1.12; out.x = (0.5 - Math.min(1, t / Math.max(0.1, long))) * w * 0.1; }
  else if (kind === 'flash') out.o = t % 0.8 < 0.09 ? 0.35 : 1;
  else if (kind === 'breathe') out.s = 1.05 + 0.05 * Math.sin(t * 1.8);
  return out;
}

/** Around the video: shows it the way the clip that's on says. `fill`: a picture about the screen's shape covers it. */
export function ClipFrame({ clip, within, width, height, shape, fill, back, children }: { clip: Clip | undefined; within: SharedValue<number>; width: number; height: number; shape: { width: number; height: number }; fill: boolean; back?: string; children: ReactNode }) {
  const c = clip || { a: 0, b: 1 }; const long = clipSeconds(c);
  const box = useMemo(() => pictureBox(shape, c, width, height, fill && !c.crop && !c.turn), [shape.width, shape.height, c.crop, c.turn, width, height, fill]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = maskBox(c.mask, c.turn, box.outer.width, box.outer.height);
  const { in: comes, out: goes, combo } = c; const see = c.opacity ?? 1; const turn = c.turn || 0;
  const look = useAnimatedStyle(() => {
    const t = Math.max(0, Math.min(long, within.value)); const take = Math.max(0.05, Math.min(0.6, long / 2));
    const a = moveStyle(comes, Math.min(1, t / take), width, height); const b = moveStyle(goes, Math.min(1, (long - t) / take), width, height); const l = loopStyle(combo, t, long, width);
    return { opacity: see * a.o * b.o * l.o, transform: [{ perspective: 900 }, { translateX: a.x - b.x + l.x }, { translateY: a.y - b.y + l.y }, { rotateY: a.f - b.f + 'deg' }, { rotate: a.r - b.r + l.r + turn + 'deg' }, { scale: a.s * b.s * l.s }] as any };
  }, [comes, goes, combo, long, see, turn, width, height]);
  return (
    <View style={[FULL, { overflow: 'hidden', backgroundColor: back || 'transparent' }]}>
      <Animated.View style={[{ position: 'absolute', overflow: 'hidden', ...box.outer }, look]}>
        <View style={{ position: 'absolute', overflow: 'hidden', left: m.left, top: m.top, width: m.width, height: m.height, borderRadius: m.radius }}>
          <View style={{ position: 'absolute', ...box.inner, left: box.inner.left - m.left, top: box.inner.top - m.top }}>{children}</View>
        </View>
      </Animated.View>
    </View>
  );
}
