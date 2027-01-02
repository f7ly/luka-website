// Watching stories, like Instagram: one person at a time, a bar per story at the top filling as it
// plays. Tap the far side for the next one, the near side for the one before, hold to pause (the
// bars and buttons step aside), swipe sideways for the next person, swipe down to close. On others'
// stories: a heart, quick reactions and replies (to Messages, if they take replies), polls to vote
// on, questions to answer, mentions, links and songs to open, mute and report. On yours: who saw it
// (hearts and reactions first) and a way to delete it.
import { smallPicture } from '../lib/coverSize';
import { goBack } from '../lib/goBack';
import { originalTrack } from '../lib/originals';
import { useQuietAway } from '../lib/awake';
import { useAudioPlayer } from 'expo-audio';
import { useReleasingSharedObject } from 'expo';
import { Image } from 'expo-image';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { createVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Keyboard, Linking, Platform, Pressable, TextInput, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { KeyboardSpace } from '../components/KeyboardSpace';
import Animated, { cancelAnimation, Easing, FadeIn, FadeOut, runOnJS, SlideInDown, SlideOutDown, useAnimatedStyle, useSharedValue, withSequence, withRepeat, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DragSheet } from '../components/DragSheet';
import { SoundOver } from '../components/SoundOver';
import { SharpImage } from '../components/SharpImage';
import { sliding, placedBox, StoryBackdrop, storyFrame, StoryLayers } from '../components/StoryLayers';
import { Avatar, Glass, Icon, Press, smallCover, T, tight, VerifiedBadge } from '../components/ui';
import { useHere } from '../lib/here';
import { Ring } from '../components/FaceFrame';
import { FilterTint } from '../components/WaveLook';
import { useAccount } from '../lib/account';
import { ask } from '../lib/ask';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { BAR_LIFT, OverPicture, SHADE } from '../lib/onPicture';
import { ago, compact } from '../lib/social';
import { apart } from '../lib/words';
import { reportError } from '../lib/errors';
import { isOnline } from '../lib/online';
import { storyWatch } from '../lib/storyWatch';
import { cachedFile, forgetFile, keepAhead } from '../lib/mediaCache';
import { SendToPeople } from '../components/SendToPeople';
import { FloatingHearts } from '../components/FloatingHearts';
import { StoryComments, StorySaid } from '../components/StoryComments';
import { CARD, StoryActivity } from '../components/StoryActivity';
import { storyBar } from '../lib/storyBar';
import { fullState, useFullMenu, useFullOf } from '../components/FullMenu';
import { RowScroll } from '../components/WaveSheets';
import { noteSeconds, noteStep, sendSteps, stepsFor } from '../lib/storySteps';
import { changeHighlight, changeStory, deleteHighlight, archiveStory, deleteStory, retryStories, sendStory, fetchAhead, highlightsOf, type Highlight, handedStories, handStories, highlightSeen, keepUntil, oneStory, viewersKept, viewersOfStory, markSeen, storiesNow, type Story, type StoryGroup, useStories, goingUp } from '../lib/stories';

const QUICK = ['😂', '😮', '😍', '😢', '👏', '🔥', '🎉', '💯'];

// From the phone when it's there; else it plays as it arrives, and stays on the phone after.
const videoSource = (url: string) => { const own = cachedFile(url) || (/^file:/.test(url) ? url : null); return { own: Boolean(own), from: own || (Platform.OS !== 'web' && /^https?:/.test(url) ? { uri: url, useCaching: true } : url) }; };

type Asked = { key?: string; from?: string; start?: string; /** Its comments open with it. */ comments?: string };
/** `id`: one story by its number (from an alert), read first. */
export default function StoryScreen() {
  const { id, ...asked } = useLocalSearchParams<Asked & { id?: string }>(); const account = useAccount(); const { t } = useSettings();
  const [one, setOne] = useState<StoryGroup | null | undefined>();
  useEffect(() => { if (!id) return; let on = true; oneStory(Number(id), account.token).then((g) => { if (!on) return; if (g) handStories([g]); setOne(g || null); }); return () => { on = false; }; }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!id) return <Watching at={asked.key} from={asked.from} start={asked.start} />;
  if (one) return <Watching key={id} comments={asked.comments} from="profile" start={id} at={one.key} />;
  return <Pressable onPress={() => goBack()} accessibilityLabel={t('closeWord')} style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>{one === null ? <T weight="semi" size={15} style={{ color: '#fff' }}>{t('storyGone')}</T> : null}</Pressable>;
}
function Watching({ at: key, from, start, comments }: { at?: string } & Omit<Asked, 'key'>) {
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const { t, rtl, colors, font } = useSettings();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const frame = storyFrame(width, height, insets);
  // The frame it was made in, under the clock, all of it in sight; the buttons stand on the black below it.
  const foot = Math.max(insets.bottom + 2, 14);
  // The list is taken once: stories posted meanwhile don't move things under your finger.
  const [list, setList] = useState<StoryGroup[]>(() => (from === 'profile' ? handedStories() : storiesNow()).filter((g) => g.stories.length));
  const firstUnseen = (g?: StoryGroup) => { if (g?.highlight) return 0; const i = g ? g.stories.findIndex((s) => !s.seen && !s.mine) : -1; return i < 0 ? 0 : i; };
  const [gi, setGi] = useState(() => Math.max(0, list.findIndex((g) => g.key === key)));
  // Opened on one story (from a chat): that one; else the first you haven't seen.
  const [si, setSi] = useState(() => {
    const g = list[Math.max(0, list.findIndex((x) => x.key === key))];
    const at = start && g ? g.stories.findIndex((s) => s.id === Number(start)) : -1;
    return at >= 0 ? at : firstUnseen(g);
  });
  const group = list[gi];
  // Your story going up: when it's done (or fails), yours here follow, but never under the one being
  // watched right now (that waits until you move on, so nothing restarts).
  const latest = useStories();
  useEffect(() => {
    const mineNow = latest.find((g) => g.mine);
    const at = list.findIndex((g) => g.mine);
    if (!mineNow || at < 0 || (from === 'profile' && !list[at].stories.some((x) => x.id < 0))) return;
    const showing = gi === at ? list[at].stories[si] : null;
    if (showing && showing.id < 0 && !mineNow.stories.some((x) => x.id === showing.id)) return;
    if (mineNow.stories.map((x) => x.id + ':' + x.uploading + ':' + x.failed).join() === list[at].stories.map((x) => x.id + ':' + x.uploading + ':' + x.failed).join()) return;
    setList((l) => l.map((g, i) => (i === at ? { ...g, stories: mineNow.stories } : g)));
  }, [latest, si, gi]); // eslint-disable-line react-hooks/exhaustive-deps
  const story: Story | undefined = group?.stories[si];
  // (The app's own account: what it may do about anyone's.)
  const [full, setFull] = useFullOf('story', story && !story.mine ? story.id : 0, true);
  const dropRef = useRef<() => void>(() => {});
  const fullMenu = useFullMenu({ kind: 'story', id: story?.id || 0, name: '', inside: true, done: (gone, now) => {
    if (!story) return; setFull(now); const id = story.id;
    if (gone) dropRef.current(); else setList((l) => l.map((g) => ({ ...g, stories: g.stories.map((x) => (x.id === id ? { ...x, hidden: Boolean(fullState(now)) } : x)) })));
  } });
  const track = story?.trackId ? catalog.byId(story.trackId) : undefined;
  // Its song: the one added to it, or the one heard in the video's own sound.
  const song = track || (story?.matchedTrackId ? catalog.byId(story.matchedTrackId) : originalTrack(story?.original));
  // A long video plays just the part its maker chose.
  const part = story?.kind === 'video' ? story.layout?.trim : undefined;
  const length = story ? (story.kind === 'video' ? Math.max(1, Math.min(61, part ? part.to - part.from : story.duration || 15)) : track ? 15 : 6) : 6;
  const patch = (id: number, change: (s: Story) => Story) => setList((l) => l.map((g) => ({ ...g, stories: g.stories.map((s) => (s.id === id ? change(s) : s)) })));

  const [held, setHeld] = useState(false);
  /** Its song's page, over it. */
  const [songPage, setSongPage] = useState(0);
  const toSound = (id: number) => { if (id) { Keyboard.dismiss(); setSongPage(id); } };
  const [typing, setTyping] = useState(false);
  // The keyboard is on screen until it has gone all the way down, a moment after the field is left.
  const [keys, setKeys] = useState(false); const writing = typing || keys;
  useEffect(() => { const on = () => setKeys(true); const subs = [Keyboard.addListener('keyboardWillShow', on), Keyboard.addListener('keyboardDidShow', on), Keyboard.addListener('keyboardDidHide', () => setKeys(false))]; return () => subs.forEach((s) => s.remove()); }, []);
  const [ready, setReady] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [highlightsOpen, setHighlightsOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [saidOpen, setSaidOpen] = useState(Boolean(comments));
  const openSaid = () => { if (story && story.id > 0) setSaidOpen(true); };
  const [ownMenu, setOwnMenu] = useState(false);
  const menuP = useSharedValue(0);
  useEffect(() => { menuP.value = ownMenu ? withSpring(1, { damping: 18, stiffness: 260, mass: 0.8 }) : 0; }, [ownMenu]); // eslint-disable-line react-hooks/exhaustive-deps
  const menuLook = useAnimatedStyle(() => ({
    opacity: Math.min(1, menuP.value * 1.6),
    transform: [{ translateX: (1 - menuP.value) * (rtl ? -100 : 100) }, { translateY: (1 - menuP.value) * 140 }, { scale: 0.25 + 0.75 * menuP.value }] as any,
  }));
  const [mentionOpen, setMentionOpen] = useState(false);
  const [sendTo, setSendTo] = useState<number[]>([]);
  const [reply, setReply] = useState('');
  const [asking, setAsking] = useState<{ sticker: number; prompt: string } | null>(null);
  const [answer, setAnswer] = useState('');
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState('');
  const [burst, setBurst] = useState<{ emoji: string; n: number } | null>(null);
  // Whose bar `progress` is: a story just opened starts empty, never with what's left of the one before.
  const progress = useSharedValue(0); const [bar] = useState(() => storyBar()); const barOf = useSharedValue(0);
  const drop = useSharedValue(0);
  const chromeOn = useSharedValue(1);
  const heart = useSharedValue(1);
  const input = useRef<any>(null);

  // What was done on others' stories, for their makers' numbers.
  const step = (what: Parameters<typeof noteStep>[1]) => { if (story && !story.mine) noteStep(story.id, what); };
  const leaving = useRef(false);
  const close = (why?: unknown) => { if (leaving.current) return; leaving.current = true; if (why !== 'end') step('exits'); goBack(); };
  // Nothing to show (its stories are gone, or the app was just started on it): it closes by itself.
  useEffect(() => { if (!story) close(); }, [!story]); // eslint-disable-line react-hooks/exhaustive-deps
  const goNext = () => {
    if (!group) return close();
    step(ended.current ? 'done' : 'forward'); ended.current = false;
    if (si < group.stories.length - 1) { setSi(si + 1); return; }
    if (gi < list.length - 1) { setGi(gi + 1); setSi(firstUnseen(list[gi + 1])); return; }
    close('end');
  };
  const ended = useRef(false);
  const goPrev = () => {
    step('back');
    if (si > 0) { setSi(si - 1); return; }
    if (gi > 0) { setGi(gi - 1); setSi(0); return; }
    restart();
  };
  // The first story again (a tap on the near side): the bar and the video both from the start.
  const restart = () => {
    step('replays');
    putBar(0);
    endedFor.current = 0;
    try {
      if (story?.kind === 'video') { video.currentTime = part?.from || 0; if (!stoppedRef.current) video.play(); }
      if (track?.audioUrl) sound.seekTo(story?.soundStart || 0);
    } catch { /* not ready */ }
    if (!stoppedRef.current) run();
  };
  const nextGroup = () => { step('next'); if (gi < list.length - 1) { setGi(gi + 1); setSi(firstUnseen(list[gi + 1])); } else close(); };
  const prevGroup = () => { if (gi > 0) { setGi(gi - 1); setSi(0); } };
  const nextRef = useRef(goNext);
  nextRef.current = goNext;
  // (Yours still going up too: it goes on behind.)
  const finished = () => { ended.current = true; nextRef.current(); };

  // The video, or the song over a photo (a video with a song plays the song, its own sound off; and
  // off too when its maker turned it off). From the phone when fetched ahead (opens at once).
  // Chosen once for each story: a copy that lands on the phone meanwhile doesn't swap what's playing. A second try
  // (`again`) is always from its address.
  const [tried, setTried] = useState(0); const again = Boolean(story) && tried === story!.id;
  const source = useMemo(() => (story?.kind !== 'video' ? null : again ? { own: false, from: story.media } : videoSource(story.media)), [story?.id, story?.media, story?.kind, again]);
  // A player of its own for each, so nothing of the one before is left in it.
  const video = useReleasingSharedObject(() => { const p = createVideoPlayer((source?.from ?? null) as any); p.loop = false; p.muted = Boolean(track) || Boolean(story?.videoMuted); p.timeUpdateEventInterval = 0.1; if (part) { try { p.currentTime = part.from; } catch { /* once it's in */ } } return p; }, [source]);
  // What the player says, and what it is right now (the news can come before anyone listens, or never).
  const [said, setSaid] = useState<{ video: unknown; status: string }>({ video: null, status: 'loading' });
  const status = said.video === video ? said : { status: 'loading' };
  const sound = useAudioPlayer(track?.audioUrl ? { uri: track.audioUrl } : null);
  // The app's own music stops for stories; out of the app, the story's song stops too.
  useEffect(() => { if (player.playing) player.hush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useQuietAway(sound);

  useEffect(() => { endedFor.current = 0; putBar(0); barOf.value = story?.id || 0; setReady(false); setTried(0); setReply(''); setAsking(null); }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (story?.kind === 'video' && status.status === 'readyToPlay') setReady(true); }, [status.status, video]); // eslint-disable-line react-hooks/exhaustive-deps
  // Starts at the chosen part's beginning.
  useEffect(() => { if (part && ready) { try { if (video.currentTime < part.from - 0.3) video.currentTime = part.from; } catch { /* not ready */ } } }, [ready, video]); // eslint-disable-line react-hooks/exhaustive-deps
  // While this one plays, the next ones come onto the phone.
  useEffect(() => {
    if (!group) return;
    const next = group.stories.slice(si + 1, si + 3).filter((s) => s.kind === 'video').map((s) => ({ url: s.media, until: keepUntil(s.at) }));
    if (next.length) keepAhead(next);
    if (si === 0) fetchAhead(list.slice(gi + 1, gi + 3), 2);
  }, [gi, si]); // eslint-disable-line react-hooks/exhaustive-deps
  // Still arriving after a moment: the cover stays and the bar at the top waits. Never a wheel.
  const [painted, setPainted] = useState(0);
  // (In case the phone doesn't say so.)
  useEffect(() => { if (!ready || story?.kind !== 'video') return; const id = story.id; const wait = setTimeout(() => setPainted(id), 500); return () => clearTimeout(wait); }, [ready, story?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!story) return;
    if (!story.mine && !story.seen) markSeen(story.id, account.token);
    if (track?.audioUrl) { try { sound.seekTo(story.soundStart || 0); } catch { /* not ready */ } }
  }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // How long each was on screen; all of it goes to the server when the viewer closes.
  useEffect(() => { stepsFor(account.token); return () => { setTimeout(sendSteps, 900); }; }, [account.token]);
  useEffect(() => {
    if (!story || story.mine) return;
    const id = story.id, from = Date.now();
    return () => noteSeconds(id, (Date.now() - from) / 1000);
  }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // A highlight opened: its ring goes quiet for you.
  useEffect(() => { if (group?.highlight && !group.mine) highlightSeen(group.highlight, account.token); }, [group?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Who saw yours, asked for as it plays, so Activity opens with the answer already there.
  useEffect(() => { if (story?.mine && story.id > 0 && !viewersKept.has(story.id)) viewersOfStory(story.id, account.token).catch(() => {}); }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(''), 1900); return () => clearTimeout(id); }, [toast]);

  const endedFor = useRef(0); const stoppedRef = useRef(true);
  const endOnce = () => { if (!story || endedFor.current === story.id) return; endedFor.current = story.id; finished(); };
  // A video says itself when it's over.
  const byItself = story?.kind === 'video';
  const putBar = (at: number) => { bar.put(at); cancelAnimation(progress); progress.value = at; };
  const run = (full = length) => {
    const { from, left } = bar.go(full);
    progress.value = from;
    progress.value = withTiming(1, { duration: left, easing: Easing.linear }, (done) => { if (done && !byItself) runOnJS(endOnce)(); });
  };
  // A video drives its own bar (where it really is, so the two never drift apart, and a replay starts
  // both from the beginning); it moves on when the part chosen (or the video) ends.
  useEffect(() => {
    if (story?.kind !== 'video') return;
    endedFor.current = 0;
    const from = part?.from || 0;
    const to = part?.to;
    const tick = video.addListener('timeUpdate', ({ currentTime }: { currentTime: number }) => {
      if (stoppedRef.current) return;
      let full = length;
      try { if (!to && video.duration > 0) full = video.duration - from; } catch { /* not known yet */ }
      const at = Math.max(0, Math.min(1, (currentTime - from) / Math.max(0.5, full)));
      // It runs by itself at an even pace; put right only when the video is really somewhere else.
      if (bar.off(at, full)) { putBar(at); run(full); }
      if (to && currentTime >= to - 0.08) endOnce();
    });
    const end = video.addListener('playToEnd', () => endOnce());
    return () => { tick.remove(); end.remove(); };
  }, [story?.id, length, video]); // eslint-disable-line react-hooks/exhaustive-deps
  // A video that stops to load mid-way holds the bar too (it carries on when it can play again).
  const buffering = story?.kind === 'video' && ready && status.status === 'loading';
  // Stopped by you, or by something open over it.
  const inFront = useIsFocused();
  const paused = !inFront || held || writing || viewersOpen || highlightsOpen || sendOpen || saidOpen || ownMenu || mentionOpen || Boolean(asking) || menu || fullMenu.open || Boolean(songPage);
  const stopped = paused || buffering || !ready;
  // The video plays from the start, without waiting to be ready: some only say they are once they're asked to play.
  useEffect(() => { if (story?.kind !== 'video') return; try { if (paused) video.pause(); else video.play(); } catch { /* being swapped */ } }, [paused, video]); // eslint-disable-line react-hooks/exhaustive-deps
  // Never stuck: from the phone, then from its address, then on to the next one; and each that didn't play is noted.
  const pausedRef = useRef(paused); pausedRef.current = paused;
  const photo = useRef('loading');
  useLayoutEffect(() => { photo.current = 'loading'; }, [story?.id, again]);
  useEffect(() => {
    if (!story) return;
    const film = story.kind === 'video'; const id = story.id; const url = story.media; let over = false;
    const watch = storyWatch(again ? 'retry' : film && source?.own ? 'phone' : 'link');
    let why = '';
    const look = () => {
      if (over) return;
      const now = Date.now(); const held = pausedRef.current || AppState.currentState !== 'active';
      let seen;
      try { seen = film ? { now, held, status: String(video.status), time: video.currentTime || 0, length: part ? part.to : video.duration || 0, playing: video.playing } : photo.current === 'ready' ? null : { now, held, status: photo.current, time: 0, playing: true }; } catch { return; }
      if (!seen) return;
      const say = watch(seen);
      if (film) { const is = say === 'ok' && seen.status !== 'readyToPlay' ? 'readyToPlay' : seen.status; setSaid((s) => (s.video === video && s.status === is ? s : { video, status: is })); }
      if (say === 'play') { try { video.play(); } catch { /* gone */ } }
      if (say !== 'again' && say !== 'next') return;
      over = true;
      // (Over without saying so is no fault.)
      if (say === 'next' && film && seen.length && seen.time >= seen.length - 0.4) { endOnce(); return; }
      if (isOnline()) reportError(`Story ${id} didn't play from ${again ? 'its address again' : source?.own ? 'the phone' : 'its address'}: ${why || seen.status} at ${seen.time.toFixed(1)}s`, { place: 'story' });
      if (say === 'again') { if (film) forgetFile(url); setReady(false); setTried(id); } else nextRef.current();
    };
    look();
    const news = film ? video.addListener('statusChange', (e: any) => { if (e?.error?.message) why = String(e.error.message).slice(0, 160); look(); }) : null;
    const clock = setInterval(look, 250);
    return () => { over = true; clearInterval(clock); news?.remove(); };
  }, [story?.id, video, again]); // eslint-disable-line react-hooks/exhaustive-deps
  stoppedRef.current = stopped;
  useEffect(() => {
    if (!story) return;
    try {
      if (stopped) {
        bar.hold(); cancelAnimation(progress);
        if (track?.audioUrl) sound.pause();
      } else {
        run();
        if (track?.audioUrl) sound.play();
      }
    } catch { /* the media is being swapped */ }
  }, [stopped, story?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Back from another app: it plays on.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || pausedRef.current || !story) return;
      setTimeout(() => { try { if (story.kind === 'video') video.play(); if (track?.audioUrl) sound.play(); } catch { /* gone */ } }, 150);
    });
    return () => sub.remove();
  }, [story?.id, track?.audioUrl]); // eslint-disable-line react-hooks/exhaustive-deps
  // Holding: the bars and buttons step aside so the picture is all there is.
  useEffect(() => { chromeOn.value = withTiming(held ? 0 : 1, { duration: held ? 260 : 160 }); }, [held]); // eslint-disable-line react-hooks/exhaustive-deps

  // Taps, holds and swipes on the story, on the UI thread like Instagram: tap a side to step, hold to
  // pause, drag sideways to turn to the next person (a cube that follows the finger), down to close,
  // up for who saw it (yours) or to reply (theirs).
  const dx = useSharedValue(0);
  const axis = useSharedValue(0);
  useLayoutEffect(() => { dx.value = 0; }, [gi]); // eslint-disable-line react-hooks/exhaustive-deps
  const forward = rtl ? 1 : -1; // the drag direction that means "next person"
  const hasNext = gi < list.length - 1, hasPrev = gi > 0;
  const stickerAt = useRef(0);
  const tapAt = (x: number) => {
    if (Date.now() - stickerAt.current < 450) return; const near = rtl ? x > width * 0.7 : x < width * 0.3; if (near) goPrev(); else goNext(); };
  const turnTo = (next: boolean) => { if (next) nextGroup(); else prevGroup(); };
  const swipeUp = () => { if (story?.mine) openViewers(); else if (story && story.replies !== false) input.current?.focus(); };
  const W = width;
  // With the keyboard up, or anything open over the story, a finger that lands on it does nothing to the story itself.
  const free = !(writing || viewersOpen || highlightsOpen || sendOpen || saidOpen || ownMenu || mentionOpen || asking || menu || fullMenu.open);
  // A keyboard that went without saying so (the app was left) doesn't keep the story still.
  useEffect(() => { if (!keys || typing || asking || sendOpen || mentionOpen) return; const id = setTimeout(() => setKeys(false), 900); return () => clearTimeout(id); }, [keys, typing, asking, sendOpen, mentionOpen]);
  const putAway = () => Keyboard.dismiss();
  const tapAway = Gesture.Tap().maxDuration(450).maxDistance(12).onEnd((_e, ok) => { if (ok) runOnJS(putAway)(); });
  const pullAway = Gesture.Pan().activeOffsetY([-9999, 12]).failOffsetX([-24, 24]).onStart(() => { runOnJS(putAway)(); });
  const pan = Gesture.Pan().enabled(free).activeOffsetX([-12, 12]).activeOffsetY([-12, 12])
    // A finger that began on the emoji slider moves only the slider.
    .onStart(() => { axis.value = sliding.value ? 3 : 0; })
    .onUpdate((e) => {
      if (axis.value === 3) return;
      if (!axis.value) {
        if (Math.max(Math.abs(e.translationX), Math.abs(e.translationY)) < 8) return;
        axis.value = Math.abs(e.translationX) > Math.abs(e.translationY) ? 1 : 2;
      }
      if (axis.value === 1) {
        const toNext = e.translationX * forward > 0;
        // Past the last person it gives a little (letting go there closes); before the first, too.
        dx.value = (toNext ? hasNext : hasPrev) ? e.translationX : e.translationX * 0.3;
      } else drop.value = e.translationY > 0 ? e.translationY : e.translationY * 0.25;
    })
    .onEnd((e) => {
      if (axis.value === 3) return;
      if (axis.value === 1) {
        const toNext = dx.value * forward > 0;
        const far = Math.abs(dx.value) > W * 0.25 || (Math.abs(e.velocityX) > 650 && e.velocityX * dx.value > 0);
        if (far && (toNext ? hasNext : hasPrev)) {
          dx.value = withTiming(Math.sign(dx.value) * W, { duration: 240, easing: Easing.out(Easing.cubic) }, (done) => { if (done) runOnJS(turnTo)(toNext); });
        } else if (far && toNext) { runOnJS(close)(); }
        else dx.value = withSpring(0, { damping: 20, stiffness: 220 });
        return;
      }
      if (e.translationY > 110 || (e.velocityY > 800 && e.translationY > 30)) { runOnJS(close)(); return; }
      if (e.translationY < -50 || e.velocityY < -700) runOnJS(swipeUp)();
      drop.value = withTiming(0, { duration: 180 });
    });
  const tap = Gesture.Tap().enabled(free).maxDuration(200).maxDistance(10).onEnd((e, ok) => { if (ok) runOnJS(tapAt)(e.absoluteX); });
  const hold = Gesture.LongPress().enabled(free).minDuration(200).maxDistance(4000)
    .onStart(() => { runOnJS(setHeld)(true); })
    .onFinalize(() => { runOnJS(setHeld)(false); });
  // Anywhere on the story, stickers too; a tap that lands on a sticker opens the sticker instead.
  const touches = Gesture.Simultaneous(hold, Gesture.Race(pan, tap));
  // The cube: this person turns away on one edge while the next turns in on the other.
  const cube = (side: 0 | 1 | -1) => () => {
    'worklet';
    const p = dx.value / W; // -1..1
    if (side === 0) {
      const edge = p < 0 ? W / 2 : -W / 2;
      return { transform: [{ perspective: 1100 }, { translateX: dx.value }, { translateX: edge }, { rotateY: p * 85 + 'deg' }, { translateX: -edge }] as any };
    }
    // side 1 sits to the right (shown while dragging left), -1 to the left.
    const shown = side === 1 ? p < 0 : p > 0;
    const q = side === 1 ? 1 + p : p - 1; // 0 when flat on screen
    const edge = side === 1 ? -W / 2 : W / 2;
    return { opacity: shown ? 1 : 0, transform: [{ perspective: 1100 }, { translateX: side * W + dx.value }, { translateX: edge }, { rotateY: q * 85 + 'deg' }, { translateX: -edge }] as any };
  };
  const curLook = useAnimatedStyle(cube(0));
  const rightLook = useAnimatedStyle(cube(1));
  const leftLook = useAnimatedStyle(cube(-1));

  const shownId = story?.id || 0;
  const fill = useAnimatedStyle(() => ({ width: `${barOf.value === shownId ? progress.value * 100 : 0}%` }), [shownId]);
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: Math.max(0, drop.value) }, { scale: 1 - Math.min(0.14, Math.max(0, drop.value) / 2200) }] as any }));
  const shell = useAnimatedStyle(() => ({ backgroundColor: drop.value > 1 ? 'transparent' : '#000' }));
  const behind = useAnimatedStyle(() => ({ opacity: 1 - Math.min(0.6, Math.max(0, drop.value) / 500) }));
  // 1 while who saw it is open (the story small in its row), 0 when it fills the screen.
  const vp = useSharedValue(0);
  const chrome = useAnimatedStyle(() => ({ opacity: chromeOn.value * Math.max(0, 1 - vp.value * 4) }));
  const chromeLow = useAnimatedStyle(() => ({ opacity: chromeOn.value * Math.max(0, 1 - vp.value * 4) * Math.max(0, 1 - Math.max(0, drop.value) / 60) }));
  const heartPop = useAnimatedStyle(() => ({ transform: [{ scale: heart.value }] }));

  const openViewers = () => { if (story && story.id > 0) { Keyboard.dismiss(); setViewersOpen(true); } };
  // Opening who saw it: the story shrinks from the whole screen into its card, in one move.
  useEffect(() => { vp.value = viewersOpen ? withTiming(1, { duration: 380, easing: Easing.bezier(0.22, 1, 0.36, 1) }) : 0; }, [viewersOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // Closing: the story grows back out of its place (a pull down does it too, following the finger).
  const shutViewers = () => setViewersOpen(false);
  const closeViewers = () => { vp.value = withTiming(0, { duration: 360, easing: Easing.bezier(0.22, 1, 0.36, 1) }, (done) => { if (done) runOnJS(shutViewers)(); }); };
  const viewersDrag = Gesture.Pan().activeOffsetY([-9999, 12]).failOffsetX([-20, 20])
    .onUpdate((e) => { vp.value = Math.max(0, Math.min(1, 1 - Math.max(0, e.translationY) / 420)); })
    .onEnd((e) => {
      if (e.translationY > 120 || e.velocityY > 800) vp.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }, (done) => { if (done) runOnJS(shutViewers)(); });
      else vp.value = withTiming(1, { duration: 200 });
    });
  const card = { left: (width - CARD.w) / 2, top: insets.top + CARD.top, k: CARD.w / width };
  const thumbLook = useAnimatedStyle(() => {
    const p = vp.value; const at = (a: number, b: number) => a + (b - a) * p;
    // Settled, the card there takes over.
    return { opacity: p >= 0.999 ? 0 : 1, left: at(0, card.left), top: at(0, card.top), width: at(width, CARD.w), height: at(height, CARD.h), borderRadius: at(0, CARD.round) };
  });
  // The part of it the card shows is the one that stays in sight.
  const insideLook = useAnimatedStyle(() => ({ transform: [{ translateY: -(frame.top * card.k + (frame.h * card.k - CARD.h) * CARD.from) * vp.value }, { scale: 1 - (1 - card.k) * vp.value }] as any }));
  const [myHighlights, setMyHighlights] = useState<Highlight[] | null>(null);
  const openHighlights = () => {
    if (!story || story.id < 0) return;
    setHighlightsOpen(true);
    const asArtist = account.asArtist && account.listener?.artist;
    highlightsOf(asArtist ? 'artist' : 'person', Number(asArtist ? account.listener?.artist?.id : account.listener?.id), account.token).then(setMyHighlights).catch(() => setMyHighlights([]));
  };
  const addTo = async (h: Highlight | null) => {
    if (!story) return;
    setHighlightsOpen(false);
    try {
      // A new one: its own page (name, cover, more stories), over the story.
      if (!h) { setHighlightsOpen(false); setTimeout(() => router.push({ pathname: '/highlight-edit' as any, params: { picks: String(story.id) } }), 200); return; }
      await changeHighlight(h.id, { add: [story.id] }, account.token);
      say(t('addedToHighlight'));
    } catch (problem: any) { say(problem?.message || t('somethingWrong')); }
  };
  // Send it to people in Messages (yours, or one that's for everyone), like Instagram's paper plane.
  const canSend = Boolean(story && story.id > 0 && (story.mine || (!story.closeFriends && !story.noSend)));
  const sendNow = async () => {
    if (!story || !sendTo.length) return;
    const to = sendTo;
    setSendOpen(false); setSendTo([]);
    if (Platform.OS === 'ios') require('../lib/haptics').notificationAsync(require('../lib/haptics').NotificationFeedbackType.Success).catch(() => {});
    say(t('sentToN', { n: to.length }));
    step('shares');
    sendStory(story.id, to, account.token).catch((problem: any) => say(problem?.message || t('somethingWrong')));
  };
  // Your story's More menu (like Instagram's): delete, archive, highlight, save, settings, replies.
  const fileOf = async (url: string, ext: string) => {
    if (/^file:/.test(url)) return url;
    const FS = require('expo-file-system/legacy');
    const to = FS.cacheDirectory + 'story-' + Date.now() + '.' + ext;
    return (await FS.downloadAsync(url, to)).uri as string;
  };
  /** Off this screen (deleted, archived, taken out): on to the one beside it, or close. */
  const dropFromList = (text?: string) => {
    if (!group || !story) return;
    if (text) say(text);
    if (group.stories.length <= 1) { setTimeout(close, text ? 700 : 0); return; }
    setList((l) => l.map((g) => (g.key === group.key ? { ...g, stories: g.stories.filter((x) => x.id !== story.id) } : g)));
    setSi(Math.max(0, Math.min(si, group.stories.length - 2)));
  };
  dropRef.current = () => dropFromList();
  /** Who your close friends are: to add someone or take them off. */
  const closeList = () => router.push({ pathname: '/story-settings', params: { page: 'close' } } as any);
  const ownAction = async (what: 'edit' | 'takeOut' | 'delete' | 'archive' | 'highlight' | 'save' | 'settings' | 'replies' | 'friends') => {
    setOwnMenu(false);
    if (!story || !group || (story.id < 0 && what !== 'delete')) return;
    if (what === 'delete') {
      // It waits while you're asked, so the one under your finger is the one that goes.
      setMenu(true);
      const ok = await ask(t('deleteStoryQ'), '', t('delete'), t('cancel'));
      setMenu(false);
      if (!ok) return;
      try { await deleteStory(story.id, account.token); } catch (e: any) { say(e?.message || t('somethingWrong')); return; }
      dropFromList();
      return;
    }
    if (what === 'archive') {
      try { await archiveStory(story.id, account.token); } catch (e: any) { say(e?.message || t('somethingWrong')); return; }
      dropFromList(t('storyArchived'));
      return;
    }
    if (what === 'highlight') { openHighlights(); return; }
    if (what === 'edit') { const id = group.highlight; close(); setTimeout(() => router.push({ pathname: '/highlight-edit' as any, params: { id: String(id) } }), 250); return; }
    if (what === 'takeOut') {
      if (!group.highlight) return;
      try { if (group.stories.length <= 1) await deleteHighlight(group.highlight, account.token); else await changeHighlight(group.highlight, { remove: [story.id] }, account.token); }
      catch (problem: any) { say(problem?.message || t('somethingWrong')); return; }
      dropFromList(t('takenOut'));
      return;
    }
    if (what === 'friends') { closeList(); return; }
    if (what === 'settings') { router.push({ pathname: '/story-settings', params: { page: 'story' } } as any); return; }
    if (what === 'replies') {
      const on = story.replies === false;
      patch(story.id, (x) => ({ ...x, replies: on }));
      changeStory(story.id, { allowReplies: on }, account.token).catch(() => patch(story.id, (x) => ({ ...x, replies: !on })));
      say(on ? t('repliesOnDone') : t('repliesOffDone'));
      return;
    }
    // Save: the photo or video to your phone's Photos.
    try {
      const ML = require('expo-media-library/legacy');
      const p = await ML.requestPermissionsAsync(true);
      if (!p.granted) { say(t('photoAccess')); return; }
      await ML.saveToLibraryAsync(await fileOf(story.media, story.kind === 'video' ? 'mp4' : 'jpg'));
      say(t('savedWord'));
    } catch (problem: any) { say(problem?.message || t('somethingWrong')); }
  };
  // Share on…: the phone's own share sheet with the photo or video itself.
  const shareOn = async () => {
    if (!story) return;
    if (viewersOpen) say(t('preparingWord'));
    setMenu(true);
    try {
      const file = await fileOf(story.media, story.kind === 'video' ? 'mp4' : 'jpg');
      await require('react-native').Share.share({ url: file });
    } catch { /* closed */ }
    setMenu(false);
  };
  const mentionSomeone = (p: { id: number; username: string; name: string }) => {
    if (!story || story.id < 0) return;
    setMentionOpen(false);
    const sticker = { type: 'mention', username: p.username, id: p.id, x: 0.5, y: 0.8, scale: 0.9 } as any;
    patch(story.id, (x) => ({ ...x, stickers: [...(x.stickers || []), sticker] }));
    // Said once it's really on the story; refused, it comes off again.
    changeStory(story.id, { mention: { id: p.id, username: p.username } }, account.token).then(() => say(t('mentionedWord')))
      .catch((problem: any) => { patch(story.id, (x) => ({ ...x, stickers: (x.stickers || []).filter((k) => k !== sticker) })); say(problem?.message || t('somethingWrong')); });
  };
  const openProfile = (p: { kind: 'person' | 'artist'; id: number }) => { step('profile'); close(); setTimeout(() => router.push({ pathname: '/wave-profile', params: { kind: p.kind, id: String(p.id) } }), 250); };
  /** Closes the stories, then goes there. */
  const leave = (then: () => void) => { close(); setTimeout(then, 250); };
  const say = (text: string) => setToast(text);

  const like = () => {
    if (!story || story.mine) return;
    const on = !story.liked;
    patch(story.id, (s) => ({ ...s, liked: on }));
    heart.value = withSequence(withSpring(1.35, { damping: 6, stiffness: 400 }), withSpring(1));
    if (Platform.OS === 'ios') require('../lib/haptics').impactAsync(require('../lib/haptics').ImpactFeedbackStyle.Light).catch(() => {});
    api(`/api/app/w/stories/${story.id}/like`, { method: 'POST', token: account.token, body: { on } }).catch(() => patch(story.id, (s) => ({ ...s, liked: !on })));
  };
  const react = (emoji: string) => {
    if (!story) return;
    Keyboard.dismiss(); setTyping(false);
    setBurst({ emoji, n: Date.now() });
    setTimeout(() => setBurst(null), 1400);
    api(`/api/app/w/stories/${story.id}/react`, { method: 'POST', token: account.token, body: { emoji } })
      .then(() => say(t('sentWord'))).catch((problem: any) => say(problem?.message || t('somethingWrong')));
  };
  const send = async () => {
    const text = reply.trim();
    if (!text || !story) return;
    setReply(''); Keyboard.dismiss(); setTyping(false);
    try {
      await api(`/api/app/w/stories/${story.id}/reply`, { method: 'POST', token: account.token, body: { text } });
      say(t('sentWord'));
    } catch (problem: any) { say(problem?.message || t('somethingWrong')); }
  };
  const vote = (sticker: number, option: number) => {
    if (!story || story.mine) return;
    const change = (fn: (k: any) => any) => patch(story.id, (x) => ({ ...x, stickers: (x.stickers || []).map((k, i) => (i === sticker ? fn(k) : k)) }));
    const before = story.stickers?.[sticker];
    change((k) => (k.type === 'poll' ? { ...k, voted: option, results: k.options.map((_: string, j: number) => (j === option ? 1 : 0)) } : { ...k, voted: option }));
    if (Platform.OS === 'ios') require('../lib/haptics').selectionAsync().catch(() => {});
    api<{ results?: number[]; answer?: number; average?: number; count?: number }>(`/api/app/w/stories/${story.id}/vote`, { method: 'POST', token: account.token, body: { sticker, option } })
      .then((r) => change((k) => ({ ...k, ...(r.results ? { results: r.results } : {}), ...(r.answer !== undefined ? { answer: r.answer } : {}), ...(r.count !== undefined ? { average: r.average, count: r.count } : {}) })))
      .catch((problem: any) => { change(() => before); say(problem?.message || t('somethingWrong')); });
  };
  const sendAnswer = async () => {
    const text = answer.trim();
    if (!text || !story || !asking) return;
    const at = asking.sticker;
    setAsking(null); setAnswer('');
    try {
      await api(`/api/app/w/stories/${story.id}/answer`, { method: 'POST', token: account.token, body: { sticker: at, text } });
      say(t('sentWord'));
    } catch (problem: any) { say(problem?.message || t('somethingWrong')); }
  };
  const openSticker = (i: number) => {
    const k = story?.stickers?.[i];
    if (!k) return;
    if (k.type === 'mention' && k.id) openProfile({ kind: 'person', id: k.id });
    else if (k.type === 'hashtag') { close(); setTimeout(() => router.push({ pathname: '/wave-tag', params: { tag: k.tag } }), 250); }
    else if (k.type === 'wave') { close(); setTimeout(() => router.push({ pathname: '/wave', params: { id: String(k.waveId) } }), 250); }
    else if (k.type === 'story') {
      // Their story, if it's still up.
      const id = k.storyId;
      setMenu(true);
      oneStory(id, account.token).then((g) => { setMenu(false); if (!g) { say(t('storyGone')); return; } handStories([g]); leave(() => router.push({ pathname: '/story', params: { key: g.key, from: 'profile', start: String(id) } })); });
    }
    else if (k.type === 'add' && k.chain) { close(); setTimeout(() => router.push({ pathname: '/story-chain' as any, params: { id: String(k.chain) } }), 250); }
    else if (k.type === 'music') toSound(Number(k.trackId));
    else if (k.type === 'link') {
      setMenu(true);
      Alert.alert(t('openLinkQ'), k.url, [
        { text: t('cancel'), style: 'cancel', onPress: () => setMenu(false) },
        { text: t('openWord'), onPress: () => { setMenu(false); step('link'); Linking.openURL(k.url).catch(() => {}); } },
      ]);
    }
  };

  const more = () => {
    const extra = fullMenu.items(full);
    if (!story || !group || (story.id < 0 && !story.mine)) return;
    setMenu(true);
    const done = () => setMenu(false);
    if (story.mine) {
      Alert.alert(t('yourStory'), undefined, [
        { text: t('deleteStory'), style: 'default', onPress: async () => { done(); try { await deleteStory(story.id, account.token); } catch (e: any) { say(e?.message || t('somethingWrong')); return; } dropFromList(); } },
        { text: t('storySettings'), onPress: () => { done(); router.push({ pathname: '/story-settings', params: { page: 'story' } } as any); } },
        { text: t('cancel'), style: 'cancel', onPress: done },
      ]);
      return;
    }
    const muted = Boolean(group.muted);
    Alert.alert(group.owner.name, undefined, [
      ...extra.map((x) => ({ text: x.label, ...(x.danger ? { style: 'default' as const } : {}), onPress: () => { done(); if (x.icon === 'create-outline') { close(); setTimeout(x.onPress, 250); } else x.onPress(); } })),
      { text: muted ? t('unmuteStories') : t('muteStories'), onPress: () => {
        done();
        setList((l) => l.map((g) => (g.key === group.key ? { ...g, muted: !muted } : g)));
        api(`/api/app/w/stories/mute/${group.key}`, { method: muted ? 'DELETE' : 'POST', token: account.token }).then(() => say(muted ? t('storiesUnmuted') : t('storiesMuted', { name: group.owner.name })))
          .catch((problem: any) => { setList((l) => l.map((g) => (g.key === group.key ? { ...g, muted } : g))); say(problem?.message || t('somethingWrong')); });
      } },
      { text: t('reportWave'), style: 'default', onPress: () => {
        Alert.alert(t('reportWhat'), undefined, [
          ...([['spam', t('reportSpam')], ['nudity', t('reportNudity')], ['abuse', t('reportAbuse')], ['violence', t('reportViolence')], ['other', t('reportOther')]] as const).map(([reason, label]) => ({
            text: label, onPress: () => { done(); api(`/api/app/w/stories/${story.id}/report`, { method: 'POST', token: account.token, body: { reason } }).then(() => say(t('reportSent')), (e: any) => say(e?.message || t('somethingWrong'))); },
          })),
          { text: t('cancel'), style: 'cancel' as const, onPress: done },
        ]);
      } },
      { text: t('cancel'), style: 'cancel', onPress: done },
    ]);
  };

  if (!group || !story) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const enlarged = Math.max(1, story.layout?.scale || 1);
  const whole = { position: 'absolute' as const, top: 0, left: 0, width: frame.w, height: frame.h };
  const face = { name: group.owner.name, avatar: group.owner.avatar };
  const canReply = !story.mine && story.replies !== false;
  // One still going up, or that couldn't: deleted from here.
  const trash = <Press onPress={() => ownAction('delete')} hitSlop={10} scaleTo={0.9} accessibilityLabel={t('deleteStory')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="trash-outline" size={23} color="#fff" /></Press>;
  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }, behind]} />
      <Animated.View style={[{ flex: 1 }, sheet]}>
      {/* The people either side, turning in as you drag. */}
      {[{ side: 1 as const, g: rtl ? list[gi - 1] : list[gi + 1], look: rightLook }, { side: -1 as const, g: rtl ? list[gi + 1] : list[gi - 1], look: leftLook }].map(({ side, g, look }) => g ? (
        <Animated.View key={'n' + side} pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, width, height, backgroundColor: '#000' }, look]}>
          <Neighbour group={g} top={insets.top} frame={frame} width={width} height={height} dir={dir} />
        </Animated.View>
      ) : null)}
      <Animated.View style={[{ position: 'absolute', overflow: 'hidden' }, thumbLook]}>
      <Animated.View style={[{ width, height, transformOrigin: 'top left' }, insideLook]}>
      <Animated.View style={[{ flex: 1 }, curLook, shell]}>
        {/* The story, in its frame. */}
        <GestureDetector gesture={touches}>
        <Animated.View collapsable={false} style={{ position: 'absolute', top: 0, left: 0, width, height, overflow: 'hidden', backgroundColor: '#000' }}>
          <View collapsable={false} pointerEvents="box-none" style={framed(frame)}>
            {/* What's behind the picture, then the picture where its maker put it. */}
            <StoryBackdrop layout={story.layout} still={story.poster || (story.kind === 'photo' ? story.media : null)} />
            <View pointerEvents="none" style={whole}>
            <View style={placedBox(story.layout, frame.w, frame.h)}>
              {story.kind === 'video' ? (
                <>
                  <VideoView allowsVideoFrameAnalysis={false} player={video} style={{ flex: 1 }} contentFit="cover" nativeControls={false} allowsPictureInPicture={false}  onFirstFrameRender={() => setPainted(story.id)} />
                  {/* The cover stays over it until the video's own first picture is there. */}
                  {story.poster && painted !== story.id ? <SharpImage zoom={enlarged} source={{ uri: story.poster }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" cachePolicy="memory-disk" /> : null}
                </>
              ) : <SharpImage zoom={enlarged} key={again ? 'again' : 'first'} source={{ uri: story.media }} style={{ flex: 1 }} contentFit="cover" cachePolicy={again ? 'none' : 'memory-disk'} onLoad={() => { photo.current = 'ready'; setReady(true); }} onError={() => { if (photo.current !== 'ready') photo.current = 'error'; }} />}
            </View>
            </View>
            <FilterTint filter={story.filter} />
          {/* Soft shades under the words, so they read on a white one too. */}
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, chrome]}>
            <LinearGradient colors={SHADE} locations={[0, 0.45, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 118 }} />
            {story.caption || story.comment ? <LinearGradient colors={SHADE} locations={[0, 0.45, 1]} start={{ x: 0, y: 1 }} end={{ x: 0, y: 0 }} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: Math.round(frame.h * 0.25) }} /> : null}
          </Animated.View>
          {story.drawing ? <SharpImage zoom={1} pointerEvents="none" source={{ uri: story.drawing }} style={whole} contentFit="fill" cachePolicy="memory-disk" /> : null}
          <View pointerEvents="box-none" onTouchStart={() => { stickerAt.current = Date.now(); }} style={whole}>
          <StoryLayers overlays={story.overlays} stickers={story.stickers} w={frame.w} h={frame.h} k={frame.k} face={face}
            onVote={story.mine ? undefined : vote} onAsk={story.mine ? undefined : (i) => { const k = story.stickers?.[i]; if (k?.type === 'question') setAsking({ sticker: i, prompt: k.prompt }); }}
            onOpen={openSticker} />
          </View>
          {/* The last thing said under it, or the words it went up with. */}
          <Animated.View pointerEvents="box-none" style={[whole, chrome]}><StorySaid story={story} owner={group.owner} onPress={openSaid} onTouchStart={() => { stickerAt.current = Date.now(); }} /></Animated.View>
          {/* You're in it: share it to your own story, like Instagram. */}
          {!story.mine && !typing && !story.closeFriends && !story.noReshare && (story.stickers || []).some((k) => k.type === 'mention' && k.id === account.listener?.id) && Date.now() - Date.parse(story.at) < 864e5 ? (
            <Animated.View pointerEvents="box-none" onTouchStart={() => { stickerAt.current = Date.now(); }} style={[{ position: 'absolute', left: 0, right: 0, bottom: story.caption || story.comment ? 62 : 18, alignItems: 'center' }, chrome]}>
              <Press onPress={() => { const s = story; leave(() => router.push({ pathname: '/story-create', params: { story: String(s.id), cover: s.poster || (s.kind === 'photo' ? s.media : ''), by: group.owner.username || group.owner.name } })); }} scaleTo={0.96}
                style={{ flexDirection: dir, alignItems: 'center', gap: 8, height: 42, paddingHorizontal: 18, borderRadius: 21, backgroundColor: '#fff' }}>
                <Icon name="add-circle-outline" size={19} color="#000" /><T weight="bold" size={14} style={{ color: '#000' }}>{t('addToYourStory')}</T>
              </Press>
            </Animated.View>
          ) : null}
          </View>
          {/* Dark under the quick reactions, while the reply box is open and empty. */}
          {typing && !reply.trim() ? <Animated.View pointerEvents="none" entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' }} /> : null}
          {burst ? (
            <Animated.View key={burst.n} entering={ZoomIn.springify()} exiting={FadeOut.duration(300)} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '36%', alignItems: 'center' }}>
              <T size={96}>{burst.emoji}</T>
            </Animated.View>
          ) : null}
          {toast ? (
            <View pointerEvents="none" style={{ position: 'absolute', bottom: foot + 76, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.75)' }}>
              <T weight="bold" size={14} style={{ color: '#fff' }}>{toast}</T>
            </View>
          ) : null}
        </Animated.View>
        </GestureDetector>

        {/* Top: a bar per story, then who posted it. */}
        <OverPicture value>
        <Animated.View pointerEvents={held ? 'none' : 'box-none'} style={[{ position: 'absolute', top: insets.top + 6, left: 14, right: 14, gap: 12 }, chrome]}>
          <View style={{ flexDirection: dir, gap: group.stories.length > 20 ? 2 : 5 }}>
            {group.stories.map((s, i) => (
              <View key={s.id} style={[{ flex: 1, height: 3.5, borderRadius: 3 }, BAR_LIFT]}><View style={{ flex: 1, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden', alignItems: rtl ? 'flex-end' : 'flex-start' }}>
                {i < si ? <View style={{ width: '100%', height: '100%', backgroundColor: '#fff' }} /> : i === si ? <Animated.View style={[{ height: '100%', backgroundColor: '#fff' }, fill]} /> : null}
              </View></View>
            ))}
          </View>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 16 }}>
            <Press onPress={() => { const o = group.owner; openProfile(o.artistId ? { kind: 'artist', id: o.artistId } : { kind: 'person', id: o.id }); }} style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 10 }}>
              <Ringed name={group.owner.name} uri={group.owner.avatar || undefined} gap={3} who={group.highlight ? undefined : group.owner.id} />
              <View style={{ flexShrink: 1 }}>
                <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
                  <T weight="bold" size={16} numberOfLines={1} style={{ color: '#fff', flexShrink: 1, letterSpacing: tight(group.owner.name, -0.3) }}>{group.owner.name}</T>
                  {group.owner.verified ? <VerifiedBadge of={group.owner} tone={group.owner.verified} size={17} owner={group.owner.owner} /> : null}
                  {story.mine && !group.highlight ? <T weight="medium" size={14.5} style={{ color: 'rgba(255,255,255,0.7)', marginHorizontal: 3 }}>{ago(story.at)}</T> : null}
                </View>
                {group.highlight ? <T weight="semi" size={13.5} numberOfLines={1} style={{ color: 'rgba(255,255,255,0.82)', textAlign: rtl ? 'right' : 'left' }}>{t('highlightWord') + ' · ' + ago(story.at)}</T>
                  : !story.mine ? <T weight="medium" size={13.5} numberOfLines={1} style={{ color: 'rgba(255,255,255,0.82)', textAlign: rtl ? 'right' : 'left' }}>{Date.now() - Date.parse(story.at) < 6e4 ? ago(story.at) : t('agoLong', { t: ago(story.at) })}</T> : null}
              </View>
            </Press>
            {story.closeFriends ? (
              <Press disabled={!story.mine} onPress={closeList} hitSlop={8} scaleTo={0.95} accessibilityLabel={t('closeFriends')}>
                <Glass light scheme="dark" radius={14} style={{ flexDirection: dir, alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 28 }}>
                  <Icon name="star" size={11} color="#fff" />
                  <T weight="bold" size={11.5} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 4 }}>{t('closeFriends')}</T>
                </Glass>
              </Press>
            ) : null}
            {story.hidden ? <Icon name="eye-off-outline" size={20} color="#fff" /> : null}
            {!story.mine ? <Press onPress={more} hitSlop={10} accessibilityLabel={t('more')}><Icon name="w-more" size={28} color="#fff" /></Press> : null}
            {song ? <SongMark cover={song.cover} label={song.id < 0 ? t('originalSoundBy', { name: song.title }) : apart(song.title) + ' · ' + apart(catalog.artistOf(song).name)} onPress={() => toSound(song.id)} /> : null}
            <Press onPress={close} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="w-close-b" size={27} color="#fff" /></Press>
          </View>
        </Animated.View>

        </OverPicture>

        {/* While the keyboard is up this lies over the story: a tap or a pull down only puts it away. */}
        {writing ? (
          <GestureDetector gesture={pullAway}>
            {/* (In a browser the press itself would take the field's focus, and the reactions with it, before it lands.) */}
            <View collapsable={false} {...(Platform.OS === 'web' ? { onMouseDown: (e: any) => e.preventDefault() } as any : {})} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
              <GestureDetector gesture={tapAway}><View collapsable={false} accessible accessibilityRole="button" accessibilityLabel={t('closeWord')} onAccessibilityTap={putAway} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /></GestureDetector>
              {/* Quick reactions while the reply box is open and empty. */}
              {typing && !reply.trim() ? (
                <Animated.View pointerEvents="box-none" entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={{ paddingTop: Math.max(insets.top + 80, height * 0.317), paddingHorizontal: 26 }}>
                  {[QUICK.slice(0, 4), QUICK.slice(4)].map((line, i) => <View key={i} pointerEvents="box-none" style={{ flexDirection: 'row', justifyContent: 'space-around', marginBottom: 22 }}>{line.map((e) => <Press key={e} onPress={() => react(e)} scaleTo={0.8} accessibilityLabel={e} style={{ width: 64, alignItems: 'center' }}><T maxFontSizeMultiplier={1} style={{ fontSize: height < 700 ? 40 : 48, lineHeight: height < 700 ? 48 : 58 }}>{e}</T></Press>)}</View>)}
                </Animated.View>
              ) : null}
            </View>
          </GestureDetector>
        ) : null}

        {/* Under the story: a reply, a heart, and reactions; on yours, who saw it. */}
        <OverPicture value>
        <KeyboardSpace pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
          <Animated.View style={[{ paddingBottom: typing ? 8 : foot }, chromeLow]}>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: typing ? 9 : 17, paddingHorizontal: typing ? 14 : 18, height: 54 }}>
              {story.mine && story.uploading && goingUp(story.id) ? (
                // Still going up (playing from the phone meanwhile), like Instagram's "Uploading…".
                <View style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 10 }}>
                  <ActivityIndicator color="#fff" size="small" />
                  <T weight="bold" size={14} style={{ color: '#fff' }}>{t('uploadingWord')}</T>
                  <View style={{ flex: 1 }} />{trash}
                </View>
              ) : story.mine && story.failed ? (
                <View style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 10 }}>
                <Press onPress={() => { retryStories(); patch(story.id, (s) => ({ ...s, failed: false, uploading: true })); }} style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 10 }} accessibilityLabel={t('tapToRetry')}>
                  <Icon name="alert-circle" size={22} color="#fff" />
                  <T weight="bold" size={14} style={{ color: '#fff' }}>{t('couldntUploadRetry')}</T>
                </Press>
                {trash}
                </View>
              ) : story.mine ? (
                // Yours: who saw it (the last faces and how many), share, mention, more, send.
                <View style={{ flex: 1, flexDirection: dir, alignItems: 'center' }}>
                  <Press onPress={openViewers} scaleTo={0.94} hitSlop={8} accessibilityLabel={t('activityWord')} style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
                    {(story.viewers || []).length ? (
                      <View style={{ flexDirection: 'row' }}>{(story.viewers || []).slice(0, 3).map((v, i) => <View key={i} style={{ marginLeft: i ? -14 : 0 }}><Ringed name={v.name} uri={v.avatar || undefined} size={40} line={2.5} /></View>)}</View>
                    ) : <Icon name="w-eye" size={30} color="#fff" />}
                    <T weight="bold" size={19} style={{ color: '#fff' }}>{compact(story.views || 0)}</T>
                  </Press>
                  <View style={{ flex: 1 }} />
                  <View style={{ flexDirection: dir, gap: 24 }}>
                    {([
                      ['w-at', t('mentionWord'), () => setMentionOpen(true)],
                      ['w-more', t('more'), () => setOwnMenu(true)],
                      ['w-plane', t('send'), () => setSendOpen(true)],
                    ] as const).map(([icon, label, on]) => <Press key={label} onPress={on} scaleTo={0.88} hitSlop={10} accessibilityLabel={label}><Icon name={icon} size={30} color="#fff" /></Press>)}
                  </View>
                </View>
              ) : canReply ? (
                <TextInput ref={input} value={reply} onChangeText={setReply} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} placeholder={t('replyToWho', { name: apart(group.owner.name) })}
                  placeholderTextColor={typing ? '#8A8D95' : 'rgba(255,255,255,0.9)'} returnKeyType="send" onSubmitEditing={send} maxLength={500}
                  style={{ flex: 1, minWidth: 0, height: 54, borderRadius: 27, borderWidth: 2, borderColor: typing ? '#fff' : 'rgba(255,255,255,0.6)', backgroundColor: typing ? '#fff' : 'transparent', paddingHorizontal: 18, paddingVertical: 0, color: typing ? '#000' : '#fff', ...font.semi, fontSize: 16.5, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
              ) : <T size={13} style={{ flex: 1, color: 'rgba(255,255,255,0.6)', textAlign: rtl ? 'right' : 'left' }}>{t('repliesOff')}</T>}
              {!story.mine && !typing && !reply.trim() ? (
                <Press onPress={like} hitSlop={8} scaleTo={0.85} accessibilityLabel={t('likeWord')}>
                  <Animated.View style={heartPop}><Icon name={story.liked ? 'w-heart-on' : 'w-heart'} size={32} color={story.liked ? colors.brandOver : '#fff'} /></Animated.View>
                </Press>
              ) : null}
              {!story.mine && !typing && !reply.trim() && story.id > 0 && story.replies !== false ? (
                <Press onPress={openSaid} hitSlop={8} scaleTo={0.85} accessibilityLabel={t('commentsWord')}><Icon name="w-comment" size={30} color="#fff" /></Press>
              ) : null}
              {canReply && (typing || reply.trim()) ? <Press onPress={send} hitSlop={4} scaleTo={0.92} accessibilityLabel={t('send')} style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Icon name="w-plane" size={25} color="#000" /></Press> : null}
              {!typing && !reply.trim() && canSend && !story.mine ? (
                <Press onPress={() => setSendOpen(true)} hitSlop={8} scaleTo={0.85} accessibilityLabel={t('sendStoryTo')}>
                  <Icon name="w-plane" size={30} color="#fff" />
                </Press>
              ) : null}
            </View>
          </Animated.View>
        </KeyboardSpace>
        </OverPicture>
      </Animated.View>
      </Animated.View>
      </Animated.View>
      </Animated.View>

      {/* Answering their question sticker. */}
      {asking ? (
        <KeyboardSpace style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', paddingHorizontal: 30 }}>
          <Press onPress={() => { setAsking(null); setAnswer(''); }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} accessibilityLabel={t('closeWord')}><View /></Press>
          <Animated.View entering={ZoomIn.duration(180)} style={{ borderRadius: 18, backgroundColor: '#fff', overflow: 'hidden' }}>
            <View style={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 12, alignItems: 'center', gap: 8 }}>
              <Avatar name={face.name} uri={face.avatar || undefined} size={36} />
              <T weight="bold" size={17} style={{ color: '#111', textAlign: 'center' }}>{asking.prompt}</T>
            </View>
            <TextInput autoFocus value={answer} onChangeText={setAnswer} placeholder={t('typeSomething')} placeholderTextColor="#9b9b9b" multiline maxLength={300}
              style={{ marginHorizontal: 12, minHeight: 46, borderRadius: 12, backgroundColor: '#f1f1f1', paddingHorizontal: 14, paddingVertical: 12, color: '#111', fontSize: 15, textAlign: rtl ? 'right' : 'left' }} />
            <Press onPress={sendAnswer} disabled={!answer.trim()} style={{ margin: 12, height: 44, borderRadius: 22, backgroundColor: answer.trim() ? '#111' : '#b9b9bd', alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={15} style={{ color: '#fff' }}>{t('send')}</T>
            </Press>
          </Animated.View>
        </KeyboardSpace>
      ) : null}

      {/* Your story's likes float up from Activity, like Instagram's. */}
      {story.mine && (story.likes || 0) > 0 && !viewersOpen ? <FloatingHearts key={'h' + story.id} count={Math.max(story.likes || 0, Math.min(8, (story.likes || 0) * 2))} faces={story.likers || []} left={rtl ? width - 52 : 22} bottom={foot + 30} /> : null}
      {saidOpen ? <StoryComments key={'c' + story.id} story={story} owner={group.owner} onClose={() => setSaidOpen(false)} onSaid={(id, n, last) => patch(id, (x) => ({ ...x, comments: n, comment: last }))}
        onProfile={(id, artistId) => leave(() => router.push({ pathname: '/wave-profile', params: artistId ? { kind: 'artist', id: String(artistId) } : { kind: 'person', id: String(id) } }))} /> : null}
      {fullMenu.sheet}
      {ownMenu ? (
        <>
          <Press onPress={() => setOwnMenu(false)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} accessibilityLabel={t('closeWord')}><View /></Press>
          {/* Apple's glass menu, growing out of the More button like Instagram's. */}
          <Animated.View style={[{ position: 'absolute', bottom: foot + 62, [rtl ? 'left' : 'right']: 10, width: 254 }, menuLook]}>
            <Glass scheme="dark" radius={22} intensity={60} style={{ paddingVertical: 6 }}>
              {([
                ['trash-outline', t('deleteStory'), 'delete'],
                ...(group.highlight ? [['remove-circle-outline', t('takeOutOfHighlight'), 'takeOut'], ['create-outline', t('editHighlight'), 'edit']] as const : [...(Date.now() - Date.parse(story.at) < 864e5 ? [['time-outline', t('archiveWord'), 'archive']] as const : []), ['heart-circle-outline', t('highlightWord'), 'highlight']] as const),
                ['download-outline', t('saveDots'), 'save'],
                ...(story.closeFriends ? [['star-outline', t('closeFriends'), 'friends']] as const : []),
                ['settings-outline', t('storySettings'), 'settings'],
                [story.replies === false ? 'chatbubble-outline' : 'chatbubble-ellipses-outline', story.replies === false ? t('turnOnReplies') : t('turnOffReplies'), 'replies'],
              ] as const).map(([icon, label, what]) => (
                <Press key={what} onPress={() => ownAction(what)} scaleTo={0.97} style={{ flexDirection: dir, alignItems: 'center', gap: 14, paddingHorizontal: 18, height: 46 }}>
                  <Icon name={icon} size={21} color="#fff" />
                  <T size={16} style={{ color: '#fff' }}>{label}</T>
                </Press>
              ))}
            </Glass>
          </Animated.View>
        </>
      ) : null}
      <DragSheet visible={mentionOpen} onClose={() => setMentionOpen(false)} header={<T weight="bold" size={16} style={{ textAlign: 'center', paddingBottom: 10, paddingTop: 4 }}>{t('mentionWord')}</T>}>
        {mentionOpen ? <SendToPeople chosen={[]} onToggle={(p) => mentionSomeone(p)} action={(p) => (
          <Press onPress={() => mentionSomeone(p)} scaleTo={0.94} style={{ height: 32, paddingHorizontal: 14, borderRadius: 9, justifyContent: 'center', backgroundColor: colors.solid }}>
            <T weight="bold" size={13} style={{ color: colors.solidText }}>@</T>
          </Press>
        )} /> : null}
      </DragSheet>
      <DragSheet visible={sendOpen} onClose={() => { setSendOpen(false); setSendTo([]); }} header={(
        <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 10 }}>
          <T weight="bold" size={16} style={{ flex: 1 }}>{t('sendStoryTo')}</T>
          <Press onPress={sendNow} disabled={!sendTo.length} scaleTo={0.94} style={{ paddingHorizontal: 18, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: colors.solid, opacity: sendTo.length ? 1 : 0.35 }}>
            <T weight="bold" size={14} style={{ color: colors.solidText }}>{sendTo.length > 1 ? t('send') + ' (' + sendTo.length + ')' : t('send')}</T>
          </Press>
        </View>
      )}>
        {sendOpen ? <SendToPeople chosen={sendTo} onToggle={(p) => setSendTo((x) => (x.includes(p.id) ? x.filter((i) => i !== p.id) : [...x, p.id].slice(0, 32)))} /> : null}
      </DragSheet>
      <DragSheet visible={highlightsOpen} onClose={() => setHighlightsOpen(false)} header={<T weight="bold" size={16} style={{ textAlign: 'center', paddingTop: 4 }}>{t('addToHighlight')}</T>}>
        <RowScroll contentContainerStyle={{ flexDirection: dir, minWidth: width - 20, gap: 14, paddingHorizontal: 18, paddingVertical: 14 }}>
          <Press onPress={() => addTo(null)} style={{ alignItems: 'center', gap: 6, width: 70 }} accessibilityLabel={t('newHighlight')}>
            <View style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 1, borderColor: '#999', alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={28} /></View>
            <T size={12}>{t('newWord')}</T>
          </Press>
          {(myHighlights || []).map((h) => (
            <Press key={h.id} onPress={() => addTo(h)} style={{ alignItems: 'center', gap: 6, width: 70 }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, overflow: 'hidden', backgroundColor: '#333' }}>{h.cover ? <Image source={smallPicture(h.cover)} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}</View>
              <T size={12} numberOfLines={1}>{h.title || ' '}</T>
            </Press>
          ))}
          {!myHighlights ? <ActivityIndicator /> : null}
        </RowScroll>
      </DragSheet>
      {/* Who saw it, and its numbers. */}
      {viewersOpen ? (
        <StoryActivity stories={group.stories} si={si} open={vp} drag={viewersDrag} onPick={setSi} onClose={closeViewers} say={say}
          onCounts={(id, views, likes, viewers) => patch(id, (x) => ({ ...x, views, likes, viewers }))}
          onSettings={() => router.push({ pathname: '/story-settings', params: { page: 'story' } } as any)}
          onHighlight={openHighlights} onDelete={() => ownAction('delete')} onSend={() => setSendOpen(true)} onShare={shareOn}
          onProfile={(id) => leave(() => router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(id) } }))} onChat={(id) => leave(() => router.push({ pathname: '/chat', params: { id: String(id) } }))} />
      ) : null}
      {viewersOpen && toast ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: insets.bottom + 60, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18, backgroundColor: 'rgba(60,60,64,0.96)' }}>
          <T weight="bold" size={14} style={{ color: '#fff' }}>{toast}</T>
        </View>
      ) : null}
      {songPage ? <SoundOver id={songPage} onClose={() => { if (player.playing) player.hush(); setSongPage(0); }} /> : null}
    </View>
  );
}

/** A picture with a white line round it; `who`: their green dot in it, while they're here. */
function Ringed({ name, uri, size = 42, line = 2, gap = 0, who }: { name: string; uri?: string; size?: number; line?: number; gap?: number; who?: number }) {
  const here = useHere(who); const all = size + line * 2;
  return <View style={{ width: all, height: all, alignItems: 'center', justifyContent: 'center' }}><Avatar name={name} uri={uri} size={size - gap * 2} /><Ring box={all} line={line} color="#fff" here={here} /></View>;
}

/** Where a story stands on the screen: under the clock, its corners rounded. */
const framed = (f: { top: number; w: number; h: number }) => ({ position: 'absolute' as const, top: f.top, left: 0, width: f.w, height: f.h, borderRadius: 10, overflow: 'hidden' as const, backgroundColor: '#111' });

/** The next (or last) person, as they'll open: their first story you haven't seen, and who they are. */
function Neighbour({ group, top, frame, width, height, dir }: { group: StoryGroup; top: number; frame: { top: number; w: number; h: number }; width: number; height: number; dir: 'row' | 'row-reverse' }) {
  const first = group.stories.find((s) => !s.seen && !s.mine) || group.stories[0];
  const still = first ? (first.kind === 'photo' ? first.media : first.poster) : '';
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, width, height, overflow: 'hidden', backgroundColor: '#000' }}>
      <View style={framed(frame)}>
        <StoryBackdrop layout={first?.layout} />
        {still ? <View style={placedBox(first?.layout, frame.w, frame.h)}><Image source={{ uri: still }} style={{ flex: 1 }} contentFit="cover" cachePolicy="memory-disk" /></View> : null}
      </View>
      <View style={{ position: 'absolute', top: top + 21.5, left: 14, right: 14, flexDirection: dir, alignItems: 'center', gap: 10 }}>
        <Ringed name={group.owner.name} uri={group.owner.avatar || undefined} gap={3} who={group.highlight ? undefined : group.owner.id} />
        <T weight="bold" size={16} numberOfLines={1} style={{ color: '#fff' }}>{group.owner.name}</T>
      </View>
    </View>
  );
}

/** The story's song: its cover, with a note over the corner. Opens its page. */
function SongMark({ cover, label, onPress }: { cover?: string; label: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} hitSlop={10} accessibilityLabel={label} style={{ width: 28, height: 28 }}>
      <Animated.View entering={FadeIn.duration(220)} style={{ width: 26, height: 26 }}>
        <Image source={cover ? { uri: smallCover(cover) } : require('../../assets/vinyl.png')} style={{ width: 26, height: 26, borderRadius: 6, backgroundColor: '#333' }} contentFit="cover" />
        <View style={{ position: 'absolute', right: -7, bottom: -7, opacity: 0.55 }}><Icon name="musical-notes" size={20} color="#000" /></View>
        <View style={{ position: 'absolute', right: -5.5, bottom: -5.5 }}><Icon name="musical-notes" size={17} color="#fff" /></View>
      </Animated.View>
    </Press>
  );
}
