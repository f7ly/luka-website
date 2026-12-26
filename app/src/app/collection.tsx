// Every frequency or every song as one list.
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { ListHeader } from '../components/ListHeader';
import { Page, useGrowing } from '../components/Page';
import { useTrackMenu } from '../components/TrackMenu';
import { TrackRow } from '../components/TrackRow';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { ground } from '../lib/themes';

export default function Collection() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const menu = useTrackMenu();
  const player = usePlayer();
  const newest = useMemo(() => (kind === 'new' ? [...catalog.tracks].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100) : []), [kind, catalog.tracks]);
  const list = kind === 'new' ? newest : kind === 'recent'
    ? player.history.map((id) => catalog.byId(id)).filter((item): item is Track => Boolean(item && item.kind !== 'video'))
    : kind === 'release' ? catalog.tracks.filter((item) => item.fromRelease)
    : kind === 'frequency' ? catalog.tracks
    : catalog.tracks.filter((item) => item.kind === 'audio');
  // Drawn a part at a time (more as you scroll), so long lists open at once instead of freezing.
  const grow = useGrowing(list.length);
  return (
    <Page inTabs={false} top={false} pullColor={ground(colors, '#2a2c31', '#dcdde1')} onNearEnd={grow.more}>
      <ListHeader title={t(kind === 'new' ? 'newWord' : kind === 'recent' ? 'recents' : kind === 'release' ? 'releases' : kind === 'frequency' ? 'frequencies' : 'songs')} subtitle={t('tracks', { n: list.length })} cover={list[0]?.cover} list={list} />
      {list.slice(0, grow.shown).map((track, i) => <TrackRow key={track.id} track={track} list={list} number={i + 1} onMenu={menu.open} />)}
    </Page>
  );
}
