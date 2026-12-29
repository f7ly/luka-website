// Your photos in a sheet, to put one on a story: the newest first, or an album; a tap takes it.
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { readAlbums, readPhotos } from '../lib/phonePhotos';
import { useSettings } from '../lib/settings';
import { photoFor } from '../lib/videoShrink';
import { pageTurns } from '../lib/waveEdit';
import { Icon, Press, T } from './ui';

export type OnePhoto = { uri: string; width: number; height: number };
type Album = { id: string; title: string; assetCount: number };
/** A sticker is never drawn larger than this. */
const LONGEST = 1440;
const allowed = async (ML: any) => { const p = await ML.getPermissionsAsync(false, ['photo']); return p.granted || (p.canAskAgain !== false && (await ML.requestPermissionsAsync(false, ['photo'])).granted); };

export function PhotoSheet({ visible, onClose, onPick, onFail }: { visible: boolean; onClose: () => void; onPick: (p: OnePhoto) => void; onFail: (problem: unknown) => void }) {
  const { t, rtl } = useSettings();
  const insets = useSafeAreaInsets(); const { width } = useWindowDimensions();
  const ML = useMemo(() => (Platform.OS === 'web' ? null : require('expo-media-library/legacy')), []);
  const [open, setOpen] = useState(false); const [list, setList] = useState<any[]>([]); const [taking, setTaking] = useState('');
  const [albums, setAlbums] = useState<Album[]>([]); const [album, setAlbum] = useState<Album | null>(null); const [choosing, setChoosing] = useState(false);
  const turns = useRef(pageTurns()).current; const next = useRef<{ after?: string; from: string; more: boolean }>({ from: '', more: true });
  const give = async (uri: string, w: number, h: number) => { const p = await photoFor(uri, w, h, LONGEST); onPick({ uri: p.uri, width: p.width || w, height: p.height || h }); };
  const load = async (fresh: boolean) => {
    if (!ML || (!fresh && !next.current.more)) return;
    const mine = turns.begin(fresh); if (!mine) return;
    try {
      const page = await readPhotos(ML, { first: 60, mediaType: ['photo'], after: fresh ? undefined : next.current.after, album: album?.id, from: fresh ? undefined : next.current.from });
      if (!turns.now(mine)) return;
      next.current = { after: page.endCursor, from: page.from, more: page.hasNextPage };
      setList((l) => (fresh ? page.assets : [...l, ...page.assets]));
    } catch { if (turns.now(mine)) next.current.more = false; } finally { turns.end(mine); }
  };
  // Without the photos allowed, the phone's own picker opens: it needs no leave.
  const phones = async () => {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 }); const a = r.assets?.[0];
      if (r.canceled || !a) return onClose();
      await give(a.uri, a.width || 1080, a.height || 1080);
    } catch (problem) { onFail(problem); }
  };
  useEffect(() => {
    if (!visible) { setOpen(false); setChoosing(false); setTaking(''); return; }
    let on = true;
    (async () => {
      const ok = ML ? await allowed(ML).catch(() => false) : false; if (!on) return;
      if (ok) { setOpen(true); readAlbums(ML).then(setAlbums).catch(() => {}); } else phones();
    })();
    return () => { on = false; };
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) { next.current = { from: '', more: true }; load(true); } }, [open, album?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const take = async (a: any) => {
    if (taking) return; setTaking(a.id);
    try {
      const info = await ML.getAssetInfoAsync(a, { shouldDownloadFromNetwork: true });
      await give(String(info.localUri || a.uri).split('#')[0], a.width, a.height);
    } catch (problem) { onFail(problem); }
    setTaking('');
  };
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const cell = (width - 4) / 3;
  return (
    <Modal visible={visible && open} animationType="slide" transparent statusBarTranslucent onRequestClose={onClose}>
      <Pressable onPress={onClose} accessibilityLabel={t('closeWord')} style={{ height: insets.top + 8 }} />
      <View style={{ flex: 1, backgroundColor: '#17181C', borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden' }}>
        <View style={{ height: 56, flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 }}>
          <Press onPress={() => setChoosing(!choosing)} hitSlop={8} accessibilityLabel={t('albumsWord')} style={{ flexDirection: dir, alignItems: 'center', gap: 4, flexShrink: 1 }}>
            <T weight="bold" size={17} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{album ? album.title : t('cameraRoll')}</T><Icon name={choosing ? 'chevron-up' : 'chevron-down'} size={16} color="#fff" />
          </Press>
          <Press onPress={onClose} hitSlop={10}><T size={16} style={{ color: '#fff' }}>{t('cancel')}</T></Press>
        </View>
        {choosing ? (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}>
            {[null, ...albums].map((a) => (
              <Pressable key={a?.id || 'all'} onPress={() => { setAlbum(a); setChoosing(false); }} style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14, gap: 10 }}>
                <T weight="bold" size={15} numberOfLines={1} style={{ color: '#fff', flex: 1, textAlign: rtl ? 'right' : 'left' }}>{a ? a.title : t('cameraRoll')}</T>
                {(album?.id || null) === (a?.id || null) ? <Icon name="checkmark" size={18} color="#fff" /> : null}
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <FlatList data={list} keyExtractor={(a) => a.id} numColumns={3} columnWrapperStyle={{ gap: 2, flexDirection: dir }} contentContainerStyle={{ gap: 2, paddingBottom: insets.bottom + 20 }}
            showsVerticalScrollIndicator={false} onEndReached={() => load(false)} onEndReachedThreshold={0.6} extraData={taking}
            renderItem={({ item }) => (
              <Press onPress={() => take(item)} scaleTo={0.97} accessibilityLabel={t('photoWord')} style={{ width: cell, height: cell * 1.6, backgroundColor: '#222' }}>
                <Image source={{ uri: item.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" recyclingKey={item.id} />
                {taking === item.id ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' }}><ActivityIndicator color="#fff" /></View> : null}
              </Press>
            )} />
        )}
      </View>
    </Modal>
  );
}
