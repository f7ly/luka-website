// Full-screen player: big cover, like, seek bar, shuffle / previous / play / next / repeat,
// sleep timer, share, what plays next, and the artist card underneath.
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming, FadeIn, FadeInDown } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { ActionSheetIOS, Alert, Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Slider } from '../components/Slider';
import { ShareSheetHost, shade } from '../components/ShareSheet';
import { TrackMenuProvider, shareTrack, useTrackMenu } from '../components/TrackMenu';
import { Cover, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { useCatalog, type Track } from '../lib/catalog';
import { clock, usePlayer, useProgress } from '../lib/player';
import { useSettings } from '../lib/settings';
import { spring } from '../lib/theme';

/** A rounded box with a title and tall cards you swipe sideways, like Spotify's "Explore" under the player. */
function Explore({ title, items, onPick, showArtist = false }: { title: string; items: Track[]; onPick: (item: Track) => void; showArtist?: boolean }) {
  const { colors, rtl } = useSettings();
  const catalog = useCatalog();
  return (
    <Animated.View entering={FadeInDown.duration(380)} style={{ marginTop: 26, borderRadius: 16, backgroundColor: colors.raised, paddingVertical: 18 }}>
      <T weight="bold" size={17} style={{ paddingHorizontal: 16, marginBottom: 14 }}>{title}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12, flexGrow: 1, flexDirection: rtl ? 'row-reverse' : 'row' }}>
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
      </ScrollView>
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
  const account = useAccount();
  const catalog = useCatalog();
  const menu = useTrackMenu();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const row = useRow();
  const [showQueue, setShowQueue] = useState(false);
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
  const tintOf = (c?: string) => (c ? (colors.dark ? shade(c, 0.38) : shade(c, 0.5, '#ffffff')) : baseTint);
  const tint = useSharedValue(tintOf(track?.color));
  useEffect(() => { tint.value = withTiming(tintOf(track?.color), { duration: 900, easing: Easing.inOut(Easing.cubic) }); }, [track?.color, colors.dark]); // eslint-disable-line react-hooks/exhaustive-deps
  const tintStyle = useAnimatedStyle(() => ({ backgroundColor: tint.value }));
  // Pull the top of the player down to close it, like Spotify.
  const drag = useSharedValue(0);
  const close = () => router.back();
  const pull = Gesture.Pan()
    .activeOffsetY(12)
    .failOffsetX([-20, 20])
    .onUpdate((e) => { drag.value = Math.max(0, e.translationY); })
    .onEnd((e) => {
      if (drag.value > 140 || e.velocityY > 900) drag.value = withTiming(height, { duration: 220 }, () => runOnJS(close)());
      else drag.value = withSpring(0, spring);
    });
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
      {!track.color && track.cover ? <Image source={{ uri: track.cover }} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '70%', opacity: 0.6 }} blurRadius={60} contentFit="cover" /> : null}
      <LinearGradient colors={['rgba(0,0,0,0)', colors.bg]} locations={[0.35, 0.75]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />

      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 30, paddingHorizontal: side }} showsVerticalScrollIndicator={false}>
        <GestureDetector gesture={pull}>
        <View>
        <View style={[row, { justifyContent: 'space-between', height: 44 }]}>
          <Press onPress={() => router.back()} hitSlop={12} accessibilityLabel={t('cancel')}><Icon name="chevron-down" size={28} /></Press>
          <T weight="bold" size={14} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{who.name}</T>
          <Press onPress={() => menu.open(track)} hitSlop={12}><Icon name="ellipsis-horizontal" size={24} /></Press>
        </View>

        <View style={{ alignItems: 'center', marginTop: 34, marginBottom: 40 }}>
          <Animated.View style={[{ shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 28, shadowOffset: { width: 0, height: 18 } }, coverStyle]}>
            <Animated.View key={track.id} entering={FadeIn.duration(220)}>
              <Cover uri={track.cover} ratio={track.coverRatio} size={cover} radius={10} />
            </Animated.View>
          </Animated.View>
        </View>
        </View>
        </GestureDetector>

        <View style={[row, { gap: 12 }]}>
          <View style={{ flex: 1 }}>
            <T weight="bold" size={22} numberOfLines={1}>{track.title}</T>
            <T muted size={15}>{who.name}</T>
          </View>
          <Press haptic onPress={() => { heart.value = withSequence(withSpring(1.35, spring), withSpring(1, spring)); account.toggleLike(track.id); }} hitSlop={12} scaleTo={0.8} accessibilityLabel={t('like')}>
            <Animated.View style={heartStyle}><Icon name={liked ? 'heart' : 'heart-outline'} size={28} /></Animated.View>
          </Press>
        </View>

        <View style={{ marginTop: 16 }}>
          <Progress seek={player.seek} />
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, direction: 'ltr' }}>
          <Press haptic onPress={() => player.setShuffle(!player.shuffle)} hitSlop={10} accessibilityLabel={t('shuffle')}>
            <Icon name="shuffle" size={26} color={player.shuffle ? colors.text : dim} />
            {player.shuffle && <View style={{ alignSelf: 'center', width: 4, height: 4, borderRadius: 2, backgroundColor: colors.text, marginTop: 3 }} />}
          </Press>
          <Press haptic onPress={player.previous} hitSlop={10} accessibilityLabel={t('previous')}><Icon name="play-skip-back" size={34} /></Press>
          <Press haptic="strong" onPress={player.toggle} scaleTo={0.9} accessibilityLabel={player.playing ? t('pause') : t('play')}
            style={{ width: 70, height: 70, borderRadius: 35, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={player.playing ? 'pause' : 'play'} size={32} color={colors.accentText} />
          </Press>
          <Press haptic onPress={player.next} hitSlop={10} accessibilityLabel={t('next')}><Icon name="play-skip-forward" size={34} /></Press>
          <Press haptic onPress={player.cycleRepeat} hitSlop={10} accessibilityLabel={t('repeat')}>
            <View>
              <Icon name="repeat" size={26} color={player.repeat === 'none' ? dim : colors.text} />
              {player.repeat === 'single' && <T weight="bold" size={9} style={{ position: 'absolute', right: -4, top: -4, textAlign: 'center' }}>1</T>}
            </View>
            {player.repeat !== 'none' && <View style={{ alignSelf: 'center', width: 4, height: 4, borderRadius: 2, backgroundColor: colors.text, marginTop: 3 }} />}
          </Press>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, direction: 'ltr' }}>
          <Press haptic onPress={chooseSleep} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityLabel={t('sleepTimer')}>
            <Icon name="timer-outline" size={22} color={sleepLabel ? colors.text : dim} />
            {sleepLabel ? <T size={12}>{sleepLabel}</T> : null}
          </Press>
          <View style={{ flexDirection: 'row', gap: 26 }}>
            <Press haptic onPress={() => shareTrack(track)} hitSlop={10} accessibilityLabel={t('share')}><Icon name="share-outline" size={22} /></Press>
            <Press onPress={() => setShowQueue((on) => !on)} hitSlop={10} accessibilityLabel={t('upNext')}><Icon name="list" size={24} color={showQueue ? colors.text : dim} /></Press>
          </View>
        </View>

        {showQueue && (
          <View style={{ marginTop: 26, borderRadius: 16, backgroundColor: colors.raised, paddingVertical: 8 }}>
            <T weight="bold" size={16} style={{ paddingHorizontal: 14, paddingVertical: 8 }}>{t('upNext')}</T>
            {upNext.length ? upNext.map((item, i) => (
              <Press key={`${item.id}-${i}`} onPress={() => player.jumpTo(player.index + 1 + i)} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 14, paddingVertical: 6 }]}>
                <Cover uri={item.cover} ratio={item.coverRatio} size={42} radius={4} />
                <T weight="medium" size={15} numberOfLines={1} style={{ flex: 1 }}>{item.title}</T>
              </Press>
            )) : <T muted size={14} style={{ paddingHorizontal: 14, paddingBottom: 8 }}>{t('nothingYet')}</T>}
          </View>
        )}

        {fromArtist.length ? (
          <Explore title={t('moreFromMe')} items={fromArtist} onPick={(item) => player.playList(fromArtist, item.id)} />
        ) : null}
        {fromOthers.length ? (
          <Explore title={t('fromOthers')} items={fromOthers} onPick={(item) => player.playList(fromOthers, item.id)} showArtist />
        ) : null}

        <Press onPress={() => { router.back(); router.push({ pathname: '/artist', params: { id: String(who.id) } }); }} scaleTo={0.98} style={{ marginTop: 26, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.raised }}>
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
    </Animated.View>
  );
}

// The player is shown above the app on iPhone, so its song menu and share sheet live inside it
// (the app's own ones can't appear on top of it).
export default function PlayerScreen() {
  return (
    <TrackMenuProvider inPlayer>
      <PlayerScreenScreen />
      <ShareSheetHost />
    </TrackMenuProvider>
  );
}
