// Searching, like Spotify: the box at the top with Cancel, your recent searches while it is empty,
// then word suggestions and results (artists first, then frequencies) as you type.
import { warmPerson } from '../lib/social';
import AsyncStorage from '../lib/storage';
import { router, useLocalSearchParams } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaylistArt } from '../components/PlaylistArt';
import { useTrackMenu } from '../components/TrackMenu';
import { Avatar, Cover, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog, type Artist, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';

const RECENT_KEY = 'luka.recentSearches';
type Recent = { type: 'artist' | 'track'; id: number };

// Arabic and English written loosely: no marks, one form of alef / yaa / waw / taa marbuta,
// Arabic digits as 0-9, lower case, no symbols.
const normal = (text: string) => text.toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ئ/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه')
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  // Quote marks inside a word are part of it (Alsa"a, Alsa'a, Alsa”a → alsaa), not a space.
  .replace(/(\p{L})[’'`"“”‘´ʼ]+(?=\p{L})/gu, '$1')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
// "الماجد" and "ماجد" are the same word for searching.
const bare = (word: string) => (word.length > 4 && word.startsWith('ال') ? word.slice(2) : word);

// One slip allowed in longer words (a missing, extra or wrong letter): "رشد" still finds "راشد".
function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; let j = 0; let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

// The sound of a word in plain Latin consonants, the same for Arabic and English spellings:
// "مونا" / "Mona" → mn, "راشد" / "Rashed" → rshd, "بصماوي" / "Basmawi" → bsm, "mesqa3" / "مسقع" → msk.
const AR: Record<string, string> = { 'ا': '', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'th', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': '', 'غ': 'gh', 'ف': 'f', 'ق': 'k', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': '', 'ي': '', 'ء': '' };
const ARABIZI: Record<string, string> = { '2': '', '3': '', '5': 'kh', '6': 't', '7': 'h', '9': 's' };
function sound(word: string) {
  const w = bare(word);
  let out = [...w].map((c) => (c in AR ? AR[c] : c)).join('');
  if (/[a-z]/.test(out)) out = out.replace(/[235679]/g, (d) => ARABIZI[d] ?? d);
  return out.replace(/^al(?=.{3})/, '').replace(/[qg]/g, 'k').replace(/ph/g, 'f').replace(/[aeiouwy]/g, '').replace(/(.)\1+/g, '$1');
}

/** How well the typed words fit a text: 0 = no match, higher is better. */
function fit(text: string, tokens: string[], words: string[], sounds?: string[], wordSounds?: string[]) {
  let total = 0;
  for (const w of words) {
    const wb = bare(w);
    let best = 0;
    for (const tk of tokens) {
      const tb = bare(tk);
      if (tk === w || tb === wb) { best = 4; break; }
      if (tk.startsWith(w) || tb.startsWith(wb)) best = Math.max(best, 3);
      else if (tk.includes(w)) best = Math.max(best, 2);
      else if (w.length >= 3 && (near(wb, tb) || near(wb, tb.slice(0, wb.length)))) best = Math.max(best, 1);
    }
    if (!best && text.includes(w)) best = 2;
    // Written in the other alphabet, or spelled differently: compare how it sounds.
    if (!best && sounds && wordSounds) {
      const ws = wordSounds[words.indexOf(w)];
      // Only when the sound is long enough and covers most of the word (no "l" finding everything).
      if (ws && ws.length >= 3 && sounds.some((sd) => sd.startsWith(ws) && ws.length >= sd.length * 0.75)) best = 1;
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}

// The song's own name from a long title: "اسماعيل مبارك - شوق (فيديوكليب) | البوم شوق 2014" → "شوق".
// Splits on | and dashes, drops the parts that are only the artist's name, and the usual extras
// (live, concert, video clip, exclusive, years, brackets).
const EXTRA = /\b(official|music|video|clip|lyrics?|live|concert|audio|hd|4k|exclusive|cover|remix|version|session|feat|ft)\b|فيديو ?كليب|فيديوكليب|كليب|حصري[اًا]?|حصريا|حفل[هة]?|حفلة|جلس[هة]|موسم|البوم|النسخ[هة] الاصلي[هة]|اوديو|مباشر|لايف|كاريوكي|\b(19|20)\d\d\b/g;
function songNames(rawTitle: string, artistName: string) {
  const who = normal(artistName).split(' ').filter((w) => w.length > 2);
  const parts = rawTitle.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').split(/\s*[|｜]\s*|\s+[-–—]\s+|\.{2,}|\s*–\s*/);
  const out: string[] = [];
  for (const part of parts) {
    const n = normal(normal(part).replace(EXTRA, ' '));
    if (!n) continue;
    const ws = n.split(' ');
    // Only the artist's name (in either language): not the song.
    const plain = (w: string) => bare(w).replace(/^al(?=.{3})/, '');
    if (ws.filter((w) => w.length > 2).every((w) => who.some((x) => x === w || near(plain(x), plain(w))))) continue;
    out.push(n);
  }
  return out;
}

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
    tracks: catalog.tracks.map((x) => {
      const title = normal(x.title); const who = normal(catalog.artistOf(x).name);
      const tokens = (title + ' ' + who).split(' ');
      return { x, title, who, all: title + ' ' + who, tokens, titleTokens: title.split(' '), sounds: tokens.map(sound), names: songNames(x.title, catalog.artistOf(x).name) };
    }),
  }), [catalog]);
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
      const bonus = (top.has(e.x.artistId ?? -1) ? 20 : 0) + named + exactWord + (e.title.startsWith(q) ? 8 : 0) + (fit(e.title, e.titleTokens, words) ? 4 : 0) + yours;
      scored.push({ x: e.x, s: s + bonus });
    }
    return scored.sort((a, b) => b.s - a.s).slice(0, 80).map((e) => e.x);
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
            {!personFirst ? artists.map((a) => artistRow(a)) : null}
            {people.slice(0, 5).map((p) => (
              <Press key={'p' + p.id} onPressIn={() => warmPerson(p.id, account.token)} onPress={() => { Keyboard.dismiss(); if (p.id === account.listener?.id) router.push('/profile'); else router.push({ pathname: '/person', params: { id: String(p.id) } }); }} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 7 }]}>
                <Avatar name={p.name} uri={p.avatar} size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={[row, { gap: 5 }]}>
                    <T weight="medium" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>
                    {p.verified ? <VerifiedBadge size={13} /> : null}
                  </View>
                  <T muted size={13} numberOfLines={1}>{p.username ? '@' + p.username + ' · ' : ''}{t('listenerLabel')}</T>
                </View>
              </Press>
            ))}
            {personFirst ? artists.map((a) => artistRow(a)) : null}
            {lists.slice(0, 4).map((l) => (
              <Press key={'l' + l.id} onPress={() => { Keyboard.dismiss(); router.push({ pathname: '/list/[id]', params: { id: String(l.id) } }); }} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 7 }]}>
                <PlaylistArt items={l.items} size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="medium" size={16} numberOfLines={1}>{l.name}</T>
                  <T muted size={13} numberOfLines={1}>{t('playlistBy', { name: l.owner.name })}</T>
                </View>
              </Press>
            ))}
            {tracks.map((track) => trackRow(track, tracks))}
            {!artists.length && !tracks.length && !people.length && !lists.length ? (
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
