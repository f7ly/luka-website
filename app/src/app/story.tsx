// Watching stories, like Instagram: one person at a time, a bar per story at the top filling as it
// plays. Tap the far side for the next one, the near side for the one before, hold to pause (the
// bars and buttons step aside), swipe sideways for the next person, swipe down to close. On others'
// stories: a heart, quick reactions and replies (to Messages, if they take replies), polls to vote
// on, questions to answer, mentions, links and songs to open, mute and report. On yours: who saw it
// (hearts and reactions first) and a way to delete it.
import { useAudioPlayer } from 'expo-audio';
import { useEvent } from 'expo';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Keyboard, Linking, Platform, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { KeyboardSpace } from '../components/KeyboardSpace';
import Animated, { cancelAnimation, Easing, FadeIn, FadeOut, runOnJS, SlideInDown, SlideOutDown, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DragSheet } from '../components/DragSheet';
import { CLOSE_GREEN, sliding, placedBox, STORY_BAR, StoryBackdrop, storyFrame, StoryLayers } from '../components/StoryLayers';
import { Avatar, Glass, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { FilterTint } from '../components/WaveLook';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { cachedFile, keepAhead } from '../lib/mediaCache';
import { SendToPeople } from '../components/SendToPeople';
import { FloatingHearts } from '../components/FloatingHearts';
import { changeHighlight, changeStory, deleteStory, retryStories, sendStory, fetchAhead, highlightsOf, makeHighlight, type Highlight, handedStories, markSeen, storiesNow, type Story, type StoryGroup, useStories } from '../lib/stories';

type Viewer = { id: number; name: string; username: string; avatar: string; verified: boolean; at: string; liked?: boolean; reaction?: string | null };
type Viewers = { count: number; likes: number; people: Viewer[]; replies?: (Viewer & { text: string; kind: string })[] };
const QUICK = ['😂', '😮', '😍', '😢', '👏', '🔥', '🎉', '💯'];

export default function StoryScreen() {
  const { key, from, start } = useLocalSearchParams<{ key?: string; from?: string; start?: string }>();
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const { t, rtl, colors } = useSettings();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const frame = storyFrame(width, height, insets);
  // The list is taken once: stories posted meanwhile don't move things under your finger.
  const [list, setList] = useState<StoryGroup[]>(() => (from === 'profile' ? handedStories() : storiesNow()).filter((g) => g.stories.length));
  const firstUnseen = (g?: StoryGroup) => { const i = g ? g.stories.findIndex((s) => !s.seen && !s.mine) : -1; return i < 0 ? 0 : i; };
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
    if (!mineNow || at < 0 || from === 'profile') return;
    const showing = gi === at ? list[at].stories[si] : null;
    if (showing && showing.id < 0 && !mineNow.stories.some((x) => x.id === showing.id)) return;
    if (mineNow.stories.map((x) => x.id + ':' + x.uploading + ':' + x.failed).join() === list[at].stories.map((x) => x.id + ':' + x.uploading + ':' + x.failed).join()) return;
    setList((l) => l.map((g, i) => (i === at ? { ...g, stories: mineNow.stories } : g)));
  }, [latest, si, gi]); // eslint-disable-line react-hooks/exhaustive-deps
  const story: Story | undefined = group?.stories[si];
  const track = story?.trackId ? catalog.byId(story.trackId) : undefined;
  // A long video plays just the part its maker chose.
  const part = story?.kind === 'video' ? story.layout?.trim : undefined;
  const length = story ? (story.kind === 'video' ? Math.max(1, Math.min(61, part ? part.to - part.from : story.duration || 15)) : track ? 15 : 6) : 6;
  const patch = (id: number, change: (s: Story) => Story) => setList((l) => l.map((g) => ({ ...g, stories: g.stories.map((s) => (s.id === id ? change(s) : s)) })));

  const [held, setHeld] = useState(false);
  const [typing, setTyping] = useState(false);
  const [ready, setReady] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [highlightsOpen, setHighlightsOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [ownMenu, setOwnMenu] = useState(false);
  const menuP = useSharedValue(0);
  useEffect(() => { menuP.value = ownMenu ? withSpring(1, { damping: 18, stiffness: 260, mass: 0.8 }) : 0; }, [ownMenu]); // eslint-disable-line react-hooks/exhaustive-deps
  const menuLook = useAnimatedStyle(() => ({
    opacity: Math.min(1, menuP.value * 1.6),
    transform: [{ translateX: (1 - menuP.value) * (rtl ? -100 : 100) }, { translateY: (1 - menuP.value) * 140 }, { scale: 0.25 + 0.75 * menuP.value }] as any,
  }));
  const [mentionOpen, setMentionOpen] = useState(false);
  const [sendTo, setSendTo] = useState<number[]>([]);
  const [viewers, setViewers] = useState<Viewers | null>(null);
  const [reply, setReply] = useState('');
  const [asking, setAsking] = useState<{ sticker: number; prompt: string } | null>(null);
  const [answer, setAnswer] = useState('');
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState('');
  const [burst, setBurst] = useState<{ emoji: string; n: number } | null>(null);
  const progress = useSharedValue(0);
  const drop = useSharedValue(0);
  const chromeOn = useSharedValue(1);
  const heart = useSharedValue(1);
  const input = useRef<any>(null);

  const close = () => { if (router.canGoBack()) router.back(); else router.replace('/'); };
  const goNext = () => {
    if (!group) return close();
    if (si < group.stories.length - 1) { setSi(si + 1); return; }
    if (gi < list.length - 1) { setGi(gi + 1); setSi(firstUnseen(list[gi + 1])); return; }
    close();
  };
  const goPrev = () => {
    if (si > 0) { setSi(si - 1); return; }
    if (gi > 0) { setGi(gi - 1); setSi(0); return; }
    restart();
  };
  // The first story again (a tap on the near side): the bar and the video both from the start.
  const restart = () => {
    cancelAnimation(progress);
    progress.value = 0;
    endedFor.current = 0;
    try {
      if (story?.kind === 'video') { video.currentTime = part?.from || 0; if (!stoppedRef.current) video.play(); }
      if (track?.audioUrl) sound.seekTo(story?.soundStart || 0);
    } catch { /* not ready */ }
    if (!stoppedRef.current) run();
  };
  const nextGroup = () => { if (gi < list.length - 1) { setGi(gi + 1); setSi(firstUnseen(list[gi + 1])); } else close(); };
  const prevGroup = () => { if (gi > 0) { setGi(gi - 1); setSi(0); } };
  const nextRef = useRef(goNext);
  nextRef.current = goNext;
  const finished = () => nextRef.current();

  // The video, or the song over a photo (a video with a song plays the song, its own sound off; and
  // off too when its maker turned it off). From the phone when fetched ahead (opens at once).
  const video = useVideoPlayer(story?.kind === 'video' ? cachedFile(story.media) || story.media : null, (p) => { p.loop = false; p.muted = Boolean(track) || Boolean(story?.videoMuted); p.timeUpdateEventInterval = 0.1; });
  const status = useEvent(video, 'statusChange', { status: video.status } as any);
  const sound = useAudioPlayer(track?.audioUrl ? { uri: track.audioUrl } : null);
  // The app's own music waits while stories play, and comes back after.
  useEffect(() => {
    const was = player.playing;
    if (was) player.toggle();
    return () => { if (was) player.toggle(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { endedFor.current = 0; progress.value = 0; setReady(story?.kind === 'photo' ? false : status?.status === 'readyToPlay'); setReply(''); setAsking(null); }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (story?.kind === 'video' && status?.status === 'readyToPlay') setReady(true); }, [status?.status, story?.kind]);
  // Starts at the chosen part's beginning.
  useEffect(() => { if (part && status?.status === 'readyToPlay') { try { video.currentTime = part.from; } catch { /* not ready */ } } }, [story?.id, status?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  // While this one plays, the next ones come onto the phone.
  useEffect(() => {
    if (!group) return;
    const next = group.stories.slice(si + 1, si + 3).filter((s) => s.kind === 'video').map((s) => ({ url: s.media, until: Date.parse(s.at) + 24 * 36e5 }));
    if (next.length) keepAhead(next);
    if (si === 0) fetchAhead(list.slice(gi + 1, gi + 3), 2);
  }, [gi, si]); // eslint-disable-line react-hooks/exhaustive-deps
  // A wheel only if it's still loading after a moment (the cover shows meanwhile).
  const [slow, setSlow] = useState(false);
  useEffect(() => { setSlow(false); if (ready) return; const id = setTimeout(() => setSlow(true), 700); return () => clearTimeout(id); }, [story?.id, ready]);
  useEffect(() => {
    if (!story) return;
    if (!story.mine && !story.seen) markSeen(story.id, account.token);
    if (track?.audioUrl) { try { sound.seekTo(story.soundStart || 0); } catch { /* not ready */ } }
  }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(''), 1600); return () => clearTimeout(id); }, [toast]);

  const endedFor = useRef(0);
  const endOnce = () => { if (!story || endedFor.current === story.id) return; endedFor.current = story.id; finished(); };
  const run = () => {
    const left = Math.max(50, (1 - progress.value) * length * 1000);
    progress.value = withTiming(1, { duration: left, easing: Easing.linear }, (done) => { if (done) runOnJS(endOnce)(); });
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
      progress.value = withTiming(at, { duration: 110, easing: Easing.linear });
      if (to && currentTime >= to - 0.08) endOnce();
    });
    const end = video.addListener('playToEnd', () => endOnce());
    return () => { tick.remove(); end.remove(); };
  }, [story?.id, length]); // eslint-disable-line react-hooks/exhaustive-deps
  // A video that stops to load mid-way holds the bar too (it carries on when it can play again).
  const buffering = story?.kind === 'video' && ready && status?.status === 'loading';
  const stopped = held || typing || buffering || viewersOpen || highlightsOpen || sendOpen || ownMenu || mentionOpen || !ready || Boolean(asking) || menu;
  useEffect(() => {
    if (!story) return;
    try {
      if (stopped) {
        cancelAnimation(progress);
        if (story.kind === 'video') video.pause();
        if (track?.audioUrl) sound.pause();
      } else {
        run();
        if (story.kind === 'video') video.play();
        if (track?.audioUrl) sound.play();
      }
    } catch { /* the media is being swapped */ }
  }, [stopped, story?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Back from another app: it plays on.
  const stoppedRef = useRef(stopped); stoppedRef.current = stopped;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || stoppedRef.current || !story) return;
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
  const pan = Gesture.Pan().activeOffsetX([-12, 12]).activeOffsetY([-12, 12])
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
  const tap = Gesture.Tap().maxDuration(200).maxDistance(10).onEnd((e, ok) => { if (ok) runOnJS(tapAt)(e.absoluteX); });
  const hold = Gesture.LongPress().minDuration(200).maxDistance(4000)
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

  const fill = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: Math.max(0, drop.value) }, { scale: 1 - Math.min(0.14, Math.max(0, drop.value) / 2200) }] as any }));
  const behind = useAnimatedStyle(() => ({ opacity: 1 - Math.min(0.6, Math.max(0, drop.value) / 500) }));
  const chrome = useAnimatedStyle(() => ({ opacity: chromeOn.value }));
  const heartPop = useAnimatedStyle(() => ({ transform: [{ scale: heart.value }] }));

  // Who saw it: kept per story while the sheet is open, so moving between your stories is instant.
  const viewersOf = useRef(new Map<number, Viewers>());
  const loadViewers = (id: number) => {
    const had = viewersOf.current.get(id);
    setViewers(had || null);
    api<Viewers>(`/api/app/w/stories/${id}/viewers`, { token: account.token })
      .then((r) => { viewersOf.current.set(id, r); if (latestId.current === id) setViewers(r); })
      .catch(() => { if (!had && latestId.current === id) setViewers({ count: 0, likes: 0, people: [] }); });
  };
  const latestId = useRef(0);
  latestId.current = story?.id || 0;
  const openViewers = () => {
    if (!story || story.id < 0) return;
    setViewersOpen(true);
    loadViewers(story.id);
  };
  // Opening who saw it, like Instagram: the story shrinks into its place in the row at the top.
  const THUMB = { w: 104, h: 185, small: 82, gap: 10, top: insets.top + 6 + 30 + 14 };
  const rowLeft = (i: number) => 16 + i * (THUMB.small + THUMB.gap);
  const rowOffset = Math.max(0, rowLeft(si) + THUMB.w / 2 - width / 2);
  const thumbCenter = rtl ? width - (rowLeft(si) + THUMB.w / 2) : rowLeft(si) + THUMB.w / 2 - rowOffset;
  const vp = useSharedValue(0);
  useEffect(() => { vp.value = viewersOpen ? withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) }) : 0; }, [viewersOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // Closing: the story grows back out of its place (a pull down does it too, following the finger).
  const shutViewers = () => setViewersOpen(false);
  const closeViewers = () => { vp.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }, (done) => { if (done) runOnJS(shutViewers)(); }); };
  const viewersDrag = Gesture.Pan().activeOffsetY([-9999, 12]).failOffsetX([-20, 20])
    .onUpdate((e) => { vp.value = Math.max(0, Math.min(1, 1 - Math.max(0, e.translationY) / 420)); })
    .onEnd((e) => {
      if (e.translationY > 120 || e.velocityY > 800) vp.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }, (done) => { if (done) runOnJS(shutViewers)(); });
      else vp.value = withTiming(1, { duration: 200 });
    });
  const viewersLook = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, (vp.value - 0.6) / 0.4)) }));
  const thumbLook = useAnimatedStyle(() => {
    const k = 1 - (1 - THUMB.w / frame.w) * vp.value;
    const ty = (THUMB.top - (height / 2 + (frame.top - height / 2) * (THUMB.w / frame.w))) * vp.value;
    const tx = (thumbCenter - width / 2) * vp.value;
    return { transform: [{ translateX: tx }, { translateY: ty }, { scale: k }] as any, borderRadius: 14 * vp.value };
  });
  // In the sheet, like Instagram: your stories in a row at the top; a tap shows who saw that one.
  const viewersFor = (i: number) => { const s = group?.stories[i]; if (!s || s.id < 0) return; setSi(i); latestId.current = s.id; loadViewers(s.id); };
  const [myHighlights, setMyHighlights] = useState<Highlight[] | null>(null);
  const openHighlights = () => {
    if (!story || story.id < 0) return;
    setHighlightsOpen(true);
    const asArtist = account.asArtist && account.listener?.artist;
    highlightsOf(asArtist ? 'artist' : 'person', Number(asArtist ? account.listener?.artist?.id : account.listener?.id), account.token).then(setMyHighlights);
  };
  const addTo = async (h: Highlight | null) => {
    if (!story) return;
    setHighlightsOpen(false);
    try {
      if (h) await changeHighlight(h.id, { add: [story.id] }, account.token);
      else {
        const name = await new Promise<string | null>((done) => (Alert.prompt ? Alert.prompt(t('newHighlight'), t('highlightNameHint'), [{ text: t('cancel'), style: 'cancel', onPress: () => done(null) }, { text: t('done'), onPress: (v?: string) => done(v || '') }], 'plain-text', t('highlightWord')) : done(t('highlightWord'))));
        if (name === null) return;
        await makeHighlight(name.trim(), [story.id], Boolean(account.asArtist), account.token);
      }
      say(t('addedToHighlight'));
    } catch (problem: any) { say(problem?.message || t('somethingWrong')); }
  };
  // Send it to people in Messages (yours, or one that's for everyone), like Instagram's paper plane.
  const canSend = Boolean(story && story.id > 0 && (story.mine || !story.closeFriends));
  const sendNow = async () => {
    if (!story || !sendTo.length) return;
    const to = sendTo;
    setSendOpen(false); setSendTo([]);
    if (Platform.OS === 'ios') require('expo-haptics').notificationAsync(require('expo-haptics').NotificationFeedbackType.Success).catch(() => {});
    say(t('sentToN', { n: to.length }));
    sendStory(story.id, to, account.token).catch((problem: any) => say(problem?.message || t('somethingWrong')));
  };
  // Your story's More menu (like Instagram's): delete, archive, highlight, save, settings, replies.
  const fileOf = async (url: string, ext: string) => {
    if (/^file:/.test(url)) return url;
    const FS = require('expo-file-system/legacy');
    const to = FS.cacheDirectory + 'story-' + Date.now() + '.' + ext;
    return (await FS.downloadAsync(url, to)).uri as string;
  };
  const ownAction = async (what: 'delete' | 'archive' | 'highlight' | 'save' | 'settings' | 'replies') => {
    setOwnMenu(false);
    if (!story || story.id < 0 || !group) return;
    if (what === 'delete') {
      const ok = await new Promise<boolean>((done) => Alert.alert(t('deleteStoryQ'), undefined, [{ text: t('cancel'), style: 'cancel', onPress: () => done(false) }, { text: t('delete'), style: 'destructive', onPress: () => done(true) }]));
      if (!ok) return;
      await deleteStory(story.id, account.token);
      if (group.stories.length <= 1) close(); else { setList((l) => l.map((g) => (g.key === group.key ? { ...g, stories: g.stories.filter((x) => x.id !== story.id) } : g))); setSi(Math.max(0, Math.min(si, group.stories.length - 2))); }
      return;
    }
    if (what === 'archive') {
      changeStory(story.id, { archive: true }, account.token).catch(() => {});
      say(t('storyArchived'));
      deleteStory(story.id, null).catch(() => {}); // off your story on the phone; the server keeps it in the archive
      if (group.stories.length <= 1) setTimeout(close, 600); else { setList((l) => l.map((g) => (g.key === group.key ? { ...g, stories: g.stories.filter((x) => x.id !== story.id) } : g))); setSi(Math.max(0, Math.min(si, group.stories.length - 2))); }
      return;
    }
    if (what === 'highlight') { openHighlights(); return; }
    if (what === 'settings') { close(); setTimeout(() => router.push({ pathname: '/wave-settings', params: { page: 'story' } }), 250); return; }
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
    changeStory(story.id, { mention: { id: p.id, username: p.username } }, account.token).catch(() => {});
    say(t('mentionedWord'));
  };
  const openProfile = (p: { kind: 'person' | 'artist'; id: number }) => { close(); setTimeout(() => router.push({ pathname: '/wave-profile', params: { kind: p.kind, id: String(p.id) } }), 250); };
  const say = (text: string) => setToast(text);

  const like = () => {
    if (!story || story.mine) return;
    const on = !story.liked;
    patch(story.id, (s) => ({ ...s, liked: on }));
    heart.value = withSequence(withSpring(1.35, { damping: 6, stiffness: 400 }), withSpring(1));
    if (Platform.OS === 'ios') require('expo-haptics').impactAsync(require('expo-haptics').ImpactFeedbackStyle.Light).catch(() => {});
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
    change((k) => (k.type === 'poll' ? { ...k, voted: option, results: k.options.map((_: string, j: number) => (j === option ? 1 : 0)) } : { ...k, voted: option }));
    if (Platform.OS === 'ios') require('expo-haptics').selectionAsync().catch(() => {});
    api<{ results?: number[]; answer?: number; average?: number; count?: number }>(`/api/app/w/stories/${story.id}/vote`, { method: 'POST', token: account.token, body: { sticker, option } })
      .then((r) => change((k) => ({ ...k, ...(r.results ? { results: r.results } : {}), ...(r.answer !== undefined ? { answer: r.answer } : {}), ...(r.count !== undefined ? { average: r.average, count: r.count } : {}) })))
      .catch(() => {});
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
    else if (k.type === 'add' && k.chain) { close(); setTimeout(() => router.push({ pathname: '/story-chain' as any, params: { id: String(k.chain) } }), 250); }
    else if (k.type === 'music') { close(); setTimeout(() => router.push({ pathname: '/track/[id]', params: { id: String(k.trackId) } }), 250); }
    else if (k.type === 'link') {
      setMenu(true);
      Alert.alert(t('openLinkQ'), k.url, [
        { text: t('cancel'), style: 'cancel', onPress: () => setMenu(false) },
        { text: t('openWord'), onPress: () => { setMenu(false); Linking.openURL(k.url).catch(() => {}); } },
      ]);
    }
  };

  const more = () => {
    if (!story || !group || story.id < 0) return;
    setMenu(true);
    const done = () => setMenu(false);
    if (story.mine) {
      Alert.alert(t('yourStory'), undefined, [
        { text: t('deleteStory'), style: 'destructive', onPress: async () => { await deleteStory(story.id, account.token); done(); if (group.stories.length <= 1) close(); else goNext(); } },
        { text: t('storySettings'), onPress: () => { done(); close(); setTimeout(() => router.push({ pathname: '/wave-settings', params: { page: 'story' } }), 250); } },
        { text: t('cancel'), style: 'cancel', onPress: done },
      ]);
      return;
    }
    const muted = Boolean(group.muted);
    Alert.alert(group.owner.name, undefined, [
      { text: muted ? t('unmuteStories') : t('muteStories'), onPress: () => {
        done();
        setList((l) => l.map((g) => (g.key === group.key ? { ...g, muted: !muted } : g)));
        api(`/api/app/w/stories/mute/${group.key}`, { method: muted ? 'DELETE' : 'POST', token: account.token }).catch(() => {});
        say(muted ? t('storiesUnmuted') : t('storiesMuted', { name: group.owner.name }));
      } },
      { text: t('reportWave'), style: 'destructive', onPress: () => {
        Alert.alert(t('reportWhat'), undefined, [
          ...([['spam', t('reportSpam')], ['nudity', t('reportNudity')], ['abuse', t('reportAbuse')], ['violence', t('reportViolence')], ['other', t('reportOther')]] as const).map(([reason, label]) => ({
            text: label, onPress: () => { done(); api(`/api/app/w/stories/${story.id}/report`, { method: 'POST', token: account.token, body: { reason } }).catch(() => {}); say(t('reportSent')); },
          })),
          { text: t('cancel'), style: 'cancel' as const, onPress: done },
        ]);
      } },
      { text: t('cancel'), style: 'cancel', onPress: done },
    ]);
  };

  if (!group || !story) {
    return <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}><Press onPress={close}><T style={{ color: '#fff' }}>{t('back')}</T></Press></View>;
  }
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const below = height - (frame.top + frame.h);
  const face = { name: group.owner.name, avatar: group.owner.avatar };
  const canReply = !story.mine && story.replies !== false;
  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }, behind]} />
      <Animated.View style={[{ flex: 1 }, sheet]}>
      {/* The people either side, turning in as you drag. */}
      {[{ side: 1 as const, g: rtl ? list[gi - 1] : list[gi + 1], look: rightLook }, { side: -1 as const, g: rtl ? list[gi + 1] : list[gi - 1], look: leftLook }].map(({ side, g, look }) => g ? (
        <Animated.View key={'n' + side} pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, width, height, backgroundColor: '#000' }, look]}>
          <Neighbour group={g} frame={frame} dir={dir} />
        </Animated.View>
      ) : null)}
      <Animated.View style={[{ flex: 1 }, thumbLook]}>
      <Animated.View style={[{ flex: 1, backgroundColor: '#000' }, curLook]}>
        {/* The story, in its frame (the same frame it was made in). */}
        <GestureDetector gesture={touches}>
        <View collapsable={false} style={{ position: 'absolute', top: frame.top, left: 0, width: frame.w, height: frame.h, borderRadius: 14, overflow: 'hidden', backgroundColor: '#111' }}>
          <Animated.View style={{ flex: 1 }}>
            {/* What's behind the picture, then the picture where its maker put it. */}
            <StoryBackdrop layout={story.layout} still={story.poster || (story.kind === 'photo' ? story.media : null)} />
            <View pointerEvents="none" style={placedBox(story.layout, frame.w, frame.h)}>
              {story.kind === 'video' ? (
                <>
                  {/* The cover first (already on the phone), the video over it once it can play. */}
                  {story.poster && !ready ? <Image source={{ uri: story.poster }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" cachePolicy="memory-disk" /> : null}
                  <VideoView player={video} style={{ flex: 1, opacity: ready ? 1 : 0 }} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} />
                </>
              ) : <Image source={{ uri: story.media }} style={{ flex: 1 }} contentFit="cover" cachePolicy="memory-disk" onLoad={() => setReady(true)} onError={() => setReady(true)} />}
            </View>
            <FilterTint filter={story.filter} />
            {(!ready && slow) || buffering ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View> : null}
          </Animated.View>
          {story.drawing ? <Image pointerEvents="none" source={{ uri: story.drawing }} style={{ position: 'absolute', top: 0, left: 0, width: frame.w, height: frame.h }} contentFit="fill" cachePolicy="memory-disk" /> : null}
          <View pointerEvents="box-none" onTouchStart={() => { stickerAt.current = Date.now(); }} style={{ position: 'absolute', top: 0, left: 0, width: frame.w, height: frame.h }}>
          <StoryLayers overlays={story.overlays} stickers={story.stickers} w={frame.w} h={frame.h} k={frame.k} face={face}
            onVote={story.mine ? undefined : vote} onAsk={story.mine ? undefined : (i) => { const k = story.stickers?.[i]; if (k?.type === 'question') setAsking({ sticker: i, prompt: k.prompt }); }}
            onOpen={openSticker} />
          </View>
          {story.caption ? (
            <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 20, right: 20, bottom: 22, alignItems: 'center' }, chrome]}>
              <T weight="bold" size={16} style={{ color: '#fff', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6, writingDirection: 'auto' as any }}>{story.caption}</T>
            </Animated.View>
          ) : null}
          {/* Quick reactions while the reply box is open and empty. */}
          {typing && !reply.trim() ? (
            <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}>
              <Press onPress={() => Keyboard.dismiss()} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} accessibilityLabel={t('closeWord')}><View /></Press>
              <T weight="bold" size={14} style={{ color: '#fff', marginBottom: 18 }}>{t('quickReactions')}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', width: 280, gap: 18 }}>
                {QUICK.map((e) => (
                  <Press key={e} onPress={() => react(e)} scaleTo={0.8} accessibilityLabel={e} style={{ width: 52, alignItems: 'center' }}><T size={40}>{e}</T></Press>
                ))}
              </View>
            </Animated.View>
          ) : null}
          {burst ? (
            <Animated.View key={burst.n} entering={ZoomIn.springify()} exiting={FadeOut.duration(300)} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '36%', alignItems: 'center' }}>
              <T size={96}>{burst.emoji}</T>
            </Animated.View>
          ) : null}
          {toast ? (
            <View pointerEvents="none" style={{ position: 'absolute', bottom: 70, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.75)' }}>
              <T weight="bold" size={14} style={{ color: '#fff' }}>{toast}</T>
            </View>
          ) : null}
        </View>
        </GestureDetector>

        {/* Top: a bar per story, then who posted it. */}
        <Animated.View pointerEvents={held ? 'none' : 'box-none'} style={[{ position: 'absolute', top: frame.top + 8, left: 8, right: 8, gap: 10 }, chrome]}>
          <View style={{ flexDirection: dir, gap: 3 }}>
            {group.stories.map((s, i) => (
              <View key={s.id} style={{ flex: 1, height: 2.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden', alignItems: rtl ? 'flex-end' : 'flex-start' }}>
                {i < si ? <View style={{ width: '100%', height: '100%', backgroundColor: '#fff' }} /> : i === si ? <Animated.View style={[{ height: '100%', backgroundColor: '#fff' }, fill]} /> : null}
              </View>
            ))}
          </View>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 4 }}>
            <Press onPress={() => { const o = group.owner; openProfile(o.artistId ? { kind: 'artist', id: o.artistId } : { kind: 'person', id: o.id }); }} style={{ flexDirection: dir, alignItems: 'center', gap: 8, flexShrink: 1 }}>
              <Avatar name={group.owner.name} uri={group.owner.avatar || undefined} size={32} />
              <T weight="bold" size={14} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{group.owner.name}</T>
              {group.owner.verified ? <VerifiedBadge size={13} owner={group.owner.owner} /> : null}
              <T size={13} style={{ color: 'rgba(255,255,255,0.7)' }}>{ago(story.at)}</T>
            </Press>
            <View style={{ flex: 1 }} />
            {story.closeFriends ? (
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 24, borderRadius: 12, backgroundColor: CLOSE_GREEN }}>
                <Icon name="star" size={11} color="#fff" />
                <T weight="bold" size={11} style={{ color: '#fff' }}>{t('closeFriends')}</T>
              </View>
            ) : null}
            {!story.mine ? <Press onPress={more} hitSlop={10} accessibilityLabel={t('more')}><Icon name="ellipsis-horizontal" size={24} color="#fff" /></Press> : null}
            <Press onPress={close} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="close" size={28} color="#fff" /></Press>
          </View>
          {track ? (
            <Press onPress={() => { close(); setTimeout(() => router.push({ pathname: '/track/[id]', params: { id: String(track.id) } }), 250); }} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingHorizontal: 6, alignSelf: rtl ? 'flex-end' : 'flex-start' }}>
              <Icon name="musical-notes" size={13} color="#fff" />
              <T size={12} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{track.title} · {catalog.artistOf(track).name}</T>
            </Press>
          ) : null}
        </Animated.View>

        {/* Under the story: a reply, a heart, and reactions; on yours, who saw it. */}
        <KeyboardSpace pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
          <Animated.View style={[{ height: typing ? STORY_BAR : below, paddingBottom: typing ? 0 : Math.max(0, below - STORY_BAR), justifyContent: 'center', backgroundColor: typing ? '#000' : 'transparent' }, chrome]}>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 14, height: STORY_BAR }}>
              {story.mine && story.uploading ? (
                // Still going up (playing from the phone meanwhile), like Instagram's "Uploading…".
                <View style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 10 }}>
                  <ActivityIndicator color="#fff" size="small" />
                  <T weight="bold" size={14} style={{ color: '#fff' }}>{t('uploadingWord')}</T>
                </View>
              ) : story.mine && story.failed ? (
                <Press onPress={() => { retryStories(); patch(story.id, (s) => ({ ...s, failed: false, uploading: true })); }} style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 10 }} accessibilityLabel={t('tapToRetry')}>
                  <Icon name="alert-circle" size={22} color="#ff3040" />
                  <T weight="bold" size={14} style={{ color: '#fff' }}>{t('couldntUploadRetry')}</T>
                </Press>
              ) : story.mine ? (
                // Yours, like Instagram: Activity (the last faces), Share on…, Mention, Send, More.
                <View style={{ flex: 1, flexDirection: dir, alignItems: 'center' }}>
                  <Press onPress={openViewers} scaleTo={0.92} hitSlop={6} accessibilityLabel={t('activityWord')} style={{ alignItems: 'center', gap: 3, minWidth: 74 }}>
                    <View style={{ flexDirection: 'row', height: 26, alignItems: 'center' }}>
                      {(story.viewers || []).length ? (story.viewers || []).slice(0, 3).map((v, i) => (
                        <View key={i} style={{ marginLeft: i ? -9 : 0, borderRadius: 14, borderWidth: 1.5, borderColor: '#000' }}><Avatar name={v.name} uri={v.avatar || undefined} size={24} /></View>
                      )) : <Icon name="people-outline" size={24} color="#fff" />}
                    </View>
                    <T size={11} style={{ color: '#fff' }}>{t('activityWord')}</T>
                  </Press>
                  <View style={{ flex: 1 }} />
                  {([
                    ['share-outline', t('shareOnWord'), shareOn],
                    ['at', t('mentionWord'), () => setMentionOpen(true)],
                    ['paper-plane-outline', t('send'), () => setSendOpen(true)],
                    ['ellipsis-horizontal', t('more'), () => setOwnMenu(true)],
                  ] as const).map(([icon, label, on]) => (
                    <Press key={label} onPress={on} scaleTo={0.88} hitSlop={6} accessibilityLabel={label} style={{ alignItems: 'center', gap: 3, minWidth: 60 }}>
                      <Icon name={icon} size={24} color="#fff" />
                      <T size={11} numberOfLines={1} style={{ color: '#fff' }}>{label}</T>
                    </Press>
                  ))}
                </View>
              ) : canReply ? (
                <TextInput ref={input} value={reply} onChangeText={setReply} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} placeholder={t('sendMessageWord')}
                  placeholderTextColor="rgba(255,255,255,0.85)" returnKeyType="send" onSubmitEditing={send} maxLength={500}
                  style={{ flex: 1, height: 44, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.55)', paddingHorizontal: 16, color: '#fff', fontSize: 15, textAlign: rtl ? 'right' : 'left' }} />
              ) : <T size={13} style={{ flex: 1, color: 'rgba(255,255,255,0.6)', textAlign: rtl ? 'right' : 'left' }}>{t('repliesOff')}</T>}
              {!story.mine && !reply.trim() ? (
                <Press onPress={like} hitSlop={8} scaleTo={0.85} accessibilityLabel={t('likeWord')}>
                  <Animated.View style={heartPop}><Icon name={story.liked ? 'heart' : 'heart-outline'} size={28} color={story.liked ? '#ff3040' : '#fff'} /></Animated.View>
                </Press>
              ) : null}
              {reply.trim() ? <Press onPress={send} hitSlop={8} accessibilityLabel={t('send')}><T weight="bold" size={16} style={{ color: '#fff' }}>{t('send')}</T></Press> : null}
              {!reply.trim() && canSend && !story.mine ? (
                <Press onPress={() => setSendOpen(true)} hitSlop={8} scaleTo={0.85} accessibilityLabel={t('sendStoryTo')}>
                  <Icon name="paper-plane-outline" size={26} color="#fff" />
                </Press>
              ) : null}
            </View>
          </Animated.View>
        </KeyboardSpace>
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
            <Press onPress={sendAnswer} disabled={!answer.trim()} style={{ margin: 12, height: 44, borderRadius: 12, backgroundColor: answer.trim() ? '#ee5a6f' : '#f4b6bf', alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={15} style={{ color: '#fff' }}>{t('send')}</T>
            </Press>
          </Animated.View>
        </KeyboardSpace>
      ) : null}

      {/* Your story's likes float up from Activity, like Instagram's. */}
      {story.mine && (story.likes || 0) > 0 && !viewersOpen ? <FloatingHearts key={'h' + story.id} count={Math.max(story.likes || 0, Math.min(8, (story.likes || 0) * 2))} faces={story.likers || []} left={rtl ? width - 52 : 22} bottom={below - STORY_BAR / 2 - 4} /> : null}
      {ownMenu ? (
        <>
          <Press onPress={() => setOwnMenu(false)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} accessibilityLabel={t('closeWord')}><View /></Press>
          {/* Apple's glass menu, growing out of the More button like Instagram's. */}
          <Animated.View style={[{ position: 'absolute', bottom: below + 6, [rtl ? 'left' : 'right']: 10, width: 254 }, menuLook]}>
            <Glass scheme="dark" radius={22} intensity={60} style={{ paddingVertical: 6 }}>
              {([
                ['trash-outline', t('deleteStory'), 'delete'],
                ['time-outline', t('archiveWord'), 'archive'],
                ['heart-circle-outline', t('highlightWord'), 'highlight'],
                ['download-outline', t('saveDots'), 'save'],
                ['settings-outline', t('storySettings'), 'settings'],
                [story.replies === false ? 'chatbubble-outline' : 'chatbubble-ellipses-outline', story.replies === false ? t('turnOnReplies') : t('turnOffReplies'), 'replies'],
              ] as const).map(([icon, label, what]) => (
                <Press key={what} onPress={() => ownAction(what)} scaleTo={0.97} style={{ flexDirection: dir, alignItems: 'center', gap: 14, paddingHorizontal: 18, height: 46 }}>
                  <Icon name={icon} size={21} color={what === 'delete' ? '#ff5a5f' : '#fff'} />
                  <T size={16} style={{ color: what === 'delete' ? '#ff5a5f' : '#fff' }}>{label}</T>
                </Press>
              ))}
            </Glass>
          </Animated.View>
        </>
      ) : null}
      <DragSheet visible={mentionOpen} onClose={() => setMentionOpen(false)} header={<T weight="bold" size={16} style={{ textAlign: 'center', paddingBottom: 10, paddingTop: 4 }}>{t('mentionWord')}</T>}>
        {mentionOpen ? <SendToPeople chosen={[]} onToggle={(p) => mentionSomeone(p)} action={(p) => (
          <Press onPress={() => mentionSomeone(p)} scaleTo={0.94} style={{ height: 32, paddingHorizontal: 14, borderRadius: 9, justifyContent: 'center', backgroundColor: colors.text }}>
            <T weight="bold" size={13} style={{ color: colors.bg }}>@</T>
          </Press>
        )} /> : null}
      </DragSheet>
      <DragSheet visible={sendOpen} onClose={() => { setSendOpen(false); setSendTo([]); }} header={(
        <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 10 }}>
          <T weight="bold" size={16} style={{ flex: 1 }}>{t('sendStoryTo')}</T>
          <Press onPress={sendNow} disabled={!sendTo.length} scaleTo={0.94} style={{ paddingHorizontal: 18, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: colors.text, opacity: sendTo.length ? 1 : 0.35 }}>
            <T weight="bold" size={14} style={{ color: colors.bg }}>{sendTo.length > 1 ? t('send') + ' (' + sendTo.length + ')' : t('send')}</T>
          </Press>
        </View>
      )}>
        {sendOpen ? <SendToPeople chosen={sendTo} onToggle={(p) => setSendTo((x) => (x.includes(p.id) ? x.filter((i) => i !== p.id) : [...x, p.id].slice(0, 32)))} /> : null}
      </DragSheet>
      <DragSheet visible={highlightsOpen} onClose={() => setHighlightsOpen(false)}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 18, paddingVertical: 14 }}>
          <Press onPress={() => addTo(null)} style={{ alignItems: 'center', gap: 6, width: 70 }} accessibilityLabel={t('newHighlight')}>
            <View style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 1, borderColor: '#999', alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={28} /></View>
            <T size={12}>{t('newWord')}</T>
          </Press>
          {(myHighlights || []).map((h) => (
            <Press key={h.id} onPress={() => addTo(h)} style={{ alignItems: 'center', gap: 6, width: 70 }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, overflow: 'hidden', backgroundColor: '#333' }}>{h.cover ? <Image source={{ uri: h.cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}</View>
              <T size={12} numberOfLines={1}>{h.title || ' '}</T>
            </Press>
          ))}
          {!myHighlights ? <ActivityIndicator /> : null}
        </ScrollView>
      </DragSheet>
      {/* Who saw it, like Instagram's: your stories along the top (each with its count), the one
          chosen bigger; then its replies and the people who saw it. */}
      {viewersOpen ? (
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }, viewersLook]}>
          <GestureDetector gesture={viewersDrag}>
          <View collapsable={false}>
          <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 16, flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>
            <Press onPress={() => { setViewersOpen(false); close(); setTimeout(() => router.push({ pathname: '/wave-settings', params: { page: 'story' } }), 250); }} hitSlop={10} accessibilityLabel={t('storySettings')}><Icon name="settings-outline" size={26} color="#fff" /></Press>
            <Press onPress={closeViewers} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="close" size={30} color="#fff" /></Press>
          </View>
          <ScrollView horizontal style={{ flexGrow: 0 }} contentOffset={{ x: rtl ? 0 : rowOffset, y: 0 }} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16, alignItems: 'center', flexDirection: dir }}>
            {group.stories.map((s, i) => {
              const still = s.kind === 'photo' ? s.media : s.poster;
              const on = i === si;
              return (
                <Press key={s.id} onPress={() => viewersFor(i)} scaleTo={0.95} style={{ alignItems: 'center' }}>
                  <View style={{ width: on ? 104 : 82, height: on ? 185 : 146, borderRadius: 10, overflow: 'hidden', backgroundColor: '#222' }}>
                    {still ? <Image source={{ uri: still }} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={20} color="#fff" /></View>}
                    {s.id > 0 ? (
                      <View style={{ position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                        <Icon name="people-outline" size={14} color="#fff" />
                        <T weight="bold" size={12} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{s.views ?? 0}</T>
                      </View>
                    ) : null}
                  </View>
                  {on ? <View style={{ width: 0, height: 0, marginTop: 6, borderLeftWidth: 8, borderRightWidth: 8, borderBottomWidth: 8, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: '#1c1c1e' }} /> : <View style={{ height: 14 }} />}
                </Press>
              );
            })}
            <Press onPress={() => { setViewersOpen(false); close(); setTimeout(() => router.push('/story-create'), 250); }} scaleTo={0.95} accessibilityLabel={t('addStory')}
              style={{ width: 82, height: 146, borderRadius: 10, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <Icon name="camera-outline" size={30} color="#fff" />
            </Press>
          </ScrollView>
          </View>
          </GestureDetector>
          <View style={{ flex: 1, backgroundColor: '#1c1c1e' }}>
            <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 16, borderBottomWidth: 0.5, borderBottomColor: 'rgba(255,255,255,0.12)' }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 8, paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: '#fff' }}>
                <Icon name="people-outline" size={22} color="#fff" />
                <T weight="bold" size={15} style={{ color: '#fff' }}>{viewers ? viewers.count : story.views ?? '…'}</T>
                {viewers?.likes ? <><Icon name="heart" size={15} color="#ff3040" /><T size={13} style={{ color: '#fff' }}>{viewers.likes}</T></> : null}
              </View>
              <View style={{ flex: 1 }} />
              <Press onPress={() => { setViewersOpen(false); openHighlights(); }} hitSlop={8} accessibilityLabel={t('highlightWord')} style={{ paddingHorizontal: 10 }}><Icon name="heart-circle-outline" size={26} color="#fff" /></Press>
              <Press onPress={() => { setViewersOpen(false); ownAction('delete'); }} hitSlop={8} accessibilityLabel={t('deleteStory')} style={{ paddingLeft: 10 }}><Icon name="trash-outline" size={24} color="#fff" /></Press>
            </View>
            <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}>
              {!viewers ? <ActivityIndicator color="#fff" style={{ marginTop: 24 }} /> : (
                <>
                  {viewers.replies?.length ? (
                    <>
                      <T weight="bold" size={17} style={{ color: '#fff', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6, textAlign: rtl ? 'right' : 'left' }}>{t('storyReplies')}</T>
                      {viewers.replies.map((r, i) => (
                        <Press key={'r' + i} onPress={() => { setViewersOpen(false); close(); setTimeout(() => router.push({ pathname: '/chat', params: { id: String(r.id) } }), 250); }} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
                          <Avatar name={r.name} uri={r.avatar || undefined} size={46} />
                          <View style={{ flex: 1 }}>
                            <T weight="bold" size={15} numberOfLines={1} style={{ color: '#fff' }}>{r.username || r.name}</T>
                            <T size={14} numberOfLines={2} style={{ color: 'rgba(255,255,255,0.7)', writingDirection: 'auto' as any }}>{r.text}</T>
                          </View>
                        </Press>
                      ))}
                    </>
                  ) : null}
                  <T weight="bold" size={17} style={{ color: '#fff', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6, textAlign: rtl ? 'right' : 'left' }}>{t('whoViewed')}</T>
                  {!viewers.people.length ? <T size={14} style={{ color: 'rgba(255,255,255,0.6)', textAlign: 'center', paddingVertical: 30 }}>{t('noViewsYet')}</T> : viewers.people.map((p) => (
                    <Press key={p.id} onPress={() => { setViewersOpen(false); openProfile({ kind: 'person', id: p.id }); }} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
                      <View>
                        <Avatar name={p.name} uri={p.avatar || undefined} size={50} />
                        {p.liked ? <View style={{ position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: '#ff3040', borderWidth: 2, borderColor: '#1c1c1e', alignItems: 'center', justifyContent: 'center' }}><Icon name="heart" size={10} color="#fff" /></View> : null}
                      </View>
                      <View style={{ flex: 1 }}>
                        <T weight="bold" size={15} numberOfLines={1} style={{ color: '#fff' }}>{p.username || p.name}</T>
                        {p.username && p.name ? <T size={13} numberOfLines={1} style={{ color: 'rgba(255,255,255,0.6)' }}>{p.name}</T> : null}
                      </View>
                      {p.reaction ? <T size={22}>{p.reaction}</T> : null}
                      <Press onPress={() => Alert.alert(p.username || p.name, undefined, [
                        { text: t('hideStoryFromName', { name: p.username || p.name }), onPress: () => { api(`/api/app/w/stories/hidden/${p.id}`, { method: 'POST', token: account.token }).catch(() => {}); say(t('done')); } },
                        { text: t('messageWord'), onPress: () => { setViewersOpen(false); close(); setTimeout(() => router.push({ pathname: '/chat', params: { id: String(p.id) } }), 250); } },
                        { text: t('cancel'), style: 'cancel' },
                      ])} hitSlop={10} accessibilityLabel={t('more')}><Icon name="ellipsis-horizontal" size={22} color="#fff" /></Press>
                    </Press>
                  ))}
                </>
              )}
            </ScrollView>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** The next (or last) person, as they'll open: their first story you haven't seen, and who they are. */
function Neighbour({ group, frame, dir }: { group: StoryGroup; frame: { top: number; w: number; h: number }; dir: 'row' | 'row-reverse' }) {
  const first = group.stories.find((s) => !s.seen && !s.mine) || group.stories[0];
  const still = first ? (first.kind === 'photo' ? first.media : first.poster) : '';
  return (
    <View style={{ position: 'absolute', top: frame.top, left: 0, width: frame.w, height: frame.h, borderRadius: 14, overflow: 'hidden', backgroundColor: '#111' }}>
      {still ? <Image source={{ uri: still }} style={{ flex: 1 }} contentFit="cover" cachePolicy="memory-disk" /> : null}
      <View style={{ position: 'absolute', top: 22, left: 12, right: 12, flexDirection: dir, alignItems: 'center', gap: 8 }}>
        <Avatar name={group.owner.name} uri={group.owner.avatar || undefined} size={32} />
        <T weight="bold" size={14} numberOfLines={1} style={{ color: '#fff' }}>{group.owner.name}</T>
      </View>
    </View>
  );
}
