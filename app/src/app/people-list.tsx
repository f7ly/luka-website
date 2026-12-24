// Followers of someone, or who they follow (people and artists): Following and Followers side by side with
// a search, and Follow beside each one. On your own followers, "…" takes someone off the list.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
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
import { useSettings } from '../lib/settings';

type Person = { id: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean; artistId?: number; following?: boolean; followsMe?: boolean; requested?: boolean; /** Unfollowed here: the server no longer counts them. */ left?: boolean };
type Listed = 'following' | 'followers' | 'friends';
type Kind = Listed | 'suggested';
type Data = { counts: Record<Listed, number>; hidden: { following: boolean; followers: boolean }; lists: Partial<Record<Listed, Person[]>>; more: Partial<Record<Listed, boolean>> };
const KINDS: Listed[] = ['following', 'followers', 'friends'];
const same = (a: Person, b: Person) => Boolean((a.id && a.id === b.id) || (a.artistId && a.artistId === b.artistId));

export default function PeopleList() {
  const { id, kind: first, waves, name } = useLocalSearchParams<{ id: string; kind: Kind; /** Opened from Waves: people open their Waves profile. */ waves?: string; name?: string }>();
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const [kind, setKind] = useState<Kind>(first === 'following' ? 'following' : 'followers');
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState<Person | null>(null);
  const me = Number(id) === account.listener?.id;
  usePeopleFollows();
  // The three lists and their numbers come together, asked as you (a private account's show only to itself and the people it lets follow it).
  const path = `/api/app/people/${Number(id)}/follows`;
  const mine = me;
  const [data, setData] = useState<Data | null>(() => peek<Data>(path, account.token) || null);
  const [failed, setFailed] = useState(false);
  const asking = useRef(false);
  // Read again: what was scrolled to stays, and someone you unfollowed here stays in sight with Follow beside them until you leave.
  const load = (keep = false) => api<Data>(path, { token: account.token }).then((d) => {
    setFailed(false);
    setData((was) => {
      if (!keep || !was) return d;
      const lists: Data['lists'] = {}; const more: Data['more'] = {};
      for (const k of KINDS) {
        const now = d.lists[k] || []; const old = (was.lists[k] || []).filter((x) => !now.some((y) => same(x, y)));
        lists[k] = [...now, ...(d.more[k] ? old : k === 'followers' ? [] : old.filter((x) => !follows(x)).map((x) => ({ ...x, left: true })))];
        more[k] = Boolean(d.more[k] && was.more[k]);
      }
      return { ...d, lists, more };
    });
  }).catch(() => setFailed(true));
  useEffect(() => { setData(peek<Data>(path, account.token) || null); load(); }, [path, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(() => load(true));
  const follows = (p: Person) => (p.artistId ? account.isFollowing(p.artistId) : followsPerson(p.id, p.following));
  const of = (k: Listed) => data?.lists[k] || [];
  // Followed back just now: they're in Following and Friends at once.
  const justNow = (k: Listed) => (mine && k !== 'followers' && !data?.more[k] ? of('followers').filter((p) => follows(p) && !of(k).some((x) => same(x, p))) : []);
  const whole = (k: Listed) => [...justNow(k), ...of(k)];
  // The number is the server's; yours moves the moment you tap.
  const count = (k: Listed) => {
    if (!data || data.hidden[k === 'followers' ? 'followers' : 'following']) return '';
    const moved = !mine || k === 'followers' ? 0 : justNow(k).length + of(k).reduce((n, p) => n + (p.left ? (follows(p) ? 1 : 0) : follows(p) ? 0 : -1), 0);
    return ' ' + full(Math.max(0, data.counts[k] + moved));
  };
  const tabs: [Kind, string][] = [['following', t('followingTab') + count('following')], ['followers', t('followers') + count('followers')],
    ...(mine ? [['friends', t('friends') + count('friends')], ['suggested', t('suggestedWord')]] as [Kind, string][] : [])];
  const shut = kind !== 'suggested' && Boolean(data?.hidden[kind === 'followers' ? 'followers' : 'following']);
  const needle = q.trim().toLowerCase().replace(/^@/, '');
  // A long list is searched by the server, the rest on the phone.
  const far = kind !== 'suggested' && Boolean(data?.more[kind]);
  const [found, setFound] = useState<{ of: string; people: Person[] } | null>(null);
  const asks = needle && far ? kind + ':' + needle : '';
  useEffect(() => {
    if (!asks) { setFound(null); return; }
    const timer = setTimeout(() => { api<Data>(`${path}?kind=${kind}&q=${encodeURIComponent(needle)}`, { token: account.token }).then((d) => setFound({ of: asks, people: d.lists[kind as Listed] || [] })).catch(() => {}); }, 220);
    return () => clearTimeout(timer);
  }, [asks]); // eslint-disable-line react-hooks/exhaustive-deps
  const further = () => {
    if (kind === 'suggested' || needle || !far || asking.current) return;
    asking.current = true; const k = kind;
    api<Data>(`${path}?kind=${k}&skip=${of(k).filter((p) => !p.left).length}`, { token: account.token })
      .then((d) => setData((was) => (was ? { ...was, lists: { ...was.lists, [k]: [...(was.lists[k] || []), ...(d.lists[k] || []).filter((x) => !(was.lists[k] || []).some((y) => same(x, y)))] }, more: { ...was.more, [k]: d.more[k] } } : was)))
      .catch(() => {}).finally(() => { asking.current = false; });
  };
  const list = kind === 'suggested' ? [] : asks && found?.of === asks ? found.people : whole(kind).filter((p) => !needle || (p.name + ' ' + p.username).toLowerCase().includes(needle));
  const open = (p: Person) => {
    if (waves) { router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } }); return; }
    if (p.id && p.id === account.listener?.id) router.push('/profile');
    else if (p.artistId) router.push({ pathname: '/artist', params: { id: String(p.artistId) } });
    else router.push({ pathname: '/person', params: { id: String(p.id) } });
  };
  const drop = (p: Person) => {
    setData((d) => d && { ...d, counts: { ...d.counts, followers: Math.max(0, d.counts.followers - 1), friends: Math.max(0, d.counts.friends - ((d.lists.friends || []).some((x) => same(x, p)) ? 1 : 0)) }, lists: { ...d.lists, followers: (d.lists.followers || []).filter((x) => !same(x, p)), friends: (d.lists.friends || []).filter((x) => !same(x, p)) } });
    api(`/api/app/w/followers/${p.id}`, { method: 'DELETE', token: account.token }).catch(() => load());
  };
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
      <FlatList data={shut ? [] : list} onEndReached={further} onEndReachedThreshold={0.7} keyExtractor={(p) => (p.artistId ? 'a' + p.artistId : 'p' + p.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 140 }} initialNumToRender={14}
        ListHeaderComponent={!shut && kind !== 'suggested' && (whole(kind).length > 6 || q) ? (
          <View style={[row, { alignItems: 'center', gap: 8, margin: 12, marginHorizontal: 16, height: 38, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.raised }]}>
            <Icon name="search" size={16} color={colors.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={t('search')} placeholderTextColor={colors.muted} autoCapitalize="none" style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlign: rtl ? 'right' : 'left', outlineStyle: 'none' } as any} />
          </View>
        ) : <View style={{ height: 8 }} />}
        ListEmptyComponent={kind === 'suggested' ? null : !data ? (failed ? <Press onPress={() => { setFailed(false); load(); }} style={{ alignItems: 'center', gap: 10, paddingTop: 70 }}><Icon name="cloud-offline-outline" size={38} color={colors.muted} /><T weight="bold" size={15}>{t('tryAgain')}</T></Press> : <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} />)
          : needle ? <T muted style={{ textAlign: 'center', marginTop: 40, paddingHorizontal: 40 }}>{t('noResultsFor', { q: q.trim() })}</T>
          : <T muted style={{ textAlign: 'center', marginTop: 40, paddingHorizontal: 40 }}>{shut ? t('privateAccountTitle') : kind !== 'followers' ? t('noFollowingYet') : t('noFollowersYet')}</T>}
        ListFooterComponent={far && !needle ? <ActivityIndicator color={colors.muted} style={{ marginVertical: 18 }} /> : mine && waves && data && !needle ? <SuggestedPeople /> : null}
        renderItem={({ item: p }) => (
          <Press onPress={() => open(p)} scaleTo={0.99} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center' }]}>
            <Avatar name={p.name} uri={p.avatar} size={50} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={[row, { gap: 5 }]}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge tone={p.verified} size={13} owner={p.owner} /> : null}</View>
              <T muted size={13} numberOfLines={1}>{[p.username ? '@' + p.username : '', p.artistId ? t('artistLabel') : ''].filter(Boolean).join(' · ')}</T>
            </View>
            <FollowButton person={p} back={p.followsMe} />
            {mine && kind === 'followers' ? <Press onPress={() => setMenu(p)} hitSlop={10}><Icon name="ellipsis-horizontal" size={18} color={colors.muted} /></Press> : null}
          </Press>
        )} />
      <MenuSheet open={Boolean(menu)} onClose={() => setMenu(null)} title={menu?.name} items={menu ? [{ icon: 'person-remove-outline', label: t('removeFollower'), danger: true, onPress: () => drop(menu) }] : []} />
    </View>
  );
}
