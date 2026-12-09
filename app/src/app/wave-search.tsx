// Search in Waves, like TikTok's: before typing, Discover (trending hashtags with their waves, and
// the top waves this week); while typing, tabs for Top, Accounts, Sounds, Hashtags and Waves.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Cover, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { WaveTiles } from '../components/WaveGrid';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { short, type Wave } from '../lib/waves';

type Person = { id: number; artistId?: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean };
type Found = { people: Person[]; tags: { tag: string; count: number }[]; waves: Wave[] };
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
  const [q, setQ] = useState('');
  // Your recent searches (on this phone), like TikTok: tap one to search again, × to remove it.
  const [history, setHistory] = useState<string[]>([]);
  useEffect(() => { AsyncStorage.getItem(HISTORY).then((v) => setHistory(JSON.parse(v || '[]'))).catch(() => {}); }, []);
  const keep = (list: string[]) => { setHistory(list); AsyncStorage.setItem(HISTORY, JSON.stringify(list)).catch(() => {}); };
  const remember = () => { const n = q.trim(); if (n) keep([n, ...history.filter((x) => x !== n)].slice(0, 12)); };
  const [tab, setTab] = useState<Tab>('top');
  const [found, setFound] = useState<Found | null>(null);
  const [discover, setDiscover] = useState<Discover | null>(peek<Discover>('/api/app/w/discover', account.token) || null);
  useEffect(() => { api<Discover>('/api/app/w/discover', { token: account.token }).then(setDiscover).catch(() => {}); }, [account.token]);
  useEffect(() => {
    const n = q.trim();
    if (!n) { setFound(null); return; }
    const timer = setTimeout(() => { api<Found>(`/api/app/w/search?q=${encodeURIComponent(n)}`, { token: account.token }).then(setFound).catch(() => {}); }, 200);
    return () => clearTimeout(timer);
  }, [q, account.token]);
  const sounds = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return [];
    return catalog.tracks.filter((x) => x.audioUrl && (x.title + ' ' + catalog.artistOf(x).name).toLowerCase().includes(n)).slice(0, 30);
  }, [q, catalog.tracks]); // eslint-disable-line react-hooks/exhaustive-deps

  const openPerson = (p: Person) => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } });
  const personRow = (p: Person) => (
    <Press key={(p.artistId ? 'a' : 'p') + (p.artistId || p.id)} onPress={() => openPerson(p)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <Avatar name={p.name} uri={p.avatar || undefined} size={52} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge size={13} owner={p.owner} /> : null}</View>
        {p.username ? <T muted size={13}>@{p.username}</T> : null}
      </View>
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
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center', gap: 8 }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <View style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.raised }}>
          <Icon name="search" size={17} color={colors.muted} />
          <TextInput value={q} onChangeText={setQ} onSubmitEditing={remember} onBlur={remember} autoFocus placeholder={t('searchWaves')} placeholderTextColor={colors.faint} autoCapitalize="none" returnKeyType="search"
            style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto', outlineStyle: 'none' } as any} />
          {q ? <Press onPress={() => setQ('')} hitSlop={8}><Icon name="close-circle" size={17} color={colors.muted} /></Press> : null}
        </View>
      </View>
      {q.trim() ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 8, borderBottomWidth: 0.5, borderBottomColor: colors.line }} contentContainerStyle={{ paddingHorizontal: 12, gap: 20, flexDirection: dir }}>
            {tabs.map(([k, label]) => (
              <Press key={k} onPress={() => setTab(k)} style={{ paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: tab === k ? colors.text : 'transparent' }}>
                <T weight="bold" size={15} muted={tab !== k}>{label}</T>
              </Press>
            ))}
          </ScrollView>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
            <View style={{ paddingHorizontal: 16 }}>
              {tab === 'top' ? <>
                {(found?.people || []).slice(0, 3).map(personRow)}
                {sounds.slice(0, 2).map(soundRow)}
                {(found?.tags || []).slice(0, 2).map(tagRow)}
              </> : null}
              {tab === 'accounts' ? (found?.people || []).map(personRow) : null}
              {tab === 'sounds' ? sounds.map(soundRow) : null}
              {tab === 'tags' ? (found?.tags || []).map(tagRow) : null}
            </View>
            {(tab === 'top' || tab === 'waves') && found?.waves.length ? <View style={{ marginTop: 10 }}><WaveTiles waves={found.waves} list="" width={width} /></View> : null}
          </ScrollView>
        </>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 40, paddingTop: 12, gap: 22 }}>
          {history.length ? (
            <View style={{ paddingHorizontal: 16 }}>
              {history.map((h) => (
                <Press key={h} onPress={() => setQ(h)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 9 }}>
                  <Icon name="time-outline" size={18} color={colors.muted} />
                  <T size={15} numberOfLines={1} style={{ flex: 1 }}>{h}</T>
                  <Press onPress={() => keep(history.filter((x) => x !== h))} hitSlop={10}><Icon name="close" size={16} color={colors.muted} /></Press>
                </Press>
              ))}
              {history.length > 2 ? <Press onPress={() => keep([])} style={{ alignSelf: 'center', paddingVertical: 6 }}><T muted weight="bold" size={13}>{t('clearAll')}</T></Press> : null}
            </View>
          ) : null}
          {(discover?.tags || []).map((g) => (
            <View key={g.tag} style={{ gap: 8 }}>
              <Press onPress={() => router.push({ pathname: '/wave-tag', params: { tag: g.tag } })} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 16 }}>
                <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={16}>#</T></View>
                <View style={{ flex: 1 }}><T weight="bold" size={15}>{g.tag}</T><T muted size={12}>{t('trending')}</T></View>
                <T muted size={12}>{short(g.count)} ›</T>
              </Press>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 4, flexDirection: dir }}>
                {g.waves.map((w) => (
                  <Press key={w.id} onPress={() => router.push({ pathname: '/wave', params: { id: String(w.id), list: `tag:${g.tag}` } })} style={{ width: 110, height: 150, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.raised }}>
                    {w.poster ? <Image source={{ uri: w.poster }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
                  </Press>
                ))}
              </ScrollView>
            </View>
          ))}
          {discover?.top.length ? (
            <View style={{ gap: 10 }}>
              <T weight="bold" size={18} style={{ paddingHorizontal: 16 }}>{t('topThisWeek')}</T>
              <WaveTiles waves={discover.top} list="" width={width} />
            </View>
          ) : null}
          {discover && !discover.tags.length && !discover.top.length ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noWavesYet')}</T> : null}
        </ScrollView>
      )}
    </View>
  );
}
