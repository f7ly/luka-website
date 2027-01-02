// What the car shows on CarPlay (Home with recents, listen later, downloads and moods; Artists; Your library), sent whenever the catalog, the likes
// or the playlists change, and playing what is picked on the car screen with the app's own player.
import { ownersOf } from './singers';
import { useEffect } from 'react';
import { carPlayAvailable, onCarPlayPlay, setCarPlayData } from '../../modules/luka-carplay';
import { useAccount } from './account';
import type { Track } from './catalog';
import { useCatalog } from './catalog';
import { usePlayer } from './player';
import { MOODS, useLists } from './extras';
import { isDownloaded } from './songCache';
import { useSettings } from './settings';

const playable = (track?: Track) => Boolean(track && track.source === 'file' && track.audioUrl);

export function useCarPlay() {
  const catalog = useCatalog();
  const account = useAccount();
  const player = usePlayer();
  const { t } = useSettings();
  const lists = useLists();

  useEffect(() => {
    if (!carPlayAvailable || !catalog.tracks.length) return;
    const timer = setTimeout(() => {
      const item = (track: Track) => ({ id: track.id, title: track.title, subtitle: catalog.artistOf(track)?.name || '', image: track.cover || '' });
      const songs = catalog.tracks.filter(playable);
      const newest = [...songs].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 40);
      const artists = catalog.artists
        .map((artist) => ({ artist, list: songs.filter((s) => ownersOf(s).includes(artist.id)) }))
        .filter((x) => x.list.length)
        .map(({ artist, list }) => ({ title: artist.name, subtitle: t('frequenciesCount', { n: list.length }), image: artist.avatar || '', items: list.slice(0, 200).map(item) }));
      const liked = account.likes.map((id) => catalog.byId(id)).filter(playable) as Track[];
      const library = [
        ...(liked.length ? [{ title: t('liked'), subtitle: t('frequenciesCount', { n: liked.length }), image: liked[0]?.cover || '', items: liked.map(item) }] : []),
        ...account.playlists.map((list) => {
          const tracks = list.items.map((id) => catalog.byId(id)).filter(playable) as Track[];
          return { title: list.name, subtitle: t('frequenciesCount', { n: tracks.length }), image: tracks[0]?.cover || '', items: tracks.map(item) };
        }).filter((x) => x.items.length),
      ];
      setCarPlayData({
        labels: {
          home: t('home'), artists: t('artistsChip'), library: t('library'), ok: t('done'),
          empty: t('carPlayEmpty'), emptyLibrary: t('carPlayEmptyLibrary'), openPhone: t('carPlayOpenPhone'),
        },
        // Home: newest, recently played, listen later, downloads, then each mood.
        home: [
          { title: t('carPlayNewest'), items: newest.map(item) },
          ...[
            [t('recents'), player.history.map((id: number) => catalog.byId(id)).filter(playable) as Track[]],
            [t('listenLater'), lists.later.map((id) => catalog.byId(id)).filter(playable) as Track[]],
            [t('downloads'), songs.filter((x) => isDownloaded(x.audioUrl))],
            ...MOODS.map((m) => [t(('mood_' + m) as any), songs.filter((x) => x.mood === m)] as const),
          ].filter(([, l]) => (l as Track[]).length >= 1).map(([title, l]) => ({ title: title as string, items: (l as Track[]).slice(0, 40).map(item) })),
        ],
        artists,
        library,
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [catalog.tracks, catalog.artists, account.likes, account.playlists, lists, player.history, t]); // eslint-disable-line react-hooks/exhaustive-deps

  // Picked on the car screen: play it with the rest of that list after it.
  useEffect(() => onCarPlayPlay(({ id, queue }) => {
    const list = (queue || []).map((q) => catalog.byId(q)).filter(Boolean) as Track[];
    player.playList(list.length ? list : catalog.tracks, id);
  }), [catalog, player]);
}
