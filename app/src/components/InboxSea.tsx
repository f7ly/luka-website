// The top of the Inbox: a moon over the sea one day, a band of silk the next, and people's faces floating on it. Yours comes
// first; then your friends' stories, then whoever only wrote a note. A tap on a face is their story, a tap on the words the note.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { inWaves, useAccount } from '../lib/account';
import { cornerOf, useSquare } from '../lib/affiliates';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useNotes, type Note, type NoteOf } from '../lib/notes';
import { clockAt, faceAt, LEVEL, lookOf, noteAt, untilNext, type Look } from '../lib/seaWaves';
import { useSettings } from '../lib/settings';
import { dropFailedToSend, failedToSend, loadStories, retryStories, useStories, useStoryPosting, type StoryGroup } from '../lib/stories';
import { NoteSheet } from './Notes';
import { SeaView } from './SeaView';
import { Avatar, Icon, Press, T } from './ui';
import { MenuSheet } from './WaveSheets';

const STILL = {
  sea: { dark: require('../../assets/sea/sea-dark.webp'), light: require('../../assets/sea/sea-light.webp') },
  silk: { dark: require('../../assets/sea/silk-dark.webp'), light: require('../../assets/sea/silk-light.webp') },
};
const FACE = 72, EDGE = 3, FIRST = 51, STEP = 97, ABOVE = 44, BELOW = 58;
/** The silk's colours, kept while the app is open so they don't have to come again. */
let lastColours: string[] | undefined;

/** Which picture it is today; it changes by itself at midnight. */
export function useLook(): Look {
  const [look, setLook] = useState(() => lookOf(Date.now()));
  useEffect(() => {
    const read = () => setLook(lookOf(Date.now())); let id = setTimeout(function next() { read(); id = setTimeout(next, untilNext(Date.now()) + 500); }, untilNext(Date.now()) + 500);
    const s = AppState.addEventListener('change', (a) => { if (a === 'active') read(); });
    return () => { clearTimeout(id); s.remove(); };
  }, []);
  return look;
}
/** How far down the page the picture begins, and where the page goes on under it. On a phone without a notch it all sits a little higher. */
export function seaPlace(look: Look, width: number, inset: number) {
  const k = Math.min(width, 520) / 393; const up = Math.min(0, inset - 54);
  return { k, top: LEVEL[look].down * k + up, end: LEVEL[look].end * k + up, face: LEVEL[look].face * k + up };
}

export function InboxSea({ look, inset, playing }: { look: Look; inset: number; playing: boolean }) {
  const { t, colors, rtl } = useSettings(); const account = useAccount();
  const { width } = useWindowDimensions(); const calm = useReducedMotion();
  const groups = useStories(); const posting = useStoryPosting(); const wrote = useNotes();
  const [reading, setReading] = useState<NoteOf | null>(null); const [held, setHeld] = useState<StoryGroup | null>(null);
  const [live, setLive] = useState(false); const [begun, setBegun] = useState(playing);
  useFocusEffect(useCallback(() => { loadStories(account.token); }, [account.token]));
  useEffect(() => { if (playing) setBegun(true); }, [playing]);
  useEffect(() => { setLive(false); }, [look, colors.dark]);
  const place = seaPlace(look, width, inset); const k = place.k; const wide = 393 * k; const left = (width - wide) / 2;
  // The faces move with the picture's own clock.
  const now = useSharedValue(calm ? 0 : clockAt(Date.now())); const moved = useSharedValue(0);
  const tick = useFrameCallback(() => { now.value = clockAt(Date.now()); }, false);
  const go = playing && !calm; useEffect(() => { tick.setActive(go); return () => tick.setActive(false); }, [go]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useAnimatedStyle(() => ({ opacity: withTiming(live ? 1 : 0, { duration: 260 }) }), [live]);
  const under = useAnimatedStyle(() => ({ opacity: withTiming(live ? 0 : 1, { duration: 420 }) }), [live]);
  const row = useAnimatedRef<Animated.ScrollView>(); const scrolled = useAnimatedScrollHandler((e) => { moved.value = e.contentOffset.x; }); const placed = useRef(false);

  if (!account.listener) return null;
  const mine = groups.find((g) => g.mine); const others = groups.filter((g) => !g.mine);
  const self = account.asArtist && account.listener.artist ? inWaves(account.listener.artist) : account.listener;
  const noteBy = new Map(wrote.notes.map((n) => [n.person.id, n] as const));
  const noteOnly = wrote.notes.filter((n) => !others.some((g) => g.owner.id === n.person.id));
  const open = (g: StoryGroup) => router.push({ pathname: '/story', params: { key: g.key } }); const add = () => router.push('/story-create');
  // Couldn't go up: your story opens on it, to try again or delete it. One sent only to people is asked about here.
  const failed = () => {
    const s = mine?.stories.find((x) => x.failed);
    if (mine && s) { router.push({ pathname: '/story', params: { key: mine.key, start: String(s.id) } }); return; }
    if (!failedToSend()) { retryStories(); return; }
    Alert.alert(t('storyFailed'), undefined, [{ text: t('tryAgain'), onPress: retryStories }, { text: t('deleteStory'), style: 'default', onPress: dropFailedToSend }, { text: t('cancel'), style: 'cancel' }]);
  };
  const mute = (g: StoryGroup) => { api(`/api/app/w/stories/mute/${g.key}`, { method: g.muted ? 'DELETE' : 'POST', token: account.token }).then(() => loadStories(account.token)).catch(() => {}); };
  const people: (Omit<FloatProps, 'at' | 'i' | 'look' | 'now' | 'moved' | 'k' | 'left'> & { key: string })[] = [
    { key: 'me', name: self.name, uri: self.avatar || undefined, label: t('yourStory'), note: wrote.mine, hint: t('noteHint'), plus: posting === 'failed' ? 'refresh' : 'w-plus-b', plusLabel: t(posting === 'failed' ? 'tapToRetry' : 'addStory'), going: posting === 'up',
      onPlus: posting === 'failed' ? retryStories : add, onPress: posting === 'failed' ? failed : mine ? () => open(mine) : add, onLongPress: add, onNote: () => router.push('/wave-note' as any) },
    ...others.map((g) => ({ key: g.key, name: g.owner.name, uri: g.owner.avatar || undefined, label: g.owner.name, note: noteBy.get(g.owner.id), seen: g.allSeen, faded: g.muted, onPress: () => open(g), onLongPress: () => setHeld(g), onNote: () => setReading(noteBy.get(g.owner.id) || null) })),
    ...noteOnly.map((n) => ({ key: 'n' + n.person.id, name: n.person.name, uri: n.person.avatar || undefined, label: n.person.name, note: n, onPress: () => setReading(n), onNote: () => setReading(n) })),
  ];
  const long = Math.max(width, (FIRST * 2 + STEP * (people.length - 1)) * k + left * 2); const middle = place.face; const y0 = middle - (FACE / 2 + ABOVE) * k;
  return (
    <>
      <View pointerEvents="none" style={{ position: 'absolute', top: place.top, left, width: wide, height: 300 * k }}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, under]}><Image source={STILL[look][colors.dark ? 'dark' : 'light']} style={{ flex: 1 }} contentFit="fill" /></Animated.View>
        {calm || !begun ? null : <Animated.View style={[{ position: 'absolute', top: 0, left: 0 }, shown]}><SeaView key={look + colors.dark} look={look} light={!colors.dark} width={wide} playing={playing} pictures={people.slice(0, 4).map((p) => p.uri || '').filter((u) => /^https?:/.test(u))} colours={lastColours} onColours={(c) => { lastColours = c; }} onReady={setLive} /></Animated.View>}
      </View>
      <Animated.ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} onScroll={scrolled} scrollEventThrottle={16} scrollEnabled={long > width} onContentSizeChange={(w) => { if (rtl && w > width && !placed.current) { row.current?.scrollToEnd({ animated: false }); setTimeout(() => { placed.current = true; }, 400); } }}
        style={{ position: 'absolute', top: y0, left: 0, right: 0, height: (FACE + ABOVE + BELOW - 36) * k }} contentContainerStyle={{ width: long }}>
        {people.map(({ key, ...p }, i) => { const x = left + (FIRST + STEP * i) * k; return <Float key={key} {...p} i={i} at={rtl ? long - x : x} look={look} now={now} moved={moved} k={k} left={left} />; })}
      </Animated.ScrollView>
      {reading ? <NoteSheet open onClose={() => setReading(null)} note={reading} /> : null}
      <MenuSheet open={Boolean(held)} onClose={() => setHeld(null)} title={held?.owner.name} items={held ? [
        { icon: 'person-outline', label: t('viewProfile'), onPress: () => router.push({ pathname: '/wave-profile', params: held.owner.artistId ? { kind: 'artist', id: String(held.owner.artistId) } : { kind: 'person', id: String(held.owner.id) } }) },
        { icon: held.muted ? 'volume-high-outline' : 'volume-mute-outline', label: held.muted ? t('unmuteStories') : t('muteStories'), onPress: () => mute(held) },
      ] : []} />
    </>
  );
}

type FloatProps = {
  name: string; uri?: string; label: string; note?: Note | null; /** Nothing written yet: what to write. */ hint?: string; seen?: boolean; faded?: boolean; plus?: any; plusLabel?: string; /** A story of yours is going up: the ring turns. */ going?: boolean;
  onPress: () => void; onLongPress?: () => void; onNote: () => void; onPlus?: () => void;
  i: number; /** Its middle, across the row. */ at: number; look: Look; now: SharedValue<number>; moved: SharedValue<number>; k: number; left: number;
};
function Float({ name, uri, label, note, hint, seen, faded, plus, plusLabel, going, onPress, onLongPress, onNote, onPlus, i, at, look, now, moved, k, left }: FloatProps) {
  const { t, colors } = useSettings(); const catalog = useCatalog(); const square = useSquare(uri); const { width } = useWindowDimensions();
  const size = FACE * k; const round = square ? cornerOf(size) : size / 2; const ring = colors.dark ? '#fff' : '#000';
  const float = useAnimatedStyle(() => { const x = at - moved.value; if (x < -size || x > width + size) return {}; const f = faceAt(look, (x - left) / k, i, now.value); return { transform: [{ translateY: f.y * k }, { rotate: f.turn + 'deg' }] as any }; }, [at, look, k, left, i, size, width]);
  const words = useAnimatedStyle(() => { const n = noteAt(i, now.value); return { transform: [{ translateY: n.y }, { rotate: n.turn + 'deg' }, { scale: n.scale }] as any }; }, [i]);
  const spin = useSharedValue(0);
  useEffect(() => { if (going) spin.value = withRepeat(withTiming(360, { duration: 1100, easing: Easing.linear }), -1, false); else { cancelAnimation(spin); spin.value = 0; } }, [going]); // eslint-disable-line react-hooks/exhaustive-deps
  const turning = useAnimatedStyle(() => ({ transform: [{ rotate: spin.value + 'deg' }] }));
  const song = note?.trackId ? catalog.byId(note.trackId) : undefined; const back = colors.theme ? colors.card : colors.dark ? '#26282e' : '#ffffff'; const small = !note;
  const said = note ? (note.body || song?.title || '').replace(/\s+/g, ' ') : hint;
  return (
    <Animated.View style={[{ position: 'absolute', left: at - size / 2, top: ABOVE * k, width: size, height: size, opacity: faded ? 0.45 : 1 }, float]}>
      <Press onPress={onPress} onLongPress={onLongPress} scaleTo={0.94} accessibilityLabel={label} style={{ width: size, height: size, borderRadius: round, alignItems: 'center', justifyContent: 'center', backgroundColor: going ? colors.faint : seen ? colors.faint : ring, boxShadow: colors.dark ? '0px 10px 18px rgba(0,0,0,0.55)' : '0px 8px 16px rgba(0,0,0,0.2)' }}>
        {going ? <Animated.View style={[{ position: 'absolute', width: size, height: size }, turning]}><LinearGradient colors={[ring, ring, 'transparent']} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: size, height: size, borderRadius: size / 2 }} /></Animated.View> : null}
        <Avatar name={name} uri={uri} size={size - EDGE * 2} />
      </Press>
      {plus ? <Press onPress={onPlus} hitSlop={8} accessibilityLabel={plusLabel} style={{ position: 'absolute', right: -3, bottom: -2, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.solid, borderWidth: 3, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><Icon name={plus} size={15} color={colors.solidText} /></Press> : null}
      {said ? (
        <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', top: -27 * k, left: size / 2 - 60 * k, width: 120 * k, alignItems: 'center' }, words]}>
          <View style={{ position: 'absolute', left: 45 * k, top: 26, width: 10, height: 10, borderRadius: 5, backgroundColor: back }} />
          <Press onPress={onNote} hitSlop={4} scaleTo={0.94} accessibilityLabel={note ? said || t('noteWord') : t('noteAdd')} style={{ maxWidth: (small ? 104 : 92) * k, height: 31, borderRadius: 15.5, paddingHorizontal: small ? 9 : 12, backgroundColor: back, flexDirection: 'row', alignItems: 'center', gap: 4, ...(colors.dark ? {} : { boxShadow: '0px 2px 8px rgba(0,0,0,0.14)' }) }}>
            {song ? <Icon name="w-song-on" size={12} /> : null}
            <T weight="semi" size={small ? 10.5 : 13.5} numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ flexShrink: 1, writingDirection: 'auto' as any, ...(small ? { opacity: 0.72 } : {}) }}>{said}</T>
          </Press>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
