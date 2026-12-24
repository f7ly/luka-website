// Searching, like Spotify: the box at the top with Cancel, your recent searches while it is empty,
// then word suggestions and results (artists first, then frequencies) as you type.
import { warmPerson } from '../lib/social';
import AsyncStorage from '../lib/storage';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, ScrollView, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { appear } from '../lib/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaylistArt } from '../components/PlaylistArt';
import { useTrackMenu } from '../components/TrackMenu';
import { Avatar, Cover, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog, type Artist, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { bare, entryOf, fit, normal, sound } from '../lib/searchIndex';
import { useSettings } from '../lib/settings';

const RECENT_KEY = 'luka.recentSearches';
type Recent = { type: 'artist' | 'track'; id: number };

type Person = { id: number; name: string; username?: string; avatar: string; verified: boolean };

export default function Find() {
  const { t, colors, font, rtl } = useSettings();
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
  const [recent, setRecent] = useState<Recent[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(RECENT_KEY).then((saved) => { try { if (saved) setRecent(JSON.parse(saved)); } catch { /* ignore */ } });
  }, []);
  const saveRecent = (next: Recent[]) => { setRecent(next); AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {}); };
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

  const artistRow = (a: Artist, onRemove?: () => void) => (
    <Press key={'a' + a.id} onPress={() => openArtist(a)} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 7 }]}>
      <Avatar name={a.name} uri={a.avatar || a.cover} size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={[row, { gap: 5 }]}>
          <T weight="medium" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{a.name}</T>
          {a.verified || a.owner ? <VerifiedBadge tone={a.verified} size={13} owner={a.owner} /> : null}
        </View>
        <T muted size={13} numberOfLines={1}>{a.username ? '@' + a.username + ' · ' : ''}{t('artistLabel')}</T>
      </View>
      {onRemove ? <Press onPress={onRemove} hitSlop={10}><Icon name="close" size={20} color={colors.muted} /></Press> : null}
    </Press>
  );

  const trackRow = (track: Track, list: Track[], onRemove?: () => void) => {
    const liked = account.isLiked(track.id);
    const playing = player.current?.id === track.id;
    return (
      <Press key={'t' + track.id} onPress={() => playTrack(track, list)} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 7 }]}>
        <Cover uri={track.cover} ratio={track.coverRatio} size={52} radius={4} />
        <View style={{ flex: 1, gap: 2 }}>
          <T weight="medium" size={16} numberOfLines={1} style={playing ? { color: colors.text, fontWeight: '700' } : undefined}>{track.title}</T>
          <T muted size={13} numberOfLines={1}>{t('frequencyLabel') + ' • ' + catalog.artistOf(track).name}</T>
        </View>
        {onRemove ? (
          <Press onPress={onRemove} hitSlop={10}><Icon name="close" size={20} color={colors.muted} /></Press>
        ) : (
          <>
            <Press onPress={() => menu.open(track)} hitSlop={8}><Icon name="ellipsis-horizontal" size={20} color={colors.muted} /></Press>
            <Press haptic onPress={() => account.listener ? account.toggleLike(track.id) : router.push('/account')} hitSlop={8} scaleTo={0.8}>
              <Icon name={liked ? 'checkmark-circle' : 'add-circle-outline'} size={24} color={liked ? colors.text : colors.muted} />
            </Press>
          </>
        )}
      </Press>
    );
  };

  const personRow = (p: Person) => (
    <Press key={'p' + p.id} onPressIn={() => warmPerson(p.id, account.token)} onPress={() => { Keyboard.dismiss(); if (p.id === account.listener?.id) router.push('/profile'); else router.push({ pathname: '/person', params: { id: String(p.id) } }); }} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 7 }]}>
      <Avatar name={p.name} uri={p.avatar} size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={[row, { gap: 5 }]}>
          <T weight="medium" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>
          {p.verified ? <VerifiedBadge tone={p.verified} size={13} /> : null}
        </View>
        <T muted size={13} numberOfLines={1}>{p.username ? '@' + p.username + ' · ' : ''}{t('listenerLabel')}</T>
      </View>
    </Press>
  );
  const listRow = (l: (typeof lists)[number]) => (
    <Press key={'l' + l.id} onPress={() => { Keyboard.dismiss(); router.push({ pathname: '/list/[id]', params: { id: String(l.id) } }); }} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 7 }]}>
      <PlaylistArt items={l.items} size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <T weight="medium" size={16} numberOfLines={1}>{l.name}</T>
        <T muted size={13} numberOfLines={1}>{t('playlistBy', { name: l.owner.name })}</T>
      </View>
    </Press>
  );
  // Artists, then the best songs; people and playlists arrive from the server a moment later, so they
  // come in under the first songs and never push the one you're about to tap.
  type Row = { key: string; track?: Track; person?: Person; list?: (typeof lists)[number]; artist?: Artist };
  const faces: Row[] = people.slice(0, 5).map((p) => ({ key: 'p' + p.id, person: p }));
  const songs: Row[] = tracks.map((x) => ({ key: 't' + x.id, track: x }));
  const rows: Row[] = [
    ...(personFirst ? faces : []), ...artists.map((a) => ({ key: 'a' + a.id, artist: a })), ...songs.slice(0, 8),
    ...(personFirst ? [] : faces), ...lists.slice(0, 4).map((l) => ({ key: 'l' + l.id, list: l })), ...songs.slice(8),
  ];
  // New words: the best answers are at the top again.
  useEffect(() => { list.current?.scrollToOffset({ offset: 0, animated: false }); }, [q]);

  const recentItems = recent
    .map((r) => (r.type === 'artist' ? { r, artist: catalog.artists.find((a) => a.id === r.id) } : { r, track: catalog.byId(r.id) }))
    .filter((x) => ('artist' in x ? x.artist : x.track));
  const remove = (r: Recent) => saveRecent(recent.filter((x) => !(x.type === r.type && x.id === r.id)));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 6 }}>
      <View style={[row, { gap: 10, paddingHorizontal: 12, paddingBottom: 8 }]}>
        <View style={[row, { flex: 1, gap: 8, height: 40, borderRadius: 8, paddingHorizontal: 10, backgroundColor: colors.raised }]}>
          <Icon name="search-outline" size={18} color={colors.muted} />
          <TextInput
            ref={input}
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder={t('searchPrompt')}
            placeholderTextColor={colors.muted}
            style={{ flex: 1, fontFamily: font.medium, fontSize: 15, color: colors.text, textAlign: rtl ? 'right' : 'left' }}
            returnKeyType="search"
            onSubmitEditing={() => setChosen(query)}
            autoCorrect={false}
            autoCapitalize="none"
          />
          {query ? <Press onPress={() => { setQuery(''); input.current?.focus(); }} hitSlop={10}><Icon name="close-circle" size={18} color={colors.muted} /></Press> : null}
        </View>
        <Press onPress={() => { Keyboard.dismiss(); router.back(); }} hitSlop={8}>
          <T weight="medium" size={15}>{t('cancel')}</T>
        </Press>
      </View>

      {!q ? (
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + 140 }}>
          {recentItems.length ? (
            <Animated.View entering={appear}>
              <T weight="bold" size={18} style={{ paddingHorizontal: 16, marginTop: 10, marginBottom: 6 }}>{t('recentSearches')}</T>
              {recentItems.map((x) => ('artist' in x && x.artist
                ? artistRow(x.artist, () => remove(x.r))
                : 'track' in x && x.track ? trackRow(x.track, [x.track], () => remove(x.r)) : null))}
              <Press onPress={() => saveRecent([])} scaleTo={0.95} style={{ alignSelf: 'center', marginTop: 16, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: colors.faint }}>
                <T weight="bold" size={13}>{t('clearRecentSearches')}</T>
              </Press>
            </Animated.View>
          ) : (
            <View style={{ alignItems: 'center', paddingTop: 80, paddingHorizontal: 30, gap: 8 }}>
              <T weight="bold" size={20} style={{ textAlign: 'center' }}>{t('searchEmptyTitle')}</T>
              <T muted size={14} style={{ textAlign: 'center' }}>{t('searchEmptyHint')}</T>
            </View>
          )}
        </ScrollView>
      ) : (
        <FlatList showsVerticalScrollIndicator={false} ref={list} data={rows} keyExtractor={(r) => r.key} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" initialNumToRender={12} maxToRenderPerBatch={10} windowSize={7}
          contentContainerStyle={{ paddingBottom: insets.bottom + 140 }}
          renderItem={({ item: r }) => (r.track ? trackRow(r.track, tracks) : r.person ? personRow(r.person) : r.list ? listRow(r.list) : r.artist ? artistRow(r.artist) : null)}
          ListHeaderComponent={suggestions.length ? (
            <View>
            {suggestions.map((word) => (
              <Press key={'s' + word} onPress={() => { setChosen(word); setQuery(word); Keyboard.dismiss(); }} scaleTo={0.98} style={[row, { gap: 14, paddingHorizontal: 16, paddingVertical: 9 }]}>
                <Icon name="search-outline" size={18} color={colors.muted} />
                <T size={15} numberOfLines={1} style={{ flex: 1 }}>{word}</T>
                <Press onPress={() => { setQuery(word + ' '); input.current?.focus(); }} hitSlop={10}><View style={{ transform: [{ rotate: rtl ? '45deg' : '-45deg' }] }}><Icon name="arrow-up-outline" size={18} color={colors.muted} /></View></Press>
              </Press>
            ))}
              <View style={{ height: 8 }} />
            </View>
          ) : null}
          ListEmptyComponent={(
            <View style={{ alignItems: 'center', paddingTop: 60, paddingHorizontal: 30, gap: 8 }}>
              <T weight="bold" size={18} style={{ textAlign: 'center' }}>{t('noResultsFor', { q: query })}</T>
              <T muted size={14} style={{ textAlign: 'center' }}>{t('noResultsHint')}</T>
            </View>
          )} />
      )}
    </View>
  );
}
