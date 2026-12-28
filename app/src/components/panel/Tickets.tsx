// The panel's tickets: who's waiting first.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { by, usePanel } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { ago } from '../../lib/social';
import { Pills } from '../kit';
import { T } from '../ui';
import { EDGE, None, Row } from './parts';

export type Said = { sender: 'user' | 'admin' | 'ai' | string; type?: string; message?: string; image_url?: string; at?: string; created_at?: string };
export type Ticket = { id: number; name: string; message: string; status: 'open' | 'in_progress' | 'closed'; user_replies: string; image_url?: string; admin_reply?: string; admin_reply_at?: string; admin_image_url?: string; created_at: string; updated_at: string; ai_handoff?: boolean; user_typing_at?: string | null; listener?: { id: number; name: string; avatar: string; verified: any } };
export const repliesOf = (tk: Ticket): Said[] => { try { const r = JSON.parse(tk.user_replies || '[]'); return Array.isArray(r) ? r : []; } catch { return []; } };
const ours = (s?: Said) => Boolean(s && (s.sender === 'admin' || s.type === 'admin' || s.sender === 'ai'));
export const waits = (tk: Ticket) => { if (tk.status === 'closed') return false; const last = repliesOf(tk).at(-1); return last ? !ours(last) || (Boolean(tk.ai_handoff) && last.sender === 'ai') : !tk.admin_reply; };
export const mineIn = ours;

type Kind = 'waiting' | 'answered' | 'closed';
export function PanelTickets({ foot }: { foot: number }) {
  const { t, colors } = useSettings(); const { data, failed, load } = usePanel<{ tickets: Ticket[] }>(by('tickets'), 8); const [kind, setKind] = useState<Kind>('waiting');
  const sets = useMemo(() => { const all = [...(data?.tickets || [])].sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at))); return { waiting: all.filter(waits), answered: all.filter((x) => x.status !== 'closed' && !waits(x)), closed: all.filter((x) => x.status === 'closed') }; }, [data]);
  return (
    <FlatList data={sets[kind]} keyExtractor={(x) => String(x.id)} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}
      ListHeaderComponent={<View style={{ paddingTop: 6, paddingBottom: 8 }}><Pills small pad={EDGE} value={kind} onPick={(k) => setKind(k as Kind)} items={[{ key: 'waiting', label: t('pnWaiting'), count: sets.waiting.length || undefined }, { key: 'answered', label: t('pnAnswered') }, { key: 'closed', label: t('pnClosed') }]} /></View>}
      ListEmptyComponent={<None load={!data} again={!data && failed && load} />}
      renderItem={({ item: x }) => { const last = repliesOf(x).at(-1); return <View style={{ paddingHorizontal: EDGE }}><Row who={x.listener || { name: x.name || '#' + x.id }} title={x.listener?.name || x.name || '#' + x.id} under={last?.message || (last?.image_url ? '🖼' : x.message)} onPress={() => router.push({ pathname: '/panel-ticket', params: { id: String(x.id) } })} end={<View style={{ alignItems: 'center', gap: 6 }}><T muted size={13}>{ago(last?.at || last?.created_at || x.updated_at || x.created_at)}</T>{waits(x) ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.solid }} /> : null}</View>} /></View>; }} />
  );
}
