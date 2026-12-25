// A listener playlist, or "Liked songs" when the id is "liked".
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Share, TextInput, View } from 'react-native';
import { ListHeader } from '../../components/ListHeader';
import { Page, useGrowing } from '../../components/Page';
import { askName, useTrackMenu } from '../../components/TrackMenu';
import { TrackRow } from '../../components/TrackRow';
import { Cover, Icon, Press, T, useRow } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { API_BASE } from '../../lib/api';
import { useCatalog, type Track } from '../../lib/catalog';
import { useFresh } from '../../lib/fresh';
import { useSettings } from '../../lib/settings';
import { plain } from '../../lib/wavesDb';
import { MenuSheet } from '../../components/WaveSheets';
import { ground } from '../../lib/themes';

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

  // Collaborative: an invite link lets friends add their songs (app.lukahere.com/p/<code>).
  const shareInvite = (code: string) => {
    if (!playlist || !code) return;
    const link = `${API_BASE}/p/${code}`;
    const message = t('collabInviteText', { name: playlist.name });
    Share.share(Platform.OS === 'ios' ? { message, url: link } : { message: `${message}\n${link}` }).catch(() => {});
  };
  const sheet = (title: string, entries: { label: string; run: () => void; danger?: boolean }[]) => {
    const options = [...entries.map((e) => e.label), t('cancel')];
    const danger = entries.findIndex((e) => e.danger);
    if (Platform.OS === 'ios') ActionSheetIOS.showActionSheetWithOptions({ title, options, destructiveButtonIndex: danger >= 0 ? danger : undefined, cancelButtonIndex: options.length - 1 }, (i) => entries[i]?.run());
    else Alert.alert(title, undefined, [...entries.map((e) => ({ text: e.label, onPress: e.run })), { text: t('cancel'), style: 'cancel' as const }]);
  };
  const manage = () => {
    if (!playlist) return;
    // A friend's playlist: they can only leave it.
    if (playlist.mine === false) {
      sheet(playlist.name, [{ label: t('collabLeave'), danger: true, run: async () => { await account.deletePlaylist(playlist.id); router.back(); } }]);
      return;
    }
    sheet(playlist.name, [
      { label: t('rename'), run: () => askName(t('rename'), playlist.name, (name) => account.renamePlaylist(playlist.id, name), t) },
      playlist.collab
        ? { label: t('collabShare'), run: () => shareInvite(playlist.invite || '') }
        : { label: t('collabOn'), run: async () => { const code = await account.setCollab(playlist.id, true).catch(() => ''); shareInvite(code); } },
      ...(playlist.collab ? [{ label: t('collabOff'), run: () => { account.setCollab(playlist.id, false).catch(() => {}); } }] : []),
      { label: t('delete'), danger: true, run: () => Alert.alert(t('delete'), playlist.name, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: async () => { await account.deletePlaylist(playlist.id); router.back(); } }]) },
    ]);
  };

  return (
    <Page inTabs={false} top={false} pullColor={ground(colors, '#2a2c31', '#dcdde1')} onNearEnd={grow.more}>
      <ListHeader
        title={liked ? t('liked') : playlist?.name ?? ''}
        subtitle={[playlist?.mine === false && playlist.owner ? t('collabBy', { name: playlist.owner.name || '@' + playlist.owner.username }) : '', playlist?.collab ? t('collabPeople', { n: playlist.people || 1 }) : '', t('tracks', { n: list.length })].filter(Boolean).join(' · ')}
        cover={list[0]?.cover}
        list={view.length ? view : list}
        art={liked ? (
          <LinearGradient colors={['#4a4d55', '#0d0e10']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 220, height: 220, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="heart" size={80} color="#fff" />
          </LinearGradient>
        ) : undefined}
        actions={playlist ? <Press onPress={manage} hitSlop={10}><Icon name="ellipsis-horizontal" size={24} color={colors.muted} /></Press> : null}
      />
      {list.length > 5 ? (
        <View style={[row, { gap: 8, paddingHorizontal: 16, marginBottom: 6 }]}>
          <View style={[row, { flex: 1, height: 38, borderRadius: 10, backgroundColor: colors.raised, gap: 8, paddingHorizontal: 12 }]}>
            <Icon name="search" size={16} color={colors.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={t('findInList')} placeholderTextColor={colors.faint} style={{ flex: 1, minWidth: 0, color: colors.text, fontFamily: font.medium, fontSize: 14, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
            {q ? <Press onPress={() => setQ('')} hitSlop={8}><Icon name="close-circle" size={16} color={colors.muted} /></Press> : null}
          </View>
          <Press onPress={() => setSorting(true)} style={[row, { height: 38, borderRadius: 10, backgroundColor: colors.raised, gap: 6, paddingHorizontal: 12 }]}><Icon name="swap-vertical" size={16} /><T weight="bold" size={13}>{t(sorts.find(([k]) => k === sort)![1])}</T></Press>
        </View>
      ) : null}
      <MenuSheet open={sorting} onClose={() => setSorting(false)} title={t('sortBy')} items={sorts.map(([k, l]) => ({ label: t(l), on: sort === k, onPress: () => setSort(k) }))} />
      {q.trim() && !view.length ? <T muted style={{ textAlign: 'center', padding: 24 }}>{t('noResultsFor', { q: q.trim() })}</T> : null}
      {list.length ? view.slice(0, grow.shown).map((track) => <TrackRow key={track.id} track={track} list={view} onMenu={(item) => menu.open(item, { playlistId: playlist?.id })} />)
        : !playlist ? <View style={{ padding: 24 }}><T muted style={{ textAlign: 'center' }}>{t('emptyLibrary')}</T></View> : null}

      {playlist && suggestions.length && !q.trim() && grow.shown >= view.length ? (
        <View style={{ marginTop: 22 }}>
          <View style={{ paddingHorizontal: 16, marginBottom: 6, gap: 2 }}>
            <T weight="bold" size={19}>{t('recommendedSongs')}</T>
            <T muted size={13}>{t('basedOnTitle')}</T>
          </View>
          {suggestions.map((item) => (
            <View key={item.id} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 7 }]}>
              <Cover uri={item.cover} ratio={item.coverRatio} size={48} radius={4} />
              <View style={{ flex: 1 }}>
                <T weight="medium" size={15} numberOfLines={1}>{item.title}</T>
                <T muted size={13} numberOfLines={1}>{catalog.artistOf(item).name}</T>
              </View>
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
