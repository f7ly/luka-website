// Following: the artists and people you follow, with Following buttons; people who follow you back first.
import { warmPerson } from '../lib/social';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { followPerson } from '../lib/people';
import { api, peek } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import type { Person } from '../lib/social';
import { useFresh } from '../lib/fresh';

type Who = Person & { followsBack: boolean };

export default function Following() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [data, setData] = useState<{ artists: number[]; people: Who[] } | null>(peek('/api/app/s/following', account.token) || null);
  const [backOnly, setBackOnly] = useState(false);
  const [off, setOff] = useState<Set<string>>(new Set());
  useEffect(() => { api<{ artists: number[]; people: Who[] }>('/api/app/s/following', { token: account.token }).then(setData).catch(() => setData({ artists: [], people: [] })); }, [account.token]);
  useFresh(() => { api<{ artists: number[]; people: Who[] }>('/api/app/s/following', { token: account.token }).then(setData).catch(() => setData({ artists: [], people: [] })); });
  const toggle = async (key: string, run: (on: boolean) => Promise<unknown>) => {
    const next = new Set(off); const on = next.has(key);
    if (on) next.delete(key); else next.add(key);
    setOff(next);
    await run(on).catch(() => {});
  };
  const button = (key: string, run: (on: boolean) => Promise<unknown>) => (
    <Press onPress={() => toggle(key, run)} style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, borderWidth: 1, borderColor: off.has(key) ? colors.text : colors.faint, backgroundColor: off.has(key) ? colors.solid : 'transparent', justifyContent: 'center' }}>
      <T weight="bold" size={13} style={{ color: off.has(key) ? colors.solidText : colors.text }}>{off.has(key) ? t('followArtist') : t('following')}</T>
    </Press>
  );
  const people = (data?.people || []).filter((p) => !backOnly || p.followsBack);
  const artists = backOnly ? [] : (data?.artists || []).map((id) => catalog.artists.find((a) => a.id === id)).filter(Boolean);
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: dir, alignItems: 'center', gap: 12 }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} />
        <T weight="bold" size={20}>{t('followingTitle')}</T>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 6, paddingBottom: insets.bottom + 120 }}>
        <Press onPress={() => setBackOnly(!backOnly)} style={{ padding: 14, borderRadius: 14, backgroundColor: backOnly ? colors.solid : colors.raised, marginBottom: 8 }}>
          <T weight="bold" size={14} style={{ color: backOnly ? colors.solidText : colors.text }}>{t('followsBackTitle')}</T>
        </Press>
        {!data ? <ActivityIndicator color={colors.muted} /> : null}
        {artists.map((a) => (
          <Press key={'a' + a!.id} onPress={() => router.push({ pathname: '/artist', params: { id: String(a!.id) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <Avatar name={a!.name} uri={a!.avatar || undefined} size={52} />
            <View style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 5 }}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{a!.name}</T>{a!.verified ? <VerifiedBadge page={a!} tone={a!.verified} size={13} owner={a!.owner} /> : null}</View>
            {button('a' + a!.id, () => account.toggleFollow(a!.id))}
          </Press>
        ))}
        {people.map((p) => (
          <Press key={'p' + p.id} onPressIn={() => warmPerson(p.id, account.token)} onPress={() => ((p as any).artistId ? router.push({ pathname: '/artist', params: { id: String((p as any).artistId) } }) : router.push({ pathname: '/person', params: { id: String(p.id) } }))} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <Avatar name={p.name} uri={p.avatar || undefined} size={52} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={13} /> : null}</View>
              {p.followsBack ? <T muted size={12}>{t('followsYou')}</T> : null}
            </View>
            {button('p' + p.id, (wasOff) => followPerson(p.id, wasOff, account.token))}
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}
