// Every frequency or every song as one list.
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ListHeader } from '../components/ListHeader';
import { Page } from '../components/Page';
import { useTrackMenu } from '../components/TrackMenu';
import { TrackRow } from '../components/TrackRow';
import { Press, T } from '../components/ui';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';

export default function Collection() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const menu = useTrackMenu();
  const player = usePlayer();
  // Drawn 40 at a time so long lists open at once instead of freezing.
  const [shown, setShown] = useState(40);
  const list = kind === 'recent'
    ? player.history.map((id) => catalog.byId(id)).filter((item): item is Track => Boolean(item && item.kind !== 'video'))
    : kind === 'release' ? catalog.tracks.filter((item) => item.fromRelease)
    : kind === 'frequency' ? catalog.tracks
    : catalog.tracks.filter((item) => item.kind === 'audio');
  return (
    <Page inTabs={false} top={false} pullColor={colors.dark ? '#2a2c31' : '#dcdde1'}>
      <ListHeader title={t(kind === 'recent' ? 'recents' : kind === 'release' ? 'releases' : kind === 'frequency' ? 'frequencies' : 'songs')} subtitle={t('tracks', { n: list.length })} cover={list[0]?.cover} list={list} />
      {list.slice(0, shown).map((track, i) => <TrackRow key={track.id} track={track} list={list} number={i + 1} onMenu={menu.open} />)}
      {shown < list.length ? (
        <Press onPress={() => setShown(shown + 40)} scaleTo={0.95} style={{ alignSelf: 'center', marginTop: 12, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: colors.faint }}>
          <T weight="bold" size={13}>{t('seeMore')}</T>
        </Press>
      ) : null}
    </Page>
  );
}
