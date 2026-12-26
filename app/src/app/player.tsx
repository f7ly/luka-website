// Full-screen player: the cover in a circle, the song and whose it is, where it is, and what to do with it. Everything without a
// button of its own is behind the dots; below come the words, what plays next, the comments and more to hear.
import { goBack } from '../lib/goBack';
import { useClockOver } from '../lib/clock';
import { arrive, leave, reflow } from '../lib/motion';
import { Card } from '../components/Card';
import { Big, Names } from '../components/MusicParts';
import { Shelf } from '../components/Shelf';
import { PlayIcon } from '../components/Moving';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { ActionSheetIOS, Alert, Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Slider } from '../components/Slider';
import { ShareSheetHost } from '../components/ShareSheet';
import { CanvasView, Reactions } from '../components/Social';
import { SongWords } from '../components/TrackExtras';
import { Comments } from '../components/Comments';
import { AirPlayButton } from '../../modules/luka-device';
import { TrackMenuProvider, shareTrack, useTrackMenu } from '../components/TrackMenu';
import { Avatar, Cover, Glass, Icon, Press, shapeOf, T, useRow, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { useCatalog, type Artist, type Track } from '../lib/catalog';
import { clock, usePlayer, useProgress } from '../lib/player';
import { useJam } from '../lib/jam';
import { useSettings, Wearing } from '../lib/settings';
import { LIKED, spring } from '../lib/theme';
import { ofMusic, still } from '../lib/themes';

// The bar and the clocks: the only part of the player that redraws as the song plays.
function Progress({ seek }: { seek: (s: number) => void }) {
  const { position, duration } = useProgress();
  return (
    <>
      {/* Shows where the song is; it can't be dragged to skip ahead or back. */}
      <Slider value={position} max={duration} onSeek={seek} locked />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', direction: 'ltr', marginTop: -1 }}>
        <T muted size={13} style={{ textAlign: 'left', writingDirection: 'ltr' }}>{clock(position)}</T>
        <T muted size={13} style={{ textAlign: 'right', writingDirection: 'ltr' }}>{clock(duration)}</T>
      </View>
    </>
  );
}

function PlayerScreenScreen() {
  useClockOver(useSettings().colors.dark);
  const { t, colors, flags } = useSettings();
  const player = usePlayer();
  const jam = useJam();
  const account = useAccount();
  const catalog = useCatalog();
  const menu = useTrackMenu();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const row = useRow();
  const [showQueue, setShowQueue] = useState(false);
  // A part at a time: a queue of thousands never holds the page up.
  const [queueShown, setQueueShown] = useState(25);
  const [artistSheet, setArtistSheet] = useState(false);
  const scroller = useRef<any>(null); const places = useRef({ comments: 0, queue: 0 });
  const track = player.current;
  const who = catalog.artistOf(track);
  // Under the player, like Spotify: more from this artist, then a mix from everyone else.
  const fromArtist = useMemo(() => catalog.tracks.filter((x) => x.artistId === who.id && x.id !== track?.id).slice(0, 12), [catalog.tracks, who.id, track?.id]);
  const fromOthers = useMemo(() => {
    const pool = catalog.tracks.filter((x) => x.artistId !== who.id);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool.slice(0, 12);
  // A new mix each time the artist changes, not on every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog.tracks, who.id]);
  // Settings: a plain player, no moving picture in place of the cover.
  const plain = Boolean(flags.blackPlayer);
  // Pull the top of the player down to close it, like Spotify.
  const drag = useSharedValue(0);
  const close = () => goBack();
  const pull = Gesture.Pan()
    .activeOffsetY(12)
    .failOffsetX([-20, 20])
    .onUpdate((e) => { drag.value = Math.max(0, e.translationY); })
    .onEnd((e) => {
      if (drag.value > 140 || e.velocityY > 900) drag.value = withTiming(height, { duration: 220 }, () => runOnJS(close)());
      else drag.value = withSpring(0, spring);
    });
  // Sideways on the cover: the next song slides in from its side (or the one before), like Spotify.
  const slideX = useSharedValue(0);
  const before = player.queue[player.index - 1]; const after = player.queue[player.index + 1];
  const canBack = Boolean(before); const canOn = Boolean(after);
  const turn = (on: boolean) => { if (on) player.next(); else player.jumpTo(player.index - 1); };
  useEffect(() => { slideX.value = 0; }, [track?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const sideways = Gesture.Pan().activeOffsetX([-16, 16]).failOffsetY([-14, 14])
    .onUpdate((e) => { slideX.value = (e.translationX < 0 ? canOn : canBack) ? e.translationX : e.translationX * 0.2; })
    .onEnd((e) => {
      const on = e.translationX < 0; const far = Math.abs(e.translationX) > width * 0.28 || Math.abs(e.velocityX) > 700;
      if (!far || !(on ? canOn : canBack)) { slideX.value = withSpring(0, spring); return; }
      slideX.value = withTiming(on ? -width : width, { duration: 200, easing: Easing.out(Easing.cubic) }, () => runOnJS(turn)(on));
    });
  const slideStyle = useAnimatedStyle(() => ({ transform: [{ translateX: slideX.value }] }));
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));
  const heart = useSharedValue(1);
  const heartStyle = useAnimatedStyle(() => ({ transform: [{ scale: heart.value }] }));

  if (!track) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <T muted>{t('nothingYet')}</T>
      </View>
    );
  }

  const side = 20;
  // A whole first screen on every phone: the circle gives way on the small ones.
  const cover = Math.max(170, Math.min(width * 0.84, height - insets.top - insets.bottom - 429, 460));
  const moving = Boolean(track.canvas) && !plain && !flags.dataSaver;
  const liked = account.isLiked(track.id);
  const sleepLabel = player.sleepAtEnd ? t('endOfTrack') : player.sleepAt ? t('sleepSet', { n: Math.max(1, Math.round((player.sleepAt - Date.now()) / 60000)) }) : '';

  const chooseSleep = () => {
    const choices: [string, number | 'end' | null][] = [
      [t('minutes', { n: 15 }), 15], [t('minutes', { n: 30 }), 30], [t('minutes', { n: 60 }), 60],
      [t('endOfTrack'), 'end'], [t('sleepOff'), null],
    ];
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { title: t('sleepTimer'), options: [...choices.map(([label]) => label), t('cancel')], cancelButtonIndex: choices.length },
        (i) => { if (i < choices.length) player.setSleep(choices[i][1]); },
      );
    } else {
      Alert.alert(t('sleepTimer'), undefined, choices.map(([label, value]) => ({ text: label, onPress: () => player.setSleep(value) })));
    }
  };

  const upNext = player.queue.slice(player.index + 1);
  const scrollTo = (y: number) => scroller.current?.scrollTo({ y: Math.max(0, y - insets.top - 10), animated: true });
  // A square cover is a circle; a wide one shows whole, in its own shape.
  const face = (x: Track) => {
    const shape = shapeOf(x); if (shape === 1) return <Cover square uri={x.cover} ratio={x.coverRatio} size={cover} radius={cover / 2} />;
    const wide = Math.min(width - side * 2, cover * shape, 560);
    return <Cover square uri={x.cover} ratio={x.coverRatio} size={Math.round(wide / shape)} width={wide} radius={28} />;
  };
  const quiet = colors.muted;
  // What has no button of its own here.
  const more = () => menu.open(track, { first: [
    { icon: 'timer-outline', label: t('sleepTimer') + (sleepLabel ? ' · ' + sleepLabel : ''), onPress: chooseSleep },
    { icon: jam.jam ? 'people' : 'people-outline', label: t('jam'), onPress: () => router.push('/jam') },
    ...(AirPlayButton ? [{ icon: 'tv-outline', label: t('airplay'), onPress: () => {}, over: <AirPlayButton tint="#00000000" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> }] : []),
    { icon: 'close', label: t('closePlayer'), onPress: () => { goBack(); player.close(); } },
  ] });

  return (
    <Animated.View style={[{ flex: 1, backgroundColor: colors.bg, overflow: 'hidden' }, dragStyle]}>
      <ScrollView ref={scroller} contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 30, paddingHorizontal: side }} showsVerticalScrollIndicator={false}>
        <GestureDetector gesture={Gesture.Race(sideways, pull)}>
        <View>
        <View style={[row, { justifyContent: 'space-between', alignItems: 'center', height: 30, marginHorizontal: -2 }]}>
          <Press onPress={() => goBack()} hitSlop={14} scaleTo={0.85} accessibilityLabel={t('cancel')}><Icon name="w-t-down" size={28} /></Press>
          {jam.jam ? (
            <Press onPress={() => router.push('/jam')} scaleTo={0.96} style={{ flex: 1, alignItems: 'center' }}>
              <View style={[row, { gap: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, backgroundColor: colors.raised, maxWidth: '84%' }]}>
                <Icon name="people" size={14} />
                <T weight="bold" size={12} numberOfLines={1}>{jam.jam.mine ? t('jamHosting') : t('jamWith', { name: jam.jam.host.name || '@' + jam.jam.host.username })}</T>
              </View>
            </Press>
          ) : null}
          <Press onPress={more} hitSlop={14} scaleTo={0.85} accessibilityLabel={t('more')}><Icon name="w-t-dots" size={28} /></Press>
        </View>

        <View style={{ alignItems: 'center', justifyContent: 'center', height: cover, marginTop: 26, marginBottom: 32 }}>
          {/* The covers on either side, waiting just off the screen. */}
          {([[before, -width], [after, width]] as [Track | undefined, number][]).map(([x, at]) => (x ? <Animated.View key={'side' + at} pointerEvents="none" style={[{ position: 'absolute', left: at, right: -at, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }, slideStyle]}>{face(x)}</Animated.View> : null))}
          <Animated.View key={track.id} style={slideStyle}>
            {/* The artist's moving picture plays in the circle, in place of the cover. */}
            {moving ? <View style={{ width: cover, height: cover, borderRadius: cover / 2, overflow: 'hidden' }}><CanvasView uri={track.canvas!} /></View> : face(track)}
          </Animated.View>
        </View>
        </View>
        </GestureDetector>

        <View style={{ minHeight: 94, alignItems: 'center' }}>
          <Big center most={40} tall={92}>{track.title}</Big>
          {/* The artist's name opens the artist card (Follow, add the song). */}
          <Press onPress={() => setArtistSheet(true)} hitSlop={8} scaleTo={0.97} style={{ marginTop: 3 }}>
            <T muted size={17} numberOfLines={1} style={{ textAlign: 'center' }}>{who.name}</T>
          </Press>
        </View>

        <Progress seek={player.seek} />

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 27, direction: 'ltr' }}>
          <Press haptic onPress={() => player.setShuffle(!player.shuffle)} hitSlop={10} accessibilityLabel={t('shuffle')} accessibilityState={{ selected: player.shuffle }}>
            <Icon name="w-t-shuffle" size={26} />{player.shuffle ? <OnDot /> : null}
          </Press>
          <Press haptic onPress={player.previous} hitSlop={10} accessibilityLabel={t('previous')}><View style={{ transform: [{ scaleX: -1 }] }}><Icon name="w-t-next" size={36} /></View></Press>
          <Press haptic="strong" onPress={player.toggle} scaleTo={0.9} accessibilityLabel={player.playing ? t('pause') : t('play')}
            style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}>
            <PlayIcon playing={Boolean(player.playing)} size={34} color={colors.solidText} />
          </Press>
          <Press haptic onPress={player.next} hitSlop={10} accessibilityLabel={t('next')}><Icon name="w-t-next" size={36} /></Press>
          <Press haptic onPress={player.cycleRepeat} hitSlop={10} accessibilityLabel={t('repeat')} accessibilityState={{ selected: player.repeat !== 'none' }}>
            <Icon name="w-t-repeat" size={26} />
            {player.repeat === 'single' ? <T weight="bold" size={10} style={{ position: 'absolute', right: -6, top: -5, textAlign: 'center' }}>1</T> : null}
            {player.repeat !== 'none' ? <OnDot /> : null}
          </Press>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 46, paddingHorizontal: 6, direction: 'ltr' }}>
          <Press onPress={() => scrollTo(places.current.comments)} hitSlop={12} accessibilityLabel={t('comments')}><Icon name="w-t-comment" size={25} /></Press>
          <Press haptic onPress={() => { heart.value = withSequence(withSpring(1.35, spring), withSpring(1, spring)); account.toggleLike(track.id); }} hitSlop={12} scaleTo={0.8} accessibilityLabel={t('like')} accessibilityState={{ selected: liked }}>
            <Animated.View style={heartStyle}><Icon name={liked ? 'w-t-heart-on' : 'w-t-heart'} size={26} color={liked ? LIKED : undefined} /></Animated.View>
          </Press>
          <Press haptic onPress={() => shareTrack(track)} hitSlop={12} accessibilityLabel={t('share')}><Icon name="w-t-share" size={25} /></Press>
          <Press onPress={() => { const on = !showQueue; setShowQueue(on); if (on) setTimeout(() => scrollTo(places.current.queue), 60); }} hitSlop={12} accessibilityLabel={t('upNext')} accessibilityState={{ selected: showQueue }}><Icon name="w-t-lines" size={25} />{showQueue ? <OnDot /> : null}</Press>
        </View>

        <View style={{ height: 34 }} onLayout={(e) => { places.current.queue = e.nativeEvent.layout.y + 20; }} />
        <Reactions trackId={track.id} />

        {showQueue && (
          <View style={{ marginTop: 26, borderRadius: 22, backgroundColor: colors.raised, paddingVertical: 10 }}>
            <T weight="bold" size={16} style={{ paddingHorizontal: 14, paddingVertical: 8 }}>{t('upNext')}</T>
            {upNext.length ? upNext.slice(0, queueShown).map((item, i) => (
              <Animated.View key={item.id + '-' + upNext.slice(0, i).filter((x) => x.id === item.id).length} entering={i < 12 ? arrive(i, 12) : undefined} exiting={leave} layout={reflow}>
              <Press onPress={() => player.jumpTo(player.index + 1 + i)} onLongPress={() => menu.open(item)} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 14, paddingVertical: 6, alignItems: 'center' }]}>
                <Cover uri={item.cover} ratio={item.coverRatio} square size={48} radius={13} />
                <Names title={item.title} under={catalog.artistOf(item).name} size={15.5} />
                {i ? <Press onPress={() => player.moveToNext(player.index + 1 + i)} hitSlop={8} accessibilityLabel={t('playNext')}><Icon name="arrow-up" size={19} color={quiet} /></Press> : null}
                <Press onPress={() => player.removeFromQueue(player.index + 1 + i)} hitSlop={8} accessibilityLabel={t('remove')}><Icon name="close" size={20} color={quiet} /></Press>
              </Press>
              </Animated.View>
            )) : <T muted size={14} style={{ paddingHorizontal: 14, paddingBottom: 8 }}>{t('nothingYet')}</T>}
            {upNext.length > queueShown ? <Press onPress={() => setQueueShown((n) => n + 40)} style={{ padding: 14, alignItems: 'center' }}><T weight="bold" size={14}>{t('moreSongs', { n: upNext.length - queueShown })}</T></Press> : null}
          </View>
        )}

        <SongWords track={track} artist={who.name} />
        <View onLayout={(e) => { places.current.comments = e.nativeEvent.layout.y; }}><Comments trackId={track.id} /></View>

        <View style={{ height: 26 }} />
        {([[t('moreFromMe'), fromArtist], [t('fromOthers'), fromOthers]] as const).map(([title, list]) => (list.length ? (
          <View key={title} style={{ marginHorizontal: -side }}><Shelf title={title}>{list.map((x) => <Card key={x.id} track={x} onPress={() => player.playList([...list], x.id)} />)}</Shelf></View>
        ) : null))}

        <Press onPress={() => { goBack(); router.push({ pathname: '/artist', params: { id: String(who.id) } }); }} scaleTo={0.98} style={{ marginTop: 10, borderRadius: 22, overflow: 'hidden', backgroundColor: colors.raised }}>
          {who.avatar || who.cover ? (
            <Image source={{ uri: who.avatar || who.cover }} style={{ width: '100%', height: 240 }} contentFit="cover" contentPosition="top" />
          ) : null}
          <View style={{ padding: 16, gap: 6 }}>
            <T weight="bold" size={16}>{t('about')}</T>
            <T weight="bold" size={18}>{who.name}</T>
            {who.bio ? <T muted size={14} numberOfLines={3}>{who.bio}</T> : null}
          </View>
        </Press>
      </ScrollView>
      {artistSheet ? <ArtistSheet artist={who} track={track} onClose={() => setArtistSheet(false)} /> : null}
    </Animated.View>
  );
}

// Tapping the artist's name under the song, like Spotify: a glass card with the artist (Follow)
// and the song (add to Liked). Apple's Liquid Glass on iOS 26, blurred glass before.
function ArtistSheet({ artist, track, onClose }: { artist: Artist; track: Track; onClose: () => void }) {
  const { t, colors } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const row = useRow();
  const p = useSharedValue(0);
  // Follows the finger like Spotify's: drag it up and it grows to the top, drag it down and it goes.
  const drag = useSharedValue(0);
  const start = useSharedValue(0);
  const contentH = useSharedValue(170);
  const top = useSharedValue(-400);
  useEffect(() => { p.value = withTiming(1, { duration: 380, easing: Easing.out(Easing.cubic) }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = (next?: () => void) => {
    p.value = withTiming(0, { duration: 220, easing: Easing.in(Easing.cubic) });
    drag.value = withTiming(Math.max(drag.value, 0) + 80, { duration: 220 });
    setTimeout(() => { onClose(); next?.(); }, 230);
  };
  const pan = Gesture.Pan()
    .onBegin(() => { start.value = drag.value; })
    .onUpdate((e) => {
      const next = start.value + e.translationY;
      // Past the top it barely moves (a soft stop), downwards it follows freely.
      drag.value = next < top.value ? top.value + (next - top.value) * 0.15 : next;
    })
    .onEnd((e) => {
      if (drag.value > 90 || e.velocityY > 900) {
        drag.value = withTiming(screen.height, { duration: 260, easing: Easing.in(Easing.cubic) });
        p.value = withTiming(0, { duration: 260 }, (done) => { if (done) runOnJS(onClose)(); });
      } else if (drag.value < top.value / 2 || e.velocityY < -900) {
        drag.value = withSpring(top.value, { damping: 22, stiffness: 220 });
      } else {
        drag.value = withSpring(0, { damping: 22, stiffness: 220 });
      }
    });
  const dimStyle = useAnimatedStyle(() => ({ opacity: p.value * (1 + Math.min(0.6, Math.max(0, -drag.value) / 800)) }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * 60 + Math.max(0, drag.value) } as const, { scale: 0.96 + p.value * 0.04 } as const] as any,
  }));
  // Dragged up, the card itself grows taller (its bottom stays put).
  const growStyle = useAnimatedStyle(() => ({ height: contentH.value + Math.max(0, -drag.value) }));
  const following = account.isFollowing(artist.id);
  const liked = account.isLiked(track.id);
  const needAccount = () => close(() => { goBack(); setTimeout(() => router.push('/account'), 250); });
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 900 }}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)' }, dimStyle]}>
        <Press onPress={() => close()} scaleTo={1} style={{ flex: 1 }}><View style={{ flex: 1 }} /></Press>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[{ position: 'absolute', left: 10, right: 10, bottom: insets.bottom + 8 }, cardStyle]}>
          <Animated.View style={[{ borderRadius: 34, overflow: 'hidden' }, growStyle]}>
            <Glass radius={34} intensity={70} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
            <View onLayout={(e) => { contentH.value = e.nativeEvent.layout.height; top.value = -Math.max(0, screen.height - insets.top - insets.bottom - 70 - e.nativeEvent.layout.height); }} style={{ paddingTop: 10, paddingBottom: 14 }}>
              <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.35)', marginBottom: 6 }} />
            <Press onPress={() => close(() => { goBack(); setTimeout(() => router.push({ pathname: '/artist', params: { id: String(artist.id) } }), 250); })} scaleTo={0.98} style={[row, { gap: 14, paddingHorizontal: 16, paddingVertical: 10 }]}>
              <Avatar name={artist.name} uri={artist.avatar || artist.cover} size={64} />
              <View style={{ flex: 1, gap: 3 }}>
                <View style={[row, { gap: 6 }]}>
                  <T weight="medium" size={18} numberOfLines={1} style={{ flexShrink: 1 }}>{artist.name}</T>
                  {artist.verified || artist.owner ? <VerifiedBadge page={artist} tone={artist.verified} size={14} owner={artist.owner} /> : null}
                </View>
                <T muted size={14}>{t('artistLabel')}</T>
              </View>
              <Press haptic onPress={() => (account.listener ? account.toggleFollow(artist.id) : needAccount())} scaleTo={0.92}
                style={{ paddingHorizontal: 18, height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: following ? 'transparent' : colors.muted, backgroundColor: following ? colors.solid : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" size={14} style={{ color: following ? colors.solidText : colors.text }}>{following ? t('following') : t('followArtist')}</T>
              </Press>
            </Press>
            <View style={[row, { gap: 14, paddingHorizontal: 16, paddingVertical: 8 }]}>
              <Cover uri={track.cover} ratio={track.coverRatio} size={64} radius={8} />
              <View style={{ flex: 1, gap: 3 }}>
                <T weight="medium" size={18} numberOfLines={1}>{track.title}</T>
                <T muted size={14}>{t('frequencyLabel')}</T>
              </View>
              <Press haptic onPress={() => (account.listener ? account.toggleLike(track.id) : needAccount())} hitSlop={10} scaleTo={0.8} style={{ paddingHorizontal: 8 }}>
                <Icon name={liked ? 'checkmark-circle' : 'add-circle-outline'} size={30} color={liked ? colors.text : colors.muted} />
              </Press>
            </View>
            </View>
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/** The app's own black or white, whatever theme it wears; the buttons are the theme's. */
function Plain() { return <Wearing colors={ofMusic(still(useSettings().colors))}><PlayerScreenScreen /></Wearing>; }

// The player is shown above the app on iPhone, so its song menu and share sheet live inside it
// (the app's own ones can't appear on top of it).
export default function PlayerScreen() {
  return (
    <TrackMenuProvider inPlayer>
      <Plain />
      <ShareSheetHost />
    </TrackMenuProvider>
  );
}

/** It's on. */
function OnDot() { const { colors } = useSettings(); return <View style={{ position: 'absolute', bottom: -9, alignSelf: 'center', width: 5, height: 5, borderRadius: 3, backgroundColor: colors.solidInk }} />; }
