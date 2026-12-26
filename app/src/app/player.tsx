// Full-screen player: big cover, like, seek bar, shuffle / previous / play / next / repeat,
// sleep timer, share, what plays next, and the artist card underneath.
import { goBack } from '../lib/goBack';
import { arrive, leave, reflow } from '../lib/motion';
import { RowScroll } from '../components/WaveSheets';
import { PlayIcon } from '../components/Moving';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming, FadeIn, FadeInDown } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { ActionSheetIOS, ActivityIndicator, Alert, Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Slider } from '../components/Slider';
import { ShareSheetHost, shade } from '../components/ShareSheet';
import { CanvasView, Reactions } from '../components/Social';
import { SongWords } from '../components/TrackExtras';
import { Comments } from '../components/Comments';
import { AirPlayButton } from '../../modules/luka-device';
import { downloadSongs, downloadsSupported, downloadsVersion, isDownloaded, removeDownloads, subscribeDownloads } from '../lib/songCache';
import { TrackMenuProvider, shareTrack, useTrackMenu } from '../components/TrackMenu';
import { Avatar, Cover, Glass, GlassIcon, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { useCatalog, type Artist, type Track } from '../lib/catalog';
import { clock, usePlayer, useProgress } from '../lib/player';
import { useJam } from '../lib/jam';
import { Still, useSettings } from '../lib/settings';
import { spring } from '../lib/theme';

/** A rounded box with a title and tall cards you swipe sideways, like Spotify's "Explore" under the player. */
function Explore({ title, items, onPick, showArtist = false }: { title: string; items: Track[]; onPick: (item: Track) => void; showArtist?: boolean }) {
  const { colors, rtl } = useSettings();
  const catalog = useCatalog();
  return (
    <Animated.View entering={FadeInDown.duration(380)} style={{ marginTop: 26, borderRadius: 16, backgroundColor: colors.raised, paddingVertical: 18 }}>
      <T weight="bold" size={17} style={{ paddingHorizontal: 16, marginBottom: 14 }}>{title}</T>
      <RowScroll contentContainerStyle={{ paddingHorizontal: 16, gap: 12, flexGrow: 1, flexDirection: rtl ? 'row-reverse' : 'row' }}>
        {items.map((item) => (
          <Press key={item.id} onPress={() => onPick(item)} scaleTo={0.95} style={{ width: 132, height: 196, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.bg }}>
            <View style={{ position: 'absolute', top: 0, bottom: 0, left: '50%', marginLeft: -98, width: 196 }}>
              <Cover uri={item.cover} ratio={item.coverRatio} size={196} radius={0} />
            </View>
            <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.75)']} locations={[0.45, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
            <View style={{ position: 'absolute', left: 10, right: 10, bottom: 10 }}>
              <T weight="bold" size={14} numberOfLines={2} style={{ color: '#fff' }}>{item.title}</T>
              {showArtist ? <T size={12} numberOfLines={1} style={{ color: 'rgba(255,255,255,0.75)' }}>{catalog.artistOf(item).name}</T> : null}
            </View>
          </Press>
        ))}
      </RowScroll>
    </Animated.View>
  );
}

// The bar and the clocks: the only part of the player that redraws as the song plays.
function Progress({ seek }: { seek: (s: number) => void }) {
  const { position, duration } = useProgress();
  return (
    <>
      {/* Shows where the song is; it can't be dragged to skip ahead or back. */}
      <Slider value={position} max={duration} onSeek={seek} locked />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', direction: 'ltr' }}>
        <T muted size={12} style={{ textAlign: 'left', writingDirection: 'ltr' }}>{clock(position)}</T>
        <T muted size={12} style={{ textAlign: 'right', writingDirection: 'ltr' }}>-{clock(Math.max(0, duration - position))}</T>
      </View>
    </>
  );
}

function PlayerScreenScreen() {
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
  // The cover settles back a little when paused and grows when playing, like music apps.
  // The cover stays still, like Spotify.
  const rest = 1;
  const coverScale = useSharedValue(player.playing ? 1 : rest);
  const coverStyle = useAnimatedStyle(() => ({ transform: [{ scale: coverScale.value }] }));
  // Like Spotify: the background takes the cover's colour and eases into the next one.
  const baseTint = colors.dark ? '#1c1d21' : '#e9e9ec';
  // Plain black player (Settings): no colour from the cover.
  const plain = Boolean(flags.blackPlayer);
  const tintOf = (c?: string) => (plain ? colors.bg : c ? (colors.dark ? shade(c, 0.38) : shade(c, 0.5, '#ffffff')) : baseTint);
  const tint = useSharedValue(tintOf(track?.color));
  useEffect(() => { tint.value = withTiming(tintOf(track?.color), { duration: 900, easing: Easing.inOut(Easing.cubic) }); }, [track?.color, colors.dark, plain]); // eslint-disable-line react-hooks/exhaustive-deps
  const tintStyle = useAnimatedStyle(() => ({ backgroundColor: tint.value }));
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

  const side = 24;
  const cover = Math.min(width - side * 2, 420);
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
  const dim = colors.dark ? 'rgba(255,255,255,0.55)' : 'rgba(17,17,17,0.5)';

  return (
    <Animated.View style={[{ flex: 1, backgroundColor: colors.bg, overflow: 'hidden' }, dragStyle]}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: '75%' }, tintStyle]} />
      {!plain && !track.color && track.cover && !track.canvas ? <Image source={{ uri: track.cover }} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '70%', opacity: 0.6 }} blurRadius={60} contentFit="cover" /> : null}
      {/* The artist's Canvas fills the screen behind the controls (like Spotify), instead of the cover. */}
      {track.canvas && !plain && !flags.dataSaver ? (
        <View key={'canvas' + track.id} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: height * 0.82 }}>
          <CanvasView uri={track.canvas} />
          <LinearGradient colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0)', colors.bg]} locations={[0, 0.35, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        </View>
      ) : (
        <LinearGradient colors={['rgba(0,0,0,0)', colors.bg]} locations={[0.35, 0.75]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      )}

      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 30, paddingHorizontal: side }} showsVerticalScrollIndicator={false}>
        <GestureDetector gesture={Gesture.Race(sideways, pull)}>
        <View>
        <View style={[row, { justifyContent: 'space-between', height: 44 }]}>
          <GlassIcon icon="chevron-down" size={40} iconSize={24} onPress={() => goBack()} label={t('cancel')} />
          {jam.jam ? (
            <Press onPress={() => router.push('/jam')} scaleTo={0.96} style={{ flex: 1, alignItems: 'center' }}>
              <View style={[row, { gap: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.14)' }]}>
                <Icon name="people" size={14} />
                <T weight="bold" size={12} numberOfLines={1}>{jam.jam.mine ? t('jamHosting') : t('jamWith', { name: jam.jam.host.name || '@' + jam.jam.host.username })}</T>
              </View>
            </Press>
          ) : <T weight="bold" size={14} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{who.name}</T>}
          <Press onPress={() => menu.open(track)} hitSlop={12}><Icon name="ellipsis-horizontal" size={24} /></Press>
        </View>

        {/* The card takes the picture's own shape (square, or 16:9 for YouTube-size pictures), centred in a
            fixed space so the controls never move between songs. */}
        <View style={{ alignItems: 'center', justifyContent: 'center', height: cover, marginTop: 34, marginBottom: 40 }}>
          {/* The covers on either side, waiting just off the screen. */}
          {([[before, -width], [after, width]] as [Track | undefined, number][]).map(([x, at]) => (x && !track.canvas ? <Animated.View key={'side' + at} pointerEvents="none" style={[{ position: 'absolute', left: at, right: -at, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }, slideStyle]}><Cover uri={x.cover} ratio={x.coverRatio} size={cover} maxHeight={cover} natural radius={10} /></Animated.View> : null))}
          <Animated.View style={slideStyle}>
          <Animated.View style={[{ shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 28, shadowOffset: { width: 0, height: 18 } }, coverStyle]}>
            {track.canvas ? null : (
              <Animated.View key={track.id}>
                <Cover uri={track.cover} ratio={track.coverRatio} size={cover} maxHeight={cover} natural radius={10} />
              </Animated.View>
            )}
          </Animated.View>
          </Animated.View>
        </View>
        </View>
        </GestureDetector>

        <View style={[row, { gap: 12 }]}>
          <View style={{ flex: 1 }}>
            <T weight="bold" size={22} numberOfLines={1}>{track.title}</T>
            {/* The artist's name opens the artist card (Follow, add the song). */}
            <Press onPress={() => setArtistSheet(true)} hitSlop={8} scaleTo={0.97}>
              <T muted size={15} numberOfLines={1}>{who.name}</T>
            </Press>
          </View>
          <Press haptic onPress={() => { heart.value = withSequence(withSpring(1.35, spring), withSpring(1, spring)); account.toggleLike(track.id); }} hitSlop={12} scaleTo={0.8} accessibilityLabel={t('like')}>
            <Animated.View style={heartStyle}><Icon name={liked ? 'heart' : 'heart-outline'} size={28} /></Animated.View>
          </Press>
        </View>

        <Reactions trackId={track.id} />

        <View style={{ marginTop: 16 }}>
          <Progress seek={player.seek} />
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, direction: 'ltr' }}>
          <Press haptic onPress={() => player.setShuffle(!player.shuffle)} hitSlop={10} accessibilityLabel={t('shuffle')}>
            <Icon name="shuffle" size={26} color={player.shuffle ? colors.text : dim} />
            {player.shuffle && <View style={{ alignSelf: 'center', width: 4, height: 4, borderRadius: 2, backgroundColor: colors.solid, marginTop: 3 }} />}
          </Press>
          <Press haptic onPress={player.previous} hitSlop={10} accessibilityLabel={t('previous')}><Icon name="play-skip-back" size={34} /></Press>
          <Press haptic="strong" onPress={player.toggle} scaleTo={0.9} accessibilityLabel={player.playing ? t('pause') : t('play')}
            style={{ width: 70, height: 70, borderRadius: 35, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <PlayIcon playing={Boolean(player.playing)} size={32} color={colors.accentText} />
          </Press>
          <Press haptic onPress={player.next} hitSlop={10} accessibilityLabel={t('next')}><Icon name="play-skip-forward" size={34} /></Press>
          <Press haptic onPress={player.cycleRepeat} hitSlop={10} accessibilityLabel={t('repeat')}>
            <View>
              <Icon name="repeat" size={26} color={player.repeat === 'none' ? dim : colors.text} />
              {player.repeat === 'single' && <T weight="bold" size={9} style={{ position: 'absolute', right: -4, top: -4, textAlign: 'center' }}>1</T>}
            </View>
            {player.repeat !== 'none' && <View style={{ alignSelf: 'center', width: 4, height: 4, borderRadius: 2, backgroundColor: colors.solid, marginTop: 3 }} />}
          </Press>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, direction: 'ltr' }}>
          <Press haptic onPress={chooseSleep} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityLabel={t('sleepTimer')}>
            <Icon name="timer-outline" size={22} color={sleepLabel ? colors.text : dim} />
            {sleepLabel ? <T size={12}>{sleepLabel}</T> : null}
          </Press>
          <View style={{ flexDirection: 'row', gap: 26 }}>
            <Press haptic onPress={() => router.push('/jam')} hitSlop={10} accessibilityLabel={t('jam')}><Icon name={jam.jam ? 'people' : 'people-outline'} size={23} color={jam.jam ? colors.text : dim} /></Press>
            {AirPlayButton ? <AirPlayButton tint={colors.text} style={{ width: 24, height: 24 }} /> : null}
            {/* Download this song for listening with no internet. */}
            {downloadsSupported && track.audioUrl ? <DownloadButton url={track.audioUrl} /> : null}
            <Press haptic onPress={() => shareTrack(track)} hitSlop={10} accessibilityLabel={t('share')}><Icon name="share-outline" size={22} /></Press>
            <Press onPress={() => setShowQueue((on) => !on)} hitSlop={10} accessibilityLabel={t('upNext')}><Icon name="list" size={24} color={showQueue ? colors.text : dim} /></Press>
          </View>
        </View>

        {showQueue && (
          <View style={{ marginTop: 26, borderRadius: 16, backgroundColor: colors.raised, paddingVertical: 8 }}>
            <T weight="bold" size={16} style={{ paddingHorizontal: 14, paddingVertical: 8 }}>{t('upNext')}</T>
            {upNext.length ? upNext.slice(0, queueShown).map((item, i) => (
              <Animated.View key={item.id + '-' + upNext.slice(0, i).filter((x) => x.id === item.id).length} entering={i < 12 ? arrive(i, 12) : undefined} exiting={leave} layout={reflow}>
              <Press onPress={() => player.jumpTo(player.index + 1 + i)} onLongPress={() => menu.open(item)} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 14, paddingVertical: 6, alignItems: 'center' }]}>
                <Cover uri={item.cover} ratio={item.coverRatio} size={42} radius={4} />
                <View style={{ flex: 1 }}><T weight="medium" size={15} numberOfLines={1}>{item.title}</T><T muted size={12} numberOfLines={1}>{catalog.artistOf(item).name}</T></View>
                {i ? <Press onPress={() => player.moveToNext(player.index + 1 + i)} hitSlop={8} accessibilityLabel={t('playNext')}><Icon name="arrow-up" size={19} color={dim} /></Press> : null}
                <Press onPress={() => player.removeFromQueue(player.index + 1 + i)} hitSlop={8} accessibilityLabel={t('remove')}><Icon name="close" size={20} color={dim} /></Press>
              </Press>
              </Animated.View>
            )) : <T muted size={14} style={{ paddingHorizontal: 14, paddingBottom: 8 }}>{t('nothingYet')}</T>}
            {upNext.length > queueShown ? <Press onPress={() => setQueueShown((n) => n + 40)} style={{ padding: 14, alignItems: 'center' }}><T weight="bold" size={14}>{t('moreSongs', { n: upNext.length - queueShown })}</T></Press> : null}
          </View>
        )}

        <SongWords track={track} artist={who.name} />
        <Comments trackId={track.id} />

        {fromArtist.length ? (
          <Explore title={t('moreFromMe')} items={fromArtist} onPick={(item) => player.playList(fromArtist, item.id)} />
        ) : null}
        {fromOthers.length ? (
          <Explore title={t('fromOthers')} items={fromOthers} onPick={(item) => player.playList(fromOthers, item.id)} showArtist />
        ) : null}

        <Press onPress={() => { goBack(); router.push({ pathname: '/artist', params: { id: String(who.id) } }); }} scaleTo={0.98} style={{ marginTop: 26, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.raised }}>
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

// The player is shown above the app on iPhone, so its song menu and share sheet live inside it
// (the app's own ones can't appear on top of it).
export default function PlayerScreen() {
  return (
    <TrackMenuProvider inPlayer>
      <Still><PlayerScreenScreen /></Still>
      <ShareSheetHost />
    </TrackMenuProvider>
  );
}

function DownloadButton({ url }: { url: string }) {
  useSyncExternalStore(subscribeDownloads, downloadsVersion, downloadsVersion);
  const [busy, setBusy] = useState(false);
  const on = isDownloaded(url);
  return (
    <Press haptic onPress={async () => { if (on) { removeDownloads([url]); return; } setBusy(true); await downloadSongs([url]); setBusy(false); }} hitSlop={10}>
      {busy ? <ActivityIndicator size="small" /> : <Icon name={on ? 'arrow-down-circle' : 'arrow-down-circle-outline'} size={23} />}
    </Press>
  );
}
