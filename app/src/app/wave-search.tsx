// Search in Waves, like TikTok's: before typing, Discover (trending hashtags with their waves, then
// Explore: popular waves that go on as you scroll); while typing, suggestions; searched, tabs for Top, Waves, People,
// Sounds (only there) and Tags, with filters (order, date, not watched yet).
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { goBack } from '../lib/goBack';
import AsyncStorage from '../lib/storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Cover, GlassIcon, Icon, Press, T, tight, VerifiedBadge } from '../components/ui';
import { ChallengeRow } from '../components/Challenge';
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
import { apart } from '../lib/words';
import { handWaves, short, useCity, type Wave } from '../lib/waves';

type Person = { id: number; artistId?: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean; following?: boolean };
type Found = { people: Person[]; tags: { tag: string; count: number }[]; waves: Wave[]; /** More of the waves are there. */ more?: boolean };
type Discover = { tags: { tag: string; count: number; waves: Wave[] }[]; top: Wave[] };
const HISTORY = 'luka.waveSearches'; const SEEN = 'luka.waveSearchFaces';
/** What a recent search was: a person, a song, or words with what they found. */
type Past = { person?: Person; sound?: number; cover?: string; sub?: string; count?: number };
type Hot = { words: { tag: string; hot: boolean; count?: number; cover?: string }[]; city?: { en: string; ar: string } };
const trendOf = (city?: { en: string } | null) => '/api/app/w/trending' + (city ? '?city=' + encodeURIComponent(city.en) : '');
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
  const [past, setPast] = useState<Record<string, Past>>({}); const pastKey = SEEN + (account.listener?.id ? '.' + account.listener.id : '');
  useEffect(() => { let on = true; setPast({}); AsyncStorage.getItem(pastKey).then((v) => { if (on && v) setPast(JSON.parse(v)); }).catch(() => {}); return () => { on = false; }; }, [pastKey]);
  const note = (name: string, what: Past, list = history) => setPast((m) => { const next: Record<string, Past> = {}; for (const h of new Set([name, ...list])) { const v = h === name ? what : m[h]; if (v) next[h] = v; } AsyncStorage.setItem(pastKey, JSON.stringify(next)).catch(() => {}); return next; });
  const top = (name: string, what: Past) => { keep([name, ...history.filter((x) => x !== name)].slice(0, 12)); note(name, what); };
  const [tab, setTab] = useState<Tab>('top');
  const searched = useRef(new Map<string, Found>());
  const [found, setFound] = useState<Found | null>(null); const [failed, setFailed] = useState(false);
  const [discover, setDiscover] = useState<Discover | null>(peek<Discover>('/api/app/w/discover', account.token) || null);
  // What people are on about right now, and the hashtags you follow.
  const city = useCity(); const [trend, setTrend] = useState<Hot>(peek<Hot>(trendOf(city), account.token) || { words: [] }); const hot = trend.words;
  const [mine, setMine] = useState<string[]>(peek<{ tags: string[] }>('/api/app/w/tags/following', account.token)?.tags || []);
  useFocusEffect(useCallback(() => {
    api<Hot>(trendOf(city), { token: account.token }).then(setTrend).catch(() => {});
    if (account.token) api<{ tags: string[] }>('/api/app/w/tags/following', { token: account.token }).then((r) => setMine(r.tags)).catch(() => {});
  }, [account.token, city?.en]));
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
  // What the words found, kept beside them for the next time.
  useEffect(() => {
    const n = q.trim(); if (!went || !n || !found || filtered || past[n]?.person || past[n]?.sound) return;
    const low = n.replace(/^#/, '').toLowerCase(); const tag = found.tags.find((g) => g.tag.toLowerCase() === low); const w = found.waves[0];
    const cover = w ? w.poster || (w.kind === 'photo' ? w.video : '') : ''; const count = tag?.count ?? (found.more ? undefined : found.waves.length);
    if (past[n]?.cover !== cover || past[n]?.count !== count) note(n, { cover, count });
  }, [went, found]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const [every, setEvery] = useState(false);
  const seePerson = (p: Person) => { top(p.name, { person: p }); openPerson(p); };
  const start = rtl ? 'right' as const : 'left' as const;
  const row = { flexDirection: dir, alignItems: 'center' as const, gap: 14, minHeight: 66 };
  const two = (name: string, sub?: string, end?: React.ReactNode, wide = false) => (
    <View style={{ flex: 1, minWidth: 0 }}>
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="semi" size={16.5} numberOfLines={1} style={{ flexShrink: 1, textAlign: start }}>{name}</T>{end}</View>
      {sub ? <T muted size={14} numberOfLines={1} style={{ textAlign: start, marginTop: wide ? 0 : 1 }}>{sub}</T> : null}
    </View>
  );
  const badge = (p: Person) => (p.verified ? <VerifiedBadge of={p} tone={p.verified} size={14} owner={p.owner} /> : null);
  const picture = (uri?: string, icon: any = 'w-search') => <View style={{ width: 50, height: 50, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>{uri ? <Image source={{ uri }} style={{ width: 50, height: 50 }} contentFit="cover" /> : <Icon name={icon} size={22} color={colors.muted} />}</View>;
  const personRow = (p: Person) => (
    <Press key={(p.artistId ? 'a' : 'p') + (p.artistId || p.id)} onPress={() => seePerson(p)} style={[row, { gap: 13, minHeight: 72 }]}>
      <Avatar name={p.name} uri={p.avatar || undefined} size={56} />
      {two(p.name, p.username || undefined, badge(p), true)}
      <FollowButton person={p} pill />
    </Press>
  );
  const soundRow = (x: any) => (
    <Press key={x.id} onPress={() => { top(x.title, { sound: x.id, cover: x.cover, sub: catalog.artistOf(x).name }); router.push({ pathname: '/sound', params: { id: String(x.id) } }); }} style={row}>
      <Cover uri={x.cover} size={50} radius={16} />
      {two(x.title, catalog.artistOf(x).name)}
    </Press>
  );
  const tagRow = (g: { tag: string; count: number }) => (
    <Press key={g.tag} onPress={() => router.push({ pathname: '/wave-tag', params: { tag: g.tag } })} style={row}>
      <View style={{ width: 50, height: 50, borderRadius: 16, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={22}>#</T></View>
      {two('#' + g.tag, t('nWavesWord', { n: short(g.count) }))}
    </Press>
  );
  // Two across, each with its words and whose it is.
  const cards = (list: Wave[]) => {
    const wide = (width - 28 - 9) / 2;
    return (
      <View style={{ flexDirection: dir, flexWrap: 'wrap', columnGap: 9, rowGap: 15, paddingHorizontal: 14 }}>
        {list.map((w) => { const said = (w.title || w.caption || '').replace(/\s+/g, ' ').trim(); const uri = w.poster || (w.kind === 'photo' ? w.video : ''); return (
          <Press key={w.id} onPress={() => router.push({ pathname: '/wave', params: { id: String(w.id), list: 'hand:' + handWaves(list) } })} scaleTo={0.98} accessibilityLabel={said || w.author.name} style={{ width: wide }}>
            <View style={{ height: Math.round(wide * 1.27), borderRadius: 20, overflow: 'hidden', backgroundColor: colors.raised }}>
              {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={180} /> : null}
              <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.35)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 56 }} />
              <View style={{ position: 'absolute', [rtl ? 'left' : 'right']: 10, bottom: 9, flexDirection: 'row', alignItems: 'center', gap: 4 } as any}><Icon name="w-heart-on" size={16} color="#fff" /><T weight="semi" size={13} style={{ color: '#fff' }}>{w.likesHidden ? '' : short(w.likes)}</T></View>
            </View>
            {said ? <T weight="semi" size={15} numberOfLines={1} style={{ marginTop: 7, textAlign: start }}>{said}</T> : null}
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 6, marginTop: said ? 3 : 7 }}><Avatar name={w.author.name} uri={w.author.avatar || undefined} size={19} /><T muted size={13} numberOfLines={1} style={{ flexShrink: 1 }}>{apart(w.author.name)}</T></View>
          </Press>
        ); })}
      </View>
    );
  };
  const head = (label: string, end?: React.ReactNode) => <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingBottom: 7 }}><T weight="bold" size={21} numberOfLines={1} style={{ flex: 1, textAlign: start, letterSpacing: tight(label, -0.6) }}>{label}</T>{end}</View>;
  const tabs: [Tab, string][] = [['top', t('topTab')], ['waves', t('wavesTab')], ['accounts', t('peopleTabW')], ['sounds', t('soundsTab')], ['tags', t('tagsTabW')]];
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 4, paddingHorizontal: 14, flexDirection: dir, alignItems: 'center', gap: q ? 10 : 9 }}>
        {q ? <Press onPress={() => goBack()} hitSlop={12} accessibilityLabel={t('back')}><Icon name="w-back" size={26} flip /></Press> : <GlassIcon icon="w-back" size={50} iconSize={22} flip onPress={() => goBack()} label={t('back')} />}
        <View style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 10, height: q ? 46 : 50, paddingHorizontal: 16, borderRadius: 25, backgroundColor: colors.raised }}>
          <Icon name="w-search" size={20} color={colors.muted} />
          <TextInput ref={box} value={q} onChangeText={setQ} onSubmitEditing={() => { if (q.trim()) search(q); }} autoFocus={!given} placeholder={t('search')} placeholderTextColor={colors.muted} accessibilityLabel={t('searchWaves')} autoCapitalize="none" returnKeyType="search"
            style={{ flex: 1, minWidth: 0, height: 46, paddingVertical: 0, color: colors.text, ...font.regular, fontSize: 16, textAlign: start, writingDirection: 'auto', outlineStyle: 'none' } as any} />
          {q ? <Press onPress={() => { setQ(''); box.current?.focus(); }} hitSlop={10} accessibilityLabel={t('clearShort')}><Icon name="w-close" size={18} color={colors.muted} /></Press> : null}
        </View>
        {went && q.trim() ? <Press onPress={() => setChoosing(true)} hitSlop={10} accessibilityLabel={t('filterWord')}><Icon name="w-sliders" size={24} />{filtered ? <View style={{ position: 'absolute', top: -2, right: -3, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.solid }} /> : null}</Press> : null}
      </View>
      {q.trim() && !went ? (
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 40 }}>
          {suggestions.map((s) => (
            <Press key={s.kind + s.text} onPress={() => (s.person ? seePerson(s.person) : search(s.text))} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 46 }}>
              {s.person ? <Avatar name={s.person.name} uri={s.person.avatar || undefined} size={30} /> : <View style={{ width: 30, alignItems: 'center' }}><Icon name={s.kind === 'past' ? 'time-outline' : 'w-search'} size={19} color={colors.muted} /></View>}
              <T size={15} weight={s.kind === 'own' ? 'bold' : 'medium'} numberOfLines={1} style={{ flex: 1 }}>{s.person ? s.person.name : s.text}{s.person?.username ? <T muted size={13}>{'  @' + s.person.username}</T> : null}</T>
              {s.person ? null : <Press onPress={() => setQ(s.text + ' ')} hitSlop={10} accessibilityLabel={s.text}><View style={{ transform: [{ rotate: rtl ? '45deg' : '-45deg' }] }}><Icon name="arrow-up-outline" size={17} color={colors.faint} /></View></Press>}
            </Press>
          ))}
        </ScrollView>
      ) : q.trim() ? (
        <>
          <View style={{ flexDirection: dir, justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 8, paddingBottom: 6 }}>
            {tabs.map(([k, label]) => (
              <Press key={k} onPress={() => setTab(k)} hitSlop={4} accessibilityState={{ selected: tab === k }} style={{ paddingHorizontal: 6, paddingTop: 7, height: 44, alignItems: 'center' }}>
                <T weight={tab === k ? 'bold' : 'medium'} size={16} muted={tab !== k} numberOfLines={1} maxFontSizeMultiplier={1.15}>{label}</T>
                <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 5, backgroundColor: tab === k ? colors.text : 'transparent' }} />
              </Press>
            ))}
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" onScroll={nearFoundEnd} scrollEventThrottle={100} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
            <View style={{ paddingHorizontal: 14 }}>
              {tab === 'top' ? <>
                {(found?.people || []).slice(0, 3).map(personRow)}
                {(found?.tags || []).slice(0, 2).map(tagRow)}
              </> : null}
              {tab === 'accounts' ? (found?.people || []).map(personRow) : null}
              {tab === 'sounds' ? sounds.map(soundRow) : null}
              {tab === 'tags' ? (found?.tags || []).map(tagRow) : null}
            </View>
            {!found && tab !== 'sounds' ? (failed ? null : <ActivityIndicator color={colors.muted} style={{ marginTop: 50 }} />) : bare ? <T muted style={{ textAlign: 'center', marginTop: 50 }}>{t('noResultsFor', { q: q.trim() })}</T> : null}
            {(tab === 'top' || tab === 'waves') && waves.length ? <View style={{ marginTop: 8 }}>{cards(waves)}</View> : null}
          </ScrollView>
        </>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" onScroll={nearEnd} scrollEventThrottle={100} contentContainerStyle={{ paddingBottom: insets.bottom + 40, paddingTop: 19, gap: 22 }}>
          {history.length ? (
            <View style={{ paddingHorizontal: 16 }}>
              {head(t('recentShort'), <Press onPress={() => { keep([]); setPast({}); AsyncStorage.removeItem(pastKey).catch(() => {}); if (account.token) api('/api/app/w/searched', { method: 'DELETE', token: account.token }).catch(() => {}); }} hitSlop={10}><T muted weight="semi" size={15}>{t('clearShort')}</T></Press>)}
              {(every ? history : history.slice(0, 4)).map((h) => { const x = past[h] || {}; return (
                <Press key={h} onPress={() => (x.person ? seePerson(x.person) : x.sound ? router.push({ pathname: '/sound', params: { id: String(x.sound) } }) : search(h))} style={row}>
                  {x.person ? <Avatar name={x.person.name} uri={x.person.avatar || undefined} size={50} /> : picture(x.cover, x.sound ? 'w-song' : 'w-search')}
                  {two(h, x.person ? x.person.username : x.sound ? x.sub : x.count ? t('nWavesWord', { n: short(x.count) }) : undefined, x.person ? badge(x.person) : null)}
                  <Press onPress={() => { keep(history.filter((y) => y !== h)); if (account.token) api('/api/app/w/searched?q=' + encodeURIComponent(h.replace(/^[#@]/, '')), { method: 'DELETE', token: account.token }).catch(() => {}); }} hitSlop={12} accessibilityLabel={t('removeWord')}><Icon name="w-close" size={18} color={colors.muted} /></Press>
                </Press>
              ); })}
              {history.length > 4 && !every ? <Press onPress={() => setEvery(true)} style={{ alignSelf: 'center', paddingVertical: 8 }}><T muted weight="semi" size={14}>{t('showAll')}</T></Press> : null}
            </View>
          ) : null}
          {hot.length ? (
            <View style={{ paddingHorizontal: 16 }}>
              {head(trend.city ? t('hotInCity', { name: rtl ? trend.city.ar : trend.city.en }) : t('hotSearches'), <Press onPress={() => router.push('/wave-top' as any)} hitSlop={8}><T muted weight="semi" size={15}>{t('topWaves')}</T></Press>)}
              {hot.slice(0, 8).map((g, i) => (
                <Press key={g.tag} onPress={() => search('#' + g.tag)} style={row}>
                  {picture(g.cover, 'w-search')}
                  {two(g.tag, g.count ? t('nWavesWord', { n: short(g.count) }) : undefined)}
                  <T weight="bold" size={20} muted={i > 2}>{i + 1}</T>
                </Press>
              ))}
            </View>
          ) : null}
          {mine.length ? (
            <View style={{ gap: 10 }}>
              <View style={{ paddingHorizontal: 16 }}>{head(t('hashtagsYouFollow'))}</View>
              <RowScroll contentContainerStyle={{ paddingHorizontal: 16, gap: 8, flexDirection: dir }}>
                {mine.map((g) => <Press key={g} onPress={() => router.push({ pathname: '/wave-tag', params: { tag: g } })} style={{ paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={14}>#{g}</T></Press>)}
              </RowScroll>
            </View>
          ) : null}
          <ChallengeRow />
          {(discover?.tags || []).map((g) => (
            <View key={g.tag} style={{ gap: 8 }}>
              <Press onPress={() => router.push({ pathname: '/wave-tag', params: { tag: g.tag } })} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 16 }}>
                <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={16}>#</T></View>
                <View style={{ flex: 1 }}><T weight="bold" size={15}>{g.tag}</T><T muted size={12}>{t('trending')}</T></View>
                <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 2 }}><T muted size={12}>{short(g.count)}</T><Icon name="chevron-forward" size={13} color={colors.muted} flip /></View>
              </Press>
              <RowScroll contentContainerStyle={{ paddingHorizontal: 16, gap: 7, flexDirection: dir }}>
                {g.waves.map((w) => (
                  <Press key={w.id} onPress={() => router.push({ pathname: '/wave', params: { id: String(w.id), list: `tag:${g.tag}` } })} style={{ width: 110, height: 150, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.raised }}>
                    {w.poster ? <Image source={{ uri: w.poster }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
                  </Press>
                ))}
              </RowScroll>
            </View>
          ))}
          {explore.length ? (
            <View style={{ gap: 10 }}>
              <View style={{ paddingHorizontal: 16 }}>{head(t('exploreWord'))}</View>
              {cards(explore)}
            </View>
          ) : null}
          {discover && !discover.tags.length && !explore.length ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noWavesYet')}</T> : null}
        </ScrollView>
      )}
      <SearchFilters open={choosing} value={filters} onClose={() => setChoosing(false)} onChange={(f) => { setFilters(f); if (tab !== 'top') setTab('waves'); }} />
    </View>
  );
}
