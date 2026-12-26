// A playlist of someone's waves: who made it, then its waves in order. Play all starts from the first; the maker
// changes its name, waves and order, or deletes it (the waves stay).
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Share, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaylistMaker } from '../components/WavePlaylists';
import { MenuSheet, toast } from '../components/WaveSheets';
import { Avatar, GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { API_BASE, api, peek } from '../lib/api';
import { arrive } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { clock, handWaves, short, type Wave, type WaveAuthor } from '../lib/waves';
import { seenOf } from '../lib/wavesDb';
import { useFresh } from '../lib/fresh';

type Data = { playlist: { id: number; name: string; mine: boolean; author?: WaveAuthor | null }; waves: Wave[] };

export default function WavePlaylistPage() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const path = `/api/app/w/playlists/${Number(id)}`;
  const [data, setData] = useState<Data | null>(peek<Data>(path, account.token) || null);
  const [gone, setGone] = useState(false);
  const [menu, setMenu] = useState<'' | 'menu' | 'sure'>('');
  const [editing, setEditing] = useState<Wave[] | null>(null);
  const load = () => api<Data>(path, { token: account.token }).then(setData).catch(() => setGone(true));
  useFresh(load, { every: 30 });
  useEffect(() => { load(); }, [path, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const waves = data?.waves || [];
  const seen = useMemo(() => seenOf(account.token, waves.map((w) => w.id)), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const by = waves[0]?.author || data?.playlist.author;
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const open = (w: Wave) => router.push({ pathname: '/wave', params: { id: String(w.id), list: 'hand:' + handWaves(waves) } });
  // Where you left off: the first one not watched yet.
  const next = waves.find((w) => !seen.has(w.id));
  const link = `${API_BASE}/wave-playlist?id=${Number(id)}`;
  const edit = () => {
    if (!account.listener) return;
    const mine = waves[0]?.author.artistId ? `artist/${waves[0].author.artistId}` : `person/${account.listener.id}`;
    api<{ waves: Wave[]; privateWaves?: Wave[] }>(`/api/app/w/profile/${mine}`, { token: account.token }).then((r) => { const have = new Set(waves.map((w) => w.id)); setEditing([...waves, ...[...r.waves, ...(r.privateWaves || [])].filter((w) => !have.has(w.id))]); }).catch(() => toast(t('somethingWrong')));
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 10, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/waves' as any))} label={t('back')} />
        <View style={{ flex: 1 }} />
        {data ? <GlassIcon icon="ellipsis-horizontal" onPress={() => setMenu('menu')} label={t('moreOptions')} /> : null}
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <View style={{ paddingHorizontal: 16, gap: 10, paddingBottom: 14 }}>
          <T weight="bold" size={26} style={{ textAlign: rtl ? 'right' : 'left' }}>{data?.playlist.name || name || ''}</T>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}>
            {by ? <Press onPress={() => router.push({ pathname: '/wave-profile', params: by.artistId ? { kind: 'artist', id: String(by.artistId) } : { kind: 'person', id: String(by.id) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 8, flexShrink: 1 }}><Avatar name={by.name} uri={by.avatar || undefined} size={26} /><T weight="bold" size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{by.name}</T></Press> : null}
            {data ? <T muted size={13}>{t('nWavesWord', { n: waves.length })}</T> : null}
          </View>
          {waves.length ? (
            <Press onPress={() => open(next || waves[0])} style={{ height: 46, borderRadius: 23, backgroundColor: colors.brand, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="play" size={17} color={colors.brandText} /><T weight="bold" size={15} style={{ color: colors.brandText }}>{next && next.id !== waves[0].id ? t('carryOnFrom', { n: waves.indexOf(next) + 1 }) : t('playAllWaves')}</T>
            </Press>
          ) : null}
        </View>
        {waves.map((w, i) => (
          <Animated.View key={w.id} entering={arrive(i)}>
            <Press onPress={() => open(w)} scaleTo={0.98} style={{ flexDirection: dir, gap: 12, paddingHorizontal: 16, paddingVertical: 7, alignItems: 'center' }}>
              <View style={{ width: 78, height: 104, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.raised }}>
                {w.poster || w.kind === 'photo' ? <Image source={{ uri: w.poster || w.video }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
                {w.kind !== 'photo' ? <View style={{ position: 'absolute', right: 4, bottom: 4, paddingHorizontal: 5, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.6)' }}><T weight="bold" size={11} style={{ color: '#fff' }}>{clock(w.duration)}</T></View> : null}
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <T weight="bold" size={15} numberOfLines={2} style={{ textAlign: rtl ? 'right' : 'left' }}>{w.title || w.caption || `${i + 1}`}</T>
                <T muted size={12} style={{ textAlign: rtl ? 'right' : 'left' }}>{short(w.views)} {t('viewsWord')}{seen.has(w.id) ? ' · ' + t('seenWave') : ''}</T>
              </View>
              <T muted weight="bold" size={14}>{i + 1}</T>
            </Press>
          </Animated.View>
        ))}
        {!waves.length ? data || gone ? <T muted style={{ textAlign: 'center', marginTop: 50 }}>{gone && !data ? t('playlistGone') : t('noWavesTheirs')}</T> : <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} /> : null}
      </ScrollView>
      <MenuSheet open={menu === 'menu'} onClose={() => setMenu('')} title={data?.playlist.name} items={[
        { icon: 'share-outline', label: t('share'), onPress: () => { Share.share({ message: (data?.playlist.name || '') + '\n' + link, url: link }).catch(() => {}); } },
        ...(data?.playlist.mine ? [{ icon: 'pencil-outline', label: t('editWavePlaylist'), onPress: edit }, { icon: 'trash-outline', label: t('deleteWavePlaylist'), danger: true, onPress: () => setMenu('sure') }] : []),
      ]} />
      <MenuSheet open={menu === 'sure'} onClose={() => setMenu('')} title={t('deleteWavePlaylistHint')} items={[{ icon: 'trash-outline', label: t('deleteWavePlaylist'), danger: true, onPress: () => { api(path, { method: 'DELETE', token: account.token }).then(() => router.back()).catch(() => toast(t('somethingWrong'))); } }]} />
      <PlaylistMaker open={Boolean(editing)} waves={editing || []} start={data ? { name: data.playlist.name, waves: waves.map((w) => w.id) } : undefined} onClose={() => setEditing(null)}
        onSave={async (v) => { await api(path, { method: 'PATCH', body: v, token: account.token }); await load(); }} />
    </View>
  );
}
