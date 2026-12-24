// Who asked to follow you (private account): let them in or not, like TikTok's Follow requests.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SuggestedPeople, type Suggested } from '../components/SuggestedPeople';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { loadBadge } from '../lib/waves';

type Asker = Suggested & { at: string };

export default function WaveRequests() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const path = '/api/app/w/follow-requests';
  const [people, setPeople] = useState<Asker[] | null>(peek<{ people: Asker[] }>(path, account.token)?.people || null);
  useEffect(() => { api<{ people: Asker[] }>(path, { token: account.token }).then((r) => setPeople(r.people)).catch(() => setPeople((x) => x || [])); }, [account.token]);
  useFresh(() => { api<{ people: Asker[] }>(path, { token: account.token }).then((r) => setPeople(r.people)).catch(() => {}); }, { mine: false });
  const answer = async (p: Asker, yes: boolean) => {
    setPeople((l) => (l || []).filter((x) => x.id !== p.id));
    try { await api(`${path}/${p.id}`, { method: yes ? 'POST' : 'DELETE', token: account.token }); loadBadge(account.token); }
    catch { setPeople((l) => [p, ...(l || [])]); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 6, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/waves' as any))} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('followRequests')}{people?.length ? ` (${people.length})` : ''}</T>
        <View style={{ width: 44 }} />
      </View>
      <FlatList showsVerticalScrollIndicator={false} data={people || []} keyExtractor={(p) => String(p.id)} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        ListEmptyComponent={people ? (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 70, paddingBottom: 30 }}><Icon name="person-add-outline" size={42} color={colors.muted} /><T weight="bold" size={16}>{t('noRequests')}</T></View>
        ) : <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} />}
        ListFooterComponent={<SuggestedPeople />}
        renderItem={({ item: p }) => (
          <Press onPress={() => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } })} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9 }}>
            <Avatar name={p.name} uri={p.avatar || undefined} size={50} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge tone={p.verified} size={13} owner={p.owner} /> : null}</View>
              <T muted size={13} numberOfLines={1}>{p.username ? '@' + p.username + ' · ' : ''}{ago(p.at)}</T>
            </View>
            <Press haptic onPress={() => answer(p, true)} style={{ paddingHorizontal: 16, height: 34, borderRadius: 7, backgroundColor: '#fe2c55', justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: '#fff' }}>{t('acceptWord')}</T></Press>
            <Press onPress={() => answer(p, false)} style={{ paddingHorizontal: 14, height: 34, borderRadius: 7, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={13}>{t('declineWord')}</T></Press>
          </Press>
        )} />
    </View>
  );
}
