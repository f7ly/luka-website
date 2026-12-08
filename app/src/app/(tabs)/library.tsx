// Library (like SoundCloud): a list of places (likes, playlists, albums, following, stations,
// insights, uploads, downloads, listen later), then Recently played, Listening history and Import.
import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { ScrollView, View } from 'react-native';
import { Page } from '../../components/Page';
import { TrackRow } from '../../components/TrackRow';
import { useTrackMenu } from '../../components/TrackMenu';
import { Avatar, Cover, Icon, Press, T, useRow } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { useCatalog, type Track } from '../../lib/catalog';
import { useLists } from '../../lib/extras';
import { usePlayer } from '../../lib/player';
import { useSettings } from '../../lib/settings';
import { downloadsVersion, isDownloaded, subscribeDownloads } from '../../lib/songCache';

export default function Library() {
  const { t, colors } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const menu = useTrackMenu();
  const row = useRow();
  const lists = useLists();
  useSyncExternalStore(subscribeDownloads, downloadsVersion, downloadsVersion);
  const signedIn = Boolean(account.listener);
  const need = (go: () => void) => () => (signedIn ? go() : router.push('/account'));
  const downloads = catalog.tracks.filter((x) => isDownloaded(x.audioUrl)).length;

  const places: [string, string, () => void][] = [
    [t('liked'), String(account.likes.length || ''), need(() => router.push({ pathname: '/playlist/[id]', params: { id: 'liked' } }))],
    [t('playlists'), String(account.playlists.length || ''), need(() => router.push('/playlists'))],
    [t('albums'), '', () => router.push({ pathname: '/shelf', params: { kind: 'albums' } })],
    [t('followingTitle'), '', need(() => router.push('/following'))],
    [t('stations'), '', () => router.push('/radio')],
    [t('yourInsights'), '', need(() => router.push('/insights'))],
    [t('yourUploads'), '', need(() => router.push('/uploads'))],
    [t('downloads'), String(downloads || ''), () => router.push({ pathname: '/shelf', params: { kind: 'downloads' } })],
    [t('listenLater'), String(lists.later.length || ''), need(() => router.push({ pathname: '/shelf', params: { kind: 'later' } }))],
  ];
  const recent = player.recents.slice(0, 12).map((r) => (r.type === 'track' ? { kind: 'track' as const, x: catalog.byId(r.id) } : { kind: 'artist' as const, x: catalog.artists.find((a) => a.id === r.id) })).filter((r) => r.x);
  const history = player.history.map((id) => catalog.byId(id)).filter((x): x is Track => Boolean(x)).slice(0, 4);

  return (
    <Page>
      {/* Header: your picture, Library, settings. */}
      <View style={[row, { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 12 }]}>
        <Press onPress={need(() => router.push('/profile'))} hitSlop={8}>
          <Avatar name={account.listener?.name || '?'} uri={account.listener?.avatar} size={36} />
        </Press>
        <T weight="bold" size={20}>{t('yourLibrary')}</T>
        <Press onPress={() => router.push('/settings')} hitSlop={8}><Icon name="settings-outline" size={26} /></Press>
      </View>

      {places.map(([label, note, go]) => (
        <Press key={label} onPress={go} scaleTo={0.99} style={[row, { alignItems: 'center', paddingHorizontal: 16, height: 56 }]}>
          <T size={18} style={{ flex: 1 }}>{label}</T>
          {note ? <T muted size={14} style={{ marginHorizontal: 8 }}>{note}</T> : null}
          <Icon name="chevron-forward" size={22} flip />
        </Press>
      ))}

      {recent.length ? (
        <View style={{ marginTop: 22 }}>
          <View style={[row, { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 10 }]}>
            <T weight="bold" size={22}>{t('recentlyPlayed')}</T>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[row, { gap: 12, paddingHorizontal: 16 }]}>
            {recent.map((r) => r.kind === 'track' ? (
              <Press key={'t' + r.x!.id} onPress={() => { const x = r.x as Track; player.playList([x], x.id); }} scaleTo={0.96} style={{ width: 150, gap: 6 }}>
                <Cover uri={(r.x as Track).cover} size={150} radius={4} />
                <T weight="bold" size={14} numberOfLines={1}>{(r.x as Track).title}</T>
                <T muted size={12} numberOfLines={1}>{catalog.artistOf(r.x as Track).name}</T>
              </Press>
            ) : (
              <Press key={'a' + r.x!.id} onPress={() => router.push({ pathname: '/artist', params: { id: String(r.x!.id) } })} scaleTo={0.96} style={{ width: 150, gap: 6, alignItems: 'center' }}>
                <Avatar name={(r.x as any).name} uri={(r.x as any).avatar || undefined} size={150} />
                <T weight="bold" size={14} numberOfLines={1}>{(r.x as any).name}</T>
              </Press>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {history.length ? (
        <View style={{ marginTop: 22 }}>
          <View style={[row, { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 6 }]}>
            <T weight="bold" size={22}>{t('history')}</T>
            <Press onPress={need(() => router.push({ pathname: '/shelf', params: { kind: 'history' } }))} hitSlop={8}><T weight="bold" size={14}>{t('seeAllShort')}</T></Press>
          </View>
          {history.map((x) => <TrackRow key={x.id} track={x} list={history} onMenu={menu.open} />)}
        </View>
      ) : null}

      {/* Bring your music from Spotify, Apple Music or Deezer: a playlist link becomes a playlist here. */}
      <Press onPress={need(() => router.push('/playlists?import=1'))} scaleTo={0.99} style={{ margin: 16, marginTop: 24, padding: 18, borderRadius: 16, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <T weight="bold" size={17}>💎 {t('transferFaves')}</T>
          <T muted size={13}>{t('transferHint')}</T>
        </View>
        <View style={{ paddingHorizontal: 18, height: 38, borderRadius: 19, backgroundColor: colors.text, justifyContent: 'center' }}>
          <T weight="bold" size={14} style={{ color: colors.bg }}>{t('import')}</T>
        </View>
      </Press>

      {!signedIn && (
        <View style={{ margin: 16, padding: 18, borderRadius: 18, backgroundColor: colors.raised, gap: 12 }}>
          <T size={15}>{t('signInToSave')}</T>
          <Press onPress={() => router.push('/account')} style={{ alignSelf: 'flex-start', paddingHorizontal: 22, paddingVertical: 11, borderRadius: 24, backgroundColor: colors.accent }}>
            <T weight="bold" size={15} style={{ color: colors.accentText }}>{t('signIn')}</T>
          </Press>
        </View>
      )}
    </Page>
  );
}
