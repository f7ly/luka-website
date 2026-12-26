// The phone's photos and videos inside the app: Recents (or another album) at the top, All / Videos / Photos / Live /
// Drafts, and the pictures with the newest first; today's stand under their own name. Tap to pick (several photos make a
// slideshow; a video goes alone); what's picked waits in the bar at the foot.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, FlatList, Linking, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { goBack } from '../lib/goBack';
import { MainButton, Pills } from '../components/kit';
import { Icon, Press, T } from '../components/ui';
import { MenuSheet, toast } from '../components/WaveSheets';
import { useSettings } from '../lib/settings';
import { carryOn, giveMore, handOver, handOverDraft, listDrafts, removeDraft, type Draft, type Media } from '../lib/waveDraft';
import { MOST_FILES } from '../lib/clipFiles';
import { clock, MAX_WAVE_SECONDS } from '../lib/waves';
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
const GAP = 6, PAD = 14, TITLE = 52, BREAK = 14; // between the pictures, at the sides, over today's, and after them
const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();

export default function WaveGallery() {
  const params = useLocalSearchParams<{ /** For the video being edited: more of them (`add`), or one in another's place (`replace`). */ more?: string; stitch?: string; sound?: string; caption?: string; tab?: string; from?: string; replyTo?: string; replyName?: string; replyText?: string; replyAvatar?: string }>();
  // The editor comes in over it from the side, and back from there it's here as it was, what was chosen still chosen.
  const onward = (picked = false) => { const { tab: _t, from: _f, ...rest } = params; router.push({ pathname: '/wave-post', params: { ...rest, ...(picked ? { from: 'gallery' } : {}) } as any }); };
  const adding = params.more === 'add' || params.more === 'replace';
  const ML = require('expo-media-library/legacy');
  const { t, colors, lang, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const size = Math.floor(((width - PAD * 2 - GAP * 2) / 3) * 10) / 10; const step = size + GAP;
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
  // Today's first (the ones saved today, whenever they were taken), then the rest carry on with no more names.
  const { rows, today } = useMemo(() => {
    const from = midnight(new Date()); let n = 0; while (n < assets.length && Math.max(assets[n].creationTime || 0, assets[n].modificationTime || 0) >= from) n++;
    const out: any[][] = []; for (let i = 0; i < n; i += 3) out.push(assets.slice(i, Math.min(n, i + 3))); for (let i = n; i < assets.length; i += 3) out.push(assets.slice(i, i + 3));
    return { rows: out, today: assets.slice(0, n) };
  }, [assets]);
  const lines = Math.ceil(today.length / 3); const head = today.length ? TITLE : 10; const topOf = (i: number) => head + step * i + (lines && i >= lines ? BREAK : 0);
  // Scrolling through years: the day you're at, on a handle that says how far back you are.
  const [day, setDay] = useState('');
  const dayOff = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shown = useRef<any[][]>([]); shown.current = rows;
  const handle = useSharedValue(0); const slid = useAnimatedStyle(() => ({ transform: [{ translateY: handle.value }] }));
  useEffect(() => () => { if (dayOff.current) clearTimeout(dayOff.current); }, []);
  const scrolled = (e: any) => {
    const { contentOffset, layoutMeasurement } = e.nativeEvent; const y = Math.max(0, contentOffset.y);
    const at = shown.current[Math.min(shown.current.length - 1, Math.max(0, Math.floor((y - head + layoutMeasurement.height / 2) / step)))]?.[0];
    if (!at?.creationTime || y < 4) return;
    handle.value = Math.min(1, y / Math.max(1, Math.ceil(count / 3) * step - layoutMeasurement.height)) * Math.max(0, layoutMeasurement.height - insets.bottom - 170);
    const d = new Date(at.creationTime); const place = lang === 'ar' ? 'ar-u-nu-latn-ca-gregory' : 'en-US';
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
    if (adding) { giveMore(media); goBack(); return; }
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

  // Everything from today at once, as many as a wave takes (photos, unless the video being edited takes both).
  const wanted = (adding ? today.filter((a) => !heavy[a.id] && !(a.mediaType === 'video' && a.duration > MAX_WAVE_SECONDS + 1)).slice(0, MOST_FILES - 1) : today.filter((a) => a.mediaType !== 'video').slice(0, MAX_PHOTOS)); const allIn = wanted.length > 0 && wanted.every((a) => chosen.some((x) => x.id === a.id));
  const takeAll = () => { setMulti(true); setChosen(allIn ? [] : wanted); };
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
      if (adding) { giveMore(media); goBack(); return; }
      handOver(media, how === 'cut' ? { motion: 'zoom', pace: 1 } : null);
      if (how === 'layout') { const { tab: _t, from: _f, ...rest } = params; router.push({ pathname: '/wave-layout' as any, params: rest as any }); setBusy(false); return; }
      onward(true);
    } catch (problem: any) { toast(problem?.message || t('somethingWrong')); }
    setBusy(false);
  };

  const openDraft = (d: Draft) => { handOverDraft(d); onward(); };
  const [dropping, setDropping] = useState<Draft | null>(null);
  const dropDraft = (d: Draft) => setDropping(d);

  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const round = (icon: any, label: string, onPress: () => void, on = false) => <Press onPress={onPress} hitSlop={8} scaleTo={0.93} accessibilityLabel={label} accessibilityState={{ selected: on }} style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.solid : colors.raised }}><Icon name={icon} size={21} color={on ? colors.solidText : colors.text} /></Press>;
  const header = (
    <View style={{ height: 58, paddingTop: 8, paddingHorizontal: 16, gap: 10, flexDirection: dir, alignItems: 'flex-start' }}>
      {round('w-close-b', t('closeWord'), () => goBack())}
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Press onPress={() => setAlbumsOpen((x) => !x)} disabled={!perm?.granted} scaleTo={0.96} style={{ flexDirection: dir, alignItems: 'center', gap: 7, height: 42, maxWidth: '100%', paddingHorizontal: 17, borderRadius: 21, backgroundColor: colors.raised }}>
          <T weight="semi" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{album ? album.title : t('galleryRecents')}</T>
          <Icon name={albumsOpen ? 'w-up' : 'w-down'} size={19} />
        </Press>
      </View>
      {params.more === 'replace' || !perm?.granted || tab === 'drafts' ? <View style={{ width: 42 }} /> : round('w-copy', t('selectMultiple'), () => { setMulti((m) => !m); setChosen([]); }, multi)}
    </View>
  );
  const tabs: [Tab, string][] = [['all', t('all')], ['video', t('videos')], ['photo', t('photos')], ['live', t('livePhotos')], ...(adding ? [] : [['drafts', t('drafts')] as [Tab, string]])];

  if (perm && !perm.granted) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.page }}>
        {header}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 30 }}>
          <Icon name="w-photo" size={46} />
          <T weight="bold" size={17} style={{ textAlign: 'center' }}>{t('videoAccess')}</T>
          <MainButton label={t('allowAccess')} onPress={() => (perm.canAskAgain ? askPerm() : Linking.openSettings())} style={{ paddingHorizontal: 28 }} />
        </View>
      </View>
    );
  }

  const bar = tab !== 'drafts' && multi && chosen.length > 0; const foot = Math.max(insets.bottom - 6, 14);
  const pill = (icon: any, label: string, onPress: () => void, on: boolean) => <Press key={label} onPress={onPress} disabled={busy} scaleTo={0.95} accessibilityLabel={label} accessibilityState={{ selected: on }} style={{ height: 38, borderRadius: 19, paddingHorizontal: 15, gap: 7, flexDirection: dir, alignItems: 'center', backgroundColor: on ? colors.solid : colors.raised }}><Icon name={icon} size={18} color={on ? colors.solidText : colors.text} /><T weight="semi" size={14.5} style={{ color: on ? colors.solidText : colors.text }}>{label}</T></Press>;
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.page }}>
      {header}
      <Pills items={tabs.map(([key, label]) => ({ key, label: key === 'drafts' && drafts.length ? label + ' ' + drafts.length : label }))} value={tab} onPick={(k) => { setTab(k); setAlbumsOpen(false); }} pad={16} style={{ flexGrow: 0, height: 44 }} />
      <View style={{ flex: 1, overflow: 'hidden' }}>
      {tab === 'drafts' ? (
        <FlatList showsVerticalScrollIndicator={false} data={drafts} keyExtractor={(d) => d.id} numColumns={3}
          ListEmptyComponent={<T muted style={{ textAlign: 'center', marginTop: 60 }}>{t('noDrafts')}</T>}
          columnWrapperStyle={{ gap: GAP, paddingHorizontal: PAD, flexDirection: dir }} contentContainerStyle={{ gap: GAP, paddingTop: 10, paddingBottom: insets.bottom + 20 }}
          renderItem={({ item }) => (
            <Pressable onPress={() => openDraft(item)} onLongPress={() => dropDraft(item)} style={{ width: size, height: size * 1.33, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.raised }}>
              <Image source={{ uri: item.cover || item.media[0]?.uri }} style={{ flex: 1 }} contentFit="cover" />
              <View style={{ position: 'absolute', left: 7, bottom: 7, height: 22, paddingHorizontal: 8, borderRadius: 11, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.62)' }}><T size={12} weight="semi" style={{ color: '#fff' }}>{t('draft')}</T></View>
            </Pressable>
          )} />
      ) : (
        <View style={{ flex: 1 }}>
        <FlatList key={tab + (album?.id || '')} showsVerticalScrollIndicator={false} data={rows} keyExtractor={(r) => r[0].id} getItemLayout={(_, i) => ({ length: step + (lines && i === lines - 1 ? BREAK : 0), offset: topOf(i), index: i })}
          onEndReached={() => { if (more) load(false); }} onEndReachedThreshold={1.5} onScroll={scrolled} scrollEventThrottle={32} windowSize={9} contentContainerStyle={{ paddingBottom: insets.bottom + (bar ? 170 : 20) }}
          ListHeaderComponent={<View style={{ height: head, paddingHorizontal: PAD + 4, paddingTop: 6, flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>{today.length ? <><T weight="bold" size={19} style={{ letterSpacing: -0.5 }}>{t('todayWord')}</T>{params.more !== 'replace' && wanted.length ? <Press onPress={takeAll} hitSlop={12}><T muted size={14}>{t(allIn ? 'deselectAll' : 'selectAll')}</T></Press> : null}</> : null}</View>}
          ListEmptyComponent={more ? <ActivityIndicator color={colors.muted} style={{ marginTop: 60 }} /> : <T muted style={{ textAlign: 'center', marginTop: 60 }}>{t('nothingHere')}</T>}
          renderItem={({ item: row, index }) => (
            <View style={{ flexDirection: dir, height: size, gap: GAP, paddingHorizontal: PAD, marginBottom: GAP + (lines && index === lines - 1 ? BREAK : 0) }}>
              {row.map((item) => {
                const n = chosen.findIndex((x) => x.id === item.id);
                return (
                  <Pressable key={item.id} onPress={() => pick(item)} accessibilityState={{ selected: n >= 0 }} style={{ width: size, height: size, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.raised }}>
                    <Image source={{ uri: item.uri }} style={{ flex: 1, opacity: heavy[item.id] ? 0.4 : 1 }} contentFit="cover" recyclingKey={item.id} />
                    {n >= 0 && multi ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.3)' }} /> : null}
                    {multi ? (
                      <View style={{ position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 13, borderWidth: n >= 0 ? 0 : 2, borderColor: '#fff', backgroundColor: n >= 0 ? colors.over : 'rgba(0,0,0,0.22)', alignItems: 'center', justifyContent: 'center' }}>
                        {n >= 0 ? <T weight="bold" size={14} maxFontSizeMultiplier={1.1} style={{ color: colors.overText }}>{n + 1}</T> : null}
                      </View>
                    ) : null}
                    {heavy[item.id] || item.mediaType === 'video' ? <View style={{ position: 'absolute', left: 7, bottom: 7, height: 22, paddingHorizontal: 8, borderRadius: 11, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.62)' }}><T weight="semi" size={12} maxFontSizeMultiplier={1.15} style={{ color: '#fff' }}>{heavy[item.id] ? HEAVY_LABEL : clock(item.duration)}</T></View> : null}
                  </Pressable>
                );
              })}
            </View>
          )} />
        {day && !albumsOpen ? (
          <Animated.View pointerEvents="none" entering={FadeIn.duration(120)} exiting={FadeOut.duration(200)} style={[{ position: 'absolute', right: 5, top: 8, flexDirection: 'row', alignItems: 'center', gap: 5 }, slid]}>
            <View style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', backgroundColor: colors.solid, boxShadow: '0 1px 5px rgba(0,0,0,0.25)' }}><T weight="semi" size={14} style={{ color: colors.solidText }}>{day}</T></View>
            <View style={{ width: 3, height: 32, borderRadius: 2, backgroundColor: colors.solid }} />
          </Animated.View>
        ) : null}
        </View>
      )}
      {bar ? <LinearGradient pointerEvents="none" colors={[colors.page + '00', colors.page]} locations={[0, 0.75]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: foot + (photosOnly && !adding ? 168 : 122) }} /> : null}
      {bar ? (
        <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} pointerEvents="box-none" style={{ position: 'absolute', left: 14, right: 14, bottom: foot, gap: 10 }}>
          {photosOnly && !adding ? <View style={{ flexDirection: dir, gap: 8, justifyContent: 'center' }}>
            {canLay ? pill('w-layout', t('useLayout'), () => setLay((x) => !x), lay) : null}{pill('w-video', 'AutoCut', () => next(chosen, 'cut'), false)}
          </View> : null}
          <View style={{ height: 74, borderRadius: 37, paddingHorizontal: 12, gap: 10, flexDirection: dir, alignItems: 'center', backgroundColor: colors.sheet, boxShadow: colors.dark ? undefined : '0 4px 22px rgba(0,0,0,0.14)' }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1, borderRadius: 14 }} contentContainerStyle={{ flexGrow: 1, flexDirection: dir, gap: 7, alignItems: 'center' }}>
              {chosen.map((a) => <Pressable key={a.id} onPress={() => pick(a)} accessibilityLabel={t('delete')}><Image source={{ uri: a.uri }} style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: colors.card }} contentFit="cover" /></Pressable>)}
            </ScrollView>
            <Press onPress={() => next(chosen, lay ? 'layout' : '')} disabled={busy} scaleTo={0.96} accessibilityLabel={t('next')} style={{ height: 50, minWidth: 96, borderRadius: 25, paddingHorizontal: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.solid }}>
              {busy ? <ActivityIndicator color={colors.solidText} /> : <T weight="bold" size={16} style={{ color: colors.solidText }}>{t('next')}{chosen.length > 1 ? ' ' + chosen.length : ''}</T>}
            </Press>
          </View>
        </Animated.View>
      ) : busy && !multi ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: foot + 20, alignItems: 'center' }}><View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.solid }}><ActivityIndicator color={colors.solidText} /></View></View> : null}
      </View>
      {/* The albums, each with its newest picture and how many there are. */}
      {albumsOpen ? (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(130)} style={{ position: 'absolute', top: insets.top + 58, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.66)' }}>
          <Pressable onPress={() => setAlbumsOpen(false)} accessibilityLabel={t('closeWord')} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
          <View style={{ marginTop: 4, marginHorizontal: 36, maxHeight: Math.min(62 * 9 + 16, height - insets.top - insets.bottom - 110), borderRadius: 32, overflow: 'hidden', backgroundColor: colors.sheet }}>
          <FlatList style={{ flexGrow: 0 }} showsVerticalScrollIndicator={false} data={[{ id: '', title: t('galleryRecents'), assetCount: total } as Album, ...albums]} initialNumToRender={12} keyExtractor={(a) => a.id || 'recents'} contentContainerStyle={{ paddingVertical: 8 }}
            renderItem={({ item: a }) => (
              <Press onPress={() => { setAlbum(a.id ? a : null); setAlbumsOpen(false); if (tab === 'drafts') setTab('all'); }} scaleTo={0.985} style={{ height: 62, flexDirection: dir, alignItems: 'center', paddingHorizontal: 14, gap: 13 }}>
                <Image source={faces.get(a.id) ? { uri: faces.get(a.id) } : null} style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: colors.card }} contentFit="cover" recyclingKey={a.id || 'recents'} />
                <T weight="semi" size={16.5} numberOfLines={1} style={{ flex: 1, letterSpacing: rtl ? 0 : -0.3, textAlign: rtl ? 'right' : 'left' }}>{a.title}</T>
                {(album?.id || '') === a.id ? <Icon name="w-check-b" size={19} /> : a.assetCount ? <T muted size={14}>{a.assetCount.toLocaleString('en-US')}</T> : null}
              </Press>
            )} />
          </View>
        </Animated.View>
      ) : null}
      <MenuSheet open={Boolean(dropping)} onClose={() => setDropping(null)} title={t('deleteDraft')} items={dropping ? [{ icon: 'trash-outline', label: t('delete'), danger: true, onPress: async () => { await removeDraft(dropping.id); setDrafts(await listDrafts()); } }] : []} />
    </View>
  );
}
