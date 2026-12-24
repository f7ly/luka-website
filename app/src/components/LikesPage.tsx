// The Likes page beside the comments of a wave of yours: who liked it, the newest first, and a message to each.
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';
import type { Wave } from '../lib/waves';
import { Avatar, Press, T } from './ui';
import { likersOf, type Liker } from './WaveActions';

export function LikesPage({ wave, on, onClose }: { wave: Wave; on: boolean; onClose: () => void }) {
  const { t, colors, rtl } = useSettings();
  const { token } = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [list, setList] = useState<{ items: Liker[]; more: boolean } | null>(null);
  const busy = useRef(false); const held = useRef(0); held.current = list?.items.length || 0;
  const load = () => likersOf(wave.id, token, 0, Math.min(100, Math.max(40, held.current))).then((r) => setList((l) => (l && l.items.length > r.items.length && r.more ? { ...r, items: [...r.items, ...l.items.slice(r.items.length).filter((p) => !r.items.some((x) => x.id === p.id))] } : r))).catch(() => setList((l) => l || { items: [], more: false }));
  useEffect(() => { load(); }, [wave.id, wave.likes]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(load, { on, every: 15, mine: false });
  const further = () => {
    if (!list?.more || busy.current) return;
    busy.current = true;
    likersOf(wave.id, token, list.items.length).then((r) => setList((l) => ({ more: r.more, items: [...(l?.items || []), ...r.items.filter((p) => !l?.items.some((x) => x.id === p.id))] }))).catch(() => {}).finally(() => { busy.current = false; });
  };
  const go = (to: any) => { onClose(); setTimeout(() => router.push(to), 260); };
  if (!list) return <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} />;
  return (
    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} scrollEventThrottle={100} contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
      onScroll={(e) => { const n = e.nativeEvent; if (n.contentSize.height - n.contentOffset.y - n.layoutMeasurement.height < 500) further(); }}>
      {list.items.length ? null : <T size={14} muted style={{ textAlign: 'center', marginTop: 90 }}>{t('likesAppear')}</T>}
      {list.items.map((p) => (
        <Press key={p.id} scaleTo={0.99} onPress={() => go({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 14, height: 64, paddingHorizontal: 16 }}>
          <View>
            <Avatar name={p.name} uri={p.avatar || undefined} size={48} />
            {p.here ? <View style={{ position: 'absolute', right: -3, bottom: -3, width: 19, height: 19, borderRadius: 9.5, borderWidth: 2.5, borderColor: colors.bg, backgroundColor: '#35c46a' }} /> : null}
          </View>
          <T weight="bold" size={15} numberOfLines={1} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{p.name}</T>
          {p.me ? null : <Press onPress={() => go({ pathname: '/chat', params: { id: String(p.id) } })} scaleTo={0.95} style={{ height: 32, minWidth: 88, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={14.5}>{t('message')}</T></Press>}
        </Press>
      ))}
    </ScrollView>
  );
}
