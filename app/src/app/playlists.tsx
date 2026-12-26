// Playlists (like SoundCloud): search, Create, and Import a playlist from Spotify, Apple Music or
// Deezer (its songs that are in LuKaWaves go into a new playlist).
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { PlaylistArt } from '../components/PlaylistArt';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';

export default function Playlists() {
  const { import: openImport } = useLocalSearchParams<{ import?: string }>();
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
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
  const pill = (icon: any, label: string, onPress: () => void) => (
    <Press onPress={onPress} style={{ flex: 1, flexDirection: dir, alignItems: 'center', justifyContent: 'center', gap: 8, height: 42, borderRadius: 21, borderWidth: 1, borderColor: colors.line }}>
      <Icon name={icon} size={18} /><T weight="bold" size={14}>{label}</T>
    </Press>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, gap: 14 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
          <GlassIcon icon="chevron-back" flip onPress={() => goBack()} />
          <TextInput value={q} onChangeText={setQ} placeholder={t('searchPlaylists', { n: account.playlists.length })} placeholderTextColor={colors.faint}
            style={{ flex: 1, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 14, writingDirection: 'auto' } as any} />
        </View>
        <T weight="bold" size={28}>{t('playlists')}</T>
        <View style={{ flexDirection: dir, gap: 10 }}>
          {pill('download-outline', t('import'), () => setImporting(!importing))}
          {pill('add', t('create'), () => router.push('/new-playlist'))}
        </View>
        {importing ? (
          <View style={{ gap: 8 }}>
            <T muted size={13}>{t('importHint')}</T>
            <TextInput value={link} onChangeText={setLink} placeholder="https://open.spotify.com/playlist/…" placeholderTextColor={colors.faint} autoCapitalize="none" autoCorrect={false}
              style={{ height: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 14, textAlign: 'left', writingDirection: 'ltr' } as any} />
            <Press onPress={runImport} disabled={busy || !link.trim()} style={{ height: 44, borderRadius: 22, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center', opacity: link.trim() ? 1 : 0.4 }}>
              {busy ? <ActivityIndicator color={colors.solidText} /> : <T weight="bold" size={15} style={{ color: colors.solidText }}>{t('import')}</T>}
            </Press>
          </View>
        ) : null}
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 4, paddingBottom: insets.bottom + 140 }}>
        {list.map((p) => (
          <Press key={p.id} onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: String(p.id) } })} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <PlaylistArt items={p.items} size={60} />
            <View style={{ flex: 1 }}>
              <T weight="bold" size={15} numberOfLines={1}>{p.name}</T>
              <T muted size={13}>{t('tracks', { n: p.items.length })}</T>
            </View>
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}
