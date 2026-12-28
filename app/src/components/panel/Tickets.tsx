// The panel's tickets: who's waiting first.
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { PANEL, usePanel } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { ago } from '../../lib/social';
import { Pills } from '../kit';
import { T } from '../ui';
import { EDGE, None, Row } from './parts';

export type Said = { sender: 'user' | 'admin' | 'ai' | string; type?: string; message?: string; image_url?: string; at?: string; created_at?: string };
export type Ticket = { id: number; name: string; message: string; status: 'open' | 'in_progress' | 'closed'; user_replies: string; image_url?: string; admin_reply?: string; admin_reply_at?: string; admin_image_url?: string; created_at: string; updated_at: string; ai_handoff?: boolean; user_typing_at?: string | null; listener?: { id: number; name: string; avatar: string; verified: any } };
export const repliesOf = (tk: Ticket): Said[] => { try { const r = JSON.parse(tk.user_replies || '[]'); return Array.isArray(r) ? r : []; } catch { return []; } };
const ours = (s?: Said) => Boolean(s && (s.sender === 'admin' || s.type === 'admin' || s.sender === 'ai'));
export const mineIn = ours;

type Kind = 'waiting' | 'answered' | 'closed';
type Line = { id: number; who: { id?: number; name: string; avatar: string; verified?: any }; text: string; at: string };
export function PanelTickets({ foot }: { foot: number }) {
  const { t, colors } = useSettings(); const [kind, setKind] = useState<Kind>('waiting'); const [most, setMost] = useState(50);
  const { data, failed, load } = usePanel<{ waiting: number; more: boolean; tickets: Line[] }>(PANEL + '/tickets?kind=' + kind + (most > 50 ? '&most=' + most : ''), 8);
  // More of them being fetched: the ones there stay.
  const was = useRef<{ kind: Kind; data: typeof data }>({ kind, data }); if (data || was.current.kind !== kind) was.current = { kind, data }; const shown = data || was.current.data; const waiting = useRef(0); if (data) waiting.current = data.waiting;
  return (
    <FlatList data={shown?.tickets || []} keyExtractor={(x) => String(x.id)} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }} onEndReachedThreshold={0.8} onEndReached={() => { if (data?.more && most < 500) setMost(most + 50); }}
      ListHeaderComponent={<View style={{ paddingTop: 6, paddingBottom: 8 }}><Pills small pad={EDGE} value={kind} onPick={(k) => { setMost(50); setKind(k as Kind); }} items={[{ key: 'waiting', label: t('pnWaiting'), count: waiting.current || undefined }, { key: 'answered', label: t('pnAnswered') }, { key: 'closed', label: t('pnClosed') }]} /></View>}
      ListEmptyComponent={<None load={!shown} again={!shown && failed && load} />}
      renderItem={({ item: x }) => <View style={{ paddingHorizontal: EDGE }}><Row who={x.who} title={x.who.name} under={x.text} onPress={() => router.push({ pathname: '/panel-ticket', params: { id: String(x.id) } })} end={<View style={{ alignItems: 'center', gap: 6 }}><T muted size={13}>{ago(x.at)}</T>{kind === 'waiting' ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.solid }} /> : null}</View>} /></View>} />
  );
}
