// luka://track/<id> (the "Open in LuKaWaves" button on a shared link): plays that frequency and opens the player.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { keepWords } from '../../components/TrackExtras';
import { api } from '../../lib/api';
import { toTrack, useCatalog } from '../../lib/catalog';
import { pendingSeek, usePlayer } from '../../lib/player';
import { useSettings } from '../../lib/settings';

export default function OpenTrack() {
  const { id, t: at, k } = useLocalSearchParams<{ id: string; t?: string; k?: string }>();
  const catalog = useCatalog();
  const player = usePlayer();
  const { colors } = useSettings();
  useEffect(() => {
    if (!catalog.tracks.length) return;
    const track = catalog.byId(Number(id));
    router.replace('/');
    // A private song (its link carries ?k=): asked for by its code, then played alone.
    if (!track && k) {
      api<{ track: any }>(`/api/app/s/private/${Number(id)}?k=${encodeURIComponent(String(k))}`).then((r) => {
        const one = toTrack(r.track);
        keepWords(one.id, { lyrics: r.track.lyrics || '', story: r.track.story || '' });
        player.playList([one], one.id); router.push('/player');
      }).catch(() => {});
      return;
    }
    if (track) setTimeout(() => {
      player.playList(catalog.tracks, track.id); router.push('/player');
      // A link shared from a moment of the song starts there, once the file has loaded.
      pendingSeek(track.id, Number(at) || 0);
    }, 50);
  }, [catalog.tracks.length, id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <View style={{ flex: 1, backgroundColor: colors.page }} />;
}
