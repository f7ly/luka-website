// The phone's photos and videos inside the app, laid out like TikTok's upload screen: a sheet over the camera with
// Recents (or another album) at the top, All / Videos / Photos / Live Photos / Drafts, and the pictures with the
// newest at the bottom, older ones going up. Tap to pick (several photos make a slideshow; a video goes alone).
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeOut, SlideInUp, SlideOutUp, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Icon, Press, T } from '../components/ui';
import { MenuSheet, toast } from '../components/WaveSheets';
import { useSettings } from '../lib/settings';
import { carryOn, giveMore, handOver, handOverDraft, listDrafts, removeDraft, type Draft, type Media } from '../lib/waveDraft';
import { MOST_FILES } from '../lib/clipFiles';
import { MAX_WAVE_SECONDS } from '../lib/waves';
import { pageTurns } from '../lib/waveEdit';
import { albumsNow, readAlbums, readPhotos, type PhoneAlbum as Album } from '../lib/phonePhotos';
import { HEAVY_LABEL, heavyBuzz, photoFor, trimVideo } from '../lib/videoShrink';

type Tab = 'all' | 'video' | 'photo' | 'live' | 'drafts';
// The newest picture of each album, read once the page opens so the list is whole when it's pulled down.
const faces = new Map<string, string>();
async function readFaces(ML: any, ids: string[], changed: () => void) {
  const line = [...ids];
  const one = async () => {
    for (let id = line.shift(); id !== undefined; id = line.shift()) {
      try {
        const p = await readPhotos(ML, { first: 1, album: id });
        const uri = p.assets?.[0]?.uri || ''; if (faces.get(id) !== uri) { faces.set(id, uri); changed(); }
      } catch { /* a plain square in its place */ }
    }
  };
  await Promise.all([one(), one(), one(), one()]);
}
const MAX_PHOTOS = 35;
/** 00:05, 02:31. */
const long = (s: number) => { const n = Math.round(s || 0); return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); };

export default function WaveGallery() {
  const params = useLocalSearchParams<{ /** For the video being edited: more of them (`add`), or one in another's place (`replace`). */ more?: string; stitch?: string; sound?: string; caption?: string; tab?: string; from?: string; replyTo?: string; replyName?: string; replyText?: string; replyAvatar?: string }>();
  // The editor comes in over it from the side, and back from there it's here as it was, what was chosen still chosen.
  const onward = (picked = false) => { const { tab: _t, from: _f, ...rest } = params; router.push({ pathname: '/wave-post', params: { ...rest, ...(picked ? { from: 'gallery' } : {}) } as any }); };
  const adding = params.more === 'add' || params.more === 'replace';
  const ML = require('expo-media-library/legacy');
  const { t, colors, lang, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = Math.floor(width / 3);
  const [perm, askPerm] = ML.usePermissions({ granularPermissions: ['photo', 'video'] });
  const [tab, setTab] = useState<Tab>(params.tab === 'drafts' ? 'drafts' : 'all');
  const [albums, setAlbums] = useState<Album[]>(albumsNow);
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
    readAlbums(ML).then((list) => {
      if (!here.current) return; setAlbums(list);
      // Drawn a few at a time, not once for each picture.
      let soon: ReturnType<typeof setTimeout> | null = null; const changed = () => { if (!soon) soon = setTimeout(() => { soon = null; if (here.current) setSeen((n) => n + 1); }, 80); };
      return readFaces(ML, ['', ...list.map((a) => a.id)], changed);
    }).catch(() => {});
  }, [perm?.granted]); // eslint-disable-line react-hooks/exhaustive-deps

  const here = useRef(true); useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const [, setSeen] = useState(0);
  const turns = useRef(pageTurns()).current; const from = useRef('');
  const load = useCallback(async (fresh: boolean) => {
    if (!perm?.granted || tab === 'drafts') return;
    const mine = turns.begin(fresh); if (!mine) return;
    try {
      const page = await readPhotos(ML, {
        first: 90, after: fresh ? undefined : after, album: album?.id, from: fresh ? undefined : from.current,
        mediaType: tab === 'video' ? ['video'] : tab === 'photo' || tab === 'live' ? ['photo'] : ['photo', 'video'], ...(tab === 'live' ? { mediaSubtypes: ['livePhoto'] } : {}),
      });
      if (!turns.now(mine)) return;
      from.current = page.from;
      setAssets((list) => (fresh ? page.assets : [...list, ...page.assets]));
      if (fresh && !album && tab === 'all') setTotal(page.totalCount || 0);
      setCount(page.totalCount || 0);
      setAfter(page.endCursor); setMore(page.hasNextPage);
    } catch { if (turns.now(mine)) setMore(false); } finally { turns.end(mine); }
  }, [perm?.granted, tab, album?.id, after]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAssets([]); setCount(0); setAfter(undefined); setMore(true); load(true); }, [perm?.granted, tab, album?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const [total, setTotal] = useState(0); const [count, setCount] = useState(0);
  // Oldest first across each row, the newest last at the very bottom (the bottom row may be short), like the phone's own.
  const rows = useMemo(() => {
    const out: any[][] = []; const first = count % 3 || 3;
    for (let i = 0, n = first; i < assets.length; i += n, n = i ? 3 : first) out.push(assets.slice(i, i + (i ? 3 : first)).reverse());
    return out;
  }, [assets, count]);
  // Scrolling through years: the day you're at, on a handle that says how far back you are.
  const [day, setDay] = useState('');
  const dayOff = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shown = useRef<any[][]>([]); shown.current = rows;
  const handle = useSharedValue(0); const slid = useAnimatedStyle(() => ({ transform: [{ translateY: -handle.value }] }));
  useEffect(() => () => { if (dayOff.current) clearTimeout(dayOff.current); }, []);
  const scrolled = (e: any) => {
    const { contentOffset, layoutMeasurement } = e.nativeEvent; const y = Math.max(0, contentOffset.y);
    const at = shown.current[Math.min(shown.current.length - 1, Math.floor((y + layoutMeasurement.height / 2) / size))]?.[0];
    if (!at?.creationTime || y < 4) return;
    handle.value = Math.min(1, y / Math.max(1, Math.ceil(count / 3) * size - layoutMeasurement.height)) * Math.max(0, layoutMeasurement.height - 56);
    const d = new Date(at.creationTime); const place = lang === 'ar' ? 'ar-u-nu-latn-ca-gregory' : 'en-US'; const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const ago = Math.round((midnight(new Date()) - midnight(d)) / 864e5);
    setDay(ago <= 0 ? t('todayWord') : ago === 1 ? t('yesterdayWord') : ago < 7 ? d.toLocaleDateString(place, { weekday: 'long' }) : d.toLocaleDateString(place, { month: 'short', day: 'numeric', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }));
    if (dayOff.current) clearTimeout(dayOff.current); dayOff.current = setTimeout(() => setDay(''), 1100);
  };
  // Straight on, or all of them in one picture (photos only, up to six).
  const photosOnly = chosen.length > 0 && chosen.every((a) => a.mediaType !== 'video'); const canLay = photosOnly && chosen.length > 1 && chosen.length <= 6;
  const [lay, setLay] = useState(false); useEffect(() => { if (!canLay) setLay(false); }, [canLay]);
  const [multi, setMulti] = useState(params.more !== 'replace');
  // Any quality goes in (4K, 120 fps, a long one): the phone makes it 1080p (and trims it to a
  // minute) as it's picked once more, then it goes on to the editor.
  // Over 48MB: the tile goes dim with its size on it, no message. Longer than a minute: straight to the trimmer.
  const [heavy, setHeavy] = useState<Record<string, true>>({});
  const throughTrimmer = (_why: 'long') => trimVideo(MAX_WAVE_SECONDS, (v) => {
    const media: Media[] = [{ uri: v.uri, type: 'video', width: v.width, height: v.height, duration: v.duration }];
    if (adding) { giveMore(media); router.back(); return; }
    handOver(media); onward();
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
      setChosen(adding ? [...chosen, a].slice(0, MOST_FILES - 1) : [a]); return;
    }
    if (adding) { setChosen([...chosen, a].slice(0, MOST_FILES - 1)); return; }
    const photos = chosen.filter((x) => x.mediaType !== 'video');
    if (photos.length >= MAX_PHOTOS) return;
    setChosen([...photos, a]);
  };

  // Straight on, all of them in one picture, or turning on the beat of the sound.
  const next = async (list: any[] = chosen, how: '' | 'layout' | 'cut' = '') => {
    if (!list.length || busy) return;
    const as = how + ':' + list.map((a) => a.id).join(',');
    if (!adding && how !== 'layout' && carryOn(as)) { onward(true); return; }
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
      if (adding) { giveMore(media); router.back(); return; }
      handOver(media, how === 'cut' ? { motion: 'zoom', pace: 1 } : null);
      if (how === 'layout') { const { tab: _t, from: _f, ...rest } = params; router.push({ pathname: '/wave-layout' as any, params: rest as any }); setBusy(false); return; }
      onward(true);
    } catch (problem: any) { toast(problem?.message || t('somethingWrong')); }
    setBusy(false);
  };

  const openDraft = (d: Draft) => { handOverDraft(d); onward(); };
  const [dropping, setDropping] = useState<Draft | null>(null);
  const dropDraft = (d: Draft) => setDropping(d);

  const sheet = { flex: 1, marginTop: insets.top, borderTopLeftRadius: 12, borderTopRightRadius: 12, overflow: 'hidden' as const, backgroundColor: colors.bg };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const header = (
    <View style={{ height: 50, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center' }}>
      <Press onPress={() => router.back()} hitSlop={10} accessibilityLabel={t('closeWord')} style={{ width: 40, alignItems: rtl ? 'flex-end' : 'flex-start' }}><Icon name="close" size={27} /></Press>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Press onPress={() => setAlbumsOpen((x) => !x)} disabled={!perm?.granted} scaleTo={0.96} style={{ flexDirection: dir, alignItems: 'center', gap: 5, height: 34, maxWidth: '100%', paddingHorizontal: 15, borderRadius: 17, backgroundColor: colors.raised }}>
          <T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{album ? album.title : t('galleryRecents')}</T>
          <Icon name={albumsOpen ? 'chevron-up' : 'chevron-down'} size={14} />
        </Press>
      </View>
      <View style={{ width: 40 }} />
    </View>
  );
  const tabs: [Tab, string][] = [['all', t('all')], ['video', t('videos')], ['photo', t('photos')], ['live', t('livePhotos')], ...(adding ? [] : [['drafts', t('drafts')] as [Tab, string]])];

  if (perm && !perm.granted) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}><View style={sheet}>
        {header}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 30 }}>
          <Icon name="images-outline" size={48} />
          <T weight="bold" size={16} style={{ textAlign: 'center' }}>{t('videoAccess')}</T>
          <Press onPress={() => (perm.canAskAgain ? askPerm() : Linking.openSettings())} style={{ paddingHorizontal: 22, height: 44, borderRadius: 22, backgroundColor: colors.brand, justifyContent: 'center' }}>
            <T weight="bold" style={{ color: colors.brandText }}>{t('allowAccess')}</T>
          </Press>
        </View>
      </View></View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}><View style={sheet}>
      {header}
      <View style={{ borderBottomWidth: 0.5, borderColor: colors.line }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, flexDirection: dir, paddingHorizontal: 6 }}>
          {tabs.map(([k, label]) => (
            <Pressable key={k} onPress={() => { setTab(k); setAlbumsOpen(false); }} style={{ alignItems: 'center', justifyContent: 'center', height: 41, paddingHorizontal: 13, borderBottomWidth: 2, borderColor: tab === k ? colors.text : 'transparent' }}>
              <T weight={tab === k ? 'bold' : 'medium'} size={14.5} muted={tab !== k}>{label}{k === 'drafts' && drafts.length ? ` (${drafts.length})` : ''}</T>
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
        <View style={{ flex: 1 }}>
        <FlatList key={tab + (album?.id || '')} inverted showsVerticalScrollIndicator={false} data={rows} keyExtractor={(r) => r[r.length - 1].id} getItemLayout={(_, i) => ({ length: size, offset: size * i, index: i })}
          onEndReached={() => { if (more) load(false); }} onEndReachedThreshold={1.5} onScroll={scrolled} scrollEventThrottle={32} windowSize={9} contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }}
          ListEmptyComponent={more ? <ActivityIndicator style={{ marginBottom: 60 }} /> : <T muted style={{ textAlign: 'center', marginBottom: 60 }}>{t('nothingHere')}</T>}
          renderItem={({ item: row }) => (
            <View style={{ flexDirection: 'row', height: size }}>
              {row.map((item) => {
                const n = chosen.findIndex((x) => x.id === item.id);
                return (
                  <Pressable key={item.id} onPress={() => pick(item)} style={{ width: size, height: size, padding: 0.5 }}>
                    <Image source={{ uri: item.uri }} style={{ flex: 1, backgroundColor: colors.raised, opacity: heavy[item.id] ? 0.4 : 1 }} contentFit="cover" recyclingKey={item.id} />
                    {heavy[item.id] ? <T weight="bold" size={11} style={{ position: 'absolute', left: 6, bottom: 5, color: '#fff' }}>{HEAVY_LABEL}</T> : null}
                    {multi ? (
                      <View style={{ position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, borderWidth: n >= 0 ? 0 : 1.5, borderColor: '#fff', backgroundColor: n >= 0 ? colors.brand : 'rgba(0,0,0,0.2)', alignItems: 'center', justifyContent: 'center' }}>
                        {n >= 0 ? <T weight="bold" size={12.5} style={{ color: colors.brandText }}>{n + 1}</T> : null}
                      </View>
                    ) : null}
                    {item.mediaType === 'video' ? <T weight="medium" size={12} style={{ position: 'absolute', right: 6, bottom: 4, color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{long(item.duration)}</T> : null}
                  </Pressable>
                );
              })}
            </View>
          )} />
        {day && !albumsOpen ? (
          <Animated.View pointerEvents="none" entering={FadeIn.duration(120)} exiting={FadeOut.duration(200)} style={[{ position: 'absolute', right: 3, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 5 }, slid]}>
            <View style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', backgroundColor: '#fff', boxShadow: '0 1px 5px rgba(0,0,0,0.25)' }}><T weight="medium" size={14} style={{ color: '#161823' }}>{day}</T></View>
            <View style={{ width: 3, height: 32, borderRadius: 2, backgroundColor: '#fff' }} />
          </Animated.View>
        ) : null}
        </View>
      )}
      {tab !== 'drafts' ? (
        <View style={{ paddingBottom: insets.bottom + 8, paddingTop: 10, paddingHorizontal: 11, gap: 10 }}>
          {multi && chosen.length ? (
            <>
              {adding ? null : <Pressable onPress={() => setLay((x) => !x)} disabled={!canLay} hitSlop={6} style={{ flexDirection: dir, alignItems: 'center', gap: 6, height: 24, opacity: canLay ? 1 : 0.45 }}>
                <Icon name={lay ? 'checkmark-circle' : 'ellipse-outline'} size={19} color={lay ? colors.brandInk : colors.text} />
                <T weight="medium" size={14.5}>{t('useLayout')}</T>
              </Pressable>}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, flexDirection: dir, gap: 8 }}>
                {chosen.map((a) => (
                  <Pressable key={a.id} onPress={() => pick(a)} accessibilityLabel={t('delete')}>
                    <Image source={{ uri: a.uri }} style={{ width: 62, height: 62, borderRadius: 6 }} contentFit="cover" />
                    <View style={{ position: 'absolute', top: 0, right: 0, width: 20, height: 20, borderTopRightRadius: 6, borderBottomLeftRadius: 6, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={13} color="#fff" /></View>
                    {a.mediaType === 'video' ? <T weight="medium" size={11} style={{ position: 'absolute', right: 4, bottom: 2, color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{long(a.duration)}</T> : null}
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : null}
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 8, height: 44 }}>
            {adding ? null : multi && chosen.length ? (
              <Press onPress={() => next(chosen, 'cut')} disabled={busy || !photosOnly} style={{ flex: 1, height: 44, borderRadius: 22, flexDirection: dir, gap: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised }}>
                <Icon name="film-outline" size={18} color={photosOnly ? colors.text : colors.muted} /><T weight="bold" size={15} style={{ color: photosOnly ? colors.text : colors.muted }}>AutoCut</T>
              </Press>
            ) : (
              <Pressable onPress={() => { setMulti((m) => !m); setChosen([]); }} hitSlop={8} style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 7 }}>
                <Icon name={multi ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={multi ? colors.brandInk : colors.muted} />
                <T weight="medium" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{t('selectMultiple')}</T>
              </Pressable>
            )}
            {multi ? (
              <Press onPress={() => next(chosen, lay ? 'layout' : '')} disabled={busy || !chosen.length} style={{ flex: 1, height: 44, borderRadius: 22, backgroundColor: chosen.length ? colors.brand : colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                {busy ? <ActivityIndicator color={colors.brandText} /> : <T weight="bold" size={15} style={{ color: chosen.length ? colors.brandText : colors.muted, opacity: chosen.length ? 1 : 0.6 }}>{t('next')}{chosen.length > 1 ? ` (${chosen.length})` : ''}</T>}
              </Press>
            ) : busy ? <ActivityIndicator /> : null}
          </View>
        </View>
      ) : null}
      {/* The albums come down over the pictures, each with its newest one and how many there are. */}
      {albumsOpen ? (
        <Animated.View entering={SlideInUp.duration(240)} exiting={SlideOutUp.duration(200)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg }}>
          <FlatList showsVerticalScrollIndicator={false} data={[{ id: '', title: t('galleryRecents'), assetCount: total } as Album, ...albums]} initialNumToRender={12} keyExtractor={(a) => a.id || 'recents'} contentContainerStyle={{ paddingVertical: 8, paddingBottom: insets.bottom + 20 }}
            renderItem={({ item: a }) => (
              <Press onPress={() => { setAlbum(a.id ? a : null); setAlbumsOpen(false); if (tab === 'drafts') setTab('all'); }} scaleTo={0.985} style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 5, gap: 13 }}>
                <Image source={faces.get(a.id) ? { uri: faces.get(a.id) } : null} style={{ width: 62, height: 62, borderRadius: 9, backgroundColor: colors.raised }} contentFit="cover" recyclingKey={a.id || 'recents'} />
                <View style={{ flex: 1, gap: 3, alignItems: rtl ? 'flex-end' : 'flex-start' }}><T weight="bold" size={15.5} numberOfLines={1}>{a.title}</T>{a.assetCount ? <T muted size={13.5}>{a.assetCount.toLocaleString('en-US')}</T> : null}</View>
                {(album?.id || '') === a.id ? <Icon name="checkmark" size={20} color={colors.brandInk} /> : null}
              </Press>
            )} />
        </Animated.View>
      ) : null}
      </View>
      <MenuSheet open={Boolean(dropping)} onClose={() => setDropping(null)} title={t('deleteDraft')} items={dropping ? [{ icon: 'trash-outline', label: t('delete'), danger: true, onPress: async () => { await removeDraft(dropping.id); setDrafts(await listDrafts()); } }] : []} />
    </View></View>
  );
}
