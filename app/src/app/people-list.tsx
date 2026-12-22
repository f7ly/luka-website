// Followers of someone, or who they follow (people and artists): Following and Followers side by side with
// a search, and Follow beside each one. On your own followers, "…" takes someone off the list.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FollowButton, SuggestedPeople } from '../components/SuggestedPeople';
import { Avatar, GlassIcon, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { MenuSheet } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';

type Person = { id: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean; artistId?: number; following?: boolean };
type Kind = 'followers' | 'following';
type Data = { people: Person[]; artists: number[]; hidden?: boolean };

export default function PeopleList() {
  const { id, kind: first, waves, name } = useLocalSearchParams<{ id: string; kind: Kind; /** Opened from Waves: people open their Waves profile. */ waves?: string; name?: string }>();
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const [kind, setKind] = useState<Kind>(first === 'following' ? 'following' : 'followers');
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState<Person | null>(null);
  // Asked as you (a private account's lists show only to itself and the people it lets follow it).
  const path = `/api/app/people/${Number(id)}/${kind}`;
  const [data, setData] = useState<Data | null>(peek<Data>(path, account.token) || null);
  const mine = Number(id) === account.listener?.id;
  useEffect(() => {
    let on = true;
    setData(peek<Data>(path, account.token) || null);
    api<Data>(path, { token: account.token }).then((d) => { if (on) setData(d); }).catch(() => { if (on) setData((d) => d || { people: [], artists: [] }); });
    return () => { on = false; };
  }, [path, account.token]);
  const artists: Person[] = (data?.artists || []).map((a) => catalog.artists.find((x) => x.id === a)).filter(Boolean).map((a: any) => ({ id: 0, artistId: a.id, name: a.name, username: a.username || '', avatar: a.avatar || a.cover, verified: a.verified || a.owner, owner: a.owner }));
  const needle = q.trim().toLowerCase().replace(/^@/, '');
  const list = [...artists, ...(data?.people || []).filter((p) => !(p.artistId && artists.some((a) => a.artistId === p.artistId)))].filter((p) => !needle || (p.name + ' ' + p.username).toLowerCase().includes(needle));
  const open = (p: Person) => {
    if (waves) { router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } }); return; }
    if (p.id && p.id === account.listener?.id) router.push('/profile');
    else if (p.artistId) router.push({ pathname: '/artist', params: { id: String(p.artistId) } });
    else router.push({ pathname: '/person', params: { id: String(p.id) } });
  };
  const drop = (p: Person) => { setData((d) => (d ? { ...d, people: d.people.filter((x) => x.id !== p.id) } : d)); api(`/api/app/w/followers/${p.id}`, { method: 'DELETE', token: account.token }).catch(() => {}); };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[row, { alignItems: 'center', paddingTop: insets.top + 6, paddingHorizontal: 12 }]}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={17} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{name || (kind === 'following' ? t('followingList') : t('followers'))}</T>
        <View style={{ width: 44 }} />
      </View>
      <View style={[row, { borderBottomWidth: 0.5, borderBottomColor: colors.line, marginTop: 4 }]}>
        {(['following', 'followers'] as Kind[]).map((k) => (
          <Press key={k} onPress={() => setKind(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: kind === k ? colors.text : 'transparent' }}>
            <T weight="bold" size={15} muted={kind !== k}>{k === 'following' ? t('followingTab') : t('followers')}</T>
          </Press>
        ))}
      </View>
      <FlatList data={data?.hidden ? [] : list} keyExtractor={(p) => (p.artistId ? 'a' + p.artistId : 'p' + p.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 140 }} initialNumToRender={14}
        ListHeaderComponent={!data?.hidden && (list.length > 6 || q) ? (
          <View style={[row, { alignItems: 'center', gap: 8, margin: 12, marginHorizontal: 16, height: 38, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.raised }]}>
            <Icon name="search" size={16} color={colors.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={t('search')} placeholderTextColor={colors.muted} autoCapitalize="none" style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlign: rtl ? 'right' : 'left', outlineStyle: 'none' } as any} />
          </View>
        ) : <View style={{ height: 8 }} />}
        ListEmptyComponent={!data ? <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} />
          : <T muted style={{ textAlign: 'center', marginTop: 40, paddingHorizontal: 40 }}>{data.hidden ? t('privateAccountTitle') : kind === 'following' ? t('noFollowingYet') : t('noFollowersYet')}</T>}
        ListFooterComponent={mine && waves && data ? <SuggestedPeople /> : null}
        renderItem={({ item: p }) => (
          <Press onPress={() => open(p)} scaleTo={0.99} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center' }]}>
            <Avatar name={p.name} uri={p.avatar} size={50} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={[row, { gap: 5 }]}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge size={13} owner={p.owner} /> : null}</View>
              <T muted size={13} numberOfLines={1}>{(p.username ? '@' + p.username + ' · ' : '') + (p.artistId ? t('artistLabel') : t('listenerLabel'))}</T>
            </View>
            <FollowButton person={p} back={mine && kind === 'followers'} />
            {mine && kind === 'followers' ? <Press onPress={() => setMenu(p)} hitSlop={10}><Icon name="ellipsis-horizontal" size={18} color={colors.muted} /></Press> : null}
          </Press>
        )} />
      <MenuSheet open={Boolean(menu)} onClose={() => setMenu(null)} title={menu?.name} items={menu ? [{ icon: 'person-remove-outline', label: t('removeFollower'), danger: true, onPress: () => drop(menu) }] : []} />
    </View>
  );
}
