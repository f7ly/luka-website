// Followers of someone, or who they follow (people and artists): Following and Followers side by side with
// a search, and Follow beside each one. On your own followers, "…" takes someone off the list.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FollowButton, SuggestedPeople } from '../components/SuggestedPeople';
import { Avatar, GlassIcon, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { MenuSheet } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { followsPerson, usePeopleFollows } from '../lib/people';
import { full } from '../lib/numbers';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';

type Person = { id: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean; artistId?: number; following?: boolean };
type Kind = 'following' | 'followers' | 'friends' | 'suggested';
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
  const me = Number(id) === account.listener?.id;
  usePeopleFollows();
  // Asked as you (a private account's lists show only to itself and the people it lets follow it).
  const base = `/api/app/people/${Number(id)}/`;
  const [both, setBoth] = useState<{ following: Data | null; followers: Data | null }>({ following: peek<Data>(base + 'following', account.token) || null, followers: peek<Data>(base + 'followers', account.token) || null });
  const mine = me;
  // After something you did here: whoever is new comes in, and nobody leaves under your finger.
  const join = (was: Data | null, d: Data): Data => (!was || d.hidden ? d : { ...d, people: [...d.people, ...was.people.filter((x) => !d.people.some((y) => y.id === x.id))], artists: [...new Set([...d.artists, ...was.artists])] });
  const load = (first = false, keep = false) => (['following', 'followers'] as const).forEach((k) => {
    api<Data>(base + k, { token: account.token }).then((d) => setBoth((b) => ({ ...b, [k]: keep ? join(b[k], d) : d }))).catch(() => { if (first) setBoth((b) => ({ ...b, [k]: b[k] || { people: [], artists: [] } })); });
  });
  useEffect(() => { setBoth({ following: peek<Data>(base + 'following', account.token) || null, followers: peek<Data>(base + 'followers', account.token) || null }); load(true); }, [base, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // Someone you unfollow here stays in sight with Follow beside them until you leave, so a slip is easy to undo.
  useFresh(() => load(false, true));
  const artistsOf = (d: Data | null): Person[] => (d?.artists || []).map((a) => catalog.artists.find((x) => x.id === a)).filter(Boolean).map((a: any) => ({ id: Number(a.accountId) || 0, artistId: a.id, name: a.name, username: a.username || '', avatar: a.avatar || a.cover, verified: a.verified, owner: a.owner }));
  const whole = (d: Data | null) => { const artists = artistsOf(d); return [...artists, ...(d?.people || []).filter((p) => !(p.artistId && artists.some((a) => a.artistId === p.artistId)))]; };
  const follows = (p: Person) => (p.artistId ? account.isFollowing(p.artistId) : followsPerson(p.id, p.following));
  const same = (a: Person, b: Person) => Boolean((a.id && a.id === b.id) || (a.artistId && a.artistId === b.artistId));
  const followers = whole(both.followers); const listed = whole(both.following);
  // Followed back just now: they're in Following and Friends at once.
  const following = mine ? [...followers.filter((p) => follows(p) && !listed.some((x) => same(x, p))), ...listed] : listed;
  const friends = following.filter((p) => followers.some((x) => same(x, p)));
  const back = (p: Person) => followers.some((x) => same(x, p));
  const data = kind === 'followers' ? both.followers : both.following;
  // Yours move the moment you tap; anyone else's are what the server says.
  const count = (l: Person[], d: Data | null) => (!d || d.hidden ? '' : ' ' + full(mine ? l.filter(follows).length : l.length));
  const tabs: [Kind, string][] = [['following', t('followingTab') + count(following, both.following)], ['followers', t('followers') + (both.followers && !both.followers.hidden ? ' ' + full(followers.length) : '')],
    ...(mine ? [['friends', t('friends') + count(friends, both.following && both.followers)], ['suggested', t('suggestedWord')]] as [Kind, string][] : [])];
  const needle = q.trim().toLowerCase().replace(/^@/, '');
  const list = (kind === 'suggested' ? [] : kind === 'followers' ? followers : kind === 'friends' ? friends : following).filter((p) => !needle || (p.name + ' ' + p.username).toLowerCase().includes(needle));
  const open = (p: Person) => {
    if (waves) { router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } }); return; }
    if (p.id && p.id === account.listener?.id) router.push('/profile');
    else if (p.artistId) router.push({ pathname: '/artist', params: { id: String(p.artistId) } });
    else router.push({ pathname: '/person', params: { id: String(p.id) } });
  };
  const drop = (p: Person) => { setBoth((b) => ({ ...b, followers: b.followers && { ...b.followers, people: b.followers.people.filter((x) => x.id !== p.id) } })); api(`/api/app/w/followers/${p.id}`, { method: 'DELETE', token: account.token }).catch(() => {}); };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[row, { alignItems: 'center', paddingTop: insets.top + 6, paddingHorizontal: 12 }]}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={17} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{name || (kind === 'following' ? t('followingList') : t('followers'))}</T>
        <View style={{ width: 44 }} />
      </View>
      <View style={{ borderBottomWidth: 0.5, borderBottomColor: colors.line, marginTop: 4 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: rtl ? 'row-reverse' : 'row', flexGrow: 1, justifyContent: tabs.length < 3 ? 'space-around' : 'flex-start', paddingHorizontal: 6 }}>
          {tabs.map(([k, label]) => (
            <Press key={k} onPress={() => setKind(k)} style={{ alignItems: 'center', paddingVertical: 11, paddingHorizontal: 13, borderBottomWidth: 2, borderBottomColor: kind === k ? colors.text : 'transparent' }}>
              <T weight="bold" size={15} muted={kind !== k}>{label}</T>
            </Press>
          ))}
        </ScrollView>
      </View>
      <FlatList data={data?.hidden ? [] : list} keyExtractor={(p) => (p.artistId ? 'a' + p.artistId : 'p' + p.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 140 }} initialNumToRender={14}
        ListHeaderComponent={!data?.hidden && (list.length > 6 || q) ? (
          <View style={[row, { alignItems: 'center', gap: 8, margin: 12, marginHorizontal: 16, height: 38, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.raised }]}>
            <Icon name="search" size={16} color={colors.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={t('search')} placeholderTextColor={colors.muted} autoCapitalize="none" style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlign: rtl ? 'right' : 'left', outlineStyle: 'none' } as any} />
          </View>
        ) : <View style={{ height: 8 }} />}
        ListEmptyComponent={kind === 'suggested' ? null : !data ? <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} />
          : <T muted style={{ textAlign: 'center', marginTop: 40, paddingHorizontal: 40 }}>{data.hidden ? t('privateAccountTitle') : kind !== 'followers' ? t('noFollowingYet') : t('noFollowersYet')}</T>}
        ListFooterComponent={mine && waves && data ? <SuggestedPeople /> : null}
        renderItem={({ item: p }) => (
          <Press onPress={() => open(p)} scaleTo={0.99} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center' }]}>
            <Avatar name={p.name} uri={p.avatar} size={50} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={[row, { gap: 5 }]}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge size={13} owner={p.owner} /> : null}</View>
              <T muted size={13} numberOfLines={1}>{(p.username ? '@' + p.username + ' · ' : '') + (p.artistId ? t('artistLabel') : t('listenerLabel'))}</T>
            </View>
            <FollowButton person={p} back={mine && back(p)} />
            {mine && kind === 'followers' ? <Press onPress={() => setMenu(p)} hitSlop={10}><Icon name="ellipsis-horizontal" size={18} color={colors.muted} /></Press> : null}
          </Press>
        )} />
      <MenuSheet open={Boolean(menu)} onClose={() => setMenu(null)} title={menu?.name} items={menu ? [{ icon: 'person-remove-outline', label: t('removeFollower'), danger: true, onPress: () => drop(menu) }] : []} />
    </View>
  );
}
