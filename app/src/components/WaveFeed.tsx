// The Waves feed, like TikTok: one wave per screen, swipe up for the next. Tap pauses, double tap
// likes (a heart pops where you tapped). On the right: who posted it (with a + to follow), like,
// comments, save, share, and the trdd's spinning disc (opens the sound). Bottom left: the name, the
// caption and the sound. The trdd plays from its own file in step with the video, never burnt in.
import { goBack } from '../lib/goBack';
import { apart } from '../lib/words';
import { ClipFrame, useCuts } from './ClipPlayer';
import { placeAt, totalSeconds } from '../lib/waveClips';
import { StitchIntro } from './StitchIntro';
import { Translated } from './Translated';
import { useAwake } from '../lib/awake';
import { framesOf } from '../lib/videoStill';
import { SongPanel } from './SongPanel';
import { useHere } from '../lib/here';
import { HereDot, Ring, ringOf } from './FaceFrame';
import { handStories, highlightsOf, storiesOf } from '../lib/stories';
import { warmNow } from '../lib/api';
import { useAudioPlayer } from 'expo-audio';
import * as Haptics from '../lib/haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEvent } from 'expo';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { ActivityIndicator, Alert, FlatList, Platform, Pressable, RefreshControl, ScrollView, Share, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withRepeat, withDelay, withSequence, withSpring, withTiming, Extrapolation, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { API_BASE, api, lastMade } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { onChange } from '../lib/fresh';
import { useFit } from '../lib/screenFit';
import { BAR_LIFT, OverPicture, SHADE } from '../lib/onPicture';
import { calmly, FeedAcross, FeedScroll, setLastPhoto, setBare, setSeeking, useBare, useSeeking, useSideways } from '../lib/seeking';
import { useSettings } from '../lib/settings';
import { LIKED } from '../lib/theme';
import { clipMoment } from '../lib/clipMoment';
import { setDeck, setPlaying } from '../lib/waveDeck';
import { isPosted, posted } from '../lib/justPosted';
import { clock, patchWave, setViewing, showsWords, stashWave, reportView, setMark, setRepost, short, subscribeWaves, useViewing, wavesVersion, withChanges, type Said, type Wave } from '../lib/waves';
import { Avatar, Icon, Press, smallCover, T, VerifiedBadge, tight } from './ui';
import { arrive, leave } from '../lib/motion';
import { RichText } from './RichText';
import { onNow, WaveOverlays } from './WaveOverlays';
import { WaveVoice } from './VoiceOver';
import { dropWave } from '../lib/wavesDb';
import { originalTrack } from '../lib/originals';
import { TuneLayers } from './TuneTool';
import { pictureArea } from '../lib/tune';
import { FilterTint, fitFor, MovingPhoto, WholePhoto } from './WaveLook';
import { Placed } from './StoryLayers';
import { WavePoll } from './WavePoll';
import { TaggedPill } from './TagPeople';
import { JoinCard, TagCard, partnersName, PartnersSheet } from './WavePartners';
import { CollectionPicker } from './Collections';
import { WaveComments } from './WaveComments';
import { openMoreAt, WaveMore } from './WaveMore';
import { askedPerson, followPerson, followsPerson, usePeopleFollows } from '../lib/people';
import { keepSong, localSong } from '../lib/songCache';
import { PHOTO_SECONDS, PhotoPager } from './PhotoPager';
import { PullSpinner } from './PullSpinner';
import { RepostNudge } from './WaveRepost';
import { toast } from './WaveSheets';
import { LikeButton, LikerFaces, openSaved, SaveButton, SavedBar, shadow } from './WaveActions';
import { FriendFaces, RepostButton, RepostedBar } from './FriendFaces';

// Whose story was opened from here: their ring goes quiet at once on all their waves.
const storiesWatched = new Set<string>();
const storyState = (w: Wave) => (storiesWatched.has(w.author.artistId ? 'a' + w.author.artistId : 'p' + w.author.id) ? 'seen' : w.author.story);

// Browsers only play sound after a tap: on the web the first wave starts muted with a "Tap for
// sound" pill, and one tap turns sound on for the rest.
const needsTap = Platform.OS === 'web';
let soundOn = !needsTap;
const soundWatchers = new Set<() => void>();
const turnSoundOn = () => { if (!soundOn) { soundOn = true; soundWatchers.forEach((f) => f()); } };
const useSoundOn = () => useSyncExternalStore((f) => { soundWatchers.add(f); return () => { soundWatchers.delete(f); }; }, () => soundOn, () => soundOn);

type Props = {
  waves: Wave[];
  /** Height of one page (the screen, or less when something sits under it). */
  height?: number;
  startIndex?: number;
  focused: boolean;
  onEnd?: () => void;
  loading?: boolean;
  empty?: React.ReactNode;
  /** Space kept at the bottom for the tab bar. */
  bottomInset?: number;
  onRemoved?: (id: number) => void;
  /** Opened from a grid or a link: comments rise over it, and the bar under it is the wave's own. */
  opened?: boolean;
  /** Pull down on the first wave to load fresh ones. */
  onRefresh?: () => Promise<void> | void;
  /** The wave on screen, each time it changes. */
  onIndex?: (index: number) => void;
  /** The swipe between the tabs, over this list. */ across?: React.RefObject<any>;
  /** 0 → 1 as the comments come up (the wave shrinks above them): the screen fades its own bar with it. */
  calm?: SharedValue<number>;
  /** Opens this wave's comments at once, at this comment (from a notification). */
  openComment?: number;
};
/** How tall the comments are, of the screen. */
export const COMMENTS_PART = 0.66;
/** Swiping away: a wave is still partly on screen for this long, so it's put back to its start only after it. */
export const GONE = 700;

// Watched waves are kept on the phone (the room is set at launch, oldest first out): scrolling back
// or seeing one again starts at once with no download.
const waveSource = (uri: string) => (uri && Platform.OS !== 'web' && /^https?:/.test(uri) && !/\.m3u8(\?|$)/.test(uri) ? { uri, useCaching: true } : uri);

/** What comes next is fetched ahead, like TikTok: the next pictures (cover, photos, the maker's
 * face) for five waves, and the sound of the next one. The players themselves are made one wave
 * behind and two ahead, so the next video is already loading while this one plays. */
function useAhead(list: Wave[], active: number, focused: boolean) {
  const catalog = useCatalog();
  const { token } = useAccount();
  // Stayed on a wave: its comments, then its maker's profile, so both open with everything there.
  const on = focused ? list[active] : undefined;
  useEffect(() => {
    if (!on) return;
    const a = setTimeout(() => { if (on.allowComments && on.comments > 0) warmNow(`/api/app/w/waves/${on.id}/comments`, token); }, 700);
    const b = setTimeout(() => { if (!on.author) return; const of = `${on.author.artistId ? 'artist' : 'person'}/${Number(on.author.artistId || on.author.id)}`; warmNow('/api/app/w/profile/' + of, token, 600000); warmNow('/api/app/w/playlists/of/' + of, token, 600000); highlightsOf(on.author.artistId ? 'artist' : 'person', Number(on.author.artistId || on.author.id), token).catch(() => {}); }, 1200);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [on?.id, token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const ahead = list.slice(active + 1, active + 6);
    const pictures = ahead.flatMap((w) => [w.poster, ...(w.kind === 'photo' ? (w.photos || []).slice(0, 3) : []), w.author?.avatar]).filter((u): u is string => Boolean(u));
    if (pictures.length) Image.prefetch(pictures, 'memory-disk').catch(() => {});
    const next = list[active + 1];
    const sound = next?.trackId ? catalog.byId(next.trackId)?.audioUrl : '';
    if (sound) keepSong(sound);
  }, [active, list.slice(active + 1, active + 6).map((w) => w.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function WaveFeed({ waves, height: given, startIndex = 0, focused, onEnd, loading, empty, bottomInset = 0, onRemoved, onRefresh, onIndex, calm: outside, openComment, opened, across }: Props) {
  const ownCalm = useSharedValue(0);
  const calm = outside || ownCalm;
  const [refreshing, setRefreshing] = useState(false);
  const pull = useSharedValue(0);
  const insetsTop = useSafeAreaInsets().top;
  const { height: screen, width: whole } = useWindowDimensions(); const { rail } = useFit();
  const height = given || screen;
  // On a tablet or a computer a wave keeps a phone's shape, in the middle.
  const width = rail ? Math.min(whole, Math.round((height * 9) / 16)) : whole;
  const [active, setActive] = useState(startIndex);
  const told = useRef(onIndex); told.current = onIndex;
  useEffect(() => { told.current?.(active); }, [active]);
  // Which players are ready moves on only once a swipe has come to rest: making one in the middle of it is felt.
  const [mid, setMid] = useState(startIndex);
  useEffect(() => { if (mid === active) return; const id = setTimeout(() => setMid(active), 520); return () => clearTimeout(id); }, [active, mid]);
  const [comments, setComments] = useState<Wave | null>(null);
  const [more, setMore] = useState<Wave | null>(null); const [song, setSong] = useState<Wave | null>(null);
  useSyncExternalStore(subscribeWaves, wavesVersion, wavesVersion);
  // A refreshed list (new first wave) starts from the top.
  const listRef = useRef<FlatList<Wave>>(null);
  const firstId = useRef(waves[0]?.id);
  useEffect(() => {
    if (firstId.current === waves[0]?.id) return;
    const had = firstId.current; firstId.current = waves[0]?.id;
    if (had != null && active > 0) { listRef.current?.scrollToOffset({ offset: 0, animated: false }); setActive(0); setMid(0); }
  }, [waves[0]?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const onViewable = useRef(({ viewableItems }: { viewableItems: any[] }) => {
    const first = viewableItems.find((v) => v.isViewable);
    if (first?.index != null) setActive(first.index);
  }).current;
  const sideways = useSideways();
  // Caught just as it began to move: the wave goes back to its place, and stays there while the page goes sideways.
  useEffect(() => { if (sideways) listRef.current?.scrollToOffset({ offset: now.current.active * now.current.height, animated: true }); }, [sideways]);
  const seeking = useSeeking(); // (The page's own swipe sideways goes on working over the list.)
  const native = useMemo(() => (across ? Gesture.Native().simultaneousWithExternalGesture(across) : Gesture.Native()), [across]);
  const list = useMemo(() => waves.map(withChanges), [waves, wavesVersion()]); // eslint-disable-line react-hooks/exhaustive-deps
  useAhead(list, active, focused);
  // From a notification: the comments open by themselves, at that comment.
  const jumped = useRef(false);
  useEffect(() => {
    if (!openComment || jumped.current || !list[startIndex]) return;
    jumped.current = true;
    const id = setTimeout(() => setComments(list[startIndex]), 450);
    return () => clearTimeout(id);
  }, [openComment, list.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // Steady handlers: a like or a new count redraws that wave only, so scrolling stays smooth.
  const now = useRef({ list, active, height }); now.current = { list, active, height };
  const openComments = useCallback((w: Wave) => setComments(w), []);
  const openMore = useCallback((w: Wave) => setMore(w), []);
  // (The panel's own play button counts as asking for the sound.)
  const openSong = useCallback((w: Wave) => { turnSoundOn(); setSong(w); }, []);
  const singing = useRef(false); singing.current = Boolean(song);
  const ended = useCallback((id: number) => {
    const { list: l, active: a, height: h } = now.current;
    if (singing.current) return;
    if (l[a]?.id === id && a + 1 < l.length) listRef.current?.scrollToOffset({ offset: (a + 1) * h, animated: true });
  }, []);
  const renderItem = useCallback(({ item, index }: { item: Wave; index: number }) => (
    <WavePage wave={item} width={width} height={height} active={focused && index === active} here={index === active} near={index === active || (index >= mid - 1 && index <= mid + 2)}
      bottomInset={bottomInset} onComments={openComments} onSong={openSong} onMore={openMore} onEnded={ended} calm={calm} opened={opened} />
  ), [opened, width, height, focused, active, mid, bottomInset, openComments, openSong, openMore, ended, calm]);
  // In the browser: the arrow keys go from wave to wave.
  useEffect(() => {
    if (Platform.OS !== 'web' || !focused) return;
    const go = (e: KeyboardEvent) => {
      const by = e.key === 'ArrowDown' || e.key === 'PageDown' ? 1 : e.key === 'ArrowUp' || e.key === 'PageUp' ? -1 : 0;
      if (!by || /input|textarea/i.test((e.target as HTMLElement)?.tagName || '') || comments || more) return;
      e.preventDefault(); const { list: l, active: a, height: h } = now.current; const to = Math.max(0, Math.min(l.length - 1, a + by));
      listRef.current?.scrollToOffset({ offset: to * h, animated: true });
    };
    window.addEventListener('keydown', go); return () => window.removeEventListener('keydown', go);
  }, [focused, comments, more]);
  // Comments up: the wave shrinks to the room left above them and keeps playing, like TikTok.
  const room = (opened ? height : screen) * (1 - COMMENTS_PART) - insetsTop - 6;
  const small = Math.min(1, Math.max(0.2, Math.min(0.49, room / (height * 0.42)))); const left = Math.min(height, room / small);
  const shrink = useAnimatedStyle(() => ({
    height: interpolate(calm.value, [0, 1], [height, left], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(calm.value, [0, 1], [0, insetsTop], Extrapolation.CLAMP) }, { scale: interpolate(calm.value, [0, 1], [1, small], Extrapolation.CLAMP) }],
    transformOrigin: 'top',
    borderRadius: interpolate(calm.value, [0, 1], [0, 16 / small], Extrapolation.CLAMP),
  }) as any);
  // What's kept of it is a little over the middle.
  const middle = useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(calm.value, [0, 1], [0, -(height - left) * 0.44], Extrapolation.CLAMP) }] }));
  if (!list.length) {
    return <View style={{ height, width: whole, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', padding: 30 }}>{loading ? <ActivityIndicator color="#fff" /> : empty}</View>;
  }
  const again = async () => { if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); setRefreshing(true); try { await onRefresh?.(); } finally { setRefreshing(false); } };
  return (
    <View style={{ height, width: whole, backgroundColor: '#000', overflow: 'hidden' }}>
      <Animated.View style={[{ width, alignSelf: 'center', overflow: 'hidden' }, shrink]}>
      <Animated.View style={[{ height, width }, middle]}>
      <FeedAcross.Provider value={across || null}><FeedScroll.Provider value={native}>
      <GestureDetector gesture={native}>
      <FlatList
        ref={listRef}
        scrollEnabled={!seeking && !sideways}
        data={list}
        keyExtractor={(w) => String(w.id)}
        renderItem={renderItem}
        refreshControl={onRefresh ? <RefreshControl tintColor="transparent" progressViewOffset={60} refreshing={refreshing} onRefresh={again} /> : undefined}
        // A browser has no pull of its own here: far enough down when the finger lifts is the same.
        onScrollEndDrag={Platform.OS === 'web' && onRefresh ? (e) => { if (e.nativeEvent.contentOffset.y < -60 && !refreshing) again(); } : undefined}
        // The phone's own paging, one wave a swipe (a snap distance beside it pulls against it).
        pagingEnabled
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        initialScrollIndex={startIndex}
        getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        onEndReached={onEnd}
        onEndReachedThreshold={2}
        windowSize={5}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        // (Never taken off and put back while near: a video put back shows black for a moment.)
        removeClippedSubviews={false}
        onScroll={onRefresh ? (e) => { pull.value = e.nativeEvent.contentOffset.y; } : undefined}
        scrollEventThrottle={onRefresh ? 32 : undefined}
      />
      </GestureDetector>
      </FeedScroll.Provider></FeedAcross.Provider>
      </Animated.View>
      </Animated.View>
      {/* Pull to refresh: the wheel under the top tabs (the phone's own sits under them, out of sight). */}
      {onRefresh ? <PullSpinner y={pull} refreshing={refreshing} top={insetsTop + 52} light /> : null}
      <WaveComments wave={comments} onClose={() => setComments(null)} part={COMMENTS_PART} calm={calm} focus={openComment} />
      <WaveMore wave={more} onClose={() => setMore(null)} onRemoved={onRemoved} />
      {song ? <SongPanel key={song.id} wave={song} onClose={() => setSong(null)} /> : null}
    </View>
  );
}

const PILL = (rtl: boolean) => ({ flexDirection: rtl ? 'row-reverse' as const : 'row' as const, alignItems: 'center' as const, gap: 5, paddingHorizontal: 11, height: 27, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.42)', maxWidth: '100%' as const });
const SOFT_WHITE = 'rgba(255,255,255,0.93)';
/** 7,738 in full up to ten thousand, then 12.3K. */
const full = (n: number) => (n < 1e4 ? Math.max(0, n || 0).toLocaleString('en-US') : n < 1e6 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : short(n));
// Hashtags everyone puts on everything say nothing about what's in the wave.
const EMPTY_TAGS = /^(fyp+|foryou(page)?|explore|viral|trend(ing)?|luka|لوكا|اكسبلور\p{L}*|ترند|فوريو|fy)$/iu;
/** What someone watching this would search for: its place, its own hashtag, or the song in it. */
const searchFor = (w: Wave, song?: string) => {
  const tag = (w.tags || []).find((x) => !EMPTY_TAGS.test(x));
  return String(tag || w.location || (w.title && w.title.length < 40 ? w.title : '') || song || '').replace(/_/g, ' ').slice(0, 40).trim();
};

const WavePage = memo(function WavePage({ here, wave, width, height, active, near, bottomInset, onComments, onSong, onMore, onEnded, calm, opened }: {
  opened?: boolean;
  wave: Wave; width: number; height: number; /** The one on screen, also while another page is over it: it's held there and carries on from the same moment. */ here: boolean; active: boolean; near: boolean; bottomInset: number; onComments: (w: Wave) => void; onSong: (w: Wave) => void; onMore: (w: Wave) => void; onEnded: (id: number) => void; calm: SharedValue<number>;
}) {
  const { t, rtl, lang, colors, flags } = useSettings(); const online = useHere(wave.author.id);
  const account = useAccount();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  // Made with a song, or with another wave's original sound: that plays with the picture.
  const track = wave.trackId ? catalog.byId(wave.trackId) : wave.original?.played ? originalTrack(wave.original) : undefined;
  // The song Content ID heard in the wave's own sound: shown like its sound (not played on top).
  const own = Boolean(wave.original && !wave.trackId && !wave.matchedTrackId && wave.original.waveId === wave.id);
  const heardSong = track || (wave.matchedTrackId ? catalog.byId(wave.matchedTrackId) : originalTrack(wave.original));
  // Words with their own time come and go with the video.
  const timed = Boolean(wave.overlays?.some((o) => Number(o.to) > 0));
  const [wordsOn, setWordsOn] = useState(() => onNow(wave.overlays, 0));
  const now = useRef(wave); now.current = wave;
  // (Settings: they start by themselves, or wait for a tap.)
  const waits = !flags.wavesAutoplay; const [paused, setPaused] = useState(waits);
  // Out of the app: held where it is, and on again from there.
  const awake = useAwake();
  const [hearts, setHearts] = useState<{ id: number; x: number; y: number }[]>([]);
  const lastTap = useRef(0);
  const single = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { if (!here) setPaused(waits); }, [here, waits]);
  // Its song's panel stops and starts the whole of it.
  useEffect(() => { if (here) return setPlaying({ waveId: wave.id, paused, set: setPaused }); }, [here, paused, wave.id]);
  // Its numbers move by themselves while it's being watched.
  useEffect(() => {
    if (!active || wave.state) return;
    const look = () => {
      const asked = Date.now();
      api<{ waves: (Partial<Wave> & { id: number })[] }>('/api/app/w/numbers?ids=' + wave.id, { token: account.token }).then((r) => {
        const n = r.waves?.[0]; const w = now.current;
        if (!n || lastMade() > asked - 3000) return;
        const next: Partial<Wave> = { likes: n.likesHidden ? 0 : Math.max(n.likes || 0, w.liked ? 1 : 0), likesHidden: Boolean(n.likesHidden), comments: n.comments, saves: Math.max(n.saves || 0, w.saved ? 1 : 0), shares: n.shares, ...(n.reposts !== undefined ? { reposts: Math.max(n.reposts, w.reposted ? 1 : 0) } : {}) };
        // Someone you follow has just reposted it, or taken it back: the line over the name follows.
        const line = (x: Partial<Wave>) => JSON.stringify([(x.repostedBy || []).map((p) => [p.id, p.name, p.avatar, p.note || '']), x.repostedCount || 0]);
        const moved = n.repostedBy && line(n) !== line(w);
        if (moved || (Object.keys(next) as (keyof Wave)[]).some((k) => (w[k] || 0) !== (next[k] || 0) && Boolean(w[k] || next[k]))) patchWave(w.id, { ...next, ...(moved ? { repostedBy: n.repostedBy, repostedCount: n.repostedCount } : {}) });
      }).catch(() => {});
    };
    const first = setTimeout(look, 900); const tick = setInterval(look, 10000);
    const off = onChange((c) => { if (!c.mine && c.note?.id === wave.id) look(); });
    return () => { clearTimeout(first); clearInterval(tick); off(); };
  }, [active, wave.id, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const signIn = () => { router.push('/account'); };
  const like = (on = !wave.liked) => {
    if (!account.token) { signIn(); return; }
    setMark(wave, 'like', on, account.token).catch((e) => toast(e?.message || t('somethingWrong')));
  };
  const keep = () => {
    if (!account.token) { signIn(); return; }
    setMark(wave, 'save', !wave.saved, account.token).catch((e) => toast(e?.message || t('somethingWrong')));
  };
  const [savedNow, setSavedNow] = useState(false);
  const savedTimer = useRef<any>(null);
  useEffect(() => { if (!active) setSavedNow(false); return () => clearTimeout(savedTimer.current); }, [active]);
  // Just saved (the bookmark, or from the two lines): a bar that says so, for three seconds.
  const wasSaved = useRef(wave.saved);
  useEffect(() => {
    const now = wave.saved && !wasSaved.current; wasSaved.current = wave.saved;
    if (!wave.saved) { setSavedNow(false); return; }
    if (now && active) { setSavedNow(true); clearTimeout(savedTimer.current); savedTimer.current = setTimeout(() => setSavedNow(false), 2900); }
  }, [wave.saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const [reposted, setReposted] = useState(false);
  const repostTimer = useRef<any>(null);
  useEffect(() => { if (!active) setReposted(false); return () => clearTimeout(repostTimer.current); }, [active]);
  const canRepost = !wave.mine && !wave.state && (!wave.visibility || wave.visibility === 'everyone') && !wave.noRepost;
  const repost = (on = !wave.reposted) => {
    if (!account.token) { signIn(); return; }
    setRepost(wave, on, account.token).catch((e) => { clearTimeout(repostTimer.current); setReposted(false); toast(e?.message || t('somethingWrong')); });
    clearTimeout(repostTimer.current); setReposted(on);
    if (on) repostTimer.current = setTimeout(() => setReposted(false), 3500);
  };
  // The share arrow opens TikTok's share sheet (send to people, apps, download and the rest).
  const share = () => onMore(wave);
  const [justFollowed, setJustFollowed] = useState(false);
  const [together, setTogether] = useState(false);
  usePeopleFollows();
  const follow = async () => {
    if (!account.token) { signIn(); return; }
    patchWave(wave.id, { author: { ...wave.author, following: true } });
    if (wave.author.artistId) { if (!account.isFollowing(wave.author.artistId)) if ((await account.toggleFollow(wave.author.artistId)) === null) { patchWave(wave.id, { author: { ...wave.author, following: false } }); setJustFollowed(false); toast(t('somethingWrong')); } }
    else await followPerson(wave.author.id, true, account.token).catch((e: any) => { patchWave(wave.id, { author: { ...wave.author, following: false } }); setJustFollowed(false); toast(e?.message || t('somethingWrong')); });
  };
  const openAuthor = () => router.push({ pathname: '/wave-profile', params: wave.author.artistId ? { kind: 'artist', id: String(wave.author.artistId), from: String(wave.id) } : { kind: 'person', id: String(wave.author.id), from: String(wave.id) } });
  const watchStory = async () => {
    const list = await storiesOf(wave.author.artistId ? 'artist' : 'person', wave.author.artistId || wave.author.id, account.token);
    if (!list.length) { openAuthor(); return; }
    handStories(list); storiesWatched.add(wave.author.artistId ? 'a' + wave.author.artistId : 'p' + wave.author.id);
    router.push({ pathname: '/story', params: { key: list[0].key, from: 'profile' } });
  };
  const drop = async () => {
    try { await api(`/api/app/w/waves/${wave.id}`, { method: 'DELETE', token: account.token }); } catch (e: any) { if (![404, 410].includes(e?.status)) { toast(e?.message || t('somethingWrong')); return; } }
    dropWave(wave.id); if (opened && router.canGoBack()) goBack(); };
  const more = () => onMore(wave);
  const options = () => { if (!wave.mine) openMoreAt('options'); more(); };
  // Still being checked (nothing says so; only sending it to people waits): asked until it's through.
  useEffect(() => {
    if (!active || wave.state !== 'checking') return;
    const id = setInterval(() => { api<{ state: string }>(`/api/app/w/waves/${wave.id}/checks?at=${Math.floor(Date.now() / 1000)}`, { token: account.token }).then((r) => { if (r.state !== 'checking') patchWave(wave.id, { state: r.state === 'live' ? undefined : r.state === 'review' ? 'review' : 'blocked' }); }).catch(() => {}); }, 4000);
    return () => clearInterval(id);
  }, [active, wave.state, wave.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Held near a side: plays at 2x until you let go (anywhere else a hold opens the menu), like TikTok.
  const [fast, setFast] = useState(false);
  useEffect(() => { if (!fast) return; setBare('all'); return () => setBare(''); }, [fast]);
  const pressX = useRef(0);
  const hold = () => {
    if (wave.kind !== 'photo' && (pressX.current < width * 0.24 || pressX.current > width * 0.76)) {
      setFast(true);
      if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    } else { openMoreAt('hold'); more(); }
  };
  const chrome = useAnimatedStyle(() => ({ opacity: interpolate(calm.value, [0, 0.35], [1, 0], Extrapolation.CLAMP) }));
  const requested = !wave.author.artistId && askedPerson(wave.author.id);
  const openPost = () => { stashWave(wave); router.push({ pathname: '/wave-detail', params: { id: String(wave.id) } }); };
  const tap = (e: any) => {
    const now = Date.now();
    const { locationX: x, locationY: y } = e.nativeEvent;
    if (now - lastTap.current < 280) {
      if (single.current) { clearTimeout(single.current); single.current = null; }
      if (!wave.liked) like(true);
      const id = now;
      setHearts((h) => [...h, { id, x, y }]);
      setTimeout(() => setHearts((h) => h.filter((x2) => x2.id !== id)), 900);
    } else if (!soundOn) {
      turnSoundOn(); if (paused) setPaused(false);
    } else {
      single.current = setTimeout(() => { single.current = null; setPaused((p) => !p); }, 280);
    }
    lastTap.current = now;
  };
  // A stitched wave opens with the other one's part, each time it comes on screen.
  const [opening, setOpening] = useState(Boolean(wave.stitch));
  useEffect(() => { if (here) return; const id = setTimeout(() => setOpening(Boolean(wave.stitch)), GONE); return () => clearTimeout(id); }, [here, wave.stitch?.waveId]); // eslint-disable-line react-hooks/exhaustive-deps
  const heard = useSoundOn();
  const viewing = useViewing();
  const clear = viewing.clear;
  // A video is the whole screen, behind the tabs and the bar. Photos keep their own shape, whole, and stand on the bar.
  const under = wave.kind === 'photo' ? bottomInset : 0; const area = height - under; const stage = area;
  const fit = wave.kind === 'photo' ? 'contain' : fitFor(wave.width, wave.height, width, area);
  // While the line is held there's only the picture and the line.
  const seeking = Boolean(useBare()) && active;
  const side = rtl ? 'left' : 'right';
  // Over the name: its playlist, a search that goes with it, or (your own) sending it round.
  const look = opened && wave.mine ? '' : searchFor(wave, heardSong && heardSong.id > 0 ? heardSong.title : undefined);
  const strip = wave.state ? '' : wave.series ? 'series' : opened && wave.mine ? 'spread' : !wave.mine && look ? 'search' : '';
  const bottom = bottomInset + 12;
  // How tall the words are: the dots of a photo wave and the rising comments stand right above them.
  const [words, setWords] = useState(90);
  const many = wave.kind === 'photo' && (wave.photos?.length || 0) > 1;
  const askComments = () => onComments(wave);
  return (
    <View style={{ width, height, backgroundColor: '#000', overflow: 'hidden' }}>
      {/* Its cover stays under the video the whole time, so nothing blinks as the video comes and goes. */}
      {wave.kind !== 'photo' && wave.poster ? <Image source={{ uri: posted(wave.poster) }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: under }} contentFit={fit} /> : null}
      {near && wave.kind === 'photo' ? (
        <WavePhoto wave={wave} track={track} active={here} paused={paused || !awake || !active} onEnded={onEnded} fit={fit} barBottom={bottomInset} width={width} height={stage} dotsBottom={bottom + 9 + words + 14} onTap={tap} onLong={() => { openMoreAt('hold'); more(); }} />
      ) : near ? (
        <WaveVideo bare wave={wave} track={track} active={here && !opening} paused={paused || !awake || !active} fit={fit} barBottom={bottomInset} under={under} fast={fast} onEnded={onEnded} onWords={timed ? setWordsOn : undefined} saidBottom={clear ? bottom + 60 : bottom + 9 + words + 22} />
      ) : wave.kind === 'photo' && wave.poster ? (
        <WholePhoto uri={wave.poster} width={width} height={area} ratio={wave.width && wave.height ? wave.height / wave.width : undefined} />
      ) : null}
      {wave.kind !== 'photo' ? <TuneLayers tune={wave.edits?.tune} area={pictureArea(width, area, wave, fit === 'cover')} /> : null}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width, height: stage }}><FilterTint filter={wave.edits?.filter} /></View>
      {wave.stitch && opening && near ? <StitchIntro stitch={wave.stitch} playing={here && !paused && awake && active} heard={heard} width={width} height={stage} onDone={() => setOpening(false)} />
        : <WaveOverlays width={width} height={area} overlays={wave.overlays} now={wave.kind === 'photo' ? undefined : wordsOn} run={active} />}
      <Pressable accessible accessibilityLabel={wave.alt || wave.caption || undefined} onPress={tap} onPressIn={(e) => { pressX.current = e.nativeEvent.pageX ?? e.nativeEvent.locationX; }} onLongPress={hold} onPressOut={() => setFast(false)} delayLongPress={380} pointerEvents={near && wave.kind === 'photo' && (wave.photos?.length || 0) > 1 ? 'box-none' : 'auto'} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
        {paused ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={72} color="rgba(255,255,255,0.75)" /></View> : null}
        {hearts.map((h) => <Heart key={h.id} x={h.x} y={h.y} />)}
        {!heard && active ? (
          <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 54, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.55)' }}>
            <Icon name="volume-mute" size={16} color="#fff" /><T weight="bold" size={13} style={{ color: '#fff' }}>{t('tapForSound')}</T>
          </View>
        ) : null}
      </Pressable>
      {/* Clear display: just the wave; the pill brings the buttons back. */}
      {clear ? (
        <Press onPress={() => setViewing({ clear: false })} style={{ position: 'absolute', top: insets.top + 10, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <Icon name="eye-outline" size={16} color="#fff" /><T weight="bold" size={13} style={{ color: '#fff' }}>{t('showButtons')}</T>
        </Press>
      ) : null}
      {fast ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 16, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, width: 94, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.55)' }}>
          <T weight="bold" size={15} style={{ color: '#fff' }}>2x</T><View style={{ flexDirection: 'row' }}><Icon name="w-play" size={15} color="#fff" /><View style={{ marginLeft: -5 }}><Icon name="w-play" size={15} color="#fff" /></View></View>
        </View>
      ) : null}
      {/* Against the rules: taken down; its maker sees why, and can only delete it. */}
      {wave.state === 'blocked' || wave.state === 'review' ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.86)', alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 36, zIndex: 6 }}>
          <Icon name={wave.state === 'review' ? 'hourglass' : 'alert-circle'} size={58} color={wave.state === 'review' ? '#f08c2e' : '#fff'} />
          <T weight="bold" size={20} style={{ color: '#fff', textAlign: 'center' }}>{t(wave.state === 'review' ? 'sys_waveHeld' : 'waveBlockedTitle')}</T>
          <T size={14.5} style={{ color: 'rgba(255,255,255,0.75)', textAlign: 'center', lineHeight: 22 }}>{t(wave.state === 'review' ? 'sysSaid_waveHeld' : 'waveBlockedBody')}</T>
          {wave.state === 'blocked' ? <Press onPress={() => router.push({ pathname: '/wave-appeal' as any, params: { id: String(wave.id) } })} scaleTo={0.96} style={{ marginTop: 8, height: 50, minWidth: 190, alignItems: 'center', justifyContent: 'center', borderRadius: 25, backgroundColor: '#fff' }}><T weight="bold" size={16} style={{ color: '#111' }}>{t('appealWord')}</T></Press> : null}
          <Press onPress={drop} scaleTo={0.96} style={{ marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 8, height: 50, paddingHorizontal: 34, borderRadius: 25, backgroundColor: colors.over }}>
            <Icon name="trash" size={18} color={colors.overText} /><T weight="bold" size={16} style={{ color: colors.overText }}>{t('deleteWave')}</T>
          </Press>
        </View>
      ) : null}
      {clear || fast || wave.state === 'blocked' || wave.state === 'review' ? null : <Animated.View pointerEvents={seeking ? 'none' : 'box-none'} style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, chrome, seeking && { opacity: 0 }]}>
      {/* The comment this wave answers: tap it to go to that comment. */}
      {active ? <JoinCard wave={wave} top={insets.top + 62} /> : null}
      {active ? <TagCard wave={wave} top={insets.top + 62} /> : null}
      {together ? <PartnersSheet wave={wave} open={together} onClose={() => setTogether(false)} /> : null}
      {wave.replyTo ? <ReplyCard reply={wave.replyTo} top={insets.top + 62} /> : null}
      {wave.poll ? <Placed x={wave.poll.x} y={wave.poll.y} w={width} h={area}><WavePoll wave={wave} width={Math.min(260, width * 0.66)} /></Placed> : null}
      {/* And over the tabs at the top. */}
      <LinearGradient pointerEvents="none" colors={SHADE} locations={[0, 0.45, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top + 96 }} />
      {/* A soft shade under the text so it reads on bright videos. */}
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.42)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.66)']} locations={[0, 0.17, 0.58, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />

      <OverPicture value>
      {/* The buttons down the side: who made it, like, comments, save, then sending it on and the sound's disc in one place. */}
      <View style={{ position: 'absolute', [side]: 0, width: 68, bottom: bottom + 3, alignItems: 'center' }}>
        <View style={{ alignItems: 'center', marginBottom: 23 }}>
          {/* A story of theirs is up: a white ring (faint once watched); a tap watches it, holding goes to the profile. */}
          <Press onPress={wave.author.story ? watchStory : openAuthor} onLongPress={openAuthor} scaleTo={0.92} accessibilityLabel={wave.author.name} style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}>
            {wave.author.story ? <View pointerEvents="none" style={{ position: 'absolute', left: -4, top: -4, width: 64, height: 64 }}><Ring box={64} line={ringOf(64).line} color={storyState(wave) === 'new' ? '#fff' : 'rgba(255,255,255,0.5)'} here={online} /></View> : null}
            <Avatar name={wave.author.name} uri={wave.author.avatar || undefined} size={wave.author.story ? 50 : 56} />
            {wave.author.story ? null : <HereDot size={56} on={online} back="#000" />}
          </Press>
          {justFollowed || (!wave.mine && !requested && !(wave.author.artistId ? account.isFollowing(wave.author.artistId) : followsPerson(wave.author.id, wave.author.following))) ? (
            <View style={{ position: 'absolute', bottom: -5 }}><FollowPlus onPress={() => { setJustFollowed(true); follow(); }} onDone={() => setJustFollowed(false)} /></View>
          ) : null}
        </View>
        <LikeButton on={wave.liked} label={wave.likes && !wave.likesHidden ? full(wave.likes) : t('likeWord')} says={t('likeWord')} onPress={() => like()} />
        {wave.allowComments ? <SideButton icon="w-comment-on" label={wave.comments ? full(wave.comments) : t('addFirst')} says={t('comments')} onPress={askComments} /> : null}
        {/* On yours the bookmark has its place here; on others' it's in the two lines. */}
        {wave.mine && !wave.state ? <SaveButton on={wave.saved} label={wave.saves ? full(wave.saves) : t('save')} says={t('saveWave')} onPress={keep} /> : null}
        {canRepost ? <RepostButton on={wave.reposted} count={wave.reposts ? full(wave.reposts) : ''} onPress={() => repost()} /> : null}
        <ShareOrSong song={Boolean(heardSong)} cover={heardSong ? heardSong.cover || (own ? '' : wave.author.avatar) : ''} name={heardSong?.title || ''} active={active} spinning={active && !paused} label={wave.shares ? full(wave.shares) : t('share')} says={t('share')} onShare={share} onSong={() => onSong(wave)} onHold={options} />
      </View>
      </OverPicture>

      {wave.mine ? <LikerFaces wave={wave} active={active && !clear} bottom={bottom + 9 + words + 12} /> : null}
      {reposted && !clear ? <RepostedBar top={insets.top + 52} onUndo={() => repost(false)} /> : null}

      <OverPicture value>
      {/* Bottom left: name, caption, sound */}
      <View onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); setWords((x) => (x === h ? x : h)); }} style={{ position: 'absolute', left: 22, right: 87, bottom: bottom + 9, ...(rtl ? { left: 87, right: 22 } : {}) }}>
        <FriendFaces wave={wave} active={active && !clear} />
        {wave.repostedBy?.length ? null : <RepostNudge wave={wave} active={active} onRepost={() => repost(true)} />}
        {/* Where it is, over the name. */}
        {wave.stitch ? (
          <Press onPress={() => router.push({ pathname: '/wave', params: { id: String(wave.stitch!.waveId) } })} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignSelf: rtl ? 'flex-end' : 'flex-start', alignItems: 'center', gap: 5, paddingHorizontal: 8, height: 25, borderRadius: 6, backgroundColor: 'rgba(0,0,0,0.38)', marginBottom: 4 }}>
            <Icon name="cut" size={13} color="#fff" /><T weight="bold" size={12.5} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{t('stitchFrom', { name: wave.stitch.name })}</T>
          </Press>
        ) : null}
        {wave.location || wave.people?.length || strip ? (
          <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
            {wave.location ? (
              <Press onPress={() => router.push({ pathname: '/wave-search', params: { q: wave.location } })} style={PILL(rtl)}>
                <Icon name="location-outline" size={14} color="#fff" /><T weight="semi" size={13} style={{ color: '#fff', flexShrink: 1 }} numberOfLines={1}>{wave.location}</T>
              </Press>
            ) : null}
            <TaggedPill wave={wave} />
            {strip ? (
              <Press onPress={() => (strip === 'series' ? router.push({ pathname: '/wave-playlist' as any, params: { id: String(wave.series!.id), name: wave.series!.name } }) : strip === 'spread' ? share() : router.push({ pathname: '/wave-search', params: { q: look } }))} style={PILL(rtl)}>
                <Icon name={strip === 'series' ? 'albums-outline' : strip === 'spread' ? 'flame' : 'w-search'} size={14} color="#fff" />
                <T weight="semi" size={13} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{strip === 'series' ? t('playlistColon', { name: wave.series!.name }) + '  ' + wave.series!.at + '/' + wave.series!.count : strip === 'spread' ? t('spreadWave') : look}</T>
              </Press>
            ) : null}
          </View>
        ) : null}
        <Press onPress={() => (wave.partners?.length || wave.partnersAsked?.length ? setTogether(true) : openAuthor())} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 5, alignSelf: rtl ? 'flex-end' : 'flex-start' }}>
          <T weight="bold" size={17.5} style={{ color: '#fff', flexShrink: 1, letterSpacing: tight(partnersName(wave, t), -0.4) }} numberOfLines={1}>{partnersName(wave, t)}</T>
          {wave.author.verified && !wave.partners?.length ? <VerifiedBadge of={wave.author} tone={wave.author.verified} size={17} owner={wave.author.owner} /> : null}
          <T size={14} style={{ color: 'rgba(255,255,255,0.75)' }}>{postedAt(wave.at, lang)}</T>
        </Press>
        {wave.title ? <T weight="bold" size={15.5} style={{ color: '#fff', marginTop: 4 }} numberOfLines={2}>{wave.title}</T> : null}
        {wave.caption ? <Caption text={wave.caption} onMore={openPost} /> : null}
        {wave.caption ? <Translated text={wave.caption} color="#fff" faint="rgba(255,255,255,0.75)" /> : null}
        {wave.ai ? <T weight="medium" size={13} style={{ color: 'rgba(255,255,255,0.65)', marginTop: 4, textAlign: rtl ? 'right' : 'left' }}>{t('aiContains')}</T> : null}
        {heardSong ? (
          <Press onPress={() => onSong(wave)} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 7, marginTop: 8 }}>
            <Icon name="w-song" size={18} color="#fff" />
            <T weight="medium" size={14.5} style={{ color: '#fff', flexShrink: 1 }} numberOfLines={1}>{heardSong.id < 0 ? t('originalSoundBy', { name: heardSong.title }) : track ? apart(heardSong.title) + ' · ' + apart(catalog.artistOf(heardSong).name) : t('containsSong', { name: heardSong.title })}</T>
          </Press>
        ) : null}
      </View>
      </OverPicture>
      {/* Opened by itself, the bar under it: yours says how it's doing; anyone else's takes a comment. */}
      {opened ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: bottomInset, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'flex-start', paddingTop: 8, paddingHorizontal: 12 }}>
          {wave.mine ? (
            <>
              <View style={{ flex: 1, height: 33, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8, paddingHorizontal: 7 }}>
                <Icon name="play-outline" size={17} color="rgba(255,255,255,0.55)" />
                <T weight="medium" size={14.5} style={{ color: 'rgba(255,255,255,0.55)' }}>{full(wave.views)} {t('viewsWord')}</T>
              </View>
              {wave.views ? <Press onPress={() => router.push({ pathname: '/wave-insights', params: { id: String(wave.id) } })} scaleTo={0.95} style={{ height: 33, borderRadius: 17, paddingHorizontal: 11, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 7, backgroundColor: '#303030' }}>
                <Icon name="analytics-outline" size={16} color="#fff" /><T weight="bold" size={14.5} style={{ color: '#fff' }}>{t('moreInsights')}</T>
              </Press> : (
                // Nobody has watched it yet: who may, instead of numbers.
                <Press onPress={() => { openMoreAt('privacy'); onMore(wave); }} scaleTo={0.95} style={{ height: 33, borderRadius: 17, paddingHorizontal: 13, justifyContent: 'center', backgroundColor: '#303030' }}>
                  <T weight="bold" size={14.5} style={{ color: '#fff' }}>{t('privacySettings')}</T>
                </Press>
              )}
            </>
          ) : wave.allowComments ? (
            <Press onPress={askComments} scaleTo={0.99} accessibilityLabel={t('addComment')} style={{ flex: 1, height: 38, borderRadius: 19, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: 'rgba(18,19,23,0.86)' }}>
              <T size={14.5} style={{ color: 'rgba(255,255,255,0.55)', textAlign: rtl ? 'right' : 'left' }}>{t('addComment')}</T>
            </Press>
          ) : null}
        </View>
      ) : null}
      </Animated.View>}
      {savedNow && !clear ? <SavedBar bottom={bottom + 4} onView={() => { setSavedNow(false); openSaved(account.listener as any); }} /> : null}
    </View>
  );
});

/** "Reply to Sara's comment" with what it says, on a wave made to answer it. */
export function ReplyCard({ reply, top, size = 1 }: { reply: NonNullable<Wave['replyTo']>; top: number; size?: number }) {
  const { t } = useSettings();
  return (
    <Press onPress={() => (reply.waveId ? router.push({ pathname: '/wave', params: { id: String(reply.waveId), comment: String(reply.id) } }) : undefined)} scaleTo={0.97}
      style={{ position: 'absolute', top, left: 14, maxWidth: 250 * size, borderRadius: 14, borderBottomLeftRadius: 3, backgroundColor: '#fff', padding: 10, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <Avatar name={reply.name} uri={reply.avatar || undefined} size={30} />
      <View style={{ flexShrink: 1, gap: 1 }}>
        <T size={11} numberOfLines={1} style={{ color: '#8a8a8e' }}>{t('replyToComment', { name: reply.name })}</T>
        <T weight="bold" size={14} numberOfLines={3} style={{ color: '#111', writingDirection: 'auto' as any }}>{reply.text || '…'}</T>
      </View>
    </Press>
  );
}

type VideoProps = Parameters<typeof WholeVideo>[0];
/** The video of a wave: cut into clips, or playing straight through. */
export function WaveVideo(props: VideoProps) { return props.wave.edits?.clips?.length ? <CutVideo {...props} /> : <WholeVideo {...props} />; }

/** A video its maker cut into clips: each with its own part, speed, loudness and look. */
function CutVideo({ wave, track, active, paused, fit, barBottom, under = 0, fast, onEnded, onWords, saidBottom, bare }: VideoProps) {
  const account = useAccount(); const heard = useSoundOn(); const seeing = useViewing(); const { width, height } = useWindowDimensions();
  const clips = wave.edits!.clips!; const length = totalSeconds(clips);
  const soundFrom = useMemo(() => (track?.audioUrl ? localSong(track.audioUrl) || track.audioUrl : ''), [track?.audioUrl]);
  const sound = useAudioPlayer(soundFrom ? { uri: soundFrom } : null);
  const player = useVideoPlayer((isPosted(wave.video) ? { uri: posted(wave.video) } : waveSource(wave.video)) as any, (p) => {
    p.loop = true; p.volume = wave.videoVolume; p.muted = !soundOn || wave.videoVolume <= 0.01; p.audioMixingMode = 'mixWithOthers'; p.currentTime = clips[0].a;
    try { if (Platform.OS === 'ios') p.bufferOptions = { ...p.bufferOptions, waitsToMinimizeStalling: false }; } catch { /* older player */ }
  });
  const [scrub, setScrub] = useState<number | null>(null); const [at, setAt] = useState(0); const rate = seeing.speed * (fast ? 2 : 1);
  const watched = useRef({ seconds: 0, done: false, last: 0 }); const said = useRef(0);
  useEffect(() => { try { sound.volume = wave.soundVolume; (sound as any).setPlaybackRate?.(rate); } catch { /* gone */ } }, [sound, rate]); // eslint-disable-line react-hooks/exhaustive-deps
  const loose = useRef({ panel: false, alone: false }); useEffect(() => { if (!active) loose.current.alone = false; }, [active]);
  const cuts = useCuts(player, clips, { loose, on: active && !paused && scrub === null, volume: wave.videoVolume, muted: !heard, rate, sound: track?.audioUrl && heard ? sound : undefined, soundStart: wave.soundStart,
    onRound: () => { watched.current.done = true; watched.current.last = 0; if (seeing.auto) onEnded?.(wave.id); },
    onTime: (t) => {
      const w = watched.current; if (t > w.last) w.seconds += Math.min(1, t - w.last); w.last = t; if (t >= length - 0.6) w.done = true;
      onWords?.(onNow(wave.overlays, t)); if (Math.abs(t - said.current) >= 0.2 || t < said.current) { said.current = t; setAt(t); }
    } });
  useEffect(() => { try { if (Platform.OS === 'ios') player.bufferOptions = { ...player.bufferOptions, preferredForwardBufferDuration: active ? 0 : 3 }; if (!heard) sound.pause(); } catch { /* gone */ } }, [active, heard]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (active) return;
    const w = watched.current; if (w.seconds > 0.5) reportView(wave.id, w.seconds, w.done, account.token);
    watched.current = { seconds: 0, done: false, last: 0 }; const id = setTimeout(() => cuts.seek(0), GONE); return () => clearTimeout(id);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { const w = watched.current; if (w.seconds > 0.5) reportView(wave.id, w.seconds, w.done, account.token); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const status = useEvent(player, 'statusChange', { status: player.status } as any); const waiting = active && !paused && status?.status === 'loading';
  const [box, setBox] = useState({ width, height: height - under });
  // Its cover is under it: a clip that moves or doesn't fill the box has plain black behind it instead.
  const looks = Boolean(wave.edits?.back) || clips.some((c) => c.crop || c.turn || c.mask || c.opacity !== undefined || c.in || c.out || c.combo);
  const place = placeAt(clips, scrub ?? at);
  const song = Boolean(track?.audioUrl); const inClip = (n: number) => (song ? clipMoment(n, { soundStart: wave.soundStart, from: 0, speed: 1, length }) : n);
  const deck = useRef<any>(null); deck.current = {
    at: () => (song ? sound.currentTime || 0 : scrub ?? cuts.now()), length: () => (song ? sound.duration || Number(track.durationSeconds || track.duration) || 0 : length),
    grab: () => setScrub(cuts.now()), move: (n: number) => { const m = inClip(n); if (m !== null) { setScrub(m); cuts.seek(m); } },
    drop: (n: number) => { const m = inClip(n); loose.current.alone = m === null; if (m !== null) cuts.seek(m); else try { sound.seekTo(n); } catch { /* gone */ } setScrub(null); },
    hold: (on: boolean) => { loose.current.panel = on; try { sound.loop = on; } catch { /* gone */ } },
  };
  useEffect(() => { if (active) return setDeck(deckOf(wave.id, deck)); }, [active, wave.id]);
  return (
    <>
      {wave.poster && !bare ? <Image source={{ uri: posted(wave.poster) }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: under }} contentFit={fit} /> : null}
      <View onLayout={(e) => { const l = e.nativeEvent.layout; setBox((b) => (Math.abs(b.width - l.width) + Math.abs(b.height - l.height) > 1 ? { width: l.width, height: l.height } : b)); }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: under }}>
        <ClipFrame clip={clips[cuts.index]} within={cuts.within} width={box.width} height={box.height} shape={wave} fill={fit === 'cover'} back={looks ? wave.edits?.back || '#000000' : undefined}>
          <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ width: '100%', height: '100%' }} contentFit="fill" nativeControls={false} allowsPictureInPicture={false} />
        </ClipFrame>
      </View>
      {active && wave.edits?.voice ? <WaveVoice voice={wave.edits.voice} on={!paused && heard && scrub === null} at={at} /> : null}
      {active && saidBottom && showsWords(wave, seeing) ? <SaidLine lines={wave.words!} at={place.src} bottom={saidBottom} /> : null}
      {waiting ? <BufferLine bottom={barBottom} /> : null}
      {active && length ? (
        <SeekBar bottom={barBottom} quiet={!paused} length={length} at={scrub ?? at} poster={wave.poster} shots={(times, got) => framesOf(player, wave.video, times.map((x) => placeAt(clips, x).src), got, 200)} onStart={() => { loose.current.alone = false; setScrub(cuts.now()); }} onMove={(sec) => { setScrub(sec); cuts.seek(sec); }} onEnd={(sec) => { cuts.seek(sec); setScrub(null); }} />
      ) : null}
    </>
  );
}

/** The video, and the trdd it plays, in step. Mounted only for the wave on screen and its neighbours. */
function WholeVideo({ wave, track, active, paused, fit, barBottom, under = 0, fast, onEnded, onWords, saidBottom, bare }: { /** Its cover is already under it. */ bare?: boolean; /** Where what's said is written, from the page's foot. */ saidBottom?: number; /** The picture stops this far from the bottom (the bar under it). */ under?: number; /** Told which timed words are on as the video plays. */ onWords?: (key: string) => void; wave: Wave; track: any; active: boolean; paused: boolean; fit: 'cover' | 'contain'; barBottom: number; /** Held: twice as fast. */ fast?: boolean; onEnded?: (id: number) => void }) {
  const account = useAccount();
  const heard = useSoundOn();
  // The sound from the phone when it is kept there (starts at once), else from the network.
  // (Which of the two is settled once: changing over in the middle would cut it off.)
  const soundFrom = useMemo(() => (track?.audioUrl ? localSong(track.audioUrl) || track.audioUrl : ''), [track?.audioUrl]);
  const sound = useAudioPlayer(soundFrom ? { uri: soundFrom } : null);
  const player = useVideoPlayer((isPosted(wave.video) ? { uri: posted(wave.video) } : waveSource(wave.video)) as any, (p) => {
    p.loop = true;
    // Starts as soon as the first frames arrive (short videos: a fast start matters more than a
    // big buffer); the thin line at the bottom shows if it has to wait later.
    try { if (Platform.OS === 'ios') p.bufferOptions = { ...p.bufferOptions, waitsToMinimizeStalling: false }; } catch { /* older player */ }
    p.volume = wave.videoVolume;
    p.muted = !soundOn || wave.videoVolume <= 0.01;
    p.timeUpdateEventInterval = onWords || wave.words?.length ? 0.1 : 0.25;
    p.audioMixingMode = 'mixWithOthers';
    if (wave.edits?.speed) p.playbackRate = wave.edits.speed;
    if (wave.edits?.trimStart) p.currentTime = wave.edits.trimStart;
  });
  // Edits from the editor: a trim plays only its part (over and over), at the chosen speed.
  const from = Number(wave.edits?.trimStart) || 0;
  const to = Number(wave.edits?.trimEnd) || 0;
  const speed = Number(wave.edits?.speed) || 1;
  // Playback speed from the share sheet, on top of the wave's own speed; the trdd keeps in step.
  const seeing = useViewing(); const { speed: chosenSpeed, auto } = seeing;
  const viewSpeed = chosenSpeed * (fast ? 2 : 1);
  // Auto scroll: at the end of the wave, on to the next one.
  const over = () => { if (auto) onEnded?.(wave.id); };
  useEffect(() => {
    try { player.playbackRate = speed * viewSpeed; (sound as any).setPlaybackRate?.(viewSpeed); } catch { /* gone */ }
  }, [viewSpeed, player, sound]); // eslint-disable-line react-hooks/exhaustive-deps
  const soundAt = (now: number) => wave.soundStart + Math.max(0, now - from) / speed;
  const length = (to ? to - from : wave.duration) || 0;
  const watched = useRef({ seconds: 0, done: false, last: 0 }); const moved = useRef(0);
  // Its song's panel is up: the song goes on past the clip's end (`alone`) rather than starting over with it.
  const panel = useRef(false); const alone = useRef(false); useEffect(() => { if (!active) alone.current = false; }, [active]);
  // Play and pause with the page.
  useEffect(() => {
    const on = active && !paused;
    try {
      player.muted = !heard || wave.videoVolume <= 0.01;
      // The one being watched loads all it can; those beside it only their first seconds, out of its way.
      if (Platform.OS === 'ios') player.bufferOptions = { ...player.bufferOptions, preferredForwardBufferDuration: active ? 0 : 3 };
      if (on) {
        if (!watched.current.seconds) watched.current.last = player.currentTime || 0;
        player.play();
        if (track?.audioUrl && heard) { sound.volume = wave.soundVolume; if (!alone.current) sound.seekTo(soundAt(player.currentTime || 0)); sound.play(); }
      } else {
        player.pause();
        if (track?.audioUrl) sound.pause();
      }
    } catch { /* the player is being torn down */ }
  }, [active, paused, heard]); // eslint-disable-line react-hooks/exhaustive-deps
  // Back to the start (the sound too) when the wave comes on screen again.
  useEffect(() => {
    if (active) return;
    const w = watched.current;
    if (w.seconds > 0.5) reportView(wave.id, w.seconds, w.done, account.token);
    watched.current = { seconds: 0, done: false, last: 0 };
    // Only once it's out of sight: half of it is still there as you swipe.
    const id = setTimeout(() => { try { player.currentTime = from; } catch { /* gone */ } }, GONE);
    return () => clearTimeout(id);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { const w = watched.current; if (w.seconds > 0.5) reportView(wave.id, w.seconds, w.done, account.token); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Keep playing: switching waves or the sound's audio session can leave the video paused, so while
  // this wave is on screen and not paused by a tap, anything that stops it is undone at once.
  const [scrub, setScrub] = useState<number | null>(null);
  useEffect(() => {
    if (!active || paused || scrub !== null) return;
    const id = setInterval(() => {
      try {
        if (!player.playing) player.play();
        if (track?.audioUrl && heard && !sound.playing) { sound.volume = wave.soundVolume; if (!alone.current) sound.seekTo(soundAt(player.currentTime || 0)); sound.play(); }
      } catch { /* gone */ }
    }, 400);
    return () => clearInterval(id);
  }, [active, paused, heard, scrub, player, track?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Count watching, restart the sound with each loop, and keep it in step with the video.
  // Waiting for the video to load: TikTok's thin line spreading out from the middle at the bottom.
  const status = useEvent(player, 'statusChange', { status: player.status } as any);
  const waiting = active && !paused && status?.status === 'loading';
  const time = useEvent(player, 'timeUpdate', { currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 } as any);
  useEffect(() => { onWords?.(onNow(wave.overlays, Math.max(0, (scrub ?? (Number(time?.currentTime) || 0) - from)))); }, [time, scrub]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!active || paused) return;
    const now = Number(time?.currentTime) || 0;
    if (to && (now >= to || now < from - 0.3)) { try { player.currentTime = from; if (panel.current && track?.audioUrl) alone.current = true; else if (track?.audioUrl) { alone.current = false; sound.seekTo(wave.soundStart); } } catch { /* gone */ } watched.current.done = true; watched.current.last = from; if (now >= to) over(); return; }
    const w = watched.current;
    if (now >= w.last) w.seconds += now - w.last;
    else { w.done = true; if (w.last - now > length * 0.5) over(); if (panel.current && track?.audioUrl) alone.current = true; else if (track?.audioUrl) { alone.current = false; try { sound.seekTo(soundAt(now)); } catch { /* gone */ } } }
    if (length && now - from >= length - 0.6) w.done = true;
    w.last = now;
    if (track?.audioUrl && heard && !alone.current) {
      try {
        const drift = Math.abs((sound.currentTime || 0) - soundAt(now));
        // (Not again until the last move has had time to land.)
        if (drift > 0.35 && Date.now() - moved.current > 1500) { moved.current = Date.now(); sound.seekTo(soundAt(now)); }
      } catch { /* gone */ }
    }
  }, [time]); // eslint-disable-line react-hooks/exhaustive-deps
  // Moved by a finger, from the line or from the song's panel.
  const grab = () => { setScrub(Math.max(0, (player.currentTime || 0) - from)); try { player.pause(); sound.pause(); player.seekTolerance = { toleranceBefore: 0.3, toleranceAfter: 0.3 }; player.scrubbingModeOptions = { scrubbingModeEnabled: true }; } catch { /* gone */ } };
  const slide = (sec: number) => { setScrub(sec); try { player.currentTime = from + sec; } catch { /* gone */ } };
  /** `song`: that moment of it, when it's the song that was moved. */
  const drop = (sec: number | null, song?: number) => {
    try { player.scrubbingModeOptions = { scrubbingModeEnabled: false }; player.seekTolerance = { toleranceBefore: 0, toleranceAfter: 0 }; } catch { /* gone */ }
    alone.current = sec === null; moved.current = Date.now();
    try {
      if (sec !== null) { player.currentTime = from + sec; watched.current.last = from + sec; }
      if (track?.audioUrl) sound.seekTo(song ?? soundAt(from + (sec || 0)));
      if (!paused) { player.play(); if (track?.audioUrl && heard) sound.play(); }
    } catch { /* gone */ }
    setScrub(null);
  };
  const song = Boolean(track?.audioUrl); const inClip = (n: number) => { const m = clipMoment(n, { soundStart: wave.soundStart, from, speed, length }); return m === null ? null : m - from; };
  const deck = useRef<any>(null); deck.current = {
    at: () => (song ? sound.currentTime || 0 : scrub ?? Math.max(0, (player.currentTime || 0) - from)), length: () => (song ? sound.duration || Number(track.durationSeconds || track.duration) || 0 : length),
    grab, move: (n: number) => { const m = song ? inClip(n) : n; if (m !== null) slide(m); }, drop: (n: number) => (song ? drop(inClip(n), n) : drop(n)),
    hold: (on: boolean) => { panel.current = on; try { sound.loop = on; } catch { /* gone */ } }, // (Back in step the next time the clip starts over: no jump on closing.)
  };
  useEffect(() => { if (active) return setDeck(deckOf(wave.id, deck)); }, [active, wave.id]);
  return (
    <>
      {wave.poster && !bare ? <Image source={{ uri: posted(wave.poster) }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: under }} contentFit={fit} /> : null}
      <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: under, ...(Platform.OS === 'web' ? { height: `calc(100% - ${under}px)` as any } : {}) }} contentFit={fit} nativeControls={false} allowsPictureInPicture={false} />
      {active && wave.edits?.voice ? <WaveVoice voice={wave.edits.voice} on={!paused && heard && scrub === null} at={Math.max(0, (Number(time?.currentTime) || 0) - from) / speed} /> : null}
      {active && saidBottom && showsWords(wave, seeing) ? <SaidLine lines={wave.words!} at={Number(time?.currentTime) || 0} bottom={saidBottom} /> : null}
      {waiting ? <BufferLine bottom={barBottom} /> : null}
      {/* How far into the wave, like TikTok: drag along the bar to move through it. */}
      {active && length ? (
        <SeekBar bottom={barBottom} quiet={!paused} length={length} at={scrub ?? Math.max(0, (Number(time?.currentTime) || 0) - from)} poster={wave.poster} shots={(times, got) => framesOf(player, wave.video, times.map((x) => from + x), got, 200)}
          onStart={grab} onMove={slide} onEnd={drop} />
      ) : null}
    </>
  );
}

/** Steady for the panel, whatever has changed in the wave since. */
const deckOf = (waveId: number, now: { current: any }) => ({ waveId, at: () => now.current.at(), length: () => now.current.length(), grab: () => now.current.grab(), move: (n: number) => now.current.move(n), drop: (n: number) => now.current.drop(n), hold: (on: boolean) => now.current.hold(on) });

/** What's being said right now. */
function SaidLine({ lines, at, bottom }: { lines: Said[]; at: number; bottom: number }) {
  const { rtl } = useSettings();
  // A line stays a moment after its last word, so it can be read, unless the next one has begun.
  let line: Said | undefined; for (const l of lines) { if (l.f > at + 0.05) break; line = l; }
  if (!line || at > line.t + 0.7) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: rtl ? 72 : 20, right: rtl ? 20 : 72, bottom, alignItems: 'center' }}>
      <View style={{ maxWidth: '100%', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.62)' }}><T weight="bold" size={16} style={{ color: '#fff', textAlign: 'center', lineHeight: 24, writingDirection: 'auto' as any }}>{line.w}</T></View>
    </View>
  );
}

/** A photo wave: the picture (drifting in slowly) with its trdd, repeating every few seconds. */
export function WavePhoto({ wave, track, active, paused, fit, barBottom, width, height, onTap, onLong, counterTop, dotsBottom, onEnded }: { /** The dots, from the page's foot (in place of the 1/5 count). */ dotsBottom?: number; onEnded?: (id: number) => void; wave: Wave; track: any; active: boolean; paused: boolean; fit: 'cover' | 'contain'; barBottom: number; width: number; height: number; onTap: (e: any) => void; onLong?: () => void; /** Where 1/5 sits (under the feed's top bar by default). */ counterTop?: number }) {
  const topInset = useSafeAreaInsets().top;
  const account = useAccount();
  const heard = useSoundOn();
  const sound = useAudioPlayer(track?.audioUrl ? { uri: track.audioUrl } : null);
  const list = wave.photos?.length ? wave.photos : [wave.video];
  const ratio = wave.width && wave.height ? wave.height / wave.width : undefined;
  const [index, setIndex] = useState(0);
  const watched = useRef({ seconds: 0, done: false }); const atLast = index >= list.length - 1;
  useEffect(() => { if (active) setLastPhoto(atLast); }, [active, atLast]);
  // Like TikTok's photo mode: the trdd plays on to its end (then again) while the photos turn over;
  // it starts from the top each time the wave comes on screen, and a pause carries on where it was.
  const started = useRef(false);
  const { auto } = useViewing();
  const autoNow = useRef(auto); autoNow.current = auto;
  useEffect(() => { try { sound.loop = true; } catch { /* gone */ } }, [sound]);
  useEffect(() => {
    const on = active && !paused;
    try {
      if (on && track?.audioUrl && heard) {
        sound.volume = wave.soundVolume;
        if (!started.current) { sound.seekTo(wave.soundStart); started.current = true; }
        sound.play();
      } else if (track?.audioUrl) sound.pause();
    } catch { /* gone */ }
    if (!on) return;
    // Time spent on it (for For You); seen through to the last photo, or long enough, counts as watched.
    const enough = Math.max(5, list.length * (wave.edits?.pace || PHOTO_SECONDS));
    const timer = setInterval(() => { const w = watched.current; w.seconds += 0.5; if (w.seconds >= enough) { w.done = true; if (autoNow.current && w.seconds < enough + 0.5) onEnded?.(wave.id); } }, 500);
    return () => clearInterval(timer);
  }, [active, paused, heard]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (active) return;
    started.current = false;
    const w = watched.current;
    if (w.seconds > 0.5) reportView(wave.id, w.seconds, w.done, account.token);
    watched.current = { seconds: 0, done: false };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const deck = useRef<any>(null); deck.current = {
    at: () => sound.currentTime || 0, length: () => sound.duration || Number(track?.durationSeconds || track?.duration) || 0,
    grab: () => { try { sound.pause(); } catch { /* gone */ } }, move: () => {}, drop: (n: number) => { try { sound.seekTo(n); if (!paused && heard) sound.play(); } catch { /* gone */ } }, hold: () => {},
  };
  useEffect(() => { if (active && track?.audioUrl) return setDeck(deckOf(wave.id, deck)); }, [active, wave.id, track?.audioUrl]);
  return (
    <>
      {list.length > 1 ? (
        <PhotoPager photos={list} width={width} height={height} fit={fit} playing={active && !paused} active={active} motion={wave.edits?.motion} pace={wave.edits?.pace} ratio={ratio} dotsBottom={dotsBottom ?? barBottom + 8}
          onIndex={(i) => { setIndex(i); if (i === list.length - 1) watched.current.done = true; }} onTap={onTap} onLong={onLong} />
      ) : (
        <Pressable onPress={onTap} onLongPress={onLong} delayLongPress={450} style={{ position: 'absolute', top: 0, left: 0, right: 0, height }}>
          <MovingPhoto motion={wave.edits?.motion} on={active && !paused} show={active} seconds={8}><WholePhoto uri={list[0]} width={width} height={height} ratio={ratio} /></MovingPhoto>
        </Pressable>
      )}
      {active && wave.edits?.voice ? <WaveVoice voice={wave.edits.voice} on={!paused && heard} /> : null}
      {/* Photos have no progress line (like TikTok): where you are shows as 1 / 5 instead. */}
      {list.length > 1 ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: counterTop ?? topInset + 52, right: 13, paddingHorizontal: 11, height: 27, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.42)', justifyContent: 'center', zIndex: 5 }}>
          <T weight="semi" size={13} style={{ color: '#fff' }}>{index + 1 + '/' + list.length}</T>
        </View>
      ) : null}
    </>
  );
}

const IN = 44, SHOT = { width: 92, height: 138 };
/** The progress line. Held, everything else goes and it's thick, with the time and a small picture of that moment over the finger. */
function SeekBar({ bottom, length, at, quiet, poster, shots, onStart, onMove, onEnd }: { bottom: number; /** Playing: out of sight until it's touched or paused. */ quiet?: boolean; length: number; at: number; /** Until a moment's own picture is ready. */ poster?: string; /** Pictures of these moments, told as they come. */ shots: (times: number[], got: (i: number, picture: any) => void) => () => void; onStart: () => void; onMove: (sec: number) => void; onEnd: (sec: number) => void }) {
  const wide = useSharedValue(1); const foot = useSafeAreaInsets().bottom;
  const [dragging, setDragging] = useState(false);
  const feed = useContext(FeedScroll);
  const held = useSharedValue(false); const edge = useSharedValue(0);
  const part = useSharedValue(0); const big = useSharedValue(0);
  const now = Math.min(1, Math.max(0, at / length));
  useEffect(() => { if (!held.value) part.value = now; }, [now]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = useRef({ onStart, onMove, onEnd, length }); on.current = { onStart, onMove, onEnd, length };
  const open = useRef(false);
  // The moments' pictures are made the first time it's held, once.
  const count = Math.max(6, Math.min(16, Math.ceil(length))); const [frames, setFrames] = useState<any[]>([]); const asked = useRef<(() => void) | null>(null);
  const take = () => { if (!asked.current) asked.current = shots(Array.from({ length: count }, (_, i) => ((i + 0.5) / count) * length), (i, x) => setFrames((l) => { const n = [...l]; n[i] = x; return n; })); };
  useEffect(() => () => asked.current?.(), []);
  const want = Math.min(count - 1, Math.floor(now * count)); let near: any; for (let d = 0; d < count && !near; d++) near = frames[want - d] || frames[want + d];
  // The video follows a few times a second while the line keeps up with the finger; it lands exactly when the finger lifts.
  const move = useRef(calmly(90, (v: number) => on.current.onMove(v * on.current.length))).current;
  const start = (v: number) => { open.current = true; setSeeking(true); setDragging(true); take(); on.current.onStart(); move.call(v); };
  const end = (v: number) => { move.stop(); if (!open.current) return; open.current = false; setSeeking(false); setDragging(false); on.current.onEnd(v * on.current.length); };
  // Gone while it was held (another wave, another page): the feed is never left locked.
  useEffect(() => () => { move.stop(); if (open.current) { open.current = false; setSeeking(false); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const drag = useMemo(() => {
    const to = (x: number) => { 'worklet'; return Math.max(0, Math.min(1, (x - edge.value - IN) / Math.max(1, wide.value - IN * 2))); };
    const g = Gesture.Pan().minDistance(0).maxPointers(1).shouldCancelWhenOutside(false)
      .onBegin((e) => { held.value = true; edge.value = e.absoluteX - e.x; part.value = to(e.absoluteX); big.value = withTiming(1, { duration: 120 }); runOnJS(start)(part.value); })
      .onUpdate((e) => { part.value = to(e.absoluteX); runOnJS(move.call)(part.value); })
      // Lifted, or cut short by anything at all.
      .onFinalize(() => { if (!held.value) return; held.value = false; big.value = withTiming(0, { duration: 160 }); runOnJS(end)(part.value); });
    return feed ? g.blocksExternalGesture(feed) : g;
  }, [feed]); // eslint-disable-line react-hooks/exhaustive-deps
  // Held, the line stands at the same height wherever the wave was opened.
  const rise = bottom - Math.max(80, foot + 46);
  const all = useAnimatedStyle(() => ({ transform: [{ translateY: rise * big.value }] }));
  const fill = useAnimatedStyle(() => ({ width: `${part.value * 100}%` }));
  const line = useAnimatedStyle(() => ({ height: 2 + 6 * big.value, marginLeft: IN * big.value, marginRight: IN * big.value }));
  const knob = useAnimatedStyle(() => ({ left: IN + part.value * (wide.value - IN * 2) - 10, opacity: big.value, transform: [{ scale: big.value }] }));
  const shot = useAnimatedStyle(() => ({ left: Math.max(14, Math.min(wide.value - SHOT.width - 14, IN + part.value * (wide.value - IN * 2) - SHOT.width / 2)) }));
  return (
    <>
    {dragging ? <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.72)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '50%', zIndex: 19 }} /> : null}
    <GestureDetector gesture={drag}>
    <View collapsable={false} style={{ position: 'absolute', left: 0, right: 0, bottom: bottom - 10, height: 24, zIndex: 20, elevation: 20 }} onLayout={(e) => { wide.value = e.nativeEvent.layout.width || 1; }}>
      <Animated.View pointerEvents="none" style={[{ height: 24, justifyContent: 'center' }, all]}>
        {dragging ? (
          <>
            <Animated.View style={[{ position: 'absolute', bottom: 86, ...SHOT, borderRadius: 16, borderWidth: 3, borderColor: '#fff', backgroundColor: '#1b1b1b', overflow: 'hidden' }, shot]}>
              {near || poster ? <Image source={near || { uri: poster }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
            </Animated.View>
            <View style={{ position: 'absolute', bottom: 42, alignSelf: 'center' }}>
              <T weight="bold" size={22} maxFontSizeMultiplier={1.2} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 }}>{clock(at)} <T weight="bold" size={22} maxFontSizeMultiplier={1.2} style={{ color: 'rgba(255,255,255,0.55)' }}>/ {clock(length)}</T></T>
            </View>
          </>
        ) : null}
        <Animated.View style={[{ borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.3)', opacity: quiet && !dragging ? 0 : 1 }, BAR_LIFT, line]}>
          <Animated.View style={[{ height: '100%', borderRadius: 4, backgroundColor: '#fff' }, fill]} />
        </Animated.View>
        <Animated.View style={[{ position: 'absolute', width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff' }, knob]} />
      </Animated.View>
    </View>
    </GestureDetector>
    </>
  );
}

function BufferLine({ bottom }: { bottom: number }) {
  const grow = useSharedValue(0);
  // Only for a wait long enough to notice: on every swipe it would just flicker.
  const seen = useSharedValue(0);
  useEffect(() => { seen.value = withDelay(400, withTiming(1, { duration: 150 })); grow.value = withDelay(400, withRepeat(withTiming(1, { duration: 700, easing: Easing.out(Easing.quad) }), -1, false)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: grow.value }], opacity: seen.value * (1 - grow.value * 0.7) }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: bottom - 1, height: 2, backgroundColor: '#fff', zIndex: 21 }, style]} />;
}

/** The + under the avatar: tapped, it turns over into a tick (like TikTok's), then shrinks away. */
function FollowPlus({ onPress, onDone }: { onPress: () => void; onDone: () => void }) {
  const { colors } = useSettings();
  const [done, setDone] = useState(false);
  const turn = useSharedValue(0);
  const size = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: turn.value * 360 + 'deg' }, { scale: size.value }] as any }));
  const press = () => {
    if (done) return;
    setDone(true); onPress();
    turn.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) });
    size.value = withSequence(withTiming(1.15, { duration: 200 }), withTiming(1, { duration: 220 }), withDelay(650, withTiming(0, { duration: 220 })));
    setTimeout(onDone, 1350);
  };
  return (
    <Press onPress={press} hitSlop={8} haptic style={{ marginTop: -11 }}>
      <Animated.View style={[{ width: 22, height: 22, borderRadius: 11, backgroundColor: done ? '#fff' : colors.over, alignItems: 'center', justifyContent: 'center' }, style]}>
        <Icon name={done ? 'checkmark' : 'add'} size={16} color={done && colors.theme ? colors.over : colors.overText} />
      </Animated.View>
    </Press>
  );
}

function SideButton({ icon, label, onPress, onLongPress, color = SOFT_WHITE, on, says }: { icon: any; label: string; onPress: () => void; onLongPress?: () => void; color?: string; says: string; /** Turning on gives the icon a small pop, like a heartbeat. */ on?: boolean }) {
  const pop = useSharedValue(1);
  const was = useRef(on);
  useEffect(() => {
    if (on && !was.current) pop.value = withSequence(withTiming(1.35, { duration: 120 }), withSpring(1, { damping: 6, stiffness: 220 }));
    was.current = on;
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <Press haptic onPress={onPress} onLongPress={onLongPress} scaleTo={0.85} accessibilityLabel={label && label !== says ? says + ' ' + label : says} style={{ alignItems: 'center', width: 68, height: 64 }}>
      <Animated.View style={[{ height: 37, alignItems: 'center', justifyContent: 'center' }, shadow, popStyle]}>
        <Icon name={icon} size={37} color={color} />
      </Animated.View>
      {label ? <T weight="semi" size={13} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: '#fff', lineHeight: 17, marginTop: 1, textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 2 }}>{label}</T> : null}
    </Press>
  );
}

/** In one place at the foot of the column: sending it on, and every 6 seconds the sound's disc for 6. Holding either opens the options. */
function ShareOrSong({ song, cover, name, active, spinning, label, says, onShare, onSong, onHold }: { /** There's a sound to show. */ song: boolean; cover: string; name: string; active: boolean; spinning: boolean; label: string; says: string; onShare: () => void; onSong: () => void; onHold: () => void }) {
  const [disc, setDisc] = useState(false); const look = useSharedValue(0);
  useEffect(() => { setDisc(false); if (!active || !song) return; const id = setInterval(() => setDisc((x) => !x), 6000); return () => clearInterval(id); }, [active, song]);
  useEffect(() => { look.value = withTiming(disc ? 1 : 0, { duration: 260, easing: Easing.out(Easing.cubic) }); }, [disc]); // eslint-disable-line react-hooks/exhaustive-deps
  const arrow = useAnimatedStyle(() => ({ opacity: 1 - look.value, transform: [{ scale: 1 - look.value * 0.3 }] }));
  const record = useAnimatedStyle(() => ({ opacity: look.value, transform: [{ scale: 0.7 + look.value * 0.3 }] }));
  return (
    <View style={{ width: 68, height: 64 }}>
      <Animated.View pointerEvents={disc ? 'none' : 'auto'} accessibilityElementsHidden={disc} importantForAccessibility={disc ? 'no-hide-descendants' : 'auto'} style={arrow}><SideButton icon="w-share-on" label={label} says={says} onPress={onShare} onLongPress={onHold} /></Animated.View>
      {song ? <Animated.View pointerEvents={disc ? 'auto' : 'none'} accessibilityElementsHidden={!disc} importantForAccessibility={disc ? 'auto' : 'no-hide-descendants'} style={[{ position: 'absolute', top: 3, left: 0, right: 0, alignItems: 'center' }, record]}><Disc cover={cover} name={name} spinning={spinning && disc} onPress={onSong} onLongPress={onHold} /></Animated.View> : null}
    </View>
  );
}

/** The sound's disc, turning: the song's cover, or a plain record for the wave's own sound. */
function Disc({ cover, name, spinning, onPress, onLongPress }: { cover?: string; name: string; spinning: boolean; onPress: () => void; onLongPress: () => void }) {
  const turn = useSharedValue(0);
  useEffect(() => {
    if (spinning) turn.value = withRepeat(withTiming(turn.value + 360, { duration: 8000, easing: Easing.linear }), -1, false);
    else { cancelAnimation(turn); turn.value = turn.value % 360; }
  }, [spinning]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return (
    <Press onPress={onPress} onLongPress={onLongPress} scaleTo={0.9} accessibilityLabel={name}>
      <Animated.View style={[{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#0c0c0d', alignItems: 'center', justifyContent: 'center' }, style]}>
        <Image source={cover ? { uri: smallCover(cover) } : require('../../assets/vinyl.png')} style={{ width: 28, height: 28, borderRadius: 14 }} contentFit="cover" />
      </Animated.View>
    </Press>
  );
}

function Heart({ x, y }: { x: number; y: number }) {
  const s = useSharedValue(0.4); const o = useSharedValue(1);
  const tilt = useMemo(() => (Math.random() - 0.5) * 40, []);
  useEffect(() => {
    s.value = withSequence(withTiming(1.25, { duration: 160 }), withTiming(1, { duration: 120 }), withTiming(1.6, { duration: 500 }));
    o.value = withSequence(withTiming(1, { duration: 400 }), withTiming(0, { duration: 380 }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: s.value }, { rotate: `${tilt}deg` }, { translateY: (s.value - 1) * -60 }] as any }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x - 50, top: y - 50, width: 100, height: 100, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Icon name="heart" size={96} color={LIKED} />
    </Animated.View>
  );
}

/** Two lines of the description, ending in "… more" when there is more; a tap opens the whole post. */
function Caption({ text, onMore }: { text: string; onMore: () => void }) {
  const { t, rtl } = useSettings();
  const [cut, setCut] = useState<string | null>(null);
  const more = t('moreInline');
  useEffect(() => { setCut(null); }, [text]);
  return (
    <Press onPress={onMore} style={{ marginTop: 4 }}>
      {/* Measured once out of sight: where the second line ends, less the room "… more" takes. */}
      {cut === null ? (
        <RichText text={text} size={15.5} style={{ position: 'absolute', left: 0, right: 0, opacity: 0, lineHeight: 22 }} onLines={(lines) => {
          if (lines.length <= 2) { setCut(text); return; }
          const second = lines[1].replace(/\s+$/, '');
          setCut((lines[0] + (second.length > more.length + 14 ? second.slice(0, -(more.length + 5)) : second)).replace(/\s+$/, ''));
        }} />
      ) : null}
      {cut !== null && cut !== text ? <RichText text={cut} tail={'… '} more={more} size={15.5} color="#fff" numberOfLines={2} style={{ lineHeight: 22, textAlign: rtl ? 'right' : 'left' }} />
        : <RichText text={text} size={15.5} color="#fff" numberOfLines={2} style={{ lineHeight: 22 }} />}
    </Press>
  );
}

/** "3h", "2d", or the date (12-09), like TikTok. */
export function postedAt(at: string, lang: string) {
  const t = new Date(at).getTime();
  if (!t) return '';
  const m = Math.max(1, Math.round((Date.now() - t) / 60000));
  const ar = lang === 'ar';
  if (m < 60) return ar ? `${m}د` : `${m}m`;
  if (m < 1440) return ar ? `${Math.round(m / 60)}س` : `${Math.round(m / 60)}h`;
  if (m < 7 * 1440) return ar ? `${Math.round(m / 1440)}ي` : `${Math.round(m / 1440)}d`;
  const d = new Date(t);
  return (d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + '-') + (d.getMonth() + 1) + '-' + d.getDate();
}
