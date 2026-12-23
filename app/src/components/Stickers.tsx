// Stickers in a chat: the ones you saved (from comments, from chats, or a picture of yours), the ones used lately first.
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import AsyncStorage from '../lib/storage';
import { put } from '../lib/waveUpload';
import { Sheet, toast } from './WaveSheets';
import { Icon, Press, T } from './ui';

export type Sticker = { id?: number; path: string; url: string; width: number; height: number };
const RECENT = 'luka.recentStickers'; const LIST = '/api/app/w/stickers';

export async function addSticker(token: string | null, uri?: string) {
  let a: any = uri ? { uri } : null;
  if (!a) { const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 } as any); if (r.canceled || !r.assets?.[0]) return false; a = r.assets[0]; }
  const gif = /gif/i.test(a.mimeType || a.uri); let file = { uri: a.uri, width: a.width || 0, height: a.height || 0 };
  if (!gif) { const IM = require('expo-image-manipulator'); file = await IM.manipulateAsync(a.uri, [{ resize: { width: Math.min(512, a.width || 512) } }], { compress: 0.9, format: IM.SaveFormat.PNG }); }
  const slot = await api<{ url: string; path: string }>('/api/app/w/comment-upload', { method: 'POST', body: { ext: gif ? 'gif' : 'png' }, token });
  await put(slot.url, { uri: file.uri, type: gif ? 'image/gif' : 'image/png' }, () => {});
  await api(LIST, { method: 'POST', body: { path: slot.path, width: file.width, height: file.height }, token });
  return true;
}
/** One from a message, kept with yours. */
export const keepSticker = (token: string | null, path: string, w: number, h: number) => api(LIST, { method: 'POST', body: { path, width: w, height: h }, token });

export function StickerSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (s: Sticker) => void }) {
  const { t, colors, rtl } = useSettings(); const { token } = useAccount();
  const [list, setList] = useState<Sticker[] | null>(() => peek<{ stickers: Sticker[] }>(LIST, token)?.stickers || null); const [recent, setRecent] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  const load = () => api<{ stickers: Sticker[] }>(LIST, { token }).then((r) => setList(r.stickers)).catch(() => setList((l) => l || []));
  useEffect(() => { if (open) { load(); AsyncStorage.getItem(RECENT).then((v) => setRecent((JSON.parse(v || '[]') as Sticker[]).map((s) => s.path))).catch(() => {}); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = (s: Sticker) => { const i = recent.indexOf(s.path); return i < 0 ? 99 : i; };
  const pick = (s: Sticker) => {
    AsyncStorage.getItem(RECENT).then((v) => AsyncStorage.setItem(RECENT, JSON.stringify([s, ...(JSON.parse(v || '[]') as Sticker[]).filter((x) => x.path !== s.path)].slice(0, 12)))).catch(() => {});
    onClose(); onPick(s);
  };
  const add = async () => { setBusy(true); try { if (await addSticker(token)) await load(); } catch (e: any) { toast(e?.message || t('somethingWrong')); } setBusy(false); };
  const drop = (s: Sticker) => Alert.alert(t('removeSticker'), '', [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: () => { setList((l) => (l || []).filter((x) => x.id !== s.id)); api(`${LIST}/${s.id}`, { method: 'DELETE', token }).catch(load); } }]);
  const cell = { width: '22.75%' as const, aspectRatio: 1, borderRadius: 12, alignItems: 'center' as const, justifyContent: 'center' as const };
  return (
    <Sheet open={open} onClose={onClose} title={t('stickersWord')}>
      <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 340 }} contentContainerStyle={{ flexDirection: rtl ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: '3%' as any, rowGap: 10, paddingVertical: 6 }}>
        <Press onPress={add} disabled={busy} accessibilityLabel={t('addSticker')} style={[cell, { backgroundColor: colors.raised }]}>{busy ? <ActivityIndicator color={colors.muted} /> : <Icon name="add" size={28} />}</Press>
        {[...(list || [])].sort((a, b) => at(a) - at(b)).map((s) => (
          <Press key={s.path} onPress={() => pick(s)} onLongPress={() => drop(s)} scaleTo={0.9} style={cell}><Image source={{ uri: s.url }} style={{ width: '100%', height: '100%' }} contentFit="contain" autoplay /></Press>
        ))}
      </ScrollView>
      {list && !list.length ? <T muted size={14} style={{ textAlign: 'center', paddingVertical: 14 }}>{t('noStickersChat')}</T> : null}
    </Sheet>
  );
}
/** A sticker in the chat: no bubble around it. */
export function StickerBubble({ url, w, h, onLong }: { url: string; w: number; h: number; onLong: () => void }) {
  const wide = w && h && w > h;
  return <Press onLongPress={onLong} delayLongPress={350} scaleTo={0.97}><Image source={{ uri: url }} style={{ width: 132, height: w && h ? (wide ? Math.max(60, 132 * (h / w)) : Math.min(190, 132 * (h / w))) : 132 }} contentFit="contain" autoplay cachePolicy="memory-disk" /></Press>;
}
