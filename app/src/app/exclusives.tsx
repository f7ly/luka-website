// Exclusives: the videos, each one full width. They start muted and play with sound when tapped.
import { useLocalSearchParams } from 'expo-router';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import { ListHeader } from '../components/ListHeader';
import { shareTrack } from '../components/TrackMenu';
import { Icon, Press, T, useRow } from '../components/ui';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';

function Clip({ video, focused }: { video: Track; focused: boolean }) {
  const { t, colors } = useSettings();
  const music = usePlayer();
  const row = useRow();
  const player = useVideoPlayer({ uri: video.audioUrl }, (p) => { p.loop = true; p.muted = true; p.play(); });
  const { muted } = useEvent(player, 'mutedChange', { muted: player.muted });
  useEffect(() => { if (focused) player.play(); }, [focused, player]);
  const unmute = () => {
    player.muted = !player.muted;
    // Sound from a video pauses the song so the two don't play over each other.
    if (!player.muted && music.playing) music.toggle();
  };
  return (
    <View style={{ marginBottom: 28 }}>
      <View style={{ borderRadius: 16, overflow: 'hidden', backgroundColor: '#000', aspectRatio: 9 / 12 }}>
        <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ width: '100%', height: '100%' }} contentFit="cover" nativeControls fullscreenOptions={{ enable: true }} allowsPictureInPicture />
        <Press onPress={unmute} style={{ position: 'absolute', top: 12, right: 12, width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={muted ? 'volume-mute' : 'volume-high'} size={20} color="#fff" />
        </Press>
      </View>
      <View style={[row, { justifyContent: 'space-between', marginTop: 10 }]}>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={17} numberOfLines={2}>{video.title}</T>
          {video.description ? <T muted size={13} numberOfLines={3}>{video.description}</T> : null}
        </View>
        <Press onPress={() => shareTrack(video)} hitSlop={10}><Icon name="share-outline" size={22} color={colors.muted} /></Press>
      </View>
    </View>
  );
}

export default function Exclusives() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useSettings();
  const catalog = useCatalog();
  const ordered = id ? [...catalog.videos].sort((a, b) => (String(a.id) === id ? -1 : String(b.id) === id ? 1 : 0)) : catalog.videos;
  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 60 }}>
      <ListHeader title={t('exclusives')} subtitle={t('tracks', { n: ordered.length })} list={[]} art={<View />} />
      <View style={{ paddingHorizontal: 16 }}>
        {ordered.length ? ordered.map((video, i) => <Clip key={video.id} video={video} focused={i === 0} />) : <T muted style={{ textAlign: 'center', padding: 24 }}>{t('nothingYet')}</T>}
      </View>
    </ScrollView>
  );
}
