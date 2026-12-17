// What sits on a story: its words and its stickers (mention, poll, question, link, hashtag, place),
// placed the same way in the maker and when watching. Both use the same frame (9:16 under the
// status bar, the bar below it), so a word dragged to a spot is in that spot for everyone.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PanResponder, View } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import type { Overlay } from '../lib/waveDraft';
import { OverlayText } from './WaveOverlays';
import { Avatar, Icon, Press, T } from './ui';

/** Sizes are kept for a frame this tall (a 6.1" iPhone's) and scaled to each phone. */
export const STORY_REF_H = 693;
export const STORY_BAR = 64;
export const STORY_GRADIENT = ['#f7b24a', '#ee5a6f', '#b34fd8'] as const;
export const CLOSE_GREEN = '#1fbf4f';

type At = { x: number; y: number; scale?: number };
export type StorySticker = At & (
  | { type: 'poll'; question: string; options: string[]; voted?: number | null; results?: number[] | null }
  | { type: 'question'; prompt: string }
  | { type: 'mention'; username: string; id?: number }
  | { type: 'link'; url: string; label?: string }
  | { type: 'hashtag'; tag: string }
  | { type: 'place'; place: string }
  | { type: 'music'; trackId: number }
  | { type: 'countdown'; title: string; at: string }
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

/** What's behind the picture: a blurred, darkened copy of it, or a colour / gradient. */
export function StoryBackdrop({ layout, still }: { layout?: StoryLayout | null; still?: string | null }) {
  const back = layout?.back;
  const fill = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 };
  if (back?.type === 'color') {
    const c = back.colors.length > 1 ? back.colors : [back.colors[0], back.colors[0]];
    return <LinearGradient colors={c as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={fill} />;
  }
  if (!still) return <View style={[fill, { backgroundColor: '#111' }]} />;
  return (
    <View style={fill}>
      <Image source={{ uri: still }} style={fill} contentFit="cover" blurRadius={45} cachePolicy="memory-disk" />
      <View style={[fill, { backgroundColor: 'rgba(0,0,0,0.18)' }]} />
    </View>
  );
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
  const word = (size: number, color: string, extra: object = {}) => ({ fontFamily: font.bold, fontSize: f(size), color, ...extra });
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
  if (s.type === 'wave') {
    // A wave shared to the story: its cover as a card (tap to watch it), with who made it.
    return (
      <Press disabled={!onOpen} onPress={onOpen} scaleTo={0.97} style={{ width: f(190), borderRadius: f(16), overflow: 'hidden', backgroundColor: '#111', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: f(12) }}>
        <View style={{ width: '100%', aspectRatio: 9 / 16, backgroundColor: '#222' }}>
          {s.cover ? <Image source={{ uri: s.cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
          <View style={{ position: 'absolute', top: f(8), left: f(8), width: f(26), height: f(26), borderRadius: f(13), backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="play" size={f(13)} color="#fff" />
          </View>
        </View>
        {s.by ? <T allowFontScaling={false} numberOfLines={1} style={{ fontFamily: font.bold, fontSize: f(13), color: '#fff', padding: f(8) }}>@{s.by}</T> : null}
      </Press>
    );
  }
  if (s.type === 'music') {
    // The song's card: its cover, name and artist (tap it to open the song).
    const tr = catalog.byId(s.trackId);
    if (!tr) return null;
    return (
      <Press disabled={!onOpen} onPress={onOpen} scaleTo={0.96} style={{ ...pill, paddingHorizontal: f(8), paddingVertical: f(8), gap: f(10), maxWidth: f(280) }}>
        {tr.cover ? <Image source={{ uri: tr.cover }} style={{ width: f(48), height: f(48), borderRadius: f(8) }} contentFit="cover" /> : <View style={{ width: f(48), height: f(48), borderRadius: f(8), backgroundColor: '#eee', alignItems: 'center', justifyContent: 'center' }}><Icon name="musical-notes" size={f(22)} color="#555" /></View>}
        <View style={{ flexShrink: 1, paddingRight: f(6) }}>
          <T allowFontScaling={false} numberOfLines={1} style={word(16, '#111')}>{tr.title}</T>
          <T allowFontScaling={false} numberOfLines={1} style={{ fontFamily: font.regular, fontSize: f(13), color: '#6b6b6b' }}>{catalog.artistOf(tr).name}</T>
        </View>
        <Icon name="musical-notes" size={f(16)} color="#ee5a6f" />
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
            <T allowFontScaling={false} style={{ fontFamily: font.regular, fontSize: f(14), color: '#8e8e8e' }}>{editing ? t('viewersRespondHere') : t('typeSomething')}</T>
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
      {shown && total ? <T allowFontScaling={false} style={{ fontFamily: font.regular, fontSize: f(12), color: '#8e8e8e', textAlign: 'center' }}>{t('votesCount', { n: total })}</T> : null}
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
      <T allowFontScaling={false} numberOfLines={2} style={{ fontFamily: font.bold, fontSize: f(17), color: '#fff', textAlign: 'center' }}>{s.title || t('countdownWord')}</T>
      {left > 0 ? (
        <View style={{ flexDirection: 'row', gap: f(8) }}>
          {parts.map(([n, label]) => (
            <View key={label} style={{ alignItems: 'center', gap: f(2) }}>
              <View style={{ minWidth: f(54), paddingVertical: f(6), borderRadius: f(10), backgroundColor: 'rgba(255,255,255,0.95)', alignItems: 'center' }}>
                <T allowFontScaling={false} style={{ fontFamily: font.bold, fontSize: f(24), color: '#111' }}>{String(n).padStart(2, '0')}</T>
              </View>
              <T allowFontScaling={false} style={{ fontFamily: font.regular, fontSize: f(11), color: '#fff' }}>{label}</T>
            </View>
          ))}
        </View>
      ) : <T allowFontScaling={false} style={{ fontFamily: font.bold, fontSize: f(15), color: '#fff' }}>{t('countdownDone')}</T>}
    </LinearGradient>
  );
}

/** One thing on the story, centred on its spot. With `move`, it can be dragged, pinched (its size is
 *  drawn again, so it stays sharp) and tapped. */
export function Placed({ x, y, w, h, scale = 1, children, move }: {
  x: number; y: number; w: number; h: number; /** Its size, for pinching (1 = as made). */ scale?: number; children: ReactNode;
  move?: { top: number; onMove: (at: { x: number; y: number; scale: number }) => void; onTap?: () => void; onDrag?: (on: boolean) => void; onOver?: (over: boolean) => void; onDrop?: () => void; min?: number; max?: number };
}) {
  const [height, setHeight] = useState(0);
  const latest = useRef({ x, y, scale, w, h, move });
  latest.current = { x, y, scale, w, h, move };
  const s = useRef({ from: { x, y, scale }, base: { dx: 0, dy: 0 }, d0: 0, moved: false, over: false, two: false });
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => Boolean(latest.current.move),
    onMoveShouldSetPanResponder: () => Boolean(latest.current.move),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      const p = latest.current; const st = s.current;
      st.from = { x: p.x, y: p.y, scale: p.scale }; st.base = { dx: 0, dy: 0 }; st.d0 = 0; st.moved = false; st.over = false; st.two = false;
    },
    onPanResponderMove: (e, g) => {
      const p = latest.current; const st = s.current; const m = p.move;
      if (!m) return;
      const touches = e.nativeEvent.touches || [];
      if (touches.length >= 2) {
        const d = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
        if (!st.two) { st.two = true; st.d0 = d; st.from = { x: p.x, y: p.y, scale: p.scale }; }
        if (!st.moved) { st.moved = true; m.onDrag?.(true); }
        m.onMove({ x: p.x, y: p.y, scale: Math.max(m.min ?? 0.4, Math.min(m.max ?? 3, st.from.scale * (d / Math.max(1, st.d0)))) });
        return;
      }
      if (st.two) { st.two = false; st.from = { x: p.x, y: p.y, scale: p.scale }; st.base = { dx: g.dx, dy: g.dy }; }
      const dx = g.dx - st.base.dx; const dy = g.dy - st.base.dy;
      if (!st.moved && Math.abs(dx) + Math.abs(dy) > 5) { st.moved = true; m.onDrag?.(true); }
      if (!st.moved) return;
      // Over the bin at the bottom: let go to throw it away.
      const over = Math.abs(g.moveX - p.w / 2) < 46 && Math.abs(g.moveY - (m.top + p.h - 60)) < 46;
      if (over !== st.over) { st.over = over; m.onOver?.(over); }
      m.onMove({ x: Math.max(0.03, Math.min(0.97, st.from.x + dx / p.w)), y: Math.max(0.04, Math.min(0.96, st.from.y + dy / p.h)), scale: p.scale });
    },
    onPanResponderRelease: () => {
      const m = latest.current.move; const st = s.current;
      if (!m) return;
      if (!st.moved) { m.onTap?.(); return; }
      m.onDrag?.(false);
      if (st.over) { m.onOver?.(false); m.onDrop?.(); }
    },
    onPanResponderTerminate: () => { const m = latest.current.move; if (s.current.moved) { m?.onDrag?.(false); m?.onOver?.(false); } },
  }), []);
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, width: w, alignItems: 'center', opacity: height ? 1 : 0, transform: [{ translateX: (x - 0.5) * w }, { translateY: y * h - height / 2 }] }}>
      <View onLayout={(e) => setHeight(e.nativeEvent.layout.height)} {...(move ? pan.panHandlers : {})} style={{ maxWidth: w * 0.92 }}>
        {children}
      </View>
    </View>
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
          <Placed x={o.x} y={o.y} w={w} h={h}><StoryWord o={o} k={k} /></Placed>
        </View>
      ))}
      {(stickers || []).map((s, i) => (
        <Placed key={'s' + i} x={s.x} y={s.y} w={w} h={h}>
          <StickerLook s={s} k={k * (s.scale || 1)} face={face} onVote={onVote ? (o) => onVote(i, o) : undefined} onAsk={onAsk ? () => onAsk(i) : undefined} onOpen={onOpen ? () => onOpen(i) : undefined} />
        </Placed>
      ))}
    </View>
  );
}

/** The bin that shows at the bottom while something is dragged. */
export function StoryBin({ over, w, h }: { over: boolean; w: number; h: number }) {
  const size = over ? 64 : 50;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: w / 2 - size / 2, top: h - 60 - size / 2, width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: '#fff', backgroundColor: over ? 'rgba(255,59,48,0.9)' : 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="trash-outline" size={over ? 28 : 22} color="#fff" />
    </View>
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
