// Followers of a listener, or who they follow (listeners and artists), like Spotify.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';

type Person = { id: number; name: string; username: string; avatar: string; verified: boolean };

export default function PeopleList() {
  const { id, kind } = useLocalSearchParams<{ id: string; kind: 'followers' | 'following' }>();
  const { t, colors } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const row = useRow();
  // Asked as you (a private account's lists show only to itself and the people it lets follow it).
  const path = `/api/app/people/${Number(id)}/${kind === 'following' ? 'following' : 'followers'}`;
  const seen = peek<{ people: Person[]; artists: number[]; hidden?: boolean }>(path, account.token);
  const [people, setPeople] = useState<Person[] | null>(seen?.people || null);
  const [artistIds, setArtistIds] = useState<number[]>(seen?.artists || []);
  const [hidden, setHidden] = useState(Boolean(seen?.hidden));

  useEffect(() => {
    api<{ people: Person[]; artists: number[]; hidden?: boolean }>(path, { token: account.token })
      .then((data) => { setPeople(data.people || []); setArtistIds(data.artists || []); setHidden(Boolean(data.hidden)); }).catch(() => setPeople([]));
  }, [path, account.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const artists = artistIds.map((a) => catalog.artists.find((x) => x.id === a)).filter(Boolean) as typeof catalog.artists;
  const line = (key: string, name: string, sub: string, avatar: string, verified: boolean, onPress: () => void, owner?: boolean) => (
    <Press key={key} onPress={onPress} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 8 }]}>
      <Avatar name={name} uri={avatar} size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={[row, { gap: 5 }]}>
          <T weight="medium" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</T>
          {verified ? <VerifiedBadge size={13} owner={owner} /> : null}
        </View>
        <T muted size={13} numberOfLines={1}>{sub}</T>
      </View>
    </Press>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[row, { alignItems: 'center', gap: 14, paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10 }]}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={20}>{kind === 'following' ? t('followingList') : t('followers')}</T>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 140 }}>
        {people === null ? <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} /> : null}
        {hidden ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('privateAccountTitle')}</T>
          : people !== null && !people.length && !artists.length ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{kind === 'following' ? t('noFollowingYet') : t('noFollowersYet')}</T> : null}
        {artists.map((a) => line('a' + a.id, a.name, (a.username ? '@' + a.username + ' · ' : '') + t('artistLabel'), a.avatar || a.cover, a.verified || a.owner, () => router.push({ pathname: '/artist', params: { id: String(a.id) } }), a.owner))}
        {(people || []).map((p: any) => line('p' + p.id, p.name, (p.username ? '@' + p.username + ' · ' : '') + (p.artistId ? t('artistLabel') : t('listenerLabel')), p.avatar, p.verified, () => (
          p.id === account.listener?.id ? router.push('/profile')
            : p.artistId ? router.push({ pathname: '/artist', params: { id: String(p.artistId) } })
            : router.push({ pathname: '/person', params: { id: String(p.id) } })), p.owner))}
      </ScrollView>
    </View>
  );
}
