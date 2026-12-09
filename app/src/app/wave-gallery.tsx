// The phone's photos and videos inside the app, like TikTok's upload screen: Recents (or another
// album) at the top, All / Videos / Photos / Drafts, a grid with each video's length, tap to pick
// (several photos make a slideshow; a video goes alone), then Next.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, T } from '../components/ui';
import { useSettings } from '../lib/settings';
import { handOver, handOverDraft, listDrafts, removeDraft, type Draft, type Media } from '../lib/waveDraft';
import { clock, MAX_WAVE_SECONDS } from '../lib/waves';

type Tab = 'all' | 'video' | 'photo' | 'drafts';
type Album = { id: string; title: string; assetCount: number };
const MAX_PHOTOS = 35;

export default function WaveGallery() {
  const params = useLocalSearchParams<{ sound?: string; caption?: string }>();
  const ML = require('expo-media-library/legacy');
  const { t, colors } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = Math.floor(width / 3);
  const [perm, askPerm] = ML.usePermissions({ granularPermissions: ['photo', 'video'] });
  const [tab, setTab] = useState<Tab>('all');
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

  const pick = (a: any) => {
    const isVideo = a.mediaType === 'video';
    const at = chosen.findIndex((x) => x.id === a.id);
    if (at >= 0) { setChosen(chosen.filter((x) => x.id !== a.id)); return; }
    if (isVideo) {
      if (a.duration > MAX_WAVE_SECONDS + 1) { Alert.alert(t('waveTooLong')); return; }
      setChosen([a]); return;
    }
    const photos = chosen.filter((x) => x.mediaType !== 'video');
    if (photos.length >= MAX_PHOTOS) return;
    setChosen([...photos, a]);
  };

  const next = async () => {
    if (!chosen.length || busy) return;
    setBusy(true);
    try {
      const media: Media[] = [];
      for (const a of chosen) {
        const info = await ML.getAssetInfoAsync(a, { shouldDownloadFromNetwork: true });
        const uri = info.localUri || a.uri;
        if (a.mediaType === 'video') {
          media.push({ uri, type: 'video', width: a.width, height: a.height, duration: a.duration || 0 });
        } else {
          let out = { uri, width: a.width, height: a.height };
          try {
            const IM = require('expo-image-manipulator');
            out = await IM.manipulateAsync(uri, a.width > 1440 ? [{ resize: { width: 1440 } }] : [], { compress: 0.86, format: IM.SaveFormat.JPEG });
          } catch { /* sent as it is */ }
          media.push({ uri: out.uri, type: 'photo', width: out.width, height: out.height, duration: 0 });
        }
      }
      handOver(media);
      router.replace({ pathname: '/wave-post', params: { ...(params.sound ? { sound: params.sound } : {}), ...(params.caption ? { caption: params.caption } : {}) } });
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
    setBusy(false);
  };

  const openDraft = (d: Draft) => { handOverDraft(d); router.replace('/wave-post'); };
  const dropDraft = (d: Draft) => Alert.alert(t('deleteDraft'), '', [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: async () => { await removeDraft(d.id); setDrafts(await listDrafts()); } }]);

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
                <Image source={{ uri: item.uri }} style={{ flex: 1, backgroundColor: '#111' }} contentFit="cover" recyclingKey={item.id} />
                {n >= 0 ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.25)' }} /> : null}
                <View style={{ position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#fff', backgroundColor: n >= 0 ? '#fe2c55' : 'rgba(0,0,0,0.2)', alignItems: 'center', justifyContent: 'center' }}>
                  {n >= 0 ? <T weight="bold" size={12} style={{ color: '#fff' }}>{n + 1}</T> : null}
                </View>
                {item.mediaType === 'video' ? (
                  <T weight="bold" size={12} style={{ position: 'absolute', right: 6, bottom: 5, color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{clock(Math.round(item.duration || 0))}</T>
                ) : null}
              </Pressable>
            );
          }} />
      )}
      {chosen.length ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 10, paddingTop: 10, paddingHorizontal: 14, backgroundColor: colors.bg, borderTopWidth: 0.5, borderColor: colors.faint, gap: 10 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {chosen.map((a) => (
              <Pressable key={a.id} onPress={() => pick(a)}><Image source={{ uri: a.uri }} style={{ width: 44, height: 44, borderRadius: 4 }} contentFit="cover" /></Pressable>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T muted size={13}>{chosen[0].mediaType === 'video' ? t('oneVideo') : `${chosen.length} / ${MAX_PHOTOS}`}</T>
            <Press onPress={next} disabled={busy} style={{ minWidth: 110, paddingHorizontal: 20, height: 42, borderRadius: 6, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
              {busy ? <ActivityIndicator color="#fff" /> : <T weight="bold" style={{ color: '#fff' }}>{t('next')} ({chosen.length})</T>}
            </Press>
          </View>
        </View>
      ) : null}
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
