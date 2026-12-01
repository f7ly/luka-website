// Every frequency or every song as one list.
import { useLocalSearchParams } from 'expo-router';
import { ListHeader } from '../components/ListHeader';
import { Page } from '../components/Page';
import { useTrackMenu } from '../components/TrackMenu';
import { TrackRow } from '../components/TrackRow';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';

export default function Collection() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const { t } = useSettings();
  const catalog = useCatalog();
  const menu = useTrackMenu();
  const list = catalog.tracks.filter((item) => item.kind === (kind === 'frequency' ? 'frequency' : 'audio'));
  return (
    <Page inTabs={false} top={false}>
      <ListHeader title={t(kind === 'frequency' ? 'frequencies' : 'songs')} subtitle={t('tracks', { n: list.length })} cover={list[0]?.cover} list={list} />
      {list.map((track, i) => <TrackRow key={track.id} track={track} list={list} number={i + 1} onMenu={menu.open} />)}
    </Page>
  );
}
