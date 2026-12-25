// Songs people sent this listener, newest first, with their note. Tap one to play it.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Cover, GlassIcon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';

type Gift = { id: number; item_id: number; note: string; created_at: string; from: { id: number; name: string; username: string; avatar: string } };

export default function Gifts() {
  const { t, colors } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const [gifts, setGifts] = useState<Gift[] | null>(null);
  useEffect(() => { api<{ gifts: Gift[] }>('/api/app/gifts', { token: account.token }).then((r) => setGifts(r.gifts || [])).catch(() => setGifts([])); }, [account.token]);
  useFresh(() => { api<{ gifts: Gift[] }>('/api/app/gifts', { token: account.token }).then((r) => setGifts(r.gifts || [])).catch(() => setGifts([])); }, { every: 60 });
  const list = (gifts || []).filter((g) => catalog.byId(g.item_id));
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 120, paddingHorizontal: 16, gap: 14 }}>
        <View style={[row, { gap: 12 }]}>
          <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        </View>
        <T weight="bold" size={32}>{t('gifts')}</T>
        {gifts === null ? <ActivityIndicator color={colors.muted} /> : !list.length ? <T muted size={14}>{t('giftsEmpty')}</T> : null}
        {list.map((g) => {
          const track = catalog.byId(g.item_id)!;
          return (
            <Press key={g.id} onPress={() => { player.playList([track], track.id); router.push('/player'); }} scaleTo={0.98} style={{ gap: 10, padding: 14, borderRadius: 16, backgroundColor: colors.raised }}>
              <View style={[row, { gap: 10 }]}>
                <Avatar name={g.from.name} uri={g.from.avatar} size={30} />
                <T weight="medium" size={14} numberOfLines={1} style={{ flex: 1 }}>{g.from.name || '@' + g.from.username} 🎁</T>
              </View>
              {g.note ? <T size={16}>{g.note}</T> : null}
              <View style={[row, { gap: 12 }]}>
                <Cover uri={track.cover} ratio={track.coverRatio} size={48} radius={5} />
                <View style={{ flex: 1 }}>
                  <T weight="bold" size={15} numberOfLines={1}>{track.title}</T>
                  <T muted size={13} numberOfLines={1}>{catalog.artistOf(track).name}</T>
                </View>
              </View>
            </Press>
          );
        })}
      </ScrollView>
    </View>
  );
}
