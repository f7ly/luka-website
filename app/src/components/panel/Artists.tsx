// The panel's artists: how far their songs' sound is; each has a page of its own.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { by, usePanel } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { SearchBox } from '../kit';
import { Icon } from '../ui';
import { AMBER, EDGE, n2, None, Row } from './parts';

export type Artist = { id: number; name: string; username?: string; avatar_url: string; verified: any; owner: any; published: number; listener_page?: number; audio_ok: number; account_id?: number | null; invite_code?: string; channel_url?: string; topic_url?: string; tracks: number; live: number; sound: { ready: number; waiting: number; failed: number } };
export function PanelArtists({ foot }: { foot: number }) {
  const { t, colors } = useSettings(); const { data, failed, load } = usePanel<{ artists: Artist[] }>(by('app/artists'), 30); const [q, setQ] = useState('');
  const rows = useMemo(() => (data?.artists || []).filter((a) => !Number(a.listener_page) && (!q.trim() || a.name.toLowerCase().includes(q.trim().toLowerCase()))), [data, q]);
  return (
    <FlatList data={rows} keyExtractor={(x) => String(x.id)} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}
      ListHeaderComponent={<SearchBox value={q} onChange={setQ} placeholder={t('search')} style={{ marginHorizontal: EDGE, marginTop: 8, marginBottom: 8 }} />} ListEmptyComponent={<None load={!data} again={!data && failed && load} />}
      renderItem={({ item: x }) => { const all = x.sound.ready + x.sound.waiting + x.sound.failed; return <View style={{ paddingHorizontal: EDGE }}><Row art={x.avatar_url} round title={x.name} dot={!Number(x.published) ? colors.faint : x.sound.waiting + x.sound.failed ? AMBER : undefined} under={x.sound.ready === all ? n2(all) + ' ' + t('pnSongsN') : t('pnSound', { a: n2(x.sound.ready), b: n2(all) })} onPress={() => router.push({ pathname: '/panel-artist', params: { id: String(x.id) } })} end={<Icon name="w-next-b" flip size={17} color={colors.muted} />} /></View>; }} />
  );
}
