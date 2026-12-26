// Playlists (like SoundCloud): search, Create, and Import a playlist from Spotify, Apple Music or
// Deezer (its songs that are in LuKaWaves go into a new playlist).
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, TextInput, View } from 'react-native';
import { BackArrow, BackTop, Field, PlaceRow, SIDE, SmallTitle } from '../components/MusicParts';
import { Page } from '../components/Page';
import { PlaylistArt } from '../components/PlaylistArt';
import { MenuSheet } from '../components/WaveSheets';
import { usePlaylistMenu } from '../lib/playlistMenu';
import { Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { ofMusic } from '../lib/themes';

export default function Playlists() {
  const { import: openImport } = useLocalSearchParams<{ import?: string }>();
  const { t, colors: page, font } = useSettings();
  const account = useAccount();
  const colors = ofMusic(page); const row = useRow(); const entries = usePlaylistMenu();
  const [about, setAbout] = useState(0); const [open, setOpen] = useState(false); const chosen = account.playlists.find((p) => p.id === about);
  const [q, setQ] = useState('');
  const [importing, setImporting] = useState(false);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (openImport) setImporting(true); }, [openImport]);
  const list = account.playlists.filter((p) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const runImport = async () => {
    setBusy(true);
    try {
      const r = await api<{ name: string; matched: number[]; total: number }>('/api/app/s/import', { method: 'POST', body: { link: link.trim() }, token: account.token });
      if (!r.matched.length) { Alert.alert(t('importNone', { n: r.total })); return; }
      const made = await account.createPlaylist(r.name || t('imported'));
      for (const id of r.matched) await account.addToPlaylist(made.id, id);
      setImporting(false); setLink('');
      Alert.alert(t('importDone', { n: r.matched.length, total: r.total }));
      router.push({ pathname: '/playlist/[id]', params: { id: String(made.id) } });
    } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    finally { setBusy(false); }
  };
  const wide = { height: 46, borderRadius: 23, alignItems: 'center' as const, justifyContent: 'center' as const };
  return (
    <Page inTabs={false} wave={{ crest: 60, side: <BackArrow />, title: <SmallTitle>{t('playlists')}</SmallTitle>, top: (
      <BackTop title={t('playlists')} end={<View style={[row, { gap: 20, alignItems: 'center' }]}>
        <Press onPress={() => setImporting(!importing)} hitSlop={10} accessibilityLabel={t('import')}><Icon name="download-outline" size={27} /></Press>
        <Press onPress={() => router.push('/new-playlist')} hitSlop={10} accessibilityLabel={t('create')}><Icon name="add" size={34} /></Press>
      </View>}>
        <Field value={q} onChange={setQ} placeholder={t('searchPlaylists', { n: account.playlists.length })} style={{ marginTop: 14 }} />
      </BackTop>
    ) }}>
      <View style={{ height: 14 }} />
      {importing ? (
        <View style={{ gap: 10, paddingHorizontal: SIDE, marginBottom: 14 }}>
          <T muted size={14}>{t('importHint')}</T>
          <TextInput value={link} onChangeText={setLink} placeholder="https://open.spotify.com/playlist/…" placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false}
            style={{ height: 50, paddingHorizontal: 17, borderRadius: 25, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 15, textAlign: 'left', writingDirection: 'ltr' } as any} />
          <Press onPress={runImport} disabled={busy || !link.trim()} style={{ ...wide, backgroundColor: colors.solid, opacity: link.trim() ? 1 : 0.4 }}>
            {busy ? <ActivityIndicator color={colors.solidText} /> : <T weight="bold" size={15} style={{ color: colors.solidText }}>{t('import')}</T>}
          </Press>
        </View>
      ) : null}
      {list.map((p) => <PlaceRow key={p.id} art={<PlaylistArt items={p.items} size={64} radius={16} />} title={p.name} under={t('songsCount', { n: p.items.length })} onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: String(p.id) } })} onMore={() => { setAbout(p.id); setOpen(true); }} />)}
      <MenuSheet open={open} onClose={() => setOpen(false)} title={chosen?.name} items={chosen ? entries(chosen) : []} />
    </Page>
  );
}
