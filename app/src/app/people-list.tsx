// Followers and following (and, on your own, friends as cards) side by side: swipe or tap between them, a search, and on yours
// the order to see them in, who has new waves, who you see most, follow requests, and everything for one person behind their dots.
// Who you see least has a page of its own (`only`), where several are unfollowed at once.
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useBackSwipe } from '../lib/backSwipe';
import { goBack } from '../lib/goBack';
import { says } from '../lib/searchIndex';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, View, useWindowDimensions } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Count, MainButton, PageHead, Pills, SearchBox } from '../components/kit';
import { FriendCard, PartName, PeopleShapes, PersonLine, TwoFaces } from '../components/PeopleParts';
import { FollowButton } from '../components/SuggestedPeople';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { MenuSheet, toast } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { followPerson, followsPerson, usePeopleFollows } from '../lib/people';
import { full } from '../lib/numbers';
import { sayWhy } from '../lib/sayWhy';
import { useSettings } from '../lib/settings';
import { ago, type Active } from '../lib/social';
import { clear } from '../lib/themes';
import { loadStories, useStories } from '../lib/stories';

type Person = { id: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean; artistId?: number; following?: boolean; followsMe?: boolean; requested?: boolean; /** New waves you haven't seen. */ fresh?: number; /** Followed since (your own lists). */ at?: string | null; /** Their last wave (who you see least). */ lastWave?: string | null; /** Friends: here now, or when. */ active?: Active | null; /** Unfollowed here: the server no longer counts them. */ left?: boolean };
type Listed = 'following' | 'followers' | 'friends';
type Sort = '' | 'latest' | 'earliest' | 'least' | 'most' | 'fresh';
type Data = { counts: Record<Listed, number>; hidden: { following: boolean; followers: boolean }; lists: Partial<Record<Listed, Person[]>>; more: Partial<Record<Listed, boolean>>; found?: Partial<Record<Listed, number>>; /** How many you follow have new waves. */ fresh?: number };
type Asker = Person & { at: string };
const KINDS: Listed[] = ['following', 'followers', 'friends'];
const WEEK = 7 * 864e5; // Followers this new come first, under New.
const same = (a: Person, b: Person) => Boolean((a.id && a.id === b.id) || (a.artistId && a.artistId === b.artistId));
const plus = (a: Person[], b: Person[]) => [...a, ...b.filter((x) => !a.some((y) => same(x, y)))];
const SORTS: [Sort, 'sortDefault' | 'sortNewest' | 'sortEarliest'][] = [['', 'sortDefault'], ['latest', 'sortNewest'], ['earliest', 'sortEarliest']];

export default function PeopleList() {
  const { only } = useLocalSearchParams<{ only?: string }>();
  return only === 'least' ? <LeastPage /> : <Lists />;
}

function Lists() {
  const { id, kind: first, waves, name } = useLocalSearchParams<{ id: string; kind: string; /** Opened from Waves: people open their Waves profile. */ waves?: string; name?: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const mine = Number(id) === account.listener?.id;
  usePeopleFollows();
  const kinds: Listed[] = mine ? ['following', 'followers', 'friends'] : ['following', 'followers'];
  const [kind, setKind] = useState<Listed>(first === 'following' || (first === 'friends' && mine) ? first : 'followers');
  // The three lists and their numbers come together, asked as you (a private account's show only to itself and the people it lets follow it).
  const path = `/api/app/people/${Number(id)}/follows`;
  const [data, setData] = useState<Data | null>(() => peek<Data>(path, account.token) || null);
  const [failed, setFailed] = useState(false);
  const follows = (p: Person) => (p.artistId ? account.isFollowing(p.artistId) : followsPerson(p.id, p.following));
  const followsNow = useRef(follows); followsNow.current = follows;
  // Read again: what was scrolled to stays, and someone you unfollowed here stays in sight with Follow beside them until you leave.
  const load = useCallback((keep = false) => api<Data>(path, { token: account.token }).then((d) => {
    setFailed(false);
    setData((was) => {
      if (!keep || !was) return d;
      const lists: Data['lists'] = {}; const more: Data['more'] = {};
      for (const k of KINDS) {
        const now = d.lists[k] || []; const old = (was.lists[k] || []).filter((x) => !now.some((y) => same(x, y)));
        lists[k] = [...now, ...(d.more[k] ? old : k === 'followers' ? [] : old.filter((x) => !followsNow.current(x)).map((x) => ({ ...x, left: true })))];
        more[k] = Boolean(d.more[k] && was.more[k]);
      }
      return { ...d, lists, more };
    });
  }).catch(() => setFailed(true)), [path, account.token]);
  useEffect(() => { setData(peek<Data>(path, account.token) || null); load(); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(() => load(true));
  useEffect(() => { if (data) return; const again = setInterval(() => load(), 5000); return () => clearInterval(again); }, [!data, load]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (account.token) loadStories(account.token); }, [account.token]);
  // Followed back just now: they're in Following and Friends at once.
  const justNow = (k: Listed) => (mine && k !== 'followers' && !data?.more[k] ? (data?.lists.followers || []).filter((p) => follows(p) && !(data?.lists[k] || []).some((x) => same(x, p))) : []);
  // The number is the server's; yours moves the moment you tap.
  const count = (k: Listed) => {
    if (!data || data.hidden[k === 'followers' ? 'followers' : 'following']) return '–';
    const moved = !mine || k === 'followers' ? 0 : justNow(k).length + (data.lists[k] || []).reduce((n, p) => n + (p.left ? (follows(p) ? 1 : 0) : follows(p) ? 0 : -1), 0);
    return full(Math.max(0, data.counts[k] + moved));
  };
  const drop = (p: Person) => {
    setData((d) => d && { ...d, counts: { ...d.counts, followers: Math.max(0, d.counts.followers - 1), friends: Math.max(0, d.counts.friends - ((d.lists.friends || []).some((x) => same(x, p)) ? 1 : 0)) }, lists: { ...d.lists, followers: (d.lists.followers || []).filter((x) => !same(x, p)), friends: (d.lists.friends || []).filter((x) => !same(x, p)) } });
    return api(`/api/app/w/followers/${p.id}`, { method: 'DELETE', token: account.token }).catch((e: any) => { toast(e?.message || t('somethingWrong')); load(); throw e; });
  };
  const more = (k: Listed, d: Data) => setData((was) => (was ? { ...was, lists: { ...was.lists, [k]: plus(was.lists[k] || [], d.lists[k] || []) }, more: { ...was.more, [k]: d.more[k] } } : was));

  // The pages side by side; right to left they run the other way.
  const order = rtl ? [...kinds].reverse() : kinds;
  const pages = useRef<any>(null);
  const at = useSharedValue(order.indexOf(kind) * width);
  const onScroll = useAnimatedScrollHandler((e) => { at.value = e.contentOffset.x; });
  const go = (k: Listed) => { setKind(k); pages.current?.scrollTo({ x: order.indexOf(k) * width, animated: true }); };
  const out = useBackSwipe(kind === order[0], () => goBack());
  const each = (width - 28) / order.length;
  const line = useAnimatedStyle(() => ({ transform: [{ translateX: (at.value / width) * each }] }));
  const said = { followers: 'nFollowers', following: 'nFollowing', friends: 'nFriends' } as const;
  const title = name || (mine ? account.listener?.name || account.listener?.username : '') || '';
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={title} onBack={() => goBack()} end={mine ? <GlassIcon icon="w-add-person" onPress={() => router.push('/find-people' as any)} label={t('findPeople')} /> : undefined} />
      <View style={{ marginHorizontal: 14, height: 54 }}>
        <View style={{ flexDirection: 'row' }}>
          {order.map((k) => <Press key={k} onPress={() => go(k)} accessibilityRole="tab" accessibilityState={{ selected: kind === k }} style={{ flex: 1, alignItems: 'center', paddingTop: 11, paddingBottom: 14 }}><T weight={kind === k ? 'bold' : 'medium'} size={16} numberOfLines={1} maxFontSizeMultiplier={1.15} muted={kind !== k}>{t(said[k], { n: count(k) })}</T></Press>)}
        </View>
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, bottom: 7, width: each, alignItems: 'center' }, line]}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.solid }} /></Animated.View>
      </View>
      <GestureDetector gesture={out} touchAction="auto">
      <Animated.ScrollView ref={pages} horizontal pagingEnabled showsHorizontalScrollIndicator={false} bounces={false} scrollEventThrottle={16} onScroll={onScroll} keyboardShouldPersistTaps="handled"
        contentOffset={{ x: order.indexOf(kind) * width, y: 0 }} onLayout={() => { if (order.indexOf(kind)) pages.current?.scrollTo({ x: order.indexOf(kind) * width, animated: false }); }}
        onMomentumScrollEnd={(e) => { const k = order[Math.round(e.nativeEvent.contentOffset.x / width)]; if (k && k !== kind) setKind(k); }}>
        {order.map((k) => (
          <View key={k} style={{ width }}>
            <ListPage kind={k} path={path} mine={mine} toWaves={Boolean(waves)} data={data} failed={failed} again={() => { setFailed(false); load(); }} justNow={justNow(k)} onDrop={drop} onMore={more} follows={follows} />
          </View>
        ))}
      </Animated.ScrollView>
      </GestureDetector>
    </View>
  );
}

function ListPage({ kind, path, mine, toWaves, data, failed, again, justNow, onDrop, onMore, follows }: {
  kind: Listed; path: string; mine: boolean; toWaves: boolean; data: Data | null; failed: boolean; again: () => void; justNow: Person[]; onDrop: (p: Person) => Promise<unknown>; onMore: (k: Listed, d: Data) => void; follows: (p: Person) => boolean;
}) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const [q, setQ] = useState('');
  const [order, setOrder] = useState<Sort>(''); const [part, setPart] = useState<'all' | 'fresh' | 'most'>('all');
  const sort: Sort = part === 'all' ? order : part;
  const [sorting, setSorting] = useState(false);
  const [menu, setMenu] = useState<{ person: Person } | null>(null); const [bell, setBell] = useState<boolean | undefined>(undefined);
  const [gone, setGone] = useState<Person[]>([]); const [dropping, setDropping] = useState<Person | null>(null);
  const asking = useRef(false);
  const ask = useCallback((more: string) => api<Data>(`${path}?kind=${kind}${more}`, { token: account.token }), [path, kind, account.token]);
  // Another order comes from the server, since only it has the whole list.
  const [sorted, setSorted] = useState<{ by: Sort; people: Person[]; more: boolean } | null>(null);
  useEffect(() => {
    if (!sort) { setSorted(null); return; }
    let on = true; let timer: any; setSorted((x) => (x?.by === sort ? x : null));
    const read = () => ask('&sort=' + sort).then((d) => { if (on) setSorted({ by: sort, people: d.lists[kind] || [], more: Boolean(d.more[kind]) }); }).catch(() => { if (on) timer = setTimeout(read, 4000); });
    read(); return () => { on = false; clearTimeout(timer); };
  }, [sort, ask]); // eslint-disable-line react-hooks/exhaustive-deps
  const base = sort ? (sorted?.by === sort ? sorted.people : null) : data ? [...justNow, ...(data.lists[kind] || [])] : null;
  const far = sort ? Boolean(sorted?.more) : Boolean(data?.more[kind]);
  // A long list is searched by the server, the rest on the phone.
  const needle = q.trim().toLowerCase().replace(/^@/, '');
  const [found, setFound] = useState<{ of: string; people: Person[] } | null>(null);
  const asks = needle && far ? needle : '';
  useEffect(() => {
    if (!asks) { setFound(null); return; }
    const timer = setTimeout(() => { ask('&q=' + encodeURIComponent(asks)).then((d) => setFound({ of: asks, people: d.lists[kind] || [] })).catch(() => {}); }, 220);
    return () => clearTimeout(timer);
  }, [asks, ask]); // eslint-disable-line react-hooks/exhaustive-deps
  const further = () => {
    if (needle || !far || asking.current || !base) return;
    asking.current = true; const by = sort;
    ask(`&skip=${base.length - (by ? 0 : justNow.length + base.filter((p) => p.left).length)}${by ? '&sort=' + by : ''}`)
      .then((d) => { if (by) setSorted((x) => (x && x.by === by ? { ...x, people: plus(x.people, d.lists[kind] || []), more: Boolean(d.more[kind]) } : x)); else onMore(kind, d); })
      .catch(() => {}).finally(() => { asking.current = false; });
  };
  const list = (asks && found?.of === asks ? found.people : (base || []).filter((p) => !needle || says(p.name + ' ' + p.username, needle))).filter((p) => !gone.some((x) => same(x, p)));
  const shut = Boolean(data?.hidden[kind === 'followers' ? 'followers' : 'following']);

  // Yours only: who asked to follow you.
  const [asked, setAsked] = useState<Asker[]>(peek<{ people: Asker[] }>('/api/app/w/follow-requests', account.token)?.people || []);
  const readAsked = useCallback(() => { if (mine && kind === 'followers' && account.token) api<{ people: Asker[] }>('/api/app/w/follow-requests', { token: account.token }).then((r) => setAsked(r.people)).catch(() => {}); }, [mine, kind, account.token]);
  useEffect(readAsked, [readAsked]); useFresh(readAsked);
  const stories = useStories();
  const ring = useMemo(() => new Map(stories.filter((g) => !g.mine && !g.muted && g.stories.length).map((g) => [g.owner.id, g])), [stories]);

  const open = (p: Person) => {
    if (toWaves) { router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } }); return; }
    if (p.id && p.id === account.listener?.id) router.push('/profile');
    else if (p.artistId) router.push({ pathname: '/artist', params: { id: String(p.artistId) } });
    else router.push({ pathname: '/person', params: { id: String(p.id) } });
  };
  const openMenu = (p: Person) => {
    setMenu({ person: p }); setBell(undefined);
    if (p.id > 0) api<{ on: boolean }>(`/api/app/w/bell/${p.id}`, { token: account.token }).then((r) => setBell(Boolean(r.on))).catch(() => {});
  };
  const setAlerts = (p: Person, on: boolean) => { setBell(on); api(`/api/app/w/bell/${p.id}`, { method: on ? 'PUT' : 'DELETE', token: account.token }).catch((e: any) => { setBell(!on); toast(sayWhy(e, t)); }); };
  const less = (p: Person) => { api('/api/app/w/less', { method: 'PUT', body: { kind: 'person', key: p.artistId ? 'a' + p.artistId : 'p' + p.id, label: p.name || p.username }, token: account.token }).then(() => toast(t('lessDone'))).catch((e: any) => toast(sayWhy(e, t))); };
  const chat = (p: Person) => router.push({ pathname: '/chat', params: { id: String(p.id) } });
  const unfollow = (p: Person) => { (p.artistId ? account.toggleFollow(p.artistId) : followPerson(p.id, false, account.token)).catch((e: any) => toast(e?.message || t('somethingWrong'))); };
  const remove = (p: Person) => { setGone((x) => [...x, p]); onDrop(p).catch(() => setGone((x) => x.filter((y) => !same(y, p)))); };
  const others = (people: Person[], n: number) => { const who = people[0]?.username || people[0]?.name || ''; return n <= 1 ? who : n === 2 ? t('nameAndOne', { name: who }) : t('nameAndOthers', { name: who, n: n - 1 }); };
  const swap = <Icon name="w-sort" size={22} color={sort === 'latest' || sort === 'earliest' ? colors.text : colors.muted} />;
  const sorts = mine && (data?.counts[kind] || 0) > 1; const fresh = Number(data?.fresh) || 0;
  const header = shut ? null : (
    <View style={{ paddingBottom: kind === 'friends' ? 13 : 4 }}>
      <View style={{ flexDirection: dir, gap: 9, paddingHorizontal: 14 }}>
        <SearchBox value={q} onChange={setQ} placeholder={t('search')} style={{ flex: 1 }} end={sorts && kind !== 'following' ? <Press onPress={() => setSorting(true)} hitSlop={12} accessibilityLabel={t('sortBy')}>{swap}</Press> : undefined} />
        {sorts && kind === 'following' ? <Press onPress={() => setSorting(true)} scaleTo={0.92} accessibilityLabel={t('sortBy')} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-sort" size={23} /></Press> : null}
      </View>
      {sorts && kind === 'following' && !needle ? <Pills small style={{ marginTop: 12 }} value={part} items={[{ key: 'all', label: t('all') }, ...(fresh || part === 'fresh' ? [{ key: 'fresh' as const, label: fresh ? t('newWavesN', { n: fresh }) : t('newPart') }] : []), { key: 'most', label: t('mostShown') }, { key: 'least', label: t('leastWord') }]}
        onPick={(k: string) => { if (k === 'least') router.push({ pathname: '/people-list', params: { id: String(account.listener?.id), kind: 'following', only: 'least', ...(toWaves ? { waves: '1' } : {}) } }); else setPart(k as any); }} /> : null}
      {mine && kind === 'followers' && asked.length && !needle ? (
        <Press onPress={() => router.push('/wave-requests')} scaleTo={0.985} style={{ marginHorizontal: 14, marginTop: 13, minHeight: 70, borderRadius: 24, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: colors.raised, flexDirection: dir, alignItems: 'center', gap: 12 }}>
          <TwoFaces people={asked} />
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}><T weight="semi" size={16} numberOfLines={1} style={side}>{t('followRequests')}</T><T muted size={13.5} numberOfLines={1} style={side}>{others(asked, asked.length)}</T></View>
          <Count n={asked.length} size={25} /><Icon name="w-next-b" size={17} flip color={colors.muted} />
        </Press>
      ) : null}
    </View>
  );
  const dots = (p: Person) => (mine ? <Press onPress={() => openMenu(p)} hitSlop={12} accessibilityLabel={t('moreOptions')}><Icon name="w-more" size={22} color={colors.muted} /></Press> : null);
  const said = (n: number) => (n === 1 ? t('newWaveOne') : t('newWaves', { n }));
  const row = (p: Person) => {
    const on = follows(p); const news = kind === 'following' && on ? Number(p.fresh) || 0 : 0;
    const isNew = kind === 'followers' && p.at && Date.now() - Date.parse(p.at) < WEEK;
    return (
      <PersonLine person={p} story={ring.get(p.id)} onPress={() => open(p)} onLongPress={mine ? () => openMenu(p) : undefined} strong={news > 0}
        under={news ? said(news) : isNew ? t('nameAndMore', { name: p.name, more: ago(p.at!) }) : !p.username && p.artistId ? t('artistLabel') : undefined}
        end={<View style={{ flexDirection: dir, alignItems: 'center', gap: 13 }}>
          {mine && kind === 'following' && on && p.id > 0 ? <Press onPress={() => chat(p)} scaleTo={0.92} accessibilityLabel={t('message')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-inbox" size={22} /></Press> : <FollowButton row person={p} back={p.followsMe || (mine && kind === 'followers')} />}
          {dots(p)}
        </View>} />
    );
  };
  // Friends are cards, two to a line; followers come as New and All while they're in their own order.
  type Item = { key: string; part?: string; one?: Person; pair?: Person[] };
  const keyOf = (p: Person) => (p.artistId ? 'a' + p.artistId : 'p' + p.id);
  const items: Item[] = [];
  if (kind === 'friends') for (let i = 0; i < list.length; i += 2) items.push({ key: keyOf(list[i]), pair: list.slice(i, i + 2) });
  else {
    const isNew = (p: Person) => Boolean(p.at) && Date.now() - Date.parse(p.at!) < WEEK;
    const news = mine && kind === 'followers' && !sort && !needle ? list.filter(isNew) : [];
    if (news.length) items.push({ key: 'new', part: t('newPart') }, ...news.map((p) => ({ key: keyOf(p), one: p })));
    const rest = news.length ? list.filter((p) => !isNew(p)) : list;
    if (news.length && rest.length) items.push({ key: 'all', part: t('all') });
    items.push(...rest.map((p) => ({ key: keyOf(p), one: p })));
  }
  const card = (p: Person) => <FriendCard key={keyOf(p)} person={p} story={ring.get(p.id)} active={p.active} news={Number(p.fresh) ? said(Number(p.fresh)) : undefined} follow={follows(p) ? undefined : <FollowButton row person={p} back />} onPress={() => open(p)} onLongPress={() => openMenu(p)} />;
  const who = menu?.person;
  return (
    <View style={{ flex: 1 }}>
      <FlatList data={shut || !base ? [] : items} extraData={follows} onEndReached={further} onEndReachedThreshold={0.7} keyExtractor={(x) => x.key} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + 60 }} initialNumToRender={12}
        ListHeaderComponent={header}
        ListEmptyComponent={shut ? <T muted style={{ textAlign: 'center', marginTop: 60, paddingHorizontal: 40 }}>{t('privateAccountTitle')}</T>
          : !base ? (failed && !data ? <Press onPress={again} style={{ alignItems: 'center', gap: 10, paddingTop: 70 }}><Icon name="cloud-offline-outline" size={38} color={colors.muted} /><T weight="bold" size={15}>{t('tryAgain')}</T></Press> : <PeopleShapes cards={kind === 'friends'} />)
          : <T muted style={{ textAlign: 'center', marginTop: 40, paddingHorizontal: 40 }}>{needle ? t('noResultsFor', { q: q.trim() }) : t(part !== 'all' ? 'nothingYet' : kind === 'followers' ? 'noFollowersYet' : kind === 'friends' ? 'nothingYet' : 'noFollowingYet')}</T>}
        ListFooterComponent={far && !needle ? <ActivityIndicator color={colors.muted} style={{ marginVertical: 18 }} /> : mine && base && !needle && !list.length && part === 'all' ? <MainButton label={t('findToFollow')} onPress={() => router.push('/find-people' as any)} style={{ marginHorizontal: 14, marginTop: 26 }} /> : null}
        renderItem={({ item: x }) => (x.part ? <PartName>{x.part}</PartName> : x.pair ? <View style={{ flexDirection: dir, gap: 9, paddingHorizontal: 14, marginBottom: 9 }}>{x.pair.map(card)}{x.pair.length < 2 ? <View style={{ flex: 1 }} /> : null}</View> : row(x.one!))} />
      <MenuSheet open={sorting} radio onClose={() => setSorting(false)} header={<T weight="bold" size={20} style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 6, ...side }}>{t('sortBy')}</T>} items={SORTS.map(([k, label]) => ({ label: t(label), on: order === k, onPress: () => { setOrder(k); setPart('all'); } }))} />
      <MenuSheet open={Boolean(menu)} onClose={() => setMenu(null)} header={who ? (
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12 }}>
          <Avatar name={who.name} uri={who.avatar || undefined} size={60} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}><T weight="bold" size={18.5} numberOfLines={1} style={{ flexShrink: 1 }}>{who.username || who.name}</T>{who.verified ? <VerifiedBadge of={who} tone={who.verified} size={15} owner={who.owner} /> : null}</View>
            <T muted size={14.5} numberOfLines={1} style={side}>{who.followsMe || kind !== 'following' ? t('nameAndMore', { name: who.name, more: rtl ? t('followsYou') : t('followsYou').toLowerCase() }) : who.name}</T>
          </View>
        </View>) : undefined} items={!who ? [] : [
        { icon: 'w-person', label: t('viewProfile'), onPress: () => open(who) },
        ...(who.id > 0 ? [{ icon: 'w-inbox', label: t('message'), onPress: () => chat(who) }, { icon: 'w-bell', label: t('newWaveAlerts'), on: bell, onSwitch: (on: boolean) => setAlerts(who, on), onPress: () => {} }] : []),
        { icon: 'w-no-heart', label: t('lessOfThem'), onPress: () => less(who) },
        ...(follows(who) ? [{ icon: 'w-less-person', label: t('unfollowWord'), danger: true, onPress: () => unfollow(who) }] : []),
        ...(kind !== 'following' && who.id > 0 ? [{ icon: 'w-block', label: t('removeFollower'), danger: true, onPress: () => setTimeout(() => setDropping(who), 60) }] : []),
      ]} />
      <MenuSheet open={Boolean(dropping)} onClose={() => setDropping(null)} title={t('removeFollowerAsk', { name: dropping?.username || dropping?.name || '' })} items={dropping ? [{ icon: 'w-less-person', label: t('removeFollower'), danger: true, onPress: () => remove(dropping) }] : []} />
    </View>
  );
}

/** How long since their last wave, in words. */
const lastWave = (p: Person, t: (k: any, v?: any) => string) => {
  if (!p.lastWave) return t('wavesNone');
  const days = Math.max(0, (Date.now() - Date.parse(p.lastWave)) / 864e5);
  if (days < 14) return days < 1 / 1440 ? t('lastWaveNow') : t('lastWaveAgo', { ago: ago(p.lastWave) });
  if (days < 21) return t('quietTwoWeeks');
  if (days < 30) return t('quietWeeks', { n: Math.floor(days / 7) });
  if (days < 60) return t('quietMonth');
  if (days < 90) return t('quietTwoMonths');
  return days < 365 ? t('quietMonths', { n: Math.floor(days / 30) }) : t('quietYear');
};

/** Who you see least of the ones you follow: pick several and unfollow them together. */
function LeastPage() {
  const { waves } = useLocalSearchParams<{ waves?: string }>(); const { t, colors, rtl } = useSettings(); const account = useAccount(); const insets = useSafeAreaInsets(); usePeopleFollows();
  const path = `/api/app/people/${Number(account.listener?.id)}/follows?kind=following&sort=least`;
  const [people, setPeople] = useState<Person[] | null>(() => peek<Data>(path, account.token)?.lists.following || null); const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set()); const [asking, setAsking] = useState(false); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<Data>(path, { token: account.token }).then((d) => { setFailed(false); setPeople(d.lists.following || []); }).catch(() => setFailed(true)), [path, account.token]);
  useEffect(() => { load(); }, [load]); useFresh(load);
  const keyOf = (p: Person) => (p.artistId ? 'a' + p.artistId : 'p' + p.id); const follows = (p: Person) => (p.artistId ? account.isFollowing(p.artistId) : followsPerson(p.id, p.following));
  const list = (people || []).filter(follows); const chosen = list.filter((p) => picked.has(keyOf(p))); const n = chosen.length; const all = n > 0 && n === list.length;
  const flip = (p: Person) => setPicked((was) => { const next = new Set(was); const k = keyOf(p); if (!next.delete(k)) next.add(k); return next; });
  const open = (p: Person) => router.push(waves ? { pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } } : p.artistId ? { pathname: '/artist', params: { id: String(p.artistId) } } : { pathname: '/person', params: { id: String(p.id) } });
  // One after the other, so each is really done; whoever couldn't be stays picked.
  const unfollow = async () => {
    setBusy(true); let why: any = null;
    for (const p of chosen) { try { if (p.artistId) await account.toggleFollow(p.artistId); else await followPerson(p.id, false, account.token); setPicked((was) => { const next = new Set(was); next.delete(keyOf(p)); return next; }); } catch (e) { why = e; } }
    setBusy(false); if (why) toast(sayWhy(why, t)); load();
  };
  const ask = n === 1 ? t('unfollowOneAsk', { name: chosen[0].username || chosen[0].name }) : t(n < 11 ? 'unfollowNAsk' : 'unfollowManyAsk', { n });
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={t('leastInteracted')} close onBack={() => goBack()} end={list.length ? <Press onPress={() => setPicked(all ? new Set() : new Set(list.map(keyOf)))} hitSlop={10} disabled={busy} style={{ maxWidth: 110 }}><T weight="semi" size={15.5} numberOfLines={1} maxFontSizeMultiplier={1.1}>{t(all ? 'deselectAll' : 'selectAll')}</T></Press> : undefined} />
      <FlatList data={list} extraData={picked} keyExtractor={keyOf} contentContainerStyle={{ paddingTop: 12, paddingBottom: insets.bottom + (n ? 100 : 30) }}
        ListEmptyComponent={people ? <T muted style={{ textAlign: 'center', marginTop: 60, paddingHorizontal: 40 }}>{t('nothingYet')}</T> : failed ? <Press onPress={load} style={{ alignItems: 'center', gap: 10, paddingTop: 70 }}><Icon name="cloud-offline-outline" size={38} color={colors.muted} /><T weight="bold" size={15}>{t('tryAgain')}</T></Press> : <PeopleShapes button={false} />}
        renderItem={({ item: p }) => { const on = picked.has(keyOf(p)); return (
          <PersonLine person={p} size={58} tall={76} under={lastWave(p, t)} onPress={() => { if (!busy) flip(p); }} onLongPress={() => open(p)}
            end={<View accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.solid : 'transparent', borderWidth: on ? 0 : 2, borderColor: colors.faint }}>{on ? <Icon name="w-check-b" size={17} color={colors.solidText} /> : null}</View>} />); }} />
      {n ? <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 34, paddingBottom: insets.bottom + 14 }}><LinearGradient pointerEvents="none" colors={[clear(colors.page, 0), colors.page]} locations={[0, 0.55]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} /><MainButton label={t('unfollowN', { n })} busy={busy} onPress={() => setAsking(true)} /></View> : null}
      <MenuSheet open={asking} onClose={() => setAsking(false)} title={ask} items={[{ icon: 'w-less-person', label: n > 1 ? t('unfollowN', { n }) : t('unfollowWord'), danger: true, onPress: unfollow }]} />
    </View>
  );
}
