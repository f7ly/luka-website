// Your uploads (like SoundCloud): every song you uploaded, private ones too, with search, play,
// shuffle, a new upload, and a lock to make one private (only its link plays it).
import { goBack } from '../lib/goBack';
import { Empty } from '../components/Empty';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Share, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTrackMenu } from '../components/TrackMenu';
import { Cover, GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { toTrack, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { startUpload } from '../lib/upload';

type Row = Track & { isPrivate: boolean; code: string | null };

export default function Uploads() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const player = usePlayer();
  const menu = useTrackMenu();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [rows, setRows] = useState<Row[] | null>(() => { const seen = peek<{ tracks: any[] }>('/api/app/s/uploads', account.token); return seen ? seen.tracks.map((x) => ({ ...toTrack(x), isPrivate: Boolean(Number(x.private)), code: x.private_code || null })) : null; });
  const [q, setQ] = useState('');
  const load = useCallback(() => {
    api<{ tracks: any[] }>('/api/app/s/uploads', { token: account.token })
      .then((r) => setRows(r.tracks.map((x) => ({ ...toTrack(x), isPrivate: Boolean(Number(x.private)), code: x.private_code || null }))))
      .catch(() => setRows([]));
  }, [account.token]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const list = (rows || []).filter((x) => !q.trim() || x.title.toLowerCase().includes(q.trim().toLowerCase()));
  const lock = async (x: Row) => {
    try {
      const r = await api<{ code: string }>(`/api/app/s/uploads/${x.id}/private`, { method: 'PATCH', body: { private: !x.isPrivate }, token: account.token });
      setRows((rows || []).map((y) => (y.id === x.id ? { ...y, isPrivate: !x.isPrivate, code: r.code } : y)));
      if (!x.isPrivate) Alert.alert(t('privateTrack'), t('privateHint'), [{ text: t('cancel'), style: 'cancel' }, { text: t('copyPrivateLink'), onPress: () => Share.share({ message: `https://app.lukahere.com/f/${x.id}?k=${r.code}` }) }]);
    } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, gap: 14 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
          <GlassIcon icon="chevron-back" flip onPress={() => goBack()} />
          <TextInput value={q} onChangeText={setQ} placeholder={t('searchTracks', { n: rows?.length || 0 })} placeholderTextColor={colors.faint}
            style={{ flex: 1, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 14, writingDirection: 'auto' } as any} />
        </View>
        <T weight="bold" size={28}>{t('yourUploads')}</T>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 16 }}>
          <Press onPress={() => startUpload(account as any, t)} hitSlop={8}><Icon name="cloud-upload-outline" size={28} /></Press>
          <View style={{ flex: 1 }} />
          {list.length > 1 ? <Press onPress={() => player.playList(list, undefined, { shuffle: true })} hitSlop={8}><Icon name="shuffle" size={26} /></Press> : null}
          {list.length ? (
            <Press onPress={() => player.playList(list, list[0].id, { shuffle: false })} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="play" size={24} color={colors.solidText} />
            </Press>
          ) : null}
        </View>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 4, paddingBottom: insets.bottom + 140 }}>
        {!rows ? <ActivityIndicator color={colors.muted} /> : !list.length ? <Empty icon="cloud-upload-outline" title={t('nothingYet')} /> : list.map((x) => (
          <Press key={x.id} onPress={() => player.playList(list, x.id)} onLongPress={() => menu.open(x)} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <Cover uri={x.cover} size={56} radius={6} />
            <View style={{ flex: 1, gap: 3 }}>
              <T weight="bold" size={15} numberOfLines={1}>{x.title}</T>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}>
                {x.isPrivate ? <><Icon name="lock-closed" size={12} color={colors.muted} /><T muted size={12}>{t('privateTrack')}</T></> : null}
              </View>
            </View>
            <Press onPress={() => lock(x)} hitSlop={8}><Icon name={x.isPrivate ? 'lock-closed' : 'lock-open-outline'} size={20} color={colors.muted} /></Press>
            <Press onPress={() => router.push({ pathname: '/edit-track', params: { id: String(x.id) } })} hitSlop={8}><Icon name="create-outline" size={20} color={colors.muted} /></Press>
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}
