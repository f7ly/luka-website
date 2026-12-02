// The playing song's bar, like Spotify's: tinted by the cover, cover, title, add, play, thin progress line.
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { useCatalog } from '../lib/catalog';
import { usePlayer, useProgress } from '../lib/player';
import { useSettings } from '../lib/settings';
import { Cover, Icon, Press, T, useRow } from './ui';

export function MiniPlayer() {
  const player = usePlayer();
  const account = useAccount();
  const { artistOf } = useCatalog();
  const { t } = useSettings();
  const row = useRow();
  const track = player.current;
  if (!track) return null;
  const artist = artistOf(track);
  const { position, duration } = useProgress();
  const progress = duration ? Math.min(1, position / duration) : 0;
  const liked = account.isLiked(track.id);
  return (
    <Animated.View entering={FadeInDown.duration(600)} exiting={FadeOutDown} style={{ paddingHorizontal: 8, marginBottom: 4 }}>
      <Press onPress={() => router.push('/player')} scaleTo={0.98} style={{ borderRadius: 8, overflow: 'hidden', backgroundColor: '#2a2b2f' }}>
        {track.cover ? <Image source={{ uri: track.cover }} style={StyleSheet.absoluteFill} blurRadius={40} contentFit="cover" /> : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(20,20,22,0.55)' }]} />
        <View style={[row, { gap: 10, padding: 8, paddingBottom: 9 }]}>
          <Cover uri={track.cover} ratio={track.coverRatio} size={40} radius={4} />
          <View style={{ flex: 1 }}>
            <T weight="bold" size={13} numberOfLines={1} style={{ color: '#fff' }}>{track.title}</T>
            <T size={12} numberOfLines={1} style={{ color: 'rgba(255,255,255,0.7)' }}>{artist.name}</T>
          </View>
          <Press haptic onPress={() => account.toggleLike(track.id)} hitSlop={8} scaleTo={0.8} accessibilityLabel={t('like')} style={{ padding: 6 }}>
            <Icon name={liked ? 'checkmark-circle' : 'add-circle-outline'} size={26} color="#fff" />
          </Press>
          <Press haptic onPress={player.toggle} hitSlop={8} scaleTo={0.85} accessibilityLabel={player.playing ? t('pause') : t('play')} style={{ padding: 6 }}>
            <Icon name={player.playing ? 'pause' : 'play'} size={26} color="#fff" />
          </Press>
        </View>
        <View style={{ position: 'absolute', left: 8, right: 8, bottom: 0, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.25)', direction: 'ltr' }}>
          <View style={{ width: `${progress * 100}%`, height: '100%', backgroundColor: '#fff', borderRadius: 1 }} />
        </View>
      </Press>
    </Animated.View>
  );
}
