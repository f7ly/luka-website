// Watching stories, like Instagram: one person at a time, a bar per story at the top filling as it
// plays. Tap the far side for the next one, the near side for the one before, hold to pause, swipe
// sideways for the next person, swipe down to close. Others' stories get a reply box (it goes to
// Messages); on yours, who saw it and a way to delete it.
import { useAudioPlayer } from 'expo-audio';
import { useEvent } from 'expo';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, PanResponder, Platform, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeIn, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DragSheet } from '../components/DragSheet';
import { Avatar, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { cachedFile, keepAhead } from '../lib/mediaCache';
import { deleteStory, fetchAhead, handedStories, markSeen, storiesNow, type Story, type StoryGroup } from '../lib/stories';

type Viewer = { id: number; name: string; username: string; avatar: string; verified: boolean; at: string };

export default function StoryScreen() {
  const { key, from } = useLocalSearchParams<{ key?: string; from?: string }>();
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const { t, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // The list is taken once: stories posted meanwhile don't move things under your finger.
  const [list] = useState<StoryGroup[]>(() => (from === 'profile' ? handedStories() : storiesNow()).filter((g) => g.stories.length));
  const firstUnseen = (g?: StoryGroup) => { const i = g ? g.stories.findIndex((s) => !s.seen && !s.mine) : -1; return i < 0 ? 0 : i; };
  const [gi, setGi] = useState(() => Math.max(0, list.findIndex((g) => g.key === key)));
  const [si, setSi] = useState(() => firstUnseen(list[Math.max(0, list.findIndex((g) => g.key === key))]));
  const group = list[gi];
  const story: Story | undefined = group?.stories[si];
  const track = story?.trackId ? catalog.byId(story.trackId) : undefined;
  const length = story ? (story.kind === 'video' ? Math.max(1, Math.min(60, story.duration || 15)) : track ? 15 : 6) : 6;

  const [held, setHeld] = useState(false);
  const [typing, setTyping] = useState(false);
  const [ready, setReady] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewers, setViewers] = useState<{ count: number; people: Viewer[] } | null>(null);
  const [reply, setReply] = useState('');
  const progress = useSharedValue(0);
  const drop = useSharedValue(0);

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
    progress.value = 0; run();
  };
  const nextGroup = () => { if (gi < list.length - 1) { setGi(gi + 1); setSi(firstUnseen(list[gi + 1])); } else close(); };
  const prevGroup = () => { if (gi > 0) { setGi(gi - 1); setSi(0); } };
  const nextRef = useRef(goNext);
  nextRef.current = goNext;
  const finished = () => nextRef.current();

  // The video, or the song over a photo (a video with a song plays the song, quietly muted itself).
  // From the phone when it was fetched ahead (opens at once), else from the network.
  const video = useVideoPlayer(story?.kind === 'video' ? cachedFile(story.media) || story.media : null, (p) => { p.loop = false; p.muted = Boolean(track); p.timeUpdateEventInterval = 0; });
  const status = useEvent(video, 'statusChange', { status: video.status } as any);
  const sound = useAudioPlayer(track?.audioUrl ? { uri: track.audioUrl } : null);
  // The app's own music waits while stories play, and comes back after.
  useEffect(() => {
    const was = player.playing;
    if (was) player.toggle();
    return () => { if (was) player.toggle(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { progress.value = 0; setReady(story?.kind === 'photo' ? false : status?.status === 'readyToPlay'); setReply(''); }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (story?.kind === 'video' && status?.status === 'readyToPlay') setReady(true); }, [status?.status, story?.kind]);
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

  const run = () => {
    const left = Math.max(50, (1 - progress.value) * length * 1000);
    progress.value = withTiming(1, { duration: left, easing: Easing.linear }, (done) => { if (done) runOnJS(finished)(); });
  };
  const stopped = held || typing || viewersOpen || !ready;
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

  // Taps, holds and swipes on the picture.
  const touch = useRef({ at: 0, x: 0, hold: null as ReturnType<typeof setTimeout> | null, holding: false });
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => {
      const s = touch.current;
      s.at = Date.now(); s.x = e.nativeEvent.pageX; s.holding = false;
      s.hold = setTimeout(() => { s.holding = true; setHeld(true); }, 220);
    },
    onPanResponderMove: (_, g) => { if (g.dy > 0 && Math.abs(g.dy) > Math.abs(g.dx)) drop.value = g.dy; },
    onPanResponderRelease: (_, g) => {
      const s = touch.current;
      if (s.hold) clearTimeout(s.hold);
      const wasHolding = s.holding;
      s.holding = false;
      setHeld(false);
      if (g.dy > 110 || (g.vy > 1 && g.dy > 40)) { close(); return; }
      drop.value = withTiming(0, { duration: 180 });
      if (Math.abs(g.dx) > 60 && Math.abs(g.dx) > Math.abs(g.dy)) {
        // The next person is on the reading side's end.
        const forward = rtl ? g.dx > 0 : g.dx < 0;
        if (forward) nextGroup(); else prevGroup();
        return;
      }
      if (wasHolding || Math.abs(g.dx) > 10 || Math.abs(g.dy) > 10) return;
      const near = rtl ? s.x > width * 0.7 : s.x < width * 0.3;
      if (near) goPrev(); else goNext();
    },
    onPanResponderTerminate: () => { const s = touch.current; if (s.hold) clearTimeout(s.hold); s.holding = false; setHeld(false); drop.value = withTiming(0); },
  }), [gi, si, rtl, width, list.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const fill = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: drop.value }, { scale: 1 - Math.min(0.12, drop.value / 2500) }] as any, borderRadius: drop.value > 4 ? 18 : 0 }));

  const openViewers = () => {
    if (!story) return;
    setViewersOpen(true);
    api<{ count: number; people: Viewer[] }>(`/api/app/w/stories/${story.id}/viewers`, { token: account.token }).then(setViewers).catch(() => setViewers({ count: 0, people: [] }));
  };
  const more = () => {
    if (!story) return;
    setHeld(true);
    Alert.alert(t('yourStory'), undefined, [
      { text: t('deleteStory'), style: 'destructive', onPress: async () => { await deleteStory(story.id, account.token); setHeld(false); if (group.stories.length <= 1) close(); else goNext(); } },
      { text: t('cancel'), style: 'cancel', onPress: () => setHeld(false) },
    ]);
  };
  const send = async () => {
    const text = reply.trim();
    if (!text || !group) return;
    setReply('');
    setTyping(false);
    try {
      await api(`/api/app/s/messages/${group.owner.id}`, { method: 'POST', token: account.token, body: { body: t('storyReplyPrefix') + ' ' + text } });
      Alert.alert(t('sentWord'));
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
  };

  if (!group || !story) {
    return <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}><Press onPress={close}><T style={{ color: '#fff' }}>{t('back')}</T></Press></View>;
  }
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Animated.View style={[{ flex: 1, overflow: 'hidden', backgroundColor: '#000' }, sheet]}>
        <Animated.View key={group.key} entering={FadeIn.duration(180)} style={{ flex: 1 }} {...pan.panHandlers}>
          {story.kind === 'video' ? (
            <>
              {/* The cover first (already on the phone), the video over it once it can play. */}
              {story.poster && !ready ? <Image source={{ uri: story.poster }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" cachePolicy="memory-disk" /> : null}
              <VideoView player={video} style={{ flex: 1, opacity: ready ? 1 : 0 }} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} />
            </>
          ) : <Image source={{ uri: story.media }} style={{ flex: 1 }} contentFit="cover" cachePolicy="memory-disk" onLoad={() => setReady(true)} onError={() => setReady(true)} />}
          {!ready && slow ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View> : null}
          {story.caption ? (
            <View pointerEvents="none" style={{ position: 'absolute', left: 20, right: 20, bottom: insets.bottom + 96, alignItems: 'center' }}>
              <T weight="bold" size={20} style={{ color: '#fff', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6, writingDirection: 'auto' as any }}>{story.caption}</T>
            </View>
          ) : null}
        </Animated.View>

        {/* Top: a bar per story, then who posted it. */}
        <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 6, left: 8, right: 8, gap: 10 }}>
          <View style={{ flexDirection: dir, gap: 3 }}>
            {group.stories.map((s, i) => (
              <View key={s.id} style={{ flex: 1, height: 2.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden', alignItems: rtl ? 'flex-end' : 'flex-start' }}>
                {i < si ? <View style={{ width: '100%', height: '100%', backgroundColor: '#fff' }} /> : i === si ? <Animated.View style={[{ height: '100%', backgroundColor: '#fff' }, fill]} /> : null}
              </View>
            ))}
          </View>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 4 }}>
            <Press onPress={() => { const o = group.owner; close(); setTimeout(() => router.push({ pathname: '/wave-profile', params: o.artistId ? { kind: 'artist', id: String(o.artistId) } : { kind: 'person', id: String(o.id) } }), 250); }} style={{ flexDirection: dir, alignItems: 'center', gap: 8, flexShrink: 1 }}>
              <Avatar name={group.owner.name} uri={group.owner.avatar || undefined} size={32} />
              <T weight="bold" size={14} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{group.owner.name}</T>
              {group.owner.verified ? <VerifiedBadge size={13} owner={group.owner.owner} /> : null}
              <T size={13} style={{ color: 'rgba(255,255,255,0.7)' }}>{ago(story.at)}</T>
            </Press>
            <View style={{ flex: 1 }} />
            {story.mine ? <Press onPress={more} hitSlop={10} accessibilityLabel={t('more')}><Icon name="ellipsis-horizontal" size={24} color="#fff" /></Press> : null}
            <Press onPress={close} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="close" size={28} color="#fff" /></Press>
          </View>
          {track ? (
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingHorizontal: 6 }}>
              <Icon name="musical-notes" size={13} color="#fff" />
              <T size={12} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{track.title} · {catalog.artistOf(track).name}</T>
            </View>
          ) : null}
        </View>

        {/* Bottom: a reply to them, or who saw yours. */}
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: typing ? 10 : insets.bottom + 10 }}>
            {story.mine ? (
              <Press onPress={openViewers} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingVertical: 6 }} accessibilityLabel={t('seenBy')}>
                <Icon name="eye-outline" size={20} color="#fff" />
                <T weight="bold" size={14} style={{ color: '#fff' }}>{t('seenBy')}</T>
              </Press>
            ) : (
              <>
                <TextInput value={reply} onChangeText={setReply} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} placeholder={t('replyToStory', { name: group.owner.name })}
                  placeholderTextColor="rgba(255,255,255,0.75)" returnKeyType="send" onSubmitEditing={send} maxLength={500}
                  style={{ flex: 1, height: 44, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.55)', paddingHorizontal: 16, color: '#fff', fontSize: 15, textAlign: rtl ? 'right' : 'left' }} />
                {reply.trim() ? <Press onPress={send} hitSlop={8} accessibilityLabel={t('send')}><Icon name="paper-plane" size={24} color="#fff" /></Press> : null}
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Animated.View>

      <DragSheet visible={viewersOpen} onClose={() => setViewersOpen(false)} onGone={() => setViewers(null)} header={(
        <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12 }}>
          <T weight="bold" size={16}>{t('seenBy')}{viewers ? ' · ' + viewers.count : ''}</T>
        </View>
      )}>
        {!viewers ? <ActivityIndicator style={{ marginTop: 20 }} /> : !viewers.people.length ? (
          <T muted size={14} style={{ textAlign: 'center', paddingVertical: 30 }}>{t('noViewsYet')}</T>
        ) : viewers.people.map((p) => (
          <Press key={p.id} onPress={() => { setViewersOpen(false); close(); setTimeout(() => router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(p.id) } }), 300); }}
            style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 10 }}>
            <Avatar name={p.name} uri={p.avatar || undefined} size={44} />
            <View style={{ flex: 1 }}>
              <T weight="bold" size={15} numberOfLines={1}>{p.name}</T>
              {p.username ? <T muted size={13} numberOfLines={1}>@{p.username}</T> : null}
            </View>
            <T muted size={12}>{ago(p.at)}</T>
          </Press>
        ))}
      </DragSheet>
    </View>
  );
}
