// luka://track/<id> (the "Open in LuKaMusic" button on a shared link): plays that frequency and opens the player.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useCatalog } from '../../lib/catalog';
import { usePlayer } from '../../lib/player';
import { useSettings } from '../../lib/settings';

export default function OpenTrack() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const catalog = useCatalog();
  const player = usePlayer();
  const { colors } = useSettings();
  useEffect(() => {
    if (!catalog.tracks.length) return;
    const track = catalog.byId(Number(id));
    router.replace('/');
    if (track) setTimeout(() => { player.playList(catalog.tracks, track.id); router.push('/player'); }, 50);
  }, [catalog.tracks.length, id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
}
