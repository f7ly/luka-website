// The + of a chat: what else can be sent, and the phone's newest photos and videos under it, picked in order and sent together
// with a word under them.
import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Platform, TextInput, useWindowDimensions, View } from 'react-native';
import { videoFrom, type ChatVideo } from '../lib/chatVideo';
import { readPhotos } from '../lib/phonePhotos';
import { useSettings } from '../lib/settings';
import { cameraReady } from '../lib/waveDraft';
import { clock } from '../lib/waves';
import { Panel } from './Panel';
import { Icon, Press, T } from './ui';
import { toast } from './WaveSheets';

export type Picked = { kind: 'photo'; uri: string; w: number; h: number } | { kind: 'video'; film: ChatVideo };
const MOST = 10;
/** A photo ready to go: small enough to be quick. */
export async function lighter(uri: string, w: number, h: number) {
  try { const IM = require('expo-image-manipulator'); const wide = Math.max(w, h) > 2048; const out = await IM.manipulateAsync(uri, wide ? [{ resize: w >= h ? { width: 2048 } : { height: 2048 } }] : [], { compress: 0.84, format: IM.SaveFormat.JPEG }); return { uri: out.uri as string, w: out.width as number, h: out.height as number }; } catch { return { uri, w, h }; }
}
export function ChatPlus({ open, onClose, onPick, onCamera, onVideo, onSong, onPoll, onLater }: { open: boolean; onClose: () => void; /** Each as it's ready, in the order they were picked; the words go with the last. */ onPick: (x: Picked, words: string) => void; onCamera: () => void; onVideo: () => void; onSong: () => void; onPoll: () => void; onLater: () => void }) {
  const next = useRef<(() => void) | null>(null); const then = (f: () => void) => () => { next.current = f; onClose(); };
  const { t, rtl } = useSettings();
  return (
    <Panel wide open={open} onClose={onClose} onGone={() => { const f = next.current; next.current = null; if (f) setTimeout(f, 40); }}>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 6, paddingBottom: 17 }}>
        <Way icon="w-camera" label={t('cameraWord')} onPress={then(onCamera)} /><Way icon="w-video" label={t('videoOne')} onPress={then(onVideo)} /><Way icon="w-song" label={t('songOneWord')} onPress={then(onSong)} /><Way icon="w-poll" label={t('pollWord')} onPress={then(onPoll)} /><Way icon="w-later" label={t('laterShort')} onPress={then(onLater)} />
      </View>
      {open && cameraReady ? <Shelf onSend={(x, words) => onPick(x, words)} onClose={onClose} /> : null}
    </Panel>
  );
}
function Way({ icon, label, onPress }: { icon: any; label: string; onPress: () => void }) {
  const { colors } = useSettings();
  return <Press onPress={onPress} scaleTo={0.92} accessibilityLabel={label} style={{ width: 70, alignItems: 'center', gap: 7 }}><View style={{ width: 58, height: 58, borderRadius: 21, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={27} /></View><T weight="semi" size={13} numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</T></Press>;
}
/** The phone's pictures, the newest first. */
function Shelf({ onSend, onClose }: { onSend: (x: Picked, words: string) => void; onClose: () => void }) {
  const ML = require('expo-media-library/legacy'); const { t, colors, font, rtl } = useSettings(); const { width: W, height: H } = useWindowDimensions(); const wide = Math.min(W, 560);
  const [perm, askPerm] = ML.usePermissions({ granularPermissions: ['photo', 'video'] });
  const [list, setList] = useState<any[]>([]); const [after, setAfter] = useState<string | undefined>(); const [more, setMore] = useState(true); const [picked, setPicked] = useState<any[]>([]); const [words, setWords] = useState(''); const [busy, setBusy] = useState(false);
  const loading = useRef(false); const from = useRef<string | undefined>(undefined); const here = useRef(true); useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  useEffect(() => { if (perm && !perm.granted && perm.canAskAgain) askPerm(); }, [perm?.granted]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback(async (fresh?: boolean) => {
    if (loading.current || (!fresh && !more)) return; loading.current = true;
    try { const p = await readPhotos(ML, { first: 48, after: fresh ? undefined : after, from: fresh ? undefined : from.current }); if (here.current) { from.current = p.from; setList((l) => (fresh ? p.assets : [...l, ...p.assets])); setAfter(p.endCursor); setMore(p.hasNextPage); } } catch { if (here.current) setMore(false); } finally { loading.current = false; }
  }, [after, more, ML]);
  useEffect(() => { if (perm?.granted) load(true); }, [perm?.granted]); // eslint-disable-line react-hooks/exhaustive-deps
  const flip = (a: any) => setPicked((l) => (l.some((x) => x.id === a.id) ? l.filter((x) => x.id !== a.id) : l.length < MOST ? [...l, a] : l));
  const send = async () => {
    if (!picked.length || busy) return; setBusy(true); const all = picked; const said = words.trim(); const ready: Picked[] = [];
    for (const a of all) {
      try {
        const info = await ML.getAssetInfoAsync(a, { shouldDownloadFromNetwork: true }); const uri = String(info.localUri || a.uri).split('#')[0];
        ready.push(a.mediaType === 'video' ? { kind: 'video', film: await videoFrom(uri, a.width, a.height, a.duration || 0, t('videoTooHeavy')) } : { kind: 'photo', ...(await lighter(uri, a.width, a.height)) });
      } catch (e: any) { toast(e?.message || t('somethingWrong')); }
    }
    ready.forEach((x, i) => onSend(x, i === ready.length - 1 ? said : '')); setBusy(false); if (ready.length) onClose();
  };
  const gap = 6; const cell = (wide - 24 - gap * 2) / 3; const tall = Math.min(340, H * 0.42);
  if (!perm) return <View style={{ height: tall }} />;
  if (!perm.granted) return (
    <View style={{ height: 180, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 30 }}>
      <T muted size={15} style={{ textAlign: 'center' }}>{t('photosFromPhone')}</T>
      <Press onPress={() => (perm.canAskAgain ? askPerm() : Linking.openSettings())} style={{ height: 44, paddingHorizontal: 22, borderRadius: 22, backgroundColor: colors.solid, justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: colors.solidText }}>{t('allowAccess')}</T></Press>
    </View>
  );
  return (
    <>
      <FlatList data={list} keyExtractor={(a) => a.id} numColumns={3} style={{ height: tall }} columnWrapperStyle={{ gap, flexDirection: rtl ? 'row-reverse' : 'row' }} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 3, paddingBottom: 10, gap }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" onEndReached={() => load()} onEndReachedThreshold={0.8} initialNumToRender={15} windowSize={7} extraData={picked}
        ListEmptyComponent={more ? <ActivityIndicator color={colors.muted} style={{ marginTop: 50 }} /> : null}
        renderItem={({ item: a }) => { const n = picked.findIndex((x) => x.id === a.id) + 1; return (
          <Press onPress={() => flip(a)} scaleTo={0.96} accessibilityRole="checkbox" accessibilityState={{ checked: n > 0 }} accessibilityLabel={t(a.mediaType === 'video' ? 'videoOne' : 'photoOne')} style={{ width: cell, height: cell, borderRadius: 14 + (n ? 3 : 0), ...(n ? { margin: -3, width: cell + 6, height: cell + 6, borderWidth: 3, borderColor: colors.solid } : {}), overflow: 'hidden' }}>
            <Image source={{ uri: a.uri }} style={{ flex: 1, borderRadius: 14, backgroundColor: colors.raised }} contentFit="cover" recyclingKey={a.id} />
            {a.mediaType === 'video' ? <View style={{ position: 'absolute', left: 7, bottom: 7, paddingHorizontal: 6, height: 19, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center' }}><T weight="semi" size={11.5} maxFontSizeMultiplier={1} style={{ color: '#fff' }}>{clock(a.duration || 0)}</T></View> : null}
            {n ? <View style={{ position: 'absolute', right: 7, top: 7, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={14} maxFontSizeMultiplier={1} style={{ color: colors.solidText }}>{n}</T></View> : <View style={{ position: 'absolute', right: 7, top: 7, width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#fff', backgroundColor: 'rgba(0,0,0,0.12)' }} />}
          </Press>
        ); }} />
      {picked.length ? (
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 9, paddingHorizontal: 12, paddingTop: 8 }}>
          <TextInput value={words} onChangeText={setWords} maxLength={1000} placeholder={t('addCaption')} placeholderTextColor={colors.muted} style={{ flex: 1, minWidth: 0, height: 52, borderRadius: 26, paddingHorizontal: 17, backgroundColor: colors.raised, color: colors.text, ...font.regular, fontSize: 16.5, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
          <Press onPress={send} disabled={busy} scaleTo={0.96} accessibilityLabel={t('sendNWord', { n: picked.length })} style={{ height: 52, borderRadius: 26, backgroundColor: colors.solid, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 9, [rtl ? 'paddingRight' : 'paddingLeft']: 19, [rtl ? 'paddingLeft' : 'paddingRight']: 9 }}>
            <T weight="bold" size={16.5} maxFontSizeMultiplier={1.2} style={{ color: colors.solidText }}>{t('sendNWord', { n: picked.length })}</T>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.solidText, alignItems: 'center', justifyContent: 'center' }}>{busy ? <ActivityIndicator size="small" color={colors.solid} /> : <Icon name="w-send" size={20} color={colors.solid} />}</View>
          </Press>
        </View>
      ) : null}
    </>
  );
}
