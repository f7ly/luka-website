// luka://track/<id> (the "Open in LuKaWaves" button on a shared link): plays that frequency and opens the player.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { keepKey } from '../../lib/songKey';
import { keepWords } from '../../lib/songWords';
import { api } from '../../lib/api';
import { goHome, openFromLink } from '../../lib/goBack';
import { toTrack, useCatalog } from '../../lib/catalog';
import { pendingSeek, usePlayer } from '../../lib/player';
import { useSettings } from '../../lib/settings';

export default function OpenTrack() {
  const { id, t: at, k } = useLocalSearchParams<{ id: string; t?: string; k?: string }>();
  const catalog = useCatalog();
  const player = usePlayer();
  const { colors } = useSettings(); const done = useRef(false);
  const leave = () => { if (router.canGoBack()) router.back(); else goHome(); };
  useEffect(() => {
    if (!catalog.tracks.length || done.current) return;
    done.current = true;
    const track = catalog.byId(Number(id));
    // A private song (its link carries ?k=): asked for by its code, then played alone.
    if (!track && k) {
      api<{ track: any }>(`/api/app/s/private/${Number(id)}?k=${encodeURIComponent(String(k))}`).then((r) => {
        const one = toTrack(r.track);
        keepKey(one.id, String(k)); keepWords(one.id, { lyrics: r.track.lyrics || '', story: r.track.story || '' });
        player.playList([one], one.id); openFromLink('player');
      }).catch(leave);
      return;
    }
    if (!track) { leave(); return; }
    player.playList(catalog.tracks, track.id); openFromLink('player');
    // A link shared from a moment of the song starts there, once the file has loaded.
    pendingSeek(track.id, Number(at) || 0);
  }, [catalog.tracks.length, id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <View style={{ flex: 1, backgroundColor: colors.page }} />;
}
