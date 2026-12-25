// Search in Waves, like TikTok's: before typing, Discover (trending hashtags with their waves, then
// Explore: popular waves that go on as you scroll); while typing, suggestions; searched, tabs for Top, Accounts,
// Sounds (only there), Hashtags and Waves, with filters (order, date, not watched yet).
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import AsyncStorage from '../lib/storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Animated from 'react-native-reanimated';
import { ActivityIndicator, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Cover, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { ChallengeRow } from '../components/Challenge';
import { WaveTiles } from '../components/WaveGrid';
import { FollowButton } from '../components/SuggestedPeople';
import { RowScroll } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { findPeopleLocal } from '../lib/localData';
import { searchWavesLocal, seenOf } from '../lib/wavesDb';
import { SearchFilters, type Filters } from '../components/SearchFilters';
import { useCatalog } from '../lib/catalog';
import { findSounds } from '../lib/searchIndex';
import { useSettings } from '../lib/settings';
import { arrive } from '../lib/motion';
import { short, type Wave } from '../lib/waves';

type Person = { id: number; artistId?: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean; following?: boolean };
type Found = { people: Person[]; tags: { tag: string; count: number }[]; waves: Wave[]; /** More of the waves are there. */ more?: boolean };
type Discover = { tags: { tag: string; count: number; waves: Wave[] }[]; top: Wave[] };
const HISTORY = 'luka.waveSearches';
type Tab = 'top' | 'accounts' | 'sounds' | 'tags' | 'waves';

export default function WaveSearch() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [q, setQText] = useState('');
  // Searched: the results; still typing: suggestions.
  const [went, setWent] = useState(false);
  const setQ = (v: string) => { setQText(v); setWent(false); };
  const box = useRef<any>(null);
  const search = (v: string) => { setQText(v); setWent(true); setTab('top'); box.current?.blur(); const n = v.trim(); if (n.length > 1 && account.token) api('/api/app/w/searched', { method: 'POST', body: { q: n }, token: account.token }).catch(() => {}); if (n) keep([n, ...history.filter((x) => x !== n)].slice(0, 12)); };
  const [filters, setFilters] = useState<Filters>({ sort: '', days: 0, fresh: false });
  const [choosing, setChoosing] = useState(false);
  const filtered = Boolean(filters.sort || filters.days || filters.fresh);
  // Your recent searches (on this phone), like TikTok: tap one to search again, × to remove it.
  const [history, setHistory] = useState<string[]>([]);
  // Opened with words already chosen (the strip under a wave, a place).
  const { q: given } = useLocalSearchParams<{ q?: string }>();
  useEffect(() => { if (given) setTimeout(() => search(String(given).slice(0, 60)), 50); }, [given]); // eslint-disable-line react-hooks/exhaustive-deps
  // Each account's own; the ones from before that show until you search or remove one.
  const historyKey = HISTORY + (account.listener?.id ? '.' + account.listener.id : '');
  useEffect(() => { let on = true; (async () => { const v = (await AsyncStorage.getItem(historyKey)) ?? (await AsyncStorage.getItem(HISTORY)); if (on) setHistory(JSON.parse(v || '[]')); })().catch(() => {}); return () => { on = false; }; }, [historyKey]);
  const keep = (list: string[]) => { setHistory(list); AsyncStorage.setItem(historyKey, JSON.stringify(list)).catch(() => {}); };
  const remember = () => { const n = q.trim(); if (n) keep([n, ...history.filter((x) => x !== n)].slice(0, 12)); };
  const [tab, setTab] = useState<Tab>('top');
  const searched = useRef(new Map<string, Found>());
  const [found, setFound] = useState<Found | null>(null); const [failed, setFailed] = useState(false);
  const [discover, setDiscover] = useState<Discover | null>(peek<Discover>('/api/app/w/discover', account.token) || null);
  // What people are on about right now, and the hashtags you follow.
  const [hot, setHot] = useState<{ tag: string; hot: boolean }[]>(peek<{ words: { tag: string; hot: boolean }[] }>('/api/app/w/trending', account.token)?.words || []);
  const [mine, setMine] = useState<string[]>(peek<{ tags: string[] }>('/api/app/w/tags/following', account.token)?.tags || []);
  useFocusEffect(useCallback(() => {
    api<{ words: { tag: string; hot: boolean }[] }>('/api/app/w/trending', { token: account.token }).then((r) => setHot(r.words)).catch(() => {});
    if (account.token) api<{ tags: string[] }>('/api/app/w/tags/following', { token: account.token }).then((r) => setMine(r.tags)).catch(() => {});
  }, [account.token]));
  useEffect(() => { api<Discover>('/api/app/w/discover', { token: account.token }).then(setDiscover).catch(() => {}); }, [account.token]);
  useEffect(() => {
    const n = q.trim();
    setFailed(false); if (!n) { setFound(null); return; }
    // What the phone knows, as you type; the server's fuller answer takes over a moment later.
    const extra = (filters.sort ? '&sort=' + filters.sort : '') + (filters.days ? '&days=' + filters.days : '');
    const slot = n.toLowerCase() + extra;
    const had = searched.current.get(slot);
    if (had) setFound(had);
    else {
      const waves = searchWavesLocal(account.token, n); const people = n.startsWith('#') ? [] : findPeopleLocal(n, 8) as unknown as Person[];
      // (Nothing on the phone: what the last letters found stays only while it's being typed on.)
      if (!extra && (waves.length || people.length)) setFound({ people, tags: [], waves } as Found); else if (went) setFound(null);
    }
    let stale = false;
    const timer = setTimeout(() => { api<Found>(`/api/app/w/search?q=${encodeURIComponent(n)}${extra}`, { token: account.token }).then((r) => { searched.current.set(slot, r); if (!stale) setFound(r); }).catch(() => { if (!stale) setFailed(true); }); }, 150);
    return () => { stale = true; clearTimeout(timer); };
  }, [q, account.token, filters.sort, filters.days]);
  const waves = useMemo(() => { const l = found?.waves || []; if (!filters.fresh) return l; const seen = seenOf(account.token, l.map((w) => w.id)); return l.filter((w) => !seen.has(w.id)); }, [found, filters.fresh, account.token]);
  // The rest of the waves found, a page at a time as you near the end.
  const foundPage = useRef({ slot: '', page: 0, busy: false });
  const moreFound = async () => {
    const n = q.trim(); const extra = (filters.sort ? '&sort=' + filters.sort : '') + (filters.days ? '&days=' + filters.days : ''); const slot = n.toLowerCase() + extra;
    const kept = searched.current.get(slot); const p = foundPage.current;
    if (!kept?.more || (p.slot === slot && p.busy)) return;
    const page = p.slot === slot ? p.page + 1 : 1; const mine = { slot, page: page - 1, busy: true }; foundPage.current = mine;
    try {
      const r = await api<Found>(`/api/app/w/search?q=${encodeURIComponent(n)}${extra}&page=${page}`, { token: account.token });
      const have = new Set(kept.waves.map((w) => w.id)); const next = { ...kept, waves: [...kept.waves, ...r.waves.filter((w) => !have.has(w.id))], more: r.more };
      searched.current.set(slot, next); mine.page = page;
      if (foundPage.current === mine) setFound(next);
    } catch { /* the next scroll tries again */ }
    mine.busy = false;
  };
  const nearFoundEnd = (e: any) => { const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent; if ((tab === 'top' || tab === 'waves') && contentOffset.y + layoutMeasurement.height * 2 > contentSize.height) moreFound(); };
  // Explore: a page at a time as you near the end.
  const [explore, setExplore] = useState<Wave[]>(peek<{ waves: Wave[] }>('/api/app/w/explore?page=0', account.token)?.waves || []);
  const pageAt = useRef(0); const moreLeft = useRef(true); const asking = useRef(false);
  const loadExplore = async (page: number) => {
    if (asking.current || (page && !moreLeft.current)) return;
    asking.current = true;
    try {
      const r = await api<{ waves: Wave[]; more: boolean }>(`/api/app/w/explore?page=${page}`, { token: account.token });
      pageAt.current = page; moreLeft.current = r.more;
      setExplore((l) => { if (!page) return r.waves; const have = new Set(l.map((w) => w.id)); return [...l, ...r.waves.filter((w) => !have.has(w.id))]; });
    } catch { /* the next scroll tries again */ }
    asking.current = false;
  };
  useEffect(() => { loadExplore(0); }, [account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const nearEnd = (e: any) => { const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent; if (contentOffset.y + layoutMeasurement.height * 2 > contentSize.height) loadExplore(pageAt.current + 1); };
  const sounds = useMemo(() => (tab === 'sounds' ? findSounds(q, catalog.tracks.filter((x) => x.audioUrl), (x) => catalog.artistOf(x).name) : []), [q, tab, catalog.tracks]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nothing under the tab you're on (one tab can be empty while the others aren't).
  const bare = (Boolean(found) || tab === 'sounds') && { top: !found?.people.length && !found?.tags.length && !waves.length, accounts: !found?.people.length, sounds: !sounds.length, tags: !found?.tags.length, waves: !waves.length }[tab];
  // While typing: what you typed, your past searches, hashtags, people and words from captions.
  const suggestions = useMemo(() => {
    const n = q.trim(); const low = n.toLowerCase();
    if (!n) return [];
    const out: { kind: string; text: string; person?: Person }[] = [{ kind: 'own', text: n }]; const have = new Set([low]);
    const add = (kind: string, text: string, person?: Person) => { const k = (person ? '@' : '') + text.toLowerCase(); if (!text || have.has(k) || out.length >= 14) return; have.add(k); out.push({ kind, text, person }); };
    history.filter((h) => h.toLowerCase().includes(low)).slice(0, 3).forEach((h) => add('past', h));
    (found?.people || []).slice(0, 3).forEach((p) => add('person', p.name + (p.artistId || p.id), p));
    (found?.tags || []).slice(0, 4).forEach((g) => add('tag', '#' + g.tag));
    // A caption's words from the one typed on ("ليلة ج" gives "ليلة جدة").
    (found?.waves || []).forEach((w) => { const c = (w.caption || '').replace(/[#@]\S+/g, '').replace(/\s+/g, ' ').trim(); const i = c.toLowerCase().indexOf(low); if (i >= 0 && (i === 0 || c[i - 1] === ' ')) add('words', c.slice(i).split(' ').slice(0, n.split(/\s+/).length + 2).join(' ')); });
    return out;
  }, [q, found, history]); // eslint-disable-line react-hooks/exhaustive-deps

  const openPerson = (p: Person) => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } });
  const personRow = (p: Person) => (
    <Press key={(p.artistId ? 'a' : 'p') + (p.artistId || p.id)} onPress={() => openPerson(p)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <Avatar name={p.name} uri={p.avatar || undefined} size={52} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={13} owner={p.owner} /> : null}</View>
        {p.username ? <T muted size={13}>@{p.username}</T> : null}
      </View>
      <FollowButton person={p} />
    </Press>
  );
  const soundRow = (x: any) => (
    <Press key={x.id} onPress={() => router.push({ pathname: '/sound', params: { id: String(x.id) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <Cover uri={x.cover} size={52} radius={6} />
      <View style={{ flex: 1 }}><T weight="bold" size={15} numberOfLines={1}>{x.title}</T><T muted size={13} numberOfLines={1}>{catalog.artistOf(x).name}</T></View>
    </Press>
  );
  const tagRow = (g: { tag: string; count: number }) => (
    <Press key={g.tag} onPress={() => router.push({ pathname: '/wave-tag', params: { tag: g.tag } })} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={22}>#</T></View>
      <View style={{ flex: 1 }}><T weight="bold" size={15}>#{g.tag}</T><T muted size={13}>{short(g.count)} {t('wavesWord')}</T></View>
    </Press>
  );
  const tabs: [Tab, string][] = [['top', t('topTab')], ['accounts', t('accountsTab')], ['sounds', t('soundsTab')], ['tags', t('hashtagsTab')], ['waves', t('wavesTab')]];
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center', gap: 8 }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <View style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.raised }}>
          <Icon name="search" size={17} color={colors.muted} />
          <TextInput ref={box} value={q} onChangeText={setQ} onSubmitEditing={() => { if (q.trim()) search(q); }} autoFocus={!given} placeholder={t('searchWaves')} placeholderTextColor={colors.faint} autoCapitalize="none" returnKeyType="search"
            style={{ flex: 1, minWidth: 0, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto', outlineStyle: 'none' } as any} />
          {q ? <Press onPress={() => { setQ(''); box.current?.focus(); }} hitSlop={8}><Icon name="close-circle" size={17} color={colors.muted} /></Press> : null}
        </View>
        {went && q.trim() ? <GlassIcon icon="options-outline" onPress={() => setChoosing(true)} label={t('filterWord')} /> : null}
        {went && filtered ? <View pointerEvents="none" style={{ position: 'absolute', [rtl ? 'left' : 'right']: 14, bottom: 32, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.brand } as any} /> : null}
      </View>
      {q.trim() && !went ? (
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 40 }}>
          {suggestions.map((s) => (
            <Press key={s.kind + s.text} onPress={() => (s.person ? (remember(), openPerson(s.person)) : search(s.text))} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 46 }}>
              {s.person ? <Avatar name={s.person.name} uri={s.person.avatar || undefined} size={30} /> : <View style={{ width: 30, alignItems: 'center' }}><Icon name={s.kind === 'past' ? 'time-outline' : 'search'} size={18} color={colors.muted} /></View>}
              <T size={15} weight={s.kind === 'own' ? 'bold' : 'medium'} numberOfLines={1} style={{ flex: 1 }}>{s.person ? s.person.name : s.text}{s.person?.username ? <T muted size={13}>{'  @' + s.person.username}</T> : null}</T>
              {s.person ? null : <Press onPress={() => setQ(s.text + ' ')} hitSlop={10} accessibilityLabel={s.text}><View style={{ transform: [{ rotate: rtl ? '45deg' : '-45deg' }] }}><Icon name="arrow-up-outline" size={17} color={colors.faint} /></View></Press>}
            </Press>
          ))}
        </ScrollView>
      ) : q.trim() ? (
        <>
          <RowScroll style={{ flexGrow: 0, marginTop: 8, borderBottomWidth: 0.5, borderBottomColor: colors.line }} contentContainerStyle={{ paddingHorizontal: 12, gap: 20, flexDirection: dir }}>
            {tabs.map(([k, label]) => (
              <Press key={k} onPress={() => setTab(k)} style={{ paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: tab === k ? colors.text : 'transparent' }}>
                <T weight="bold" size={15} muted={tab !== k}>{label}</T>
              </Press>
            ))}
          </RowScroll>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" onScroll={nearFoundEnd} scrollEventThrottle={100} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
            <View style={{ paddingHorizontal: 16 }}>
              {tab === 'top' ? <>
                {(found?.people || []).slice(0, 3).map(personRow)}
                {(found?.tags || []).slice(0, 2).map(tagRow)}
              </> : null}
              {tab === 'accounts' ? (found?.people || []).map(personRow) : null}
              {tab === 'sounds' ? sounds.map(soundRow) : null}
              {tab === 'tags' ? (found?.tags || []).map(tagRow) : null}
            </View>
            {!found && tab !== 'sounds' ? (failed ? null : <ActivityIndicator color={colors.muted} style={{ marginTop: 50 }} />) : bare ? <T muted style={{ textAlign: 'center', marginTop: 50 }}>{t('noResultsFor', { q: q.trim() })}</T> : null}
            {(tab === 'top' || tab === 'waves') && waves.length ? <View style={{ marginTop: 10 }}><WaveTiles waves={waves} list="" width={width} /></View> : null}
          </ScrollView>
        </>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" onScroll={nearEnd} scrollEventThrottle={100} contentContainerStyle={{ paddingBottom: insets.bottom + 40, paddingTop: 12, gap: 22 }}>
          {history.length ? (
            <View style={{ paddingHorizontal: 16 }}>
              {history.map((h) => (
                <Press key={h} onPress={() => search(h)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 9 }}>
                  <Icon name="time-outline" size={18} color={colors.muted} />
                  <T size={15} numberOfLines={1} style={{ flex: 1 }}>{h}</T>
                  <Press onPress={() => { keep(history.filter((x) => x !== h)); if (account.token) api('/api/app/w/searched?q=' + encodeURIComponent(h.replace(/^[#@]/, '')), { method: 'DELETE', token: account.token }).catch(() => {}); }} hitSlop={10}><Icon name="close" size={16} color={colors.muted} /></Press>
                </Press>
              ))}
              {history.length > 2 ? <Press onPress={() => { keep([]); if (account.token) api('/api/app/w/searched', { method: 'DELETE', token: account.token }).catch(() => {}); }} style={{ alignSelf: 'center', paddingVertical: 6 }}><T muted weight="bold" size={13}>{t('clearAll')}</T></Press> : null}
            </View>
          ) : null}
          {mine.length ? (
            <View style={{ gap: 10 }}>
              <T weight="bold" size={16} style={{ paddingHorizontal: 16 }}>{t('hashtagsYouFollow')}</T>
              <RowScroll contentContainerStyle={{ paddingHorizontal: 16, gap: 8, flexDirection: dir }}>
                {mine.map((g) => <Press key={g} onPress={() => router.push({ pathname: '/wave-tag', params: { tag: g } })} style={{ paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={14}>#{g}</T></Press>)}
              </RowScroll>
            </View>
          ) : null}
          <ChallengeRow />
          {hot.length ? (
            <View style={{ paddingHorizontal: 16, gap: 4 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', marginBottom: 4 }}>
                <T weight="bold" size={16} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{t('hotSearches')}</T>
                <Press onPress={() => router.push('/wave-top' as any)} hitSlop={8} style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><Icon name="trophy-outline" size={15} color={colors.brandInk} /><T weight="bold" size={13} style={{ color: colors.brandInk }}>{t('topWaves')}</T></Press>
              </View>
              {hot.slice(0, 8).map((g, i) => (
                <Animated.View key={g.tag} entering={arrive(i)}>
                  <Press onPress={() => search('#' + g.tag)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, minHeight: 38 }}>
                    <T weight="bold" size={15} style={{ width: 20, textAlign: 'center', color: i < 3 ? colors.brandInk : colors.muted }}>{i + 1}</T>
                    <T weight="medium" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{g.tag}</T>
                    {g.hot ? <Icon name="flame" size={15} color={colors.brandInk} /> : null}
                  </Press>
                </Animated.View>
              ))}
            </View>
          ) : null}
          {(discover?.tags || []).map((g) => (
            <View key={g.tag} style={{ gap: 8 }}>
              <Press onPress={() => router.push({ pathname: '/wave-tag', params: { tag: g.tag } })} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 16 }}>
                <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={16}>#</T></View>
                <View style={{ flex: 1 }}><T weight="bold" size={15}>{g.tag}</T><T muted size={12}>{t('trending')}</T></View>
                <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 2 }}><T muted size={12}>{short(g.count)}</T><Icon name="chevron-forward" size={13} color={colors.muted} flip /></View>
              </Press>
              <RowScroll contentContainerStyle={{ paddingHorizontal: 16, gap: 4, flexDirection: dir }}>
                {g.waves.map((w) => (
                  <Press key={w.id} onPress={() => router.push({ pathname: '/wave', params: { id: String(w.id), list: `tag:${g.tag}` } })} style={{ width: 110, height: 150, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.raised }}>
                    {w.poster ? <Image source={{ uri: w.poster }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
                  </Press>
                ))}
              </RowScroll>
            </View>
          ))}
          {explore.length ? (
            <View style={{ gap: 10 }}>
              <T weight="bold" size={18} style={{ paddingHorizontal: 16 }}>{t('exploreWord')}</T>
              <WaveTiles waves={explore} list="" width={width} />
            </View>
          ) : null}
          {discover && !discover.tags.length && !explore.length ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noWavesYet')}</T> : null}
        </ScrollView>
      )}
      <SearchFilters open={choosing} value={filters} onClose={() => setChoosing(false)} onChange={(f) => { setFilters(f); if (tab !== 'top') setTab('waves'); }} />
    </View>
  );
}
