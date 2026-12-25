// Followers and following (and, on your own, friends) side by side: swipe or tap between them, a search, and on yours the
// order to see them in, follow requests, who you see least and most, Message, and taking someone off.
import { router, useLocalSearchParams } from 'expo-router';
import { says } from '../lib/searchIndex';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PeopleShapes, PersonLine, RowButton, SearchPeople, TwoFaces } from '../components/PeopleParts';
import { FollowButton } from '../components/SuggestedPeople';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { MenuSheet, toast } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { followPerson, followsPerson, usePeopleFollows } from '../lib/people';
import { full } from '../lib/numbers';
import { useSettings } from '../lib/settings';
import { loadStories, useStories } from '../lib/stories';

type Person = { id: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean; artistId?: number; following?: boolean; followsMe?: boolean; requested?: boolean; /** New waves you haven't seen. */ fresh?: number; /** Unfollowed here: the server no longer counts them. */ left?: boolean };
type Listed = 'following' | 'followers' | 'friends';
type Sort = '' | 'latest' | 'earliest' | 'least' | 'most';
type Data = { counts: Record<Listed, number>; hidden: { following: boolean; followers: boolean }; lists: Partial<Record<Listed, Person[]>>; more: Partial<Record<Listed, boolean>>; found?: Partial<Record<Listed, number>> };
type Asker = Person & { at: string };
const KINDS: Listed[] = ['following', 'followers', 'friends'];
const MOST = 50; // How many a category holds.
const same = (a: Person, b: Person) => Boolean((a.id && a.id === b.id) || (a.artistId && a.artistId === b.artistId));
const plus = (a: Person[], b: Person[]) => [...a, ...b.filter((x) => !a.some((y) => same(x, y)))];
const SORTS: [Sort, 'sortDefault' | 'sortNewest' | 'sortEarliest'][] = [['', 'sortDefault'], ['latest', 'sortNewest'], ['earliest', 'sortEarliest']];

export default function PeopleList() {
  const { id, kind: first, waves, name, only } = useLocalSearchParams<{ id: string; kind: string; /** Opened from Waves: people open their Waves profile. */ waves?: string; name?: string; /** One category of who you follow, by itself. */ only?: 'least' | 'most' }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const mine = Number(id) === account.listener?.id;
  usePeopleFollows();
  const kinds: Listed[] = only ? ['following'] : mine ? ['followers', 'following', 'friends'] : ['followers', 'following'];
  const [kind, setKind] = useState<Listed>(first === 'following' || only ? 'following' : 'followers');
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
  const each = width / order.length;
  const line = useAnimatedStyle(() => ({ transform: [{ translateX: (at.value / width) * each }] }));
  const said = { followers: 'nFollowers', following: 'nFollowing', friends: 'nFriends' } as const;
  const title = only ? t(only === 'least' ? 'leastInteracted' : 'mostShown') : name || (mine ? account.listener?.username || account.listener?.name : '') || '';
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', paddingTop: insets.top + 6, paddingHorizontal: 12 }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={16.5} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{title}</T>
        {mine && !only ? <GlassIcon icon="person-add-outline" onPress={() => router.push('/find-people' as any)} label={t('findPeople')} /> : <View style={{ width: 44 }} />}
      </View>
      {only ? null : (
        <View style={{ borderBottomWidth: 0.5, borderBottomColor: colors.line, marginTop: 4 }}>
          <View style={{ flexDirection: 'row' }}>
            {order.map((k) => (
              <Press key={k} onPress={() => go(k)} accessibilityState={{ selected: kind === k }} style={{ flex: 1, alignItems: 'center', paddingVertical: 13 }}>
                <T weight="bold" size={14} numberOfLines={1} muted={kind !== k}>{t(said[k], { n: count(k) })}</T>
              </Press>
            ))}
          </View>
          <Animated.View style={[{ width: each, height: 2, alignItems: 'center' }, line]}><View style={{ width: '86%', height: 2, borderRadius: 1, backgroundColor: colors.solid }} /></Animated.View>
        </View>
      )}
      <Animated.ScrollView ref={pages} horizontal pagingEnabled scrollEnabled={order.length > 1} showsHorizontalScrollIndicator={false} bounces={false} scrollEventThrottle={16} onScroll={onScroll} keyboardShouldPersistTaps="handled"
        contentOffset={{ x: order.indexOf(kind) * width, y: 0 }} onLayout={() => { if (order.indexOf(kind)) pages.current?.scrollTo({ x: order.indexOf(kind) * width, animated: false }); }}
        onMomentumScrollEnd={(e) => { const k = order[Math.round(e.nativeEvent.contentOffset.x / width)]; if (k && k !== kind) setKind(k); }}>
        {order.map((k) => (
          <View key={k} style={{ width }}>
            <ListPage kind={k} only={only} path={path} mine={mine} toWaves={Boolean(waves)} data={data} failed={failed} again={() => { setFailed(false); load(); }} justNow={justNow(k)} onDrop={drop} onMore={more} follows={follows} />
          </View>
        ))}
      </Animated.ScrollView>
    </View>
  );
}

function ListPage({ kind, only, path, mine, toWaves, data, failed, again, justNow, onDrop, onMore, follows }: {
  kind: Listed; only?: 'least' | 'most'; path: string; mine: boolean; toWaves: boolean; data: Data | null; failed: boolean; again: () => void; justNow: Person[]; onDrop: (p: Person) => Promise<unknown>; onMore: (k: Listed, d: Data) => void; follows: (p: Person) => boolean;
}) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>(only || '');
  const [sorting, setSorting] = useState(false);
  const [menu, setMenu] = useState<{ person: Person; drop?: boolean } | null>(null);
  const [gone, setGone] = useState<Person[]>([]);
  const asking = useRef(false);
  const ask = useCallback((more: string) => api<Data>(`${path}?kind=${kind}${more}`, { token: account.token }), [path, kind, account.token]);
  // Another order comes from the server, since only it has the whole list.
  const [sorted, setSorted] = useState<{ by: Sort; people: Person[]; more: boolean } | null>(null);
  useEffect(() => {
    if (!sort) { setSorted(null); return; }
    let on = true; let timer: any; setSorted((x) => (x?.by === sort ? x : null));
    const read = () => ask('&sort=' + sort).then((d) => { if (on) setSorted({ by: sort, people: d.lists[kind] || [], more: Boolean(d.more[kind]) && !only }); }).catch(() => { if (on) timer = setTimeout(read, 4000); });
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

  // Yours only: who asked to follow you, and the two categories.
  const [asked, setAsked] = useState<Asker[]>(peek<{ people: Asker[] }>('/api/app/w/follow-requests', account.token)?.people || []);
  const readAsked = useCallback(() => { if (mine && kind === 'followers' && account.token) api<{ people: Asker[] }>('/api/app/w/follow-requests', { token: account.token }).then((r) => setAsked(r.people)).catch(() => {}); }, [mine, kind, account.token]);
  useEffect(readAsked, [readAsked]); useFresh(readAsked);
  const [groups, setGroups] = useState<Record<'least' | 'most', { people: Person[]; n: number } | null>>({ least: null, most: null });
  useEffect(() => {
    if (!mine || kind !== 'following' || only) return;
    for (const g of ['least', 'most'] as const) ask('&sort=' + g).then((d) => setGroups((x) => ({ ...x, [g]: { people: (d.lists.following || []).slice(0, 2), n: Math.min(MOST, d.found?.following || 0) } }))).catch(() => {});
  }, [mine, kind, only, ask]);
  const stories = useStories();
  const ring = useMemo(() => new Map(stories.filter((g) => !g.mine && !g.muted && g.stories.length).map((g) => [g.owner.id, g])), [stories]);

  const open = (p: Person) => {
    if (toWaves) { router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } }); return; }
    if (p.id && p.id === account.listener?.id) router.push('/profile');
    else if (p.artistId) router.push({ pathname: '/artist', params: { id: String(p.artistId) } });
    else router.push({ pathname: '/person', params: { id: String(p.id) } });
  };
  const unfollow = (p: Person) => { (p.artistId ? account.toggleFollow(p.artistId) : followPerson(p.id, false, account.token)).catch((e: any) => toast(e?.message || t('somethingWrong'))); };
  const remove = (p: Person) => { setGone((x) => [...x, p]); onDrop(p).catch(() => setGone((x) => x.filter((y) => !same(y, p)))); };
  const others = (people: Person[], n: number) => { const who = people[0]?.username || people[0]?.name || ''; return n <= 1 ? who : n === 2 ? t('nameAndOne', { name: who }) : t('nameAndOthers', { name: who, n: n - 1 }); };
  const line = <View style={{ height: 0.5, backgroundColor: colors.line, marginVertical: 8 }} />;
  const special = (key: string, face: React.ReactNode, title: string, under: string, onPress: () => void, end?: React.ReactNode) => (
    <Press key={key} onPress={onPress} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 72 }}>
      {face}
      <View style={{ flex: 1, gap: 1 }}><T weight="bold" size={14.5} style={side}>{title}</T><T muted size={13.5} numberOfLines={1} style={side}>{under}</T></View>
      {end}
    </Press>
  );
  const least = groups.least; const most = groups.most;
  const sortName = SORTS.find(([k]) => k === sort)?.[1] || 'sortDefault';
  const header = shut || only ? <View style={{ height: 8 }} /> : (
    <View>
      <SearchPeople value={q} onChange={setQ} />
      {mine && !needle ? <>
        {kind === 'followers' && asked.length ? <>
          {special('asked', <TwoFaces people={asked} />, t('followRequests'), others(asked, asked.length), () => router.push('/wave-requests'), <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}><View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.brand }} /><Icon name="chevron-forward" size={18} flip color={colors.muted} /></View>)}
          {line}
        </> : null}
        {kind === 'following' ? <>
          {special('find', <View style={{ width: 60, alignItems: 'center' }}><View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="people" size={24} /></View></View>, t('findPeopleRow'), t('findPeopleRowHint'), () => router.push('/find-people' as any), <RowButton main label={t('findWord')} onPress={() => router.push('/find-people' as any)} />)}
          {line}
          {least?.n || most?.n ? <>
            <T weight="bold" size={15} style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 4, ...side }}>{t('categoriesWord')}</T>
            {least?.n ? special('least', <TwoFaces people={least.people} />, t('leastInteracted'), others(least.people, least.n), () => router.push({ pathname: '/people-list', params: { id: String(account.listener?.id), kind: 'following', only: 'least', ...(toWaves ? { waves: '1' } : {}) } })) : null}
            {most?.n ? special('most', <TwoFaces people={most.people} />, t('mostShown'), others(most.people, most.n), () => router.push({ pathname: '/people-list', params: { id: String(account.listener?.id), kind: 'following', only: 'most', ...(toWaves ? { waves: '1' } : {}) } })) : null}
            {line}
          </> : null}
        </> : null}
        {(data?.counts[kind] || 0) > 1 ? (
          <Press onPress={() => setSorting(true)} style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 }}>
            <T size={15} style={side}>{t('sortBy')} <T weight="bold" size={15}>{t(sortName)}</T></T><Icon name="swap-vertical" size={22} />
          </Press>
        ) : null}
      </> : null}
    </View>
  );
  const row = (p: Person) => {
    const on = follows(p);
    const message = mine && on && p.id > 0;
    const news = kind !== 'followers' && on ? Number(p.fresh) || 0 : 0;
    return (
      <PersonLine person={p} story={ring.get(p.id)} onPress={() => open(p)} under={!p.username && p.artistId ? t('artistLabel') : undefined}
        extra={news ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}><T muted size={12}>{news === 1 ? t('newWaveOne') : t('newWaves', { n: news })}</T><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} /></View> : null}
        end={<View style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>
          {message ? <RowButton label={t('message')} onPress={() => router.push({ pathname: '/chat', params: { id: String(p.id) } })} /> : <FollowButton person={p} back={p.followsMe} />}
          {!mine ? null : kind === 'followers' ? <Press onPress={() => setMenu({ person: p, drop: true })} hitSlop={10} accessibilityLabel={t('removeFollower')}><Icon name="close" size={20} color={colors.muted} /></Press>
            : <Press onPress={() => setMenu({ person: p })} hitSlop={10} accessibilityLabel={t('moreOptions')}><Icon name="ellipsis-horizontal" size={19} color={colors.muted} /></Press>}
        </View>} />
    );
  };
  const who = menu?.person;
  return (
    <View style={{ flex: 1 }}>
      <FlatList data={shut || !base ? [] : list} extraData={follows} onEndReached={further} onEndReachedThreshold={0.7} keyExtractor={(p) => (p.artistId ? 'a' + p.artistId : 'p' + p.id)} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + 60 }} initialNumToRender={12}
        ListHeaderComponent={header}
        ListEmptyComponent={shut ? <T muted style={{ textAlign: 'center', marginTop: 60, paddingHorizontal: 40 }}>{t('privateAccountTitle')}</T>
          : !base ? (failed && !data ? <Press onPress={again} style={{ alignItems: 'center', gap: 10, paddingTop: 70 }}><Icon name="cloud-offline-outline" size={38} color={colors.muted} /><T weight="bold" size={15}>{t('tryAgain')}</T></Press> : <PeopleShapes />)
          : <T muted style={{ textAlign: 'center', marginTop: 40, paddingHorizontal: 40 }}>{needle ? t('noResultsFor', { q: q.trim() }) : t(kind === 'followers' ? 'noFollowersYet' : 'noFollowingYet')}</T>}
        ListFooterComponent={far && !needle ? <ActivityIndicator color={colors.muted} style={{ marginVertical: 18 }} /> : mine && kind === 'followers' && base && !needle ? (
          <View style={{ alignItems: 'center', gap: 6, paddingTop: 34, paddingHorizontal: 40 }}>
            <View style={{ width: 66, height: 66, borderRadius: 33, borderWidth: 2.5, borderColor: colors.brandInk, alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}><Icon name="person-add" size={27} color={colors.brandInk} /></View>
            <T weight="bold" size={17}>{t('discoverPeople')}</T><T muted size={14} style={{ textAlign: 'center' }}>{t('discoverPeopleHint')}</T>
            <Press onPress={() => router.push('/find-people' as any)} style={{ alignSelf: 'stretch', marginTop: 10, height: 42, borderRadius: 9, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: colors.brandText }}>{t('findToFollow')}</T></Press>
          </View>
        ) : null}
        renderItem={({ item }) => row(item)} />
      <MenuSheet open={sorting} radio onClose={() => setSorting(false)} title={t('sortBy')} items={SORTS.map(([k, label]) => ({ label: t(label), on: sort === k, onPress: () => setSort(k) }))} />
      <MenuSheet open={Boolean(menu)} onClose={() => setMenu(null)} title={menu?.drop ? t('removeFollowerAsk', { name: who?.username || who?.name || '' }) : who?.username || who?.name} items={!who ? [] : menu?.drop ? [{ icon: 'person-remove-outline', label: t('removeFollower'), danger: true, onPress: () => remove(who) }] : [
        { icon: 'person-outline', label: t('viewProfile'), onPress: () => open(who) },
        ...(follows(who) ? [{ icon: 'person-remove-outline', label: t('unfollowWord'), danger: true, onPress: () => unfollow(who) }] : []),
      ]} />
    </View>
  );
}
