// The phone's photos and videos inside the app, like TikTok's upload screen: Recents (or another
// album) at the top, All / Videos / Photos / Drafts, a grid with each video's length, tap to pick
// (several photos make a slideshow; a video goes alone), then Next.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, T } from '../components/ui';
import { MenuSheet, toast } from '../components/WaveSheets';
import { useSettings } from '../lib/settings';
import { handOver, handOverDraft, listDrafts, removeDraft, type Draft, type Media } from '../lib/waveDraft';
import { clock, MAX_WAVE_SECONDS } from '../lib/waves';
import { HEAVY_LABEL, heavyBuzz, photoFor, sizeOf, trimVideo, UPLOAD_LIMIT } from '../lib/videoShrink';

type Tab = 'all' | 'video' | 'photo' | 'drafts';
type Album = { id: string; title: string; assetCount: number };
const MAX_PHOTOS = 35;

export default function WaveGallery() {
  const params = useLocalSearchParams<{ sound?: string; caption?: string; tab?: string; from?: string; replyTo?: string; replyName?: string; replyText?: string; replyAvatar?: string }>();
  // Opened from the camera it goes back to it (which carries on to the editor); from anywhere else
  // (drafts on your profile, or no camera allowed) it goes to the editor itself.
  const onward = () => { if (params.from === 'camera') { router.back(); return; } const { tab: _t, from: _f, ...rest } = params; router.replace({ pathname: '/wave-post', params: rest as any }); };
  const ML = require('expo-media-library/legacy');
  const { t, colors } = useSettings();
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

  const load = useCallback(async (fresh: boolean) => {
    if (!perm?.granted || tab === 'drafts') return;
    try {
      const page = await ML.getAssetsAsync({
        first: 90, after: fresh ? undefined : after, album: album?.id,
        mediaType: tab === 'video' ? ['video'] : tab === 'photo' ? ['photo'] : ['photo', 'video'],
        sortBy: [[ML.SortBy.creationTime, false]],
      });
      setAssets((list) => (fresh ? page.assets : [...list, ...page.assets]));
      setAfter(page.endCursor); setMore(page.hasNextPage);
    } catch { setMore(false); }
  }, [perm?.granted, tab, album?.id, after]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAssets([]); setAfter(undefined); setMore(true); load(true); }, [perm?.granted, tab, album?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const [multi, setMulti] = useState(true);
  // Any quality goes in (4K, 120 fps, a long one): the phone makes it 1080p (and trims it to a
  // minute) as it's picked once more, then it goes on to the editor.
  // Over 48MB: the tile goes dim with its size on it, no message. Longer than a minute: straight to the trimmer.
  const [heavy, setHeavy] = useState<Record<string, true>>({});
  const throughTrimmer = (_why: 'long') => trimVideo(MAX_WAVE_SECONDS, (v) => {
    handOver([{ uri: v.uri, type: 'video', width: v.width, height: v.height, duration: v.duration }]);
    onward();
  });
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

  const next = async (list: any[] = chosen) => {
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
      handOver(media);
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
      <Pressable onPress={() => setAlbumsOpen(true)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        <T weight="bold" size={17} numberOfLines={1}>{album ? album.title : t('galleryRecents')}</T>
        <Icon name="chevron-down" size={16} />
      </Pressable>
      <View style={{ width: 40 }} />
    </View>
  );
  const tabs: [Tab, string][] = [['all', t('all')], ['video', t('videos')], ['photo', t('photos')], ['drafts', t('drafts')]];

  if (perm && !perm.granted) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {header}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 30 }}>
          <Icon name="images-outline" size={48} />
          <T weight="bold" size={16} style={{ textAlign: 'center' }}>{t('videoAccess')}</T>
          <Press onPress={() => (perm.canAskAgain ? askPerm() : Linking.openSettings())} style={{ paddingHorizontal: 22, height: 44, borderRadius: 22, backgroundColor: '#fe2c55', justifyContent: 'center' }}>
            <T weight="bold" style={{ color: '#fff' }}>{t('allowAccess')}</T>
          </Press>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {header}
      <View style={{ flexDirection: 'row', borderBottomWidth: 0.5, borderColor: colors.faint }}>
        {tabs.map(([k, label]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 2, borderColor: tab === k ? colors.text : 'transparent' }}>
            <T weight="bold" size={14} muted={tab !== k}>{label}{k === 'drafts' && drafts.length ? ` (${drafts.length})` : ''}</T>
          </Pressable>
        ))}
      </View>
      {tab === 'drafts' ? (
        <FlatList data={drafts} keyExtractor={(d) => d.id} numColumns={3}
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
        <FlatList data={assets} keyExtractor={(a) => a.id} numColumns={3} onEndReached={() => { if (more) load(false); }} onEndReachedThreshold={0.6}
          contentContainerStyle={{ paddingBottom: 110 + insets.bottom }}
          ListEmptyComponent={more ? <ActivityIndicator style={{ marginTop: 60 }} /> : <T muted style={{ textAlign: 'center', marginTop: 60 }}>{t('nothingHere')}</T>}
          renderItem={({ item }) => {
            const n = chosen.findIndex((x) => x.id === item.id);
            return (
              <Pressable onPress={() => pick(item)} style={{ width: size, height: size, padding: 0.5 }}>
                <Image source={{ uri: item.uri }} style={{ flex: 1, backgroundColor: '#111', opacity: heavy[item.id] ? 0.4 : 1 }} contentFit="cover" recyclingKey={item.id} />
                {heavy[item.id] ? <T weight="bold" size={11} style={{ position: 'absolute', left: 6, bottom: 5, color: '#fff' }}>{HEAVY_LABEL}</T> : null}
                {n >= 0 ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.25)' }} /> : null}
                <View style={{ display: multi ? 'flex' : 'none', position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#fff', backgroundColor: n >= 0 ? '#fe2c55' : 'rgba(0,0,0,0.2)', alignItems: 'center', justifyContent: 'center' }}>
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
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {chosen.map((a) => (
                <Pressable key={a.id} onPress={() => pick(a)}>
                  <Image source={{ uri: a.uri }} style={{ width: 48, height: 48, borderRadius: 6 }} contentFit="cover" />
                  <View style={{ position: 'absolute', top: 2, right: 2, width: 16, height: 16, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={11} color="#fff" /></View>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            {/* Like TikTok: Select multiple on the left, Next on the right. */}
            <Pressable onPress={() => { setMulti((m) => !m); setChosen([]); }} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name={multi ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={multi ? '#fe2c55' : colors.muted} />
              <T weight="bold" size={14}>{t('selectMultiple')}</T>
            </Pressable>
            {multi ? (
              <Press onPress={() => next()} disabled={busy || !chosen.length} style={{ minWidth: 110, paddingHorizontal: 20, height: 42, borderRadius: 6, backgroundColor: chosen.length ? '#fe2c55' : colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                {busy ? <ActivityIndicator color="#fff" /> : <T weight="bold" style={{ color: chosen.length ? '#fff' : colors.muted }}>{t('next')}{chosen.length ? ` (${chosen.length})` : ''}</T>}
              </Press>
            ) : busy ? <ActivityIndicator /> : null}
          </View>
        </View>
      ) : null}
      <MenuSheet open={Boolean(dropping)} onClose={() => setDropping(null)} title={t('deleteDraft')} items={dropping ? [{ icon: 'trash-outline', label: t('delete'), danger: true, onPress: async () => { await removeDraft(dropping.id); setDrafts(await listDrafts()); } }] : []} />
      <Modal visible={albumsOpen} animationType="slide" transparent onRequestClose={() => setAlbumsOpen(false)}>
        <Pressable onPress={() => setAlbumsOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} />
        <View style={{ maxHeight: '70%', backgroundColor: colors.bg, borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingBottom: insets.bottom + 10 }}>
          <ScrollView>
            {[null, ...albums].map((a) => (
              <Pressable key={a?.id || 'recents'} onPress={() => { setAlbum(a); setAlbumsOpen(false); }} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14, gap: 10 }}>
                <T weight="bold" size={15} style={{ flex: 1 }}>{a ? a.title : t('galleryRecents')}</T>
                {a ? <T muted size={13}>{a.assetCount}</T> : null}
                {(album?.id || null) === (a?.id || null) ? <Icon name="checkmark" size={18} color="#fe2c55" /> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}
