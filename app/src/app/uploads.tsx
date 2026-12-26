// Your uploads (like SoundCloud): every song you uploaded, private ones too, with search, play,
// shuffle, a new upload, and a lock to make one private (only its link plays it).
import { Empty } from '../components/Empty';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Share, View } from 'react-native';
import { listTop } from '../components/ListHeader';
import { Field, Names, SIDE } from '../components/MusicParts';
import { Page } from '../components/Page';
import { useTrackMenu } from '../components/TrackMenu';
import { Cover, Icon, Press, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { toTrack, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { startUpload } from '../lib/upload';

type Row = Track & { isPrivate: boolean; code: string | null };

export default function Uploads() {
  const { t, colors } = useSettings();
  const account = useAccount();
  const player = usePlayer();
  const menu = useTrackMenu();
  const row = useRow();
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
    <Page inTabs={false} wave={listTop({ title: t('yourUploads'), subtitle: t('songsCount', { n: rows?.length || 0 }), list, cover: rows?.[0]?.cover, ratio: rows?.[0]?.coverRatio,
      end: <Press onPress={() => startUpload(account as any, t)} hitSlop={10} accessibilityLabel={t('uploadSong')}><Icon name="add" size={34} /></Press> })}>
      <View style={{ height: 15 }} />
      {(rows?.length || 0) > 5 ? <Field value={q} onChange={setQ} placeholder={t('searchTracks', { n: rows?.length || 0 })} style={{ marginHorizontal: SIDE, marginBottom: 8 }} /> : null}
      {!rows ? <ActivityIndicator color={colors.muted} /> : !list.length ? <Empty icon="cloud-upload-outline" title={t('nothingYet')} /> : list.map((x) => (
        <Press key={x.id} onPress={() => player.playList(list, x.id)} onLongPress={() => menu.open(x)} scaleTo={0.98} style={[row, { alignItems: 'center', gap: 14, paddingVertical: 6, paddingHorizontal: SIDE }]}>
          <Cover square uri={x.cover} ratio={x.coverRatio} size={58} radius={14} />
          <Names title={x.title} under={x.isPrivate ? t('privateTrack') : undefined} />
          <Press onPress={() => lock(x)} hitSlop={8} accessibilityLabel={t('privateTrack')}><Icon name={x.isPrivate ? 'lock-closed' : 'lock-open-outline'} size={21} color={x.isPrivate ? colors.text : colors.muted} /></Press>
          <Press onPress={() => router.push({ pathname: '/edit-track', params: { id: String(x.id) } })} hitSlop={8} accessibilityLabel={t('edit')}><Icon name="create-outline" size={21} color={colors.muted} /></Press>
        </Press>
      ))}
    </Page>
  );
}
