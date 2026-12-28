// The row of stories at the top of Home, like Instagram: yours first (with a + to add one), then the
// people and artists you follow — a coloured ring while there's something you haven't seen (green for
// a Close friends story), grey after; people you muted come last, faded.
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { inWaves, useAccount } from '../lib/account';
import { useHere } from '../lib/here';
import { useSettings } from '../lib/settings';
import { dropFailedToSend, failedToSend, loadStories, retryStories, storiesNow, useStories, useStoryPosting, type StoryGroup } from '../lib/stories';
import { api } from '../lib/api';
import { HereDot, OnEdge, Ring, ringOf } from './FaceFrame';
import { RingDashes } from './RingDashes';
import { MenuSheet, RowScroll } from './WaveSheets';
import { CLOSE_GREEN } from './StoryLayers';
import { Avatar, Icon, Press, T } from './ui';

/** What colour a ring is: new, new for close friends, or seen. */
export const ringColour = (dark: boolean, fresh: boolean, close?: boolean) => (fresh ? (close ? CLOSE_GREEN : dark ? '#ffffff' : '#000000') : dark ? '#62656D' : '#B4B7BE');

/** The ring while a story goes up: it turns. */
function Turning({ size }: { size: number }) {
  const { colors } = useSettings(); const turn = useSharedValue(0);
  useEffect(() => { turn.value = withRepeat(withTiming(360, { duration: 1100, easing: Easing.linear }), -1, false); return () => cancelAnimation(turn); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: turn.value + 'deg' }] }));
  return (
    <Animated.View style={[{ position: 'absolute', width: size, height: size }, spin]}>
      <LinearGradient colors={colors.dark ? ['#ffffff', '#ffffff', 'transparent'] : ['#000000', '#000000', 'transparent']} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: size, height: size, borderRadius: size / 2 }} />
    </Animated.View>
  );
}

/** A face with its story's ring (new, for close friends, or seen); `none`: no story, so no ring. `who`: their green dot while they're here. */
export function StoryRing({ uri, name, size, fresh, close, none, who, here, back, children, spinning }: { uri?: string; name: string; size: number; fresh: boolean; close?: boolean; none?: boolean; who?: number; /** Known here already. */ here?: boolean; /** What it stands on, when it isn't the page. */ back?: string; children?: React.ReactNode; /** Going up: the ring turns, like Instagram's. */ spinning?: boolean }) {
  const { colors } = useSettings(); const said = useHere(who); const on = here ?? said; const { line, gap } = ringOf(size); const ringed = spinning || !none;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {spinning ? <Turning size={size} /> : null}
      {ringed ? <View style={{ position: 'absolute', width: size - line * 2, height: size - line * 2, borderRadius: size / 2, backgroundColor: back || colors.bg }} /> : null}
      <Avatar name={name} uri={uri} size={ringed ? size - (line + gap) * 2 : size} />
      {spinning ? null : none ? <HereDot size={size} on={on} back={back} /> : <Ring box={size} line={line} color={ringColour(colors.dark, fresh, close)} here={on} />}
      {children}
    </View>
  );
}

/** Someone's picture, with their story's ring when they have one (a tap on it then opens the story). */
export function FaceRinged({ id, uri, name, size, here }: { id: number; uri?: string; name: string; size: number; /** Left out: as it's known by itself. */ here?: boolean }) {
  const { token } = useAccount(); useEffect(() => { if (token && !storiesNow().length) loadStories(token); }, [token]);
  const story = useStories().find((g) => !g.mine && g.owner.id === id && g.stories.length);
  const face = <StoryRing uri={uri} name={name} size={size} fresh={Boolean(story && !story.allSeen)} close={story?.closeFriends} none={!story} who={id} here={here} />;
  return story ? <Press onPress={() => router.push({ pathname: '/story', params: { key: story.key } })} accessibilityLabel={name}>{face}</Press> : face;
}

/** A picture with its colours taken out. */
const Greyed = ({ round }: { round: number }) => <><View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: round, backgroundColor: '#808080', mixBlendMode: 'saturation' } as any} /><View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: round, backgroundColor: 'rgba(0,0,0,0.45)' }} /></>;

/** The big picture on a profile. It keeps one size and one place: a story's ring comes and goes around it, never moving it. */
export const FACE_BOX = 98; export const FACE_EDGE = 8;
/** The same on someone else's profile, where it's bigger. */
export const BIG_BOX = 112; export const BIG_EDGE = 8;
const LINE = 2.8;
export type FaceRing = { fresh: boolean; close?: boolean } | null;
export function ProfilePicture({ uri, name, ring, who, turn = 0, onDrawn, big, grey, spinning }: { /** A story of yours is going up: the ring turns. */ spinning?: boolean; big?: boolean; /** Without its colours (blocked). */ grey?: boolean; uri?: string; name: string; ring: FaceRing; /** Whose: the green dot while they're here. */ who?: number; /** Another number: the ring draws itself, once (0: it just stands there). */ turn?: number; onDrawn?: () => void }) {
  const BOX = big ? BIG_BOX : FACE_BOX; const EDGE = big ? BIG_EDGE : FACE_EDGE;
  const { colors } = useSettings(); const size = BOX - EDGE * 2; const here = useHere(who); const color = ringColour(colors.dark, Boolean(ring?.fresh), ring?.close);
  const has = Boolean(ring); const [drawn, setDrawn] = useState(0); const was = useRef(has); // (`was`: a ring was already there when this turn began)
  const drawing = has && !spinning && turn > 0 && drawn !== turn; const told = useRef(onDrawn); told.current = onDrawn; const end = useCallback(() => { was.current = true; setDrawn(turn); told.current?.(); }, [turn]);
  useEffect(() => { if (!has) was.current = false; }, [has]);
  return (
    <View style={{ width: BOX, height: BOX, alignItems: 'center', justifyContent: 'center' }}>
      {/* The page shows between the ring and the picture. */}
      {spinning ? <Turning size={BOX} /> : null}
      {ring || spinning ? <View style={{ position: 'absolute', width: BOX - LINE * 2, height: BOX - LINE * 2, borderRadius: BOX / 2, backgroundColor: colors.bg }} /> : null}
      {!ring || spinning ? null : drawing ? <View style={{ position: 'absolute', width: BOX, height: BOX }}><RingDashes box={BOX} edge={LINE} shades={[color, color]} fresh={!was.current} turn={turn} onEnd={end} /></View> : <Ring box={BOX} line={LINE} color={color} here={here} late={turn > 0} />}
      <View key="face" style={grey ? { isolation: 'isolate' } as any : undefined}><Avatar name={name} uri={uri} size={size} />{grey ? <Greyed round={size / 2} /> : null}{ring || spinning ? null : <HereDot size={size} on={here} />}</View>
    </View>
  );
}

export function StoryTray({ dark }: { /** Over black, whatever the theme. */ dark?: boolean }) {
  const account = useAccount();
  const { t, colors, rtl } = useSettings();
  const groups = useStories();
  const posting = useStoryPosting();
  useFocusEffect(useCallback(() => { loadStories(account.token); }, [account.token]));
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
    Alert.alert(t('storyFailed'), undefined, [{ text: t('tryAgain'), onPress: retryStories }, { text: t('deleteStory'), style: 'default', onPress: dropFailedToSend }, { text: t('cancel'), style: 'cancel' }]);
  };
  const SIZE = 68; const EACH = 74;
  const plus = (
    <Press onPress={posting === 'failed' ? retryStories : add} hitSlop={6} accessibilityLabel={posting === 'failed' ? t('tapToRetry') : t('addStory')}
      style={{ position: 'absolute', right: -2, bottom: -2, width: 24, height: 24 }}>
      <OnEdge size={24} rim={2.5} color={colors.accent}><Icon name={posting === 'failed' ? 'refresh' : 'add'} size={14} color={colors.accentText} /></OnEdge>
    </Press>
  );
  const mute = (g: StoryGroup) => { api(`/api/app/w/stories/mute/${g.key}`, { method: g.muted ? 'DELETE' : 'POST', token: account.token }).then(() => loadStories(account.token)).catch(() => {}); };
  return (
    <>
    <RowScroll style={{ flexGrow: 0, marginTop: 10 }}
      contentContainerStyle={{ minWidth: width, paddingHorizontal: 12, gap: 12, flexDirection: rtl ? 'row-reverse' : 'row' }}>
      <View style={{ width: EACH, alignItems: 'center', gap: 5 }}>
        <Press onPress={posting === 'failed' ? failed : mine ? () => open(mine) : add} onLongPress={add} scaleTo={0.94} accessibilityLabel={t('yourStory')}>
          <StoryRing uri={me.avatar || undefined} name={me.name} size={SIZE} fresh={Boolean(mine)} none={!mine} who={account.listener.id} spinning={posting === 'up'}>{plus}</StoryRing>
        </Press>
        <T size={12} numberOfLines={1} muted={!mine} style={{ textAlign: 'center', ...(dark ? { color: '#fff' } : {}) }}>{posting === 'failed' ? t('storyFailedShort') : t('yourStory')}</T>
      </View>
      {others.map((g) => (
        <View key={g.key} style={{ alignItems: 'center', gap: 5 }}>
        <Press onPress={() => open(g)} onLongPress={() => setHeld(g)} scaleTo={0.94} style={{ width: EACH, alignItems: 'center', gap: 5, opacity: g.muted ? 0.45 : 1 }} accessibilityLabel={g.owner.name}>
          <StoryRing uri={g.owner.avatar || undefined} name={g.owner.name} size={SIZE} fresh={!g.allSeen} close={g.closeFriends} who={g.owner.id} />
          <T size={12} numberOfLines={1} muted={g.allSeen} style={{ textAlign: 'center', width: EACH - 8, ...(dark ? { color: '#fff' } : {}) }}>{g.owner.name}</T>
        </Press>
        </View>
      ))}
    </RowScroll>
    <MenuSheet open={Boolean(held)} onClose={() => setHeld(null)} title={held?.owner.name} items={held ? [
      { icon: 'person-outline', label: t('viewProfile'), onPress: () => router.push({ pathname: '/wave-profile', params: held.owner.artistId ? { kind: 'artist', id: String(held.owner.artistId) } : { kind: 'person', id: String(held.owner.id) } }) },
      { icon: held.muted ? 'volume-high-outline' : 'volume-mute-outline', label: held.muted ? t('unmuteStories') : t('muteStories'), onPress: () => mute(held) },
    ] : []} />
    </>
  );
}
