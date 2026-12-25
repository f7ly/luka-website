// The phone's photos and videos inside the app, like TikTok's upload screen: Recents (or another
// album) at the top, All / Videos / Photos / Drafts, a grid with each video's length, tap to pick
// (several photos make a slideshow; a video goes alone), then Next.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeOut, SlideInUp, SlideOutUp } from 'react-native-reanimated';
import { Icon, Press, T } from '../components/ui';
import { MenuSheet, toast } from '../components/WaveSheets';
import { useSettings } from '../lib/settings';
import { handOver, handOverDraft, listDrafts, removeDraft, type Draft, type Media } from '../lib/waveDraft';
import { clock, MAX_WAVE_SECONDS } from '../lib/waves';
import { pageTurns } from '../lib/waveEdit';
import { HEAVY_LABEL, heavyBuzz, photoFor, trimVideo } from '../lib/videoShrink';

type Tab = 'all' | 'video' | 'photo' | 'live' | 'drafts';
type Album = { id: string; title: string; assetCount: number };
// The newest picture of each album, for its place in the list.
const faces = new Map<string, string>();
function AlbumFace({ id }: { id: string }) {
  const ML = require('expo-media-library/legacy');
  const [uri, setUri] = useState(faces.get(id) || '');
  useEffect(() => { if (faces.has(id)) return; let on = true; ML.getAssetsAsync({ first: 1, album: id || undefined, mediaType: ['photo', 'video'], sortBy: [[ML.SortBy.creationTime, false]] }).then((p: any) => { const u = p.assets?.[0]?.uri || ''; faces.set(id, u); if (on) setUri(u); }).catch(() => {}); return () => { on = false; }; }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Image source={uri ? { uri } : null} style={{ width: 62, height: 62, borderRadius: 9, backgroundColor: 'rgba(128,128,128,0.25)' }} contentFit="cover" />;
}
const MAX_PHOTOS = 35;

export default function WaveGallery() {
  const params = useLocalSearchParams<{ stitch?: string; sound?: string; caption?: string; tab?: string; from?: string; replyTo?: string; replyName?: string; replyText?: string; replyAvatar?: string }>();
  // Opened from the camera it goes back to it (which carries on to the editor); from anywhere else
  // (drafts on your profile, or no camera allowed) it goes to the editor itself.
  const onward = () => { if (params.from === 'camera') { router.back(); return; } const { tab: _t, from: _f, ...rest } = params; router.replace({ pathname: '/wave-post', params: rest as any }); };
  const ML = require('expo-media-library/legacy');
  const { t, colors, lang } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = Math.floor(width / 3);
  const [perm, askPerm] = ML.usePermissions({ granularPermissions: ['photo', 'video'] });
  const [tab, setTab] = useState<Tab>(params.tab === 'drafts' ? 'drafts' : 'all');
  const [albums, setAlbums] = useState<Album[]>([]);
  const [album, setAlbum] = useState<Album | null>(null);
  const [albumsOpen, setAlbumsOpen] = useState(false);
  const [assets, setAssets] = useState<any[]>([]);
  const [after, setAfter] = useState<string | undefined>();
  const [more, setMore] = useState(true);
  const [chosen, setChosen] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>([]);

  useEffect(() => { if (perm && !perm.granted && perm.canAskAgain) askPerm(); }, [perm?.granted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { listDrafts().then(setDrafts); }, []);
  useEffect(() => {
    if (!perm?.granted) return;
    ML.getAlbumsAsync({ includeSmartAlbums: true }).then((list: Album[]) => setAlbums(list.filter((a) => a.assetCount > 0).sort((a, b) => b.assetCount - a.assetCount))).catch(() => {});
  }, [perm?.granted]); // eslint-disable-line react-hooks/exhaustive-deps

  const turns = useRef(pageTurns()).current;
  const load = useCallback(async (fresh: boolean) => {
    if (!perm?.granted || tab === 'drafts') return;
    const mine = turns.begin(fresh); if (!mine) return;
    try {
      const page = await ML.getAssetsAsync({
        first: 90, after: fresh ? undefined : after, album: album?.id,
        mediaType: tab === 'video' ? ['video'] : tab === 'photo' || tab === 'live' ? ['photo'] : ['photo', 'video'], ...(tab === 'live' ? { mediaSubtypes: ['livePhoto'] } : {}),
        sortBy: [[ML.SortBy.creationTime, false]],
      });
      if (!turns.now(mine)) return;
      setAssets((list) => (fresh ? page.assets : [...list, ...page.assets]));
      if (fresh && !album && tab === 'all') setTotal(page.totalCount || 0);
      setAfter(page.endCursor); setMore(page.hasNextPage);
    } catch { if (turns.now(mine)) setMore(false); } finally { turns.end(mine); }
  }, [perm?.granted, tab, album?.id, after]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAssets([]); setAfter(undefined); setMore(true); load(true); }, [perm?.granted, tab, album?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const [total, setTotal] = useState(0);
  // Scrolling fast through years: the day you're at, by the edge.
  const [day, setDay] = useState('');
  const dayOff = useRef<ReturnType<typeof setTimeout> | null>(null);
  const list = useRef<any[]>([]); list.current = assets;
  useEffect(() => () => { if (dayOff.current) clearTimeout(dayOff.current); }, []);
  const scrolled = (e: any) => {
    const { contentOffset, velocity } = e.nativeEvent; const at = list.current[Math.max(0, Math.floor((contentOffset.y + size) / size) * 3)];
    if (!at?.creationTime || contentOffset.y < size || Math.abs(velocity?.y ?? 1) < 0.4) return;
    const d = new Date(at.creationTime); setDay(d.toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn-ca-gregory' : 'en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }));
    if (dayOff.current) clearTimeout(dayOff.current); dayOff.current = setTimeout(() => setDay(''), 900);
  };
  const [multi, setMulti] = useState(true);
  // Any quality goes in (4K, 120 fps, a long one): the phone makes it 1080p (and trims it to a
  // minute) as it's picked once more, then it goes on to the editor.
  // Over 48MB: the tile goes dim with its size on it, no message. Longer than a minute: straight to the trimmer.
  const [heavy, setHeavy] = useState<Record<string, true>>({});
  const throughTrimmer = (_why: 'long') => trimVideo(MAX_WAVE_SECONDS, (v) => {
    handOver([{ uri: v.uri, type: 'video', width: v.width, height: v.height, duration: v.duration }]);
    onward();
  }, () => toast(t('convertFailed')));
  const pick = (a: any) => {
    if (heavy[a.id]) { heavyBuzz(); return; }
    // Select multiple off: one tap takes that photo or video straight to the editor, like TikTok.
    if (!multi && tab !== 'drafts') { if (a.mediaType === 'video' && a.duration > MAX_WAVE_SECONDS + 1) { throughTrimmer('long'); return; } setChosen([a]); next([a]); return; }
    const isVideo = a.mediaType === 'video';
    const at = chosen.findIndex((x) => x.id === a.id);
    if (at >= 0) { setChosen(chosen.filter((x) => x.id !== a.id)); return; }
    if (isVideo) {
      if (a.duration > MAX_WAVE_SECONDS + 1) { throughTrimmer('long'); return; }
      setChosen([a]); return;
    }
    const photos = chosen.filter((x) => x.mediaType !== 'video');
    if (photos.length >= MAX_PHOTOS) return;
    setChosen([...photos, a]);
  };

  // Straight on, all of them in one picture, or turning on the beat of the sound.
  const next = async (list: any[] = chosen, how: '' | 'layout' | 'cut' = '') => {
    if (!list.length || busy) return;
    setBusy(true);
    try {
      const media: Media[] = [];
      for (const a of list) {
        const info = await ML.getAssetInfoAsync(a, { shouldDownloadFromNetwork: true });
        const uri = String(info.localUri || a.uri).split('#')[0];
        if (a.mediaType === 'video') {
          // Sharper than 1080p or too heavy to go up as it is: converted by the phone first.
          if ((a.duration || 0) > MAX_WAVE_SECONDS + 1) { setBusy(false); throughTrimmer('long'); return; }
          media.push({ uri, type: 'video', width: a.width, height: a.height, duration: a.duration || 0 });
        } else {
          // Up to 4K on its longest side.
          let out = { uri, width: a.width, height: a.height };
          try { out = await photoFor(uri, a.width, a.height); } catch { /* sent as it is */ }
          media.push({ uri: out.uri, type: 'photo', width: out.width, height: out.height, duration: 0 });
        }
      }
      handOver(media, how === 'cut' ? { motion: 'zoom', pace: 1 } : null);
      if (how === 'layout') { const { tab: _t, from: _f, ...rest } = params; router.push({ pathname: '/wave-layout' as any, params: rest as any }); setBusy(false); return; }
      onward();
    } catch (problem: any) { toast(problem?.message || t('somethingWrong')); }
    setBusy(false);
  };

  const openDraft = (d: Draft) => { handOverDraft(d); onward(); };
  const [dropping, setDropping] = useState<Draft | null>(null);
  const dropDraft = (d: Draft) => setDropping(d);

  const header = (
    <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg }}>
      <Press onPress={() => router.back()} hitSlop={10} style={{ width: 40 }}><Icon name="close" size={28} /></Press>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Press onPress={() => setAlbumsOpen((x) => !x)} scaleTo={0.96} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, maxWidth: '100%', paddingHorizontal: 15, borderRadius: 18, backgroundColor: colors.raised }}>
          <T weight="bold" size={15.5} numberOfLines={1} style={{ flexShrink: 1 }}>{album ? album.title : t('galleryRecents')}</T>
          <Icon name={albumsOpen ? 'chevron-up' : 'chevron-down'} size={15} />
        </Press>
      </View>
      <View style={{ width: 40 }} />
    </View>
  );
  const tabs: [Tab, string][] = [['all', t('all')], ['video', t('videos')], ['photo', t('photos')], ['live', t('livePhotos')], ['drafts', t('drafts')]];

  if (perm && !perm.granted) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {header}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 30 }}>
          <Icon name="images-outline" size={48} />
          <T weight="bold" size={16} style={{ textAlign: 'center' }}>{t('videoAccess')}</T>
          <Press onPress={() => (perm.canAskAgain ? askPerm() : Linking.openSettings())} style={{ paddingHorizontal: 22, height: 44, borderRadius: 22, backgroundColor: colors.brand, justifyContent: 'center' }}>
            <T weight="bold" style={{ color: '#fff' }}>{t('allowAccess')}</T>
          </Press>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {header}
      <View style={{ borderBottomWidth: 0.5, borderColor: colors.line }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between', paddingHorizontal: 8 }}>
          {tabs.map(([k, label]) => (
            <Pressable key={k} onPress={() => { setTab(k); setAlbumsOpen(false); }} style={{ alignItems: 'center', paddingHorizontal: 13, paddingVertical: 11, borderBottomWidth: 2, borderColor: tab === k ? colors.text : 'transparent' }}>
              <T weight="bold" size={14.5} muted={tab !== k}>{label}{k === 'drafts' && drafts.length ? ` (${drafts.length})` : ''}</T>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <View style={{ flex: 1, overflow: 'hidden' }}>
      {tab === 'drafts' ? (
        <FlatList showsVerticalScrollIndicator={false} data={drafts} keyExtractor={(d) => d.id} numColumns={3}
          ListEmptyComponent={<T muted style={{ textAlign: 'center', marginTop: 60 }}>{t('noDrafts')}</T>}
          renderItem={({ item }) => (
            <Pressable onPress={() => openDraft(item)} onLongPress={() => dropDraft(item)} style={{ width: size, height: size * 1.33, padding: 0.5 }}>
              <Image source={{ uri: item.cover || item.media[0]?.uri }} style={{ flex: 1, backgroundColor: '#111' }} contentFit="cover" />
              <View style={{ position: 'absolute', left: 6, bottom: 6, paddingHorizontal: 6, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.55)' }}>
                <T size={11} weight="bold" style={{ color: '#fff' }}>{t('draft')}</T>
              </View>
            </Pressable>
          )} />
      ) : (
        <FlatList showsVerticalScrollIndicator={false} data={assets} keyExtractor={(a) => a.id} numColumns={3} onEndReached={() => { if (more) load(false); }} onEndReachedThreshold={0.6} onScroll={scrolled} scrollEventThrottle={60} removeClippedSubviews
          contentContainerStyle={{ paddingBottom: (multi && chosen.length ? (chosen.length > 1 ? 198 : 150) : 84) + insets.bottom }}
          ListEmptyComponent={more ? <ActivityIndicator style={{ marginTop: 60 }} /> : <T muted style={{ textAlign: 'center', marginTop: 60 }}>{t('nothingHere')}</T>}
          renderItem={({ item }) => {
            const n = chosen.findIndex((x) => x.id === item.id);
            return (
              <Pressable onPress={() => pick(item)} style={{ width: size, height: size, padding: 0.5 }}>
                <Image source={{ uri: item.uri }} style={{ flex: 1, backgroundColor: '#111', opacity: heavy[item.id] ? 0.4 : 1 }} contentFit="cover" recyclingKey={item.id} />
                {heavy[item.id] ? <T weight="bold" size={11} style={{ position: 'absolute', left: 6, bottom: 5, color: '#fff' }}>{HEAVY_LABEL}</T> : null}
                {n >= 0 ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.25)' }} /> : null}
                <View style={{ display: multi ? 'flex' : 'none', position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#fff', backgroundColor: n >= 0 ? colors.brand : 'rgba(0,0,0,0.22)', alignItems: 'center', justifyContent: 'center' }}>
                  {n >= 0 ? <T weight="bold" size={12} style={{ color: '#fff' }}>{n + 1}</T> : null}
                </View>
                {item.mediaType === 'video' ? (
                  <T weight="bold" size={12} style={{ position: 'absolute', right: 6, bottom: 5, color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{clock(Math.round(item.duration || 0))}</T>
                ) : null}
              </Pressable>
            );
          }} />
      )}
      {tab !== 'drafts' ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 10, paddingTop: 10, paddingHorizontal: 14, backgroundColor: colors.bg, borderTopWidth: 0.5, borderColor: colors.faint, gap: 10 }}>
          {multi && chosen.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {chosen.map((a) => (
                <Pressable key={a.id} onPress={() => pick(a)}>
                  <Image source={{ uri: a.uri }} style={{ width: 56, height: 56, borderRadius: 8 }} contentFit="cover" />
                  <View style={{ position: 'absolute', top: 3, right: 3, width: 17, height: 17, borderRadius: 9, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={11} color="#fff" /></View>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          {multi && chosen.length > 1 && chosen.every((a) => a.mediaType !== 'video') ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {([...(chosen.length <= 6 ? [['grid-outline', t('layoutWord'), 'layout']] : []), ['flash-outline', 'AutoCut', 'cut']] as [any, string, 'layout' | 'cut'][]).map(([icon, label, how]) => <Press key={how} onPress={() => next(chosen, how)} disabled={busy} style={{ flex: 1, height: 38, borderRadius: 19, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised }}><Icon name={icon} size={16} /><T weight="bold" size={13.5}>{label}</T></Press>)}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {/* Like TikTok: Select multiple on the left, Next on the right. */}
            <Pressable onPress={() => { setMulti((m) => !m); setChosen([]); }} hitSlop={8} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name={multi ? 'checkmark-circle' : 'ellipse-outline'} size={23} color={multi ? colors.brandInk : colors.muted} />
              <T weight="medium" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{t('selectMultiple')}</T>
            </Pressable>
            {multi ? (
              <Press onPress={() => next()} disabled={busy || !chosen.length} style={{ flex: 1, height: 46, borderRadius: 23, backgroundColor: chosen.length ? colors.brand : colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                {busy ? <ActivityIndicator color="#fff" /> : <T weight="bold" size={15.5} style={{ color: chosen.length ? '#fff' : colors.muted }}>{t('next')}{chosen.length > 1 ? ` (${chosen.length})` : ''}</T>}
              </Press>
            ) : busy ? <ActivityIndicator /> : null}
          </View>
        </View>
      ) : null}
      {day && tab !== 'drafts' && !albumsOpen ? <Animated.View pointerEvents="none" entering={FadeIn.duration(120)} exiting={FadeOut.duration(200)} style={{ position: 'absolute', right: 14, bottom: insets.bottom + 96, height: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: 'center', backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}><T weight="bold" size={13.5} style={{ color: '#111' }}>{day}</T></Animated.View> : null}
      {/* The albums come down over the pictures, each with its newest one and how many there are. */}
      {albumsOpen ? (
        <Animated.View entering={SlideInUp.duration(240)} exiting={SlideOutUp.duration(200)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg }}>
          <FlatList showsVerticalScrollIndicator={false} data={[{ id: '', title: t('galleryRecents'), assetCount: total } as Album, ...albums]} keyExtractor={(a) => a.id || 'recents'} contentContainerStyle={{ paddingVertical: 8, paddingBottom: insets.bottom + 20 }}
            renderItem={({ item: a }) => (
              <Press onPress={() => { setAlbum(a.id ? a : null); setAlbumsOpen(false); if (tab === 'drafts') setTab('all'); }} scaleTo={0.985} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 6, gap: 13 }}>
                <AlbumFace id={a.id} />
                <View style={{ flex: 1, gap: 3, alignItems: 'flex-start' }}><T weight="bold" size={15.5} numberOfLines={1}>{a.title}</T>{a.assetCount ? <T muted size={13.5}>{a.assetCount.toLocaleString('en-US')}</T> : null}</View>
                {(album?.id || '') === a.id ? <Icon name="checkmark" size={20} color={colors.brandInk} /> : null}
              </Press>
            )} />
        </Animated.View>
      ) : null}
      </View>
      <MenuSheet open={Boolean(dropping)} onClose={() => setDropping(null)} title={t('deleteDraft')} items={dropping ? [{ icon: 'trash-outline', label: t('delete'), danger: true, onPress: async () => { await removeDraft(dropping.id); setDrafts(await listDrafts()); } }] : []} />
    </View>
  );
}
