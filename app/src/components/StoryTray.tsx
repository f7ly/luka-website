// The row of stories at the top of Home, like Instagram: yours first (with a + to add one), then the
// people and artists you follow — a coloured ring while there's something you haven't seen (green for
// a Close friends story), grey after; people you muted come last, faded.
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { inWaves, useAccount } from '../lib/account';
import { cornerOf, useSquare } from '../lib/affiliates';
import { solidOf } from '../lib/ring';
import { useSettings } from '../lib/settings';
import { dropFailedToSend, failedToSend, loadStories, retryStories, useStories, useStoryPosting, type StoryGroup } from '../lib/stories';
import { api } from '../lib/api';
import { useNotes, type Note, type NoteOf } from '../lib/notes';
import { Bubble, NoteSheet } from './Notes';
import { RingDashes } from './RingDashes';
import { MenuSheet, RowScroll } from './WaveSheets';
import { CLOSE_GREEN } from './StoryLayers';
import { Avatar, Icon, Press, T } from './ui';

// The ring in the app's own colours: black and white (white on dark, black on light), with a soft sheen.
export const STORY_RING = ['#ffffff', '#8e8e8e', '#ffffff'] as const;
const RING_LIGHT = ['#000000', '#7a7a7a', '#000000'] as const;

/** A face with the story ring around it (coloured: something new; green: new for close friends; grey: all seen). */
export function StoryRing({ uri, name, size, fresh, close, children, spinning }: { uri?: string; name: string; size: number; fresh: boolean; close?: boolean; children?: React.ReactNode; /** Going up: the ring turns, like Instagram's. */ spinning?: boolean }) {
  const turn = useSharedValue(0);
  useEffect(() => {
    if (spinning) turn.value = withRepeat(withTiming(360, { duration: 1100, easing: Easing.linear }), -1, false);
    else { cancelAnimation(turn); turn.value = 0; }
  }, [spinning]); // eslint-disable-line react-hooks/exhaustive-deps
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: turn.value + 'deg' }] }));
  const { colors } = useSettings();
  const square = useSquare(uri); const round = square ? cornerOf(size) + 2 : size / 2;
  const ring = Math.max(2, Math.round(size * 0.045));
  const shades = colors.dark ? STORY_RING : RING_LIGHT;
  const gap = Math.max(2, Math.round(size * 0.04));
  const inner = size - (ring + gap) * 2;
  const face = (
    <View style={{ width: size - ring * 2, height: size - ring * 2, borderRadius: square ? round - ring : size, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Avatar name={name} uri={uri} size={inner} />
    </View>
  );
  return (
    <View style={{ width: size, height: size }}>
      {spinning ? (
        <>
          <Animated.View style={[{ position: 'absolute', width: size, height: size }, spin]}>
            <LinearGradient colors={[...shades, 'transparent']} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: size, height: size, borderRadius: round }} />
          </Animated.View>
          <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>{face}</View>
        </>
      ) : fresh && close
        ? <View style={{ width: size, height: size, borderRadius: round, backgroundColor: CLOSE_GREEN, alignItems: 'center', justifyContent: 'center' }}>{face}</View>
        : fresh
        ? <LinearGradient colors={[...shades]} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: size, height: size, borderRadius: round, alignItems: 'center', justifyContent: 'center' }}>{face}</LinearGradient>
        : <View style={{ width: size, height: size, borderRadius: round, borderWidth: 1.5, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' }}>{face}</View>}
      {children}
    </View>
  );
}

/** The big picture on a profile. It keeps one size and one place: a story's ring comes and goes around it, never moving it. */
export const FACE_BOX = 120; export const FACE_EDGE = 4;
export type FaceRing = { fresh: boolean; close?: boolean } | null;
export function ProfilePicture({ uri, name, ring, turn = 0, onDrawn }: { uri?: string; name: string; ring: FaceRing; /** Another number: the ring draws itself, once (0: it just stands there). */ turn?: number; onDrawn?: () => void }) {
  const { colors } = useSettings(); const square = useSquare(uri); const size = FACE_BOX - FACE_EDGE * 2;
  const round = { position: 'absolute' as const, width: FACE_BOX, height: FACE_BOX, borderRadius: square ? cornerOf(size) + FACE_EDGE : FACE_BOX / 2 };
  const plain = Boolean(ring && (!ring.fresh || ring.close)); const one = plain ? solidOf(ring!.fresh ? CLOSE_GREEN : colors.faint) : null; const many = colors.dark ? STORY_RING : RING_LIGHT;
  const has = Boolean(ring); const [drawn, setDrawn] = useState(0); const was = useRef(has); // (`was`: a ring was already there when this turn began)
  const drawing = has && turn > 0 && drawn !== turn; const told = useRef(onDrawn); told.current = onDrawn; const end = useCallback(() => { was.current = true; setDrawn(turn); told.current?.(); }, [turn]);
  useEffect(() => { if (!has) was.current = false; }, [has]);
  return (
    <View style={{ width: FACE_BOX, height: FACE_BOX, alignItems: 'center', justifyContent: 'center' }}>
      {!ring ? null : drawing ? <View style={{ position: 'absolute', width: FACE_BOX, height: FACE_BOX, opacity: one ? one.opacity : 1 }}><RingDashes box={FACE_BOX} edge={FACE_EDGE} corner={square ? round.borderRadius : undefined} shades={one ? [one.color, one.color] : many} fresh={!was.current} turn={turn} onEnd={end} /></View>
        : one ? <View style={{ ...round, backgroundColor: one.color, opacity: one.opacity }} /> : <LinearGradient colors={[...many] as any} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={round} />}
      <Avatar key="face" name={name} uri={uri} size={size} />
    </View>
  );
}

export function StoryTray({ dark, notes }: { /** Over black, whatever the theme. */ dark?: boolean; /** In the Inbox: each one's note over their picture, and people who only wrote one. */ notes?: boolean }) {
  const account = useAccount();
  const { t, colors, rtl } = useSettings();
  const groups = useStories();
  const posting = useStoryPosting();
  useFocusEffect(useCallback(() => { loadStories(account.token); }, [account.token]));
  const wrote = useNotes(); const [reading, setReading] = useState<NoteOf | null>(null);
  const { width } = useWindowDimensions();
  // Holding someone's: their profile, or their stories muted (they go to the end, faded).
  const [held, setHeld] = useState<StoryGroup | null>(null);
  // (After every hook: signing out with the row on screen comes back through here.)
  if (!account.listener) return null;
  const mine = groups.find((g) => g.mine);
  const others = groups.filter((g) => !g.mine);
  const me = account.asArtist && account.listener.artist ? { name: inWaves(account.listener.artist).name, avatar: inWaves(account.listener.artist).avatar } : { name: account.listener.name, avatar: account.listener.avatar };
  const open = (g: StoryGroup) => router.push({ pathname: '/story', params: { key: g.key } });
  const add = () => router.push('/story-create');
  // Couldn't go up: your story opens on it, to try again or delete it. One sent only to people is asked about here.
  const failed = () => {
    const s = mine?.stories.find((x) => x.failed);
    if (mine && s) { router.push({ pathname: '/story', params: { key: mine.key, start: String(s.id) } }); return; }
    if (!failedToSend()) { retryStories(); return; }
    Alert.alert(t('storyFailed'), undefined, [{ text: t('tryAgain'), onPress: retryStories }, { text: t('deleteStory'), style: 'destructive', onPress: dropFailedToSend }, { text: t('cancel'), style: 'cancel' }]);
  };
  // In the Inbox its middle is over the middle of the pictures in the list under it.
  const SIZE = notes ? 88 : 68; const FACE = 78; const EACH = notes ? 98 : 74;
  const noteBy = new Map(notes ? wrote.notes.map((n) => [n.person.id, n] as const) : []);
  const noteOnly = notes ? wrote.notes.filter((n) => !others.some((g) => g.owner.id === n.person.id)) : [];
  // The bubble has its own room above the picture; a tap on it is the note, a tap on the picture the story.
  const over = (note: Note | null, go: () => void, hint?: string) => (notes ? <View style={{ height: 34, width: EACH, zIndex: 2, marginBottom: -18, justifyContent: 'flex-end', alignItems: 'center' }}>{note || hint ? <Press onPress={go} hitSlop={4} scaleTo={0.94} accessibilityLabel={note ? note.body || t('noteWord') : t('noteAdd')}><Bubble note={note} hint={hint} width={92} lines={2} /></Press> : null}</View> : null);
  const plus = (
    <Press onPress={posting === 'failed' ? retryStories : add} hitSlop={6} accessibilityLabel={posting === 'failed' ? t('tapToRetry') : t('addStory')}
      style={{ position: 'absolute', right: -2, bottom: -2, width: 24, height: 24, borderRadius: 12, backgroundColor: posting === 'failed' ? '#ff3040' : colors.accent, borderWidth: 2.5, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={posting === 'failed' ? 'refresh' : 'add'} size={14} color={posting === 'failed' ? '#fff' : colors.accentText} />
    </Press>
  );
  const mute = (g: StoryGroup) => { api(`/api/app/w/stories/mute/${g.key}`, { method: g.muted ? 'DELETE' : 'POST', token: account.token }).then(() => loadStories(account.token)).catch(() => {}); };
  return (
    <>
    <RowScroll style={{ flexGrow: 0, marginTop: notes ? 0 : 10 }}
      contentContainerStyle={{ minWidth: width, paddingHorizontal: notes ? 4 : 12, gap: notes ? 0 : 12, ...(notes ? { paddingTop: 14 } : {}), flexDirection: rtl ? 'row-reverse' : 'row' }}>
      <View style={{ width: EACH, alignItems: 'center', gap: 5 }}>
        {over(wrote.mine, () => router.push('/wave-note' as any), t('noteHint'))}
        <Press onPress={posting === 'failed' ? failed : mine ? () => open(mine) : add} onLongPress={add} scaleTo={0.94} accessibilityLabel={t('yourStory')}>
          {notes && !mine && posting !== 'up' ? <View style={{ width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' }}><View><Avatar name={me.name} uri={me.avatar || undefined} size={FACE} />{plus}</View></View> : <StoryRing uri={me.avatar || undefined} name={me.name} size={SIZE} fresh={Boolean(mine)} spinning={posting === 'up'}>{plus}</StoryRing>}
        </Press>
        <T size={notes ? 13 : 12} weight={notes ? 'medium' : 'regular'} numberOfLines={1} muted={!notes && !mine} style={{ textAlign: 'center', ...(dark ? { color: '#fff' } : {}) }}>{posting === 'failed' ? t('storyFailedShort') : t('yourStory')}</T>
      </View>
      {others.map((g) => (
        <View key={g.key} style={{ alignItems: 'center', gap: 5 }}>
        {over(noteBy.get(g.owner.id) || null, () => setReading(noteBy.get(g.owner.id) || null))}
        <Press onPress={() => open(g)} onLongPress={() => setHeld(g)} scaleTo={0.94} style={{ width: EACH, alignItems: 'center', gap: 5, opacity: g.muted ? 0.45 : 1 }} accessibilityLabel={g.owner.name}>
          <StoryRing uri={g.owner.avatar || undefined} name={g.owner.name} size={SIZE} fresh={!g.allSeen} close={g.closeFriends} />
          <T size={notes ? 13 : 12} weight={notes ? 'medium' : 'regular'} numberOfLines={1} muted={g.allSeen} style={{ textAlign: 'center', width: EACH - 8, ...(dark ? { color: '#fff' } : {}) }}>{g.owner.name}</T>
        </Press>
        </View>
      ))}
      {noteOnly.map((n) => (
        <View key={'n' + n.person.id} style={{ alignItems: 'center', gap: 5 }}>
          {over(n, () => setReading(n))}
          <Press onPress={() => setReading(n)} scaleTo={0.94} style={{ width: EACH, alignItems: 'center', gap: 5 }} accessibilityLabel={n.person.name}>
            <View style={{ width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' }}><Avatar name={n.person.name} uri={n.person.avatar || undefined} size={FACE} /></View>
            <T size={notes ? 13 : 12} weight={notes ? 'medium' : 'regular'} numberOfLines={1} style={{ textAlign: 'center', width: EACH - 8 }}>{n.person.name}</T>
          </Press>
        </View>
      ))}
    </RowScroll>
    {reading ? <NoteSheet open onClose={() => setReading(null)} note={reading} /> : null}
    <MenuSheet open={Boolean(held)} onClose={() => setHeld(null)} title={held?.owner.name} items={held ? [
      { icon: 'person-outline', label: t('viewProfile'), onPress: () => router.push({ pathname: '/wave-profile', params: held.owner.artistId ? { kind: 'artist', id: String(held.owner.artistId) } : { kind: 'person', id: String(held.owner.id) } }) },
      { icon: held.muted ? 'volume-high-outline' : 'volume-mute-outline', label: held.muted ? t('unmuteStories') : t('muteStories'), onPress: () => mute(held) },
    ] : []} />
    </>
  );
}
