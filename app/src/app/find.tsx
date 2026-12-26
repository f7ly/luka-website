// Searching: the box over the waves with Cancel, what you looked for last while it is empty (or what everyone is playing),
// then the results as you type: the best of everything, or only songs, artists or playlists.
import { placeOf } from '../lib/coverSize';
import { goBack } from '../lib/goBack';
import { warmPerson } from '../lib/social';
import { keepMine, readMine } from '../lib/mine';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, Keyboard, Platform, ScrollView, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { appear } from '../lib/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FieldBox, Names, PartTitle, SIDE, Tabs } from '../components/MusicParts';
import { PlaylistArt } from '../components/PlaylistArt';
import { useTrackMenu } from '../components/TrackMenu';
import { Avatar, Icon, Press, RowCover, RowPlace, T, tight, useRow, VerifiedBadge } from '../components/ui';
import { Wave } from '../components/Wave';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useCatalog, type Artist, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { bare, entryOf, fit, normal, sound } from '../lib/searchIndex';
import { useClockOver } from '../lib/clock';
import { useSettings, Wearing } from '../lib/settings';
import { ofMusic, opposite } from '../lib/themes';

const RECENT_KEY = 'luka.recentSearches';
type Recent = { type: 'artist' | 'track'; id: number };

type Person = { id: number; name: string; username?: string; avatar: string; verified: boolean };

export default function Find() {
  const { t, colors: plainColors, font, rtl } = useSettings(); const colors = ofMusic(plainColors);
  const catalog = useCatalog();
  const account = useAccount();
  const player = usePlayer();
  const menu = useTrackMenu();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const input = useRef<any>(null);
  const list = useRef<FlatList>(null);
  const navigation = useNavigation<any>();
  // A suggestion was chosen: no more suggestions until something is typed again.
  const [chosen, setChosen] = useState('');
  // ?q= opens with a search already typed (links from search engines: app.lukahere.com/find?q=…).
  const { q: typed } = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(String(typed || '').slice(0, 80));
  const [recent, setRecent] = useState<Recent[]>([]); const [looked, setLooked] = useState(false);

  useEffect(() => {
    readMine<Recent>(RECENT_KEY).then((l) => { setRecent(l); setLooked(true); });
  }, [account.listener?.id]);
  const saveRecent = (next: Recent[]) => { setRecent(next); keepMine(RECENT_KEY, next); };
  const remember = (item: Recent) => saveRecent([item, ...recent.filter((x) => !(x.type === item.type && x.id === item.id))].slice(0, 20));

  // Typing stays smooth: the search itself runs a beat behind the keyboard.
  const q = normal(useDeferredValue(query));
  // One-letter words say nothing on their own ("a", "و") unless that's all that was typed.
  const words = q ? (q.split(' ').filter((w) => w.length > 1).length ? q.split(' ').filter((w) => w.length > 1) : q.split(' ')) : [];
  // Everything is made searchable once, not on every key press (this is what made typing stick).
  const index = useMemo(() => ({
    artists: catalog.artists.map((a) => { const name = normal(a.name); const tokens = name.split(' '); return { a, name, tokens, sounds: tokens.map(sound) }; }),
    tracks: catalog.tracks.map((x) => entryOf(x, catalog.artistOf(x).name)),
  }), [catalog.tracks, catalog.artists]); // eslint-disable-line react-hooks/exhaustive-deps
  const wordSounds = useMemo(() => words.map(sound), [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const artistHits = useMemo(() => {
    if (!q) return [];
    // @username too: "@rashed" or "rashedalmajid" finds the artist.
    const handle = query.trim().toLowerCase().replace(/^@/, '');
    return index.artists.map((e) => {
      const u = e.a.username.toLowerCase();
      const byHandle = handle.length >= 2 && u.startsWith(handle) ? 6 + (u === handle ? 4 : 0) : 0;
      const base = Math.max(fit(e.name, e.tokens, words, e.sounds, wordSounds) + (e.name.startsWith(q) ? 3 : 0), byHandle);
      // The blue badge only orders matches; it never makes an artist match on its own.
      return { e, s: base > 0 ? base + (e.a.verified ? 0.5 : 0) : 0 };
    })
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || a.e.name.length - b.e.name.length)
      .map((x) => x.e.a);
  }, [q, index]); // eslint-disable-line react-hooks/exhaustive-deps
  const artists = artistHits.slice(0, 4);
  // Listeners by name, from the server (a short pause after typing, the newest answer wins).
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => {
    if (!q && !query.trim().startsWith('@')) { setPeople([]); return; }
    let live = true;
    const timer = setTimeout(() => {
      api<{ people: Person[] }>('/api/app/people?q=' + encodeURIComponent(query.trim().startsWith('@') ? query.trim() : q), { token: account.token }).then((data) => { if (live) setPeople(data.people || []); }).catch(() => {});
    }, 200);
    return () => { live = false; clearTimeout(timer); };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  // Playlists listeners show on their profile (from the server, like the listeners).
  const [lists, setLists] = useState<{ id: number; name: string; owner: { id: number; name: string }; items: number[] }[]>([]);
  useEffect(() => {
    if (!q) { setLists([]); return; }
    let live = true;
    const timer = setTimeout(() => {
      api<{ playlists: typeof lists }>('/api/app/playlists/search?q=' + encodeURIComponent(q)).then((data) => { if (live) setLists(data.playlists || []); }).catch(() => {});
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  // Typed a listener's exact name or @username (and no artist has exactly that name): they come first.
  const typedHandle = query.trim().toLowerCase().replace(/^@/, '');
  const personFirst = people.some((p) => normal(p.name) === q || (p.username || '').toLowerCase() === typedHandle) && !artists.some((a) => normal(a.name) === q || a.username.toLowerCase() === typedHandle);
  const tracks = useMemo(() => {
    if (!q) return [];
    // Ranking, like Spotify: the matching artist's own songs first (when you typed an artist's name),
    // then titles that start with what you typed, then any title or artist that contains it.
    // Only an artist whose name was really typed (not a near spelling) brings their songs up.
    const strong = index.artists.find((e) => e.a.id === artistHits[0]?.id);
    const top = new Set(strong && fit(strong.name, strong.tokens, words) >= words.length * 3 ? [strong.a.id] : []);
    // Everything typed, one-letter words and numbers too ("part 1"): the title with all of it comes first.
    const whole = q.split(' ');
    const scored: { x: Track; s: number }[] = [];
    const played = new Set(player.history.slice(0, 60));
    for (const e of index.tracks) {
      const s = fit(e.all, e.tokens, words, e.sounds, wordSounds);
      if (!s) continue;
      // The typed artist's own songs first, then titles that start with it, then titles, then the rest.
      // The song's own name being exactly what was typed beats everything ("شوق" → the song "شوق"),
      // then a name that starts with it; the very word beats a near one ("شوق" before "الشوق").
      const named = e.names.some((n) => n === q) ? 30 : e.names.some((n) => bare(n) === bare(q)) ? 26 : e.names.some((n) => n.startsWith(q + ' ') || bare(n).startsWith(bare(q) + ' ')) ? 10 : 0;
      const exactWord = words.every((w) => e.titleTokens.includes(w)) ? 2 : 0;
      // Your own songs (liked, or played lately) come a little ahead of equal matches, like Spotify.
      const yours = (account.isLiked(e.x.id) ? 1.5 : 0) + (played.has(e.x.id) ? 1 : 0);
      const bonus = (top.has(e.x.artistId ?? -1) ? 20 : 0) + named + exactWord + (e.title.startsWith(q) ? 8 : 0) + (whole.length > words.length || words.length > 1 ? (e.title.includes(q) ? 6 : 0) + (whole.every((w) => e.titleTokens.includes(w)) ? 5 : 0) : 0) + (fit(e.title, e.titleTokens, words) ? 4 : 0) + yours;
      scored.push({ x: e.x, s: s + bonus });
    }
    return scored.sort((a, b) => b.s - a.s).slice(0, 80).map((e) => e.x);
  }, [q, index, artistHits]); // eslint-disable-line react-hooks/exhaustive-deps
  // Word suggestions under the box: names and titles that begin with (or contain) what you typed.
  const suggestions = useMemo(() => {
    if (!q || chosen === query) return [];
    // Matched loosely, shown as written.
    const found = new Map<string, { text: string; score: number }>();
    const add = (n: string, text: string) => {
      if (!n.includes(q) || n === q) return;
      const was = found.get(n);
      found.set(n, { text: was?.text ?? text.replace(/\s+/g, ' ').trim(), score: (was?.score ?? 0) + (n.startsWith(q) ? 2 : 1) });
    };
    index.artists.forEach((e) => add(e.name, e.a.name));
    // An artist's name was typed: their songs are right below already, no need to say them twice.
    const typedArtist = index.artists.some((e) => e.a.id === artistHits[0]?.id && fit(e.name, e.tokens, words) >= words.length * 3);
    if (!typedArtist) for (let i = 0; i < index.tracks.length && found.size < 60; i++) add(index.tracks[i].title, index.tracks[i].x.title);
    return [...found.values()].sort((a, b) => b.score - a.score || a.text.length - b.text.length).slice(0, 3).map((w) => w.text);
  }, [q, index, artistHits, chosen, query]); // eslint-disable-line react-hooks/exhaustive-deps

  const openArtist = (a: Artist) => { remember({ type: 'artist', id: a.id }); Keyboard.dismiss(); router.push({ pathname: '/artist', params: { id: String(a.id) } }); };
  // A song chosen: its card slides up over the results and plays. Once it covers the screen the search
  // page leaves from underneath, so closing the card lands back at the start of Search.
  const going = useRef(false);
  const playTrack = (track: Track, from: Track[]) => {
    if (going.current) return;
    going.current = true;
    remember({ type: 'track', id: track.id });
    Keyboard.dismiss();
    if (player.current?.id === track.id) { if (!player.playing) player.toggle(); } else player.playList(from, track.id);
    router.push('/player');
    setTimeout(() => {
      going.current = false;
      const state = navigation.getState();
      const mine = state?.routes.findIndex((r: any) => r.name === 'find') ?? -1;
      // Opened by itself (a link): it stays, there is no Search page under it.
      if (mine <= 0) return;
      const routes = state.routes.filter((_: any, i: number) => i !== mine);
      navigation.dispatch({ type: 'RESET', payload: { ...state, routes, index: routes.length - 1 }, target: state.key });
    }, 650);
  };

  const cross = (press: () => void) => <Press onPress={press} hitSlop={12} accessibilityLabel={t('delete')}><Icon name="w-t-close" size={19} /></Press>;
  const line = (key: string, press: () => void, art: ReactNode, names: ReactNode, end?: ReactNode, more?: { onPressIn?: () => void; onLongPress?: () => void }) => (
    <Press key={key} onPress={press} {...more} scaleTo={0.98} style={[row, { gap: 14, alignItems: 'center', paddingHorizontal: SIDE, paddingVertical: 7 }]}>{art}{names}{end}</Press>
  );
  const named = (name: string, under: string, badge: ReactNode, size = 16.5) => (
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <View style={[row, { gap: 6, alignItems: 'center' }]}><T weight={size > 17 ? 'bold' : 'semi'} size={size} numberOfLines={1} style={{ flexShrink: 1, letterSpacing: tight(name, size * -0.03) }}>{name}</T>{badge}</View>
      <T muted size={14} numberOfLines={1}>{under}</T>
    </View>
  );
  const artistRow = (a: Artist, onRemove?: () => void, best?: boolean) => line('a' + a.id, () => openArtist(a), <RowPlace><Avatar name={a.name} uri={a.avatar || a.cover} size={58} /></RowPlace>,
    named(a.name, t('artistLabel'), a.verified || a.owner ? <VerifiedBadge page={a} tone={a.verified} size={best ? 18 : 14} owner={a.owner} /> : null, best ? 19 : 16.5),
    onRemove ? cross(onRemove) : best ? <Follow artist={a} /> : null);
  const trackRow = (track: Track, from: Track[], onRemove?: () => void) => line('t' + track.id, () => playTrack(track, from), <RowCover track={track} />,
    <Names title={track.title} under={catalog.artistOf(track).name} />,
    onRemove ? cross(onRemove) : <Press onPress={() => menu.open(track)} hitSlop={12} accessibilityLabel={t('more')}><Icon name="w-t-dots" size={23} /></Press>, { onLongPress: onRemove ? undefined : () => menu.open(track) });
  const personRow = (p: Person) => line('p' + p.id, () => { Keyboard.dismiss(); if (p.id === account.listener?.id) router.push('/profile'); else router.push({ pathname: '/person', params: { id: String(p.id) } }); }, <RowPlace><Avatar name={p.name} uri={p.avatar} size={58} /></RowPlace>,
    named(p.name, (p.username ? '@' + p.username + ' · ' : '') + t('listenerLabel'), p.verified ? <VerifiedBadge of={p} tone={p.verified} size={14} /> : null), undefined, { onPressIn: () => warmPerson(p.id, account.token) });
  const listRow = (l: (typeof lists)[number]) => line('l' + l.id, () => { Keyboard.dismiss(); router.push({ pathname: '/list/[id]', params: { id: String(l.id) } }); }, <PlaylistArt items={l.items} />, <Names title={l.name} under={t('playlistBy', { name: l.owner.name })} />);
  const wordRow = (word: string) => line('s' + word, () => { setChosen(word); setQuery(word); Keyboard.dismiss(); }, <View style={{ width: placeOf(58).width, alignItems: 'center' }}><Icon name="search-outline" size={22} color={colors.muted} /></View>,
    <T weight="medium" size={16} numberOfLines={1} style={{ flex: 1 }}>{word}</T>,
    <Press onPress={() => { setQuery(word + ' '); input.current?.focus(); }} hitSlop={10}><View style={{ transform: [{ rotate: rtl ? '45deg' : '-45deg' }] }}><Icon name="arrow-up-outline" size={20} color={colors.muted} /></View></Press>);
  // Artists, then the best songs; people and playlists arrive from the server a moment later, so they
  // come in under the first songs and never push the one you're about to tap.
  type Row = { key: string; track?: Track; person?: Person; list?: (typeof lists)[number]; artist?: Artist; best?: boolean; word?: string };
  const [tab, setTab] = useState<'top' | 'songs' | 'artists' | 'playlists'>('top');
  const faces: Row[] = people.map((p) => ({ key: 'p' + p.id, person: p }));
  const songs: Row[] = tracks.map((x) => ({ key: 't' + x.id, track: x }));
  const pages: Row[] = artistHits.map((a, i) => ({ key: 'a' + a.id, artist: a, best: !i }));
  const playlists: Row[] = lists.map((l) => ({ key: 'l' + l.id, list: l }));
  const rows: Row[] = tab === 'songs' ? songs : tab === 'playlists' ? playlists : tab === 'artists' ? [...(personFirst ? faces : []), ...pages.slice(0, 60), ...(personFirst ? [] : faces)] : [
    ...(personFirst ? faces.slice(0, 5) : []), ...pages.slice(0, 1), ...songs.slice(0, 4), ...pages.slice(1, 4), ...suggestions.map((w) => ({ key: 's' + w, word: w })), ...songs.slice(4, 8),
    ...(personFirst ? [] : faces.slice(0, 5)), ...playlists.slice(0, 4), ...songs.slice(8),
  ];
  // New words: the best answers are at the top again.
  useEffect(() => { list.current?.scrollToOffset({ offset: 0, animated: false }); }, [q]);

  const recentItems = recent
    .map((r) => (r.type === 'artist' ? { r, artist: catalog.artists.find((a) => a.id === r.id) } : { r, track: catalog.byId(r.id) }))
    .filter((x) => ('artist' in x ? x.artist : x.track));
  const remove = (r: Recent) => saveRecent(recent.filter((x) => !(x.type === r.type && x.id === r.id)));

  // Nothing looked for before: what everyone is playing.
  const [popular, setPopular] = useState<{ id: number }[]>(peek<{ tracks: { id: number }[] }>('/api/app/charts/top')?.tracks || []);
  useEffect(() => { api<{ tracks: { id: number }[] }>('/api/app/charts/top').then((r) => setPopular(r.tracks || [])).catch(() => {}); }, []);
  const everyone = popular.map((x) => catalog.byId(x.id)).filter((x): x is Track => Boolean(x)).slice(0, 20);
  const music = ofMusic(plainColors); const other = opposite(plainColors);
  useClockOver(other.dark);

  return (
    <Wearing colors={music}>
    <View style={{ flex: 1, backgroundColor: music.page }}>
      <Wearing colors={other}>
        <View style={{ paddingTop: insets.top + 1, paddingHorizontal: 16, paddingBottom: 14, backgroundColor: other.bg }}>
          <View style={[row, { gap: 11, alignItems: 'center' }]}>
            <FieldBox style={{ flex: 1 }}>
              <TextInput
                ref={input}
                autoFocus
                value={query}
                onChangeText={setQuery}
                placeholder={t('searchPrompt')}
                placeholderTextColor={other.muted}
                selectionColor={other.text}
                keyboardAppearance={colors.dark ? 'dark' : 'light'}
                style={{ flex: 1, minWidth: 0, height: 50, ...font.medium, fontSize: 16, color: other.text, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any}
                returnKeyType="search"
                onSubmitEditing={() => setChosen(query)}
                autoCorrect={false}
                autoCapitalize="none"
              />
              {query ? <Press onPress={() => { setQuery(''); input.current?.focus(); }} hitSlop={10} accessibilityLabel={t('clear')}><Icon name="close-circle" size={19} color={other.muted} /></Press> : null}
            </FieldBox>
            <Press onPress={() => { Keyboard.dismiss(); goBack(); }} hitSlop={8}><T weight="semi" size={16.5}>{t('cancel')}</T></Press>
          </View>
        </View>
        <Wave color={other.bg} crest={140} />
      </Wearing>

      {!q ? (
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingTop: 25, paddingBottom: insets.bottom + 140 }}>
          {recentItems.length ? (
            <Animated.View entering={appear}>
              <View style={[row, { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: SIDE, marginBottom: 6 }]}>
                <T weight="bold" size={22} style={{ letterSpacing: tight(t('recentWord'), -0.77) }}>{t('recentWord')}</T>
                <Press onPress={() => saveRecent([])} hitSlop={12} accessibilityLabel={t('clearRecentSearches')}><T weight="semi" size={15} muted>{t('clear')}</T></Press>
              </View>
              {recentItems.map((x) => ('artist' in x && x.artist
                ? artistRow(x.artist, () => remove(x.r))
                : 'track' in x && x.track ? trackRow(x.track, [x.track], () => remove(x.r)) : null))}
            </Animated.View>
          ) : looked && everyone.length ? (
            <Animated.View entering={appear}>
              <PartTitle title={t('trendingSongs')} />
              <View style={{ height: 6 }} />
              {everyone.map((x) => trackRow(x, everyone))}
            </Animated.View>
          ) : null}
        </ScrollView>
      ) : (
        <>
          <Tabs style={{ marginTop: 23, marginBottom: 9 }} on={tab} onPick={(k) => { setTab(k); list.current?.scrollToOffset({ offset: 0, animated: false }); }} items={[['top', t('topTab')], ['songs', t('songs')], ['artists', t('artistsChip')], ['playlists', t('playlists')]]} />
          <FlatList showsVerticalScrollIndicator={false} ref={list} style={{ flex: 1 }} data={rows} keyExtractor={(r) => r.key} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" initialNumToRender={12} maxToRenderPerBatch={10} windowSize={7}
            contentContainerStyle={{ paddingBottom: insets.bottom + 140 }}
            renderItem={({ item: r }) => (r.track ? trackRow(r.track, tracks) : r.person ? personRow(r.person) : r.list ? listRow(r.list) : r.artist ? artistRow(r.artist, undefined, r.best) : r.word ? wordRow(r.word) : null)}
            ListEmptyComponent={(
              <View style={{ alignItems: 'center', paddingTop: 40, paddingHorizontal: 30, gap: 8 }}>
                <T weight="bold" size={18} style={{ textAlign: 'center' }}>{t('noResultsFor', { q: query })}</T>
                <T muted size={14} style={{ textAlign: 'center' }}>{t('noResultsHint')}</T>
              </View>
            )} />
        </>
      )}
    </View>
    </Wearing>
  );
}

function Follow({ artist }: { artist: Artist }) {
  const { t, colors } = useSettings(); const account = useAccount(); const on = account.isFollowing(artist.id);
  return (
    <Press haptic onPress={() => (account.listener ? account.toggleFollow(artist.id) : router.push('/account'))} hitSlop={6} scaleTo={0.93} style={{ height: 36, borderRadius: 18, paddingHorizontal: 17, justifyContent: 'center', backgroundColor: on ? colors.raised : colors.solid }}>
      <T weight="semi" size={14.5} style={{ color: on ? colors.text : colors.solidText }}>{t(on ? 'followingBtn' : 'followBtn')}</T>
    </Press>
  );
}
