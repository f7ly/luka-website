// Song lists that aren't playlists: Listen later, Listening history, and a mood (?kind=mood&m=calm).
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { downloadsVersion, isDownloaded, subscribeDownloads } from '../lib/songCache';
import { Alert, View } from 'react-native';
import { ListHeader } from '../components/ListHeader';
import { Page, useGrowing } from '../components/Page';
import { useTrackMenu } from '../components/TrackMenu';
import { TrackRow } from '../components/TrackRow';
import { Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { forgetListens } from '../lib/listens';
import { useCatalog, type Track } from '../lib/catalog';
import { moodEmoji, useLists, type Mood } from '../lib/extras';
import { useSettings } from '../lib/settings';
import { ground } from '../lib/themes';

export default function ShelfScreen() {
  const { kind, m } = useLocalSearchParams<{ kind: 'later' | 'history' | 'mood' | 'downloads' | 'albums' | 'page' | 'likes'; m?: string }>();
  const { t, colors } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const menu = useTrackMenu();
  const lists = useLists();
  useSyncExternalStore(subscribeDownloads, downloadsVersion, downloadsVersion);
  const [history, setHistory] = useState<{ trackId: number; plays: number }[] | null>(kind === 'history' ? peek<any>('/api/app/x/history', account.token)?.items || null : null);
  const [theirLikes, setTheirLikes] = useState<number[]>([]);
  useEffect(() => { if (kind === 'likes' && m) api<{ likes: number[] }>(`/api/app/s/person/${Number(m)}`, { token: account.token }).then((r) => setTheirLikes(r.likes || [])).catch(() => {}); }, [kind, m]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (kind !== 'history' || !account.token) return;
    api<{ items: { trackId: number; plays: number }[] }>('/api/app/x/history', { token: account.token }).then((r) => setHistory(r.items || [])).catch(() => setHistory([]));
  }, [kind, account.token]);

  const pick = (ids: number[]) => ids.map((x) => catalog.byId(x)).filter((item): item is Track => Boolean(item && item.audioUrl));
  const list: Track[] = kind === 'later' ? pick(lists.later)
    : kind === 'history' ? pick((history || []).map((h) => h.trackId))
    : kind === 'downloads' ? catalog.tracks.filter((x) => isDownloaded(x.audioUrl))
    : kind === 'albums' ? pick(account.likes).filter((x) => x.fromRelease)
    : kind === 'page' ? catalog.songsOf(Number(m))
    : kind === 'likes' ? pick(theirLikes)
    : catalog.tracks.filter((x) => x.mood === m);
  const title = kind === 'later' ? t('listenLater') : kind === 'page' ? t('allTracks') : kind === 'likes' ? t('likesTitle') : kind === 'albums' ? t('albums') : kind === 'downloads' ? t('downloads') : kind === 'history' ? t('history') : t(('mood_' + m) as any);
  const grow = useGrowing(list.length);
  const icon = kind === 'later' ? 'time' : kind === 'downloads' ? 'arrow-down-circle' : 'albums';

  const clear = () => Alert.alert(t('clearHistory'), undefined, [
    { text: t('cancel'), style: 'cancel' },
    { text: t('delete'), style: 'destructive', onPress: async () => { await api('/api/app/x/history', { method: 'DELETE', token: account.token }).catch(() => {}); forgetListens(account.listener?.id || 0); setHistory([]); } },
  ]);

  return (
    <Page inTabs={false} top={false} pullColor={ground(colors, '#2a2c31', '#dcdde1')} onNearEnd={grow.more}>
      <ListHeader
        title={title}
        subtitle={t('tracks', { n: list.length })}
        list={list}
        art={(
          <LinearGradient colors={['#3b3d44', '#0d0e10']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 220, height: 220, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
            {kind === 'mood' ? <T size={80}>{moodEmoji[m as Mood] || '🎵'}</T> : <Icon name={icon as any} size={80} color="#fff" />}
          </LinearGradient>
        )}
        actions={kind === 'history' && list.length ? <Press onPress={clear} hitSlop={10}><Icon name="trash-outline" size={22} color={colors.muted} /></Press> : null}
      />
      {!account.listener && !['mood', 'downloads', 'page', 'likes'].includes(kind) ? (
        <Press onPress={() => router.push('/account')} style={{ padding: 24 }}><T muted style={{ textAlign: 'center' }}>{t('emptyLibrary')}</T></Press>
      ) : list.length ? list.slice(0, grow.shown).map((track) => <TrackRow key={track.id} track={track} list={list} onMenu={menu.open} />)
        : <View style={{ padding: 24 }}><T muted style={{ textAlign: 'center' }}>{t('nothingYet')}</T></View>}
    </Page>
  );
}
