// Searching, like Spotify: the box at the top with Cancel, your recent searches while it is empty,
// then word suggestions and results (artists first, then frequencies) as you type.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTrackMenu } from '../components/TrackMenu';
import { Avatar, Cover, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { useCatalog, type Artist, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';

const RECENT_KEY = 'luka.recentSearches';
type Recent = { type: 'artist' | 'track'; id: number };

// Arabic and English written loosely: no marks, one form of alef / yaa / taa marbuta, lower case.
const normal = (text: string) => text.toLowerCase()
  .replace(/[ً-ْـ]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

export default function Find() {
  const { t, colors, font, rtl } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const player = usePlayer();
  const menu = useTrackMenu();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const input = useRef<any>(null);
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<Recent[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(RECENT_KEY).then((saved) => { try { if (saved) setRecent(JSON.parse(saved)); } catch { /* ignore */ } });
  }, []);
  const saveRecent = (next: Recent[]) => { setRecent(next); AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {}); };
  const remember = (item: Recent) => saveRecent([item, ...recent.filter((x) => !(x.type === item.type && x.id === item.id))].slice(0, 20));

  // Typing stays smooth: the search itself runs a beat behind the keyboard.
  const q = normal(useDeferredValue(query));
  const words = q ? q.split(' ') : [];
  // Everything is made searchable once, not on every key press (this is what made typing stick).
  const index = useMemo(() => ({
    artists: catalog.artists.map((a) => ({ a, name: normal(a.name) })),
    tracks: catalog.tracks.map((x) => { const title = normal(x.title); const who = normal(catalog.artistOf(x).name); return { x, title, who, all: title + ' ' + who }; }),
  }), [catalog]);
  const has = (text: string) => words.every((w) => text.includes(w));
  const artistHits = useMemo(() => {
    if (!q) return [];
    return index.artists.filter((e) => has(e.name))
      .sort((a, b) => Number(!a.name.startsWith(q)) - Number(!b.name.startsWith(q)) || a.name.length - b.name.length)
      .map((e) => e.a);
  }, [q, index]); // eslint-disable-line react-hooks/exhaustive-deps
  const artists = artistHits.slice(0, 4);
  const tracks = useMemo(() => {
    if (!q) return [];
    // Ranking, like Spotify: the matching artist's own songs first (when you typed an artist's name),
    // then titles that start with what you typed, then any title or artist that contains it.
    const top = new Set(artistHits.slice(0, 1).map((a) => a.id));
    const score = (e: (typeof index.tracks)[number]) => (top.has(e.x.artistId ?? -1) ? 0 : e.title.startsWith(q) ? 1 : has(e.title) ? 2 : 3);
    return index.tracks.filter((e) => has(e.all)).sort((a, b) => score(a) - score(b)).slice(0, 40).map((e) => e.x);
  }, [q, index, artistHits]); // eslint-disable-line react-hooks/exhaustive-deps
  // Word suggestions under the box: names and titles that begin with (or contain) what you typed.
  const suggestions = useMemo(() => {
    if (!q) return [];
    // Matched loosely, shown as written.
    const found = new Map<string, { text: string; score: number }>();
    const add = (n: string, text: string) => {
      if (!n.includes(q) || n === q) return;
      const was = found.get(n);
      found.set(n, { text: was?.text ?? text.replace(/\s+/g, ' ').trim(), score: (was?.score ?? 0) + (n.startsWith(q) ? 2 : 1) });
    };
    index.artists.forEach((e) => add(e.name, e.a.name));
    for (let i = 0; i < index.tracks.length && found.size < 60; i++) add(index.tracks[i].title, index.tracks[i].x.title);
    return [...found.values()].sort((a, b) => b.score - a.score || a.text.length - b.text.length).slice(0, 5).map((w) => w.text);
  }, [q, index]);

  const openArtist = (a: Artist) => { remember({ type: 'artist', id: a.id }); Keyboard.dismiss(); router.push({ pathname: '/artist', params: { id: String(a.id) } }); };
  const playTrack = (track: Track, list: Track[]) => { remember({ type: 'track', id: track.id }); Keyboard.dismiss(); player.playList(list, track.id); };

  const artistRow = (a: Artist, onRemove?: () => void) => (
    <Press key={'a' + a.id} onPress={() => openArtist(a)} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 7 }]}>
      <Avatar name={a.name} uri={a.avatar || a.cover} size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={[row, { gap: 5 }]}>
          <T weight="medium" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{a.name}</T>
          {a.verified || a.owner ? <VerifiedBadge size={13} owner={a.owner} /> : null}
        </View>
        <T muted size={13}>{t('artistLabel')}</T>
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
            autoCorrect={false}
            autoCapitalize="none"
          />
          {query ? <Press onPress={() => { setQuery(''); input.current?.focus(); }} hitSlop={10}><Icon name="close-circle" size={18} color={colors.muted} /></Press> : null}
        </View>
        <Press onPress={() => { Keyboard.dismiss(); router.back(); }} hitSlop={8}>
          <T weight="medium" size={15}>{t('cancel')}</T>
        </Press>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + 140 }}>
        {!q ? (
          recentItems.length ? (
            <Animated.View entering={FadeIn.duration(300)}>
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
          )
        ) : (
          <Animated.View key="results" entering={FadeIn.duration(250)}>
            {suggestions.map((word) => (
              <Press key={'s' + word} onPress={() => setQuery(word)} scaleTo={0.98} style={[row, { gap: 14, paddingHorizontal: 16, paddingVertical: 9 }]}>
                <Icon name="search-outline" size={18} color={colors.muted} />
                <T size={15} numberOfLines={1} style={{ flex: 1 }}>{word}</T>
                <Press onPress={() => setQuery(word)} hitSlop={10}><View style={{ transform: [{ rotate: rtl ? '45deg' : '-45deg' }] }}><Icon name="arrow-up-outline" size={18} color={colors.muted} /></View></Press>
              </Press>
            ))}
            {suggestions.length ? <View style={{ height: 8 }} /> : null}
            {artists.map((a) => artistRow(a))}
            {tracks.map((track) => trackRow(track, tracks))}
            {!artists.length && !tracks.length ? (
              <View style={{ alignItems: 'center', paddingTop: 60, paddingHorizontal: 30, gap: 8 }}>
                <T weight="bold" size={18} style={{ textAlign: 'center' }}>{t('noResultsFor', { q: query })}</T>
                <T muted size={14} style={{ textAlign: 'center' }}>{t('noResultsHint')}</T>
              </View>
            ) : null}
          </Animated.View>
        )}
      </ScrollView>
    </View>
  );
}
