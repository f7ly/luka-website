// A listener playlist, or "Liked songs" when the id is "liked".
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { goBack } from '../../lib/goBack';
import { IconTile, Names, PartTitle, SIDE } from '../../components/MusicParts';
import { listTop } from '../../components/ListHeader';
import { Page, useGrowing } from '../../components/Page';
import { useTrackMenu } from '../../components/TrackMenu';
import { TrackRow } from '../../components/TrackRow';
import { Cover, Icon, Press, T, useRow } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { useCatalog, type Track } from '../../lib/catalog';
import { useFresh } from '../../lib/fresh';
import { useSettings } from '../../lib/settings';
import { plain } from '../../lib/wavesDb';
import { MenuSheet } from '../../components/WaveSheets';
import { usePlaylistMenu } from '../../lib/playlistMenu';

export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const menu = useTrackMenu();
  const liked = id === 'liked';
  const playlist = liked ? null : account.playlists.find((list) => String(list.id) === id);
  // Shared with friends: what they add shows by itself.
  useFresh(() => { if (playlist?.collab) account.reload().catch(() => {}); }, { on: Boolean(playlist?.collab), every: 15, mine: false });
  const ids = liked ? account.likes : playlist?.items ?? [];
  const list = ids.map((x) => catalog.byId(x)).filter((item): item is Track => Boolean(item));
  const row = useRow();
  // In its own order, or by name, artist or newest; and a search inside it (once it's long enough to need one).
  const [sort, setSort] = useState<'own' | 'title' | 'artist' | 'new'>('own'); const [q, setQ] = useState(''); const [sorting, setSorting] = useState(false);
  const view = useMemo(() => {
    const n = plain(q.trim());
    const l = n ? list.filter((x) => plain(x.title + ' ' + catalog.artistOf(x).name).includes(n)) : [...list];
    if (sort === 'title') l.sort((a, b) => a.title.localeCompare(b.title, 'ar'));
    if (sort === 'artist') l.sort((a, b) => catalog.artistOf(a).name.localeCompare(catalog.artistOf(b).name, 'ar') || a.title.localeCompare(b.title, 'ar'));
    if (sort === 'new') l.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return l;
  }, [ids.length, playlist?.id, liked, sort, q, catalog.tracks, list.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const sorts = [['own', 'sortOwn'], ['title', 'sortTitle'], ['artist', 'sortArtist'], ['new', 'sortLatest']] as const;
  const grow = useGrowing(view.length);
  // Like Spotify: songs to add under the playlist, from the same artists first, with a Refresh button.
  const [round, setRound] = useState(0);
  const suggestions = useMemo(() => {
    if (!playlist) return [];
    const inside = new Set(ids);
    const artists = new Set(list.map((x) => x.artistId));
    const pool = catalog.tracks.filter((x) => !inside.has(x.id));
    const mix = (arr: Track[]) => arr.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
    const near = mix(pool.filter((x) => artists.has(x.artistId)));
    const rest = mix(pool.filter((x) => !artists.has(x.artistId)));
    return [...near, ...rest].slice(0, 6);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playlist?.id, round, catalog.tracks, ids.length]);

  const entries = usePlaylistMenu(); const [managing, setManaging] = useState(false);

  return (
    <Page inTabs={false} onNearEnd={grow.more} wave={listTop({
      title: liked ? t('liked') : playlist?.name ?? '', list: view.length ? view : list, cover: list[0]?.cover, ratio: list[0]?.coverRatio,
      subtitle: [playlist?.mine === false && playlist.owner ? t('collabBy', { name: playlist.owner.name || '@' + playlist.owner.username }) : '', playlist?.collab ? t('collabPeople', { n: playlist.people || 1 }) : '', t('songsCount', { n: list.length })].filter(Boolean).join(' · '),
      art: liked ? <IconTile full icon="w-t-heart-on" size={128} radius={28} /> : list[0] ? undefined : null,
      end: playlist ? <Press onPress={() => setManaging(true)} hitSlop={12} accessibilityLabel={t('more')}><Icon name="w-t-dots" size={26} /></Press> : null,
    })}>
      <View style={{ height: 15 }} />
      {playlist ? <MenuSheet open={managing} onClose={() => setManaging(false)} title={playlist.name} items={entries(playlist, goBack)} /> : null}
      {list.length > 5 ? (
        <View style={[row, { gap: 8, paddingHorizontal: SIDE, marginBottom: 8 }]}>
          <View style={[row, { flex: 1, height: 38, borderRadius: 19, backgroundColor: colors.raised, gap: 8, paddingHorizontal: 12 }]}>
            <Icon name="search" size={16} color={colors.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={t('findInList')} placeholderTextColor={colors.faint} style={{ flex: 1, minWidth: 0, color: colors.text, ...font.medium, fontSize: 14, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
            {q ? <Press onPress={() => setQ('')} hitSlop={8}><Icon name="close-circle" size={16} color={colors.muted} /></Press> : null}
          </View>
          <Press onPress={() => setSorting(true)} style={[row, { height: 38, borderRadius: 19, backgroundColor: colors.raised, gap: 6, paddingHorizontal: 12 }]}><Icon name="swap-vertical" size={16} /><T weight="bold" size={13}>{t(sorts.find(([k]) => k === sort)![1])}</T></Press>
        </View>
      ) : null}
      <MenuSheet open={sorting} onClose={() => setSorting(false)} title={t('sortBy')} items={sorts.map(([k, l]) => ({ label: t(l), on: sort === k, onPress: () => setSort(k) }))} />
      {q.trim() && !view.length ? <T muted style={{ textAlign: 'center', padding: 24 }}>{t('noResultsFor', { q: q.trim() })}</T> : null}
      {list.length ? view.slice(0, grow.shown).map((track) => <TrackRow key={track.id} track={track} list={view} onMenu={(item) => menu.open(item, { playlistId: playlist?.id })} />)
        : !playlist ? <View style={{ padding: 24 }}><T muted style={{ textAlign: 'center' }}>{t('emptyLibrary')}</T></View> : null}

      {playlist && suggestions.length && !q.trim() && grow.shown >= view.length ? (
        <View style={{ marginTop: 22 }}>
          <PartTitle title={t('recommendedSongs')} />
          <T muted size={14} style={{ paddingHorizontal: SIDE, marginTop: 2, marginBottom: 6 }}>{t('basedOnTitle')}</T>
          {suggestions.map((item) => (
            <View key={item.id} style={[row, { gap: 14, alignItems: 'center', paddingHorizontal: SIDE, paddingVertical: 6 }]}>
              <Cover square uri={item.cover} ratio={item.coverRatio} size={58} radius={14} />
              <Names title={item.title} under={catalog.artistOf(item).name} />
              <Press onPress={() => account.addToPlaylist(playlist.id, item.id)} hitSlop={10} scaleTo={0.8}>
                <Icon name="add-circle-outline" size={28} color={colors.text} />
              </Press>
            </View>
          ))}
          <Press onPress={() => setRound((n) => n + 1)} scaleTo={0.95} style={{ alignSelf: 'center', marginTop: 12, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: colors.faint }}>
            <T weight="bold" size={13}>{t('refresh')}</T>
          </Press>
        </View>
      ) : null}
    </Page>
  );
}
