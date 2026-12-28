// The panel's people: everyone with an account, by name.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { PANEL, usePanel } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { Pills, SearchBox } from '../kit';
import { Icon } from '../ui';
import { EDGE, None, Row } from './parts';

export type Someone = { id: number; artistId: number | null; name: string; username: string; avatar: string; verified: any; banned: boolean; artist: boolean; partner: boolean; since: string };
type Kind = 'all' | 'artists' | 'verified' | 'banned';
export function PanelPeople({ foot }: { foot: number }) {
  const { t, colors } = useSettings(); const { data, failed, load } = usePanel<{ people: Someone[] }>(PANEL + '/people', 40); const [q, setQ] = useState(''); const [kind, setKind] = useState<Kind>('all');
  const rows = useMemo(() => { const w = q.trim().replace(/^@/, '').toLowerCase(); return (data?.people || []).filter((p) => (kind === 'all' || (kind === 'artists' ? p.artist : kind === 'verified' ? p.verified : p.banned)) && (!w || p.name.toLowerCase().includes(w) || p.username.toLowerCase().includes(w))); }, [data, q, kind]);
  return (
    <FlatList data={rows} keyExtractor={(p) => String(p.id)} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}
      ListHeaderComponent={<View style={{ paddingTop: 6, paddingBottom: 8, gap: 12 }}><SearchBox value={q} onChange={setQ} placeholder={t('search')} style={{ marginHorizontal: EDGE }} /><Pills small pad={EDGE} value={kind} onPick={(k) => setKind(k as Kind)} items={[{ key: 'all', label: t('pnAll') }, { key: 'artists', label: t('pnArtists') }, { key: 'verified', label: t('pnVerified') }, { key: 'banned', label: t('pnBanned') }]} /></View>}
      ListEmptyComponent={<None load={!data} again={!data && failed && load} />}
      renderItem={({ item: p }) => <View style={{ paddingHorizontal: EDGE }}><Row who={p} title={p.name} under={p.username ? '\u2066@' + p.username + '\u2069' : ''} dot={p.banned ? colors.muted : undefined} onPress={() => router.push({ pathname: '/panel-person', params: { id: String(p.id) } })} end={<Icon name="w-next-b" flip size={16} color={colors.muted} />} /></View>} />
  );
}
