// Playlists on a Waves profile (a series of your waves in order): the row on the profile, and the sheet that
// makes or changes one: its name, then your waves in the order you tap them.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { arrive } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { short, type Wave } from '../lib/waves';
import { RowScroll, toast, ToastHost } from './WaveSheets';
import { Icon, Press, T } from './ui';

export type WavePlaylist = { id: number; name: string; count: number; views: number; cover: string };

export function PlaylistRow({ kind, id, mine, waves }: { kind: 'artist' | 'person'; id: number; mine: boolean; waves: Wave[] }) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const path = `/api/app/w/playlists/of/${kind}/${id}`;
  const [list, setList] = useState<WavePlaylist[]>(peek<{ playlists: WavePlaylist[] }>(path, account.token)?.playlists || []);
  const [making, setMaking] = useState(false);
  const load = () => api<{ playlists: WavePlaylist[] }>(path, { token: account.token }).then((r) => setList(r.playlists)).catch(() => {});
  useEffect(() => { load(); }, [path, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  if (!list.length && !(mine && waves.length >= 2)) return null;
  return (
    <>
      <RowScroll style={{ flexGrow: 0 }} contentContainerStyle={{ flexDirection: dir, gap: 8, paddingHorizontal: 12, paddingTop: 10 }}>
        {mine ? (
          <Press onPress={() => setMaking(true)} style={{ flexDirection: dir, alignItems: 'center', gap: 8, height: 52, paddingHorizontal: 14, borderRadius: 8, backgroundColor: colors.raised }}>
            <Icon name="add" size={20} /><T weight="bold" size={13}>{t('newWavePlaylist')}</T>
          </Press>
        ) : null}
        {list.map((l, i) => (
          <Animated.View key={l.id} entering={arrive(i)}>
            <Press onPress={() => router.push({ pathname: '/wave-playlist' as any, params: { id: String(l.id), name: l.name } })} style={{ flexDirection: dir, alignItems: 'center', gap: 10, height: 52, maxWidth: 230, borderRadius: 8, backgroundColor: colors.raised, overflow: 'hidden', [rtl ? 'paddingLeft' : 'paddingRight']: 14 } as any}>
              <View style={{ width: 42, height: 52, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>{l.cover ? <Image source={{ uri: l.cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="albums-outline" size={18} color={colors.muted} />}</View>
              <View style={{ flexShrink: 1 }}><T weight="bold" size={14} numberOfLines={1}>{l.name}</T><T muted size={12}>{l.count} {t('wavesWord')}</T></View>
            </Press>
          </Animated.View>
        ))}
      </RowScroll>
      <PlaylistMaker open={making} waves={waves} onClose={() => setMaking(false)} onSave={async (v) => {
        await api('/api/app/w/playlists', { method: 'POST', body: { ...v, asArtist: kind === 'artist' }, token: account.token }); await load();
      }} />
    </>
  );
}

export function PlaylistMaker({ open, waves, start, onClose, onSave }: { open: boolean; waves: Wave[]; start?: { name: string; waves: number[] }; onClose: () => void; onSave: (v: { name: string; waves: number[] }) => Promise<void> }) {
  const { t, colors, font, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [name, setName] = useState(''); const [picked, setPicked] = useState<number[]>([]); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setName(start?.name || ''); setPicked(start?.waves || []); setBusy(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const ok = Boolean(name.trim()) && picked.length > 0 && !busy;
  const save = async () => { if (!ok) return; setBusy(true); try { await onSave({ name: name.trim(), waves: picked }); onClose(); } catch (e: any) { toast(e?.message || t('somethingWrong')); } setBusy(false); };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const w = (width - 4) / 3;
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, flexDirection: dir, alignItems: 'center' }}>
          <Press onPress={onClose} hitSlop={10} style={{ width: 70 }}><T size={15} style={{ textAlign: rtl ? 'right' : 'left' }}>{t('cancel')}</T></Press>
          <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{start ? t('editWavePlaylist') : t('newWavePlaylist')}</T>
          <Press onPress={save} disabled={!ok} hitSlop={10} style={{ width: 70 }}>{busy ? <ActivityIndicator color={colors.muted} /> : <T weight="bold" size={15} style={{ color: ok ? '#fe2c55' : colors.faint, textAlign: rtl ? 'left' : 'right' }}>{t('save')}</T>}</Press>
        </View>
        <TextInput value={name} onChangeText={setName} maxLength={40} placeholder={t('playlistNameWaves')} placeholderTextColor={colors.faint}
          style={{ marginHorizontal: 16, height: 48, borderRadius: 10, backgroundColor: colors.raised, paddingHorizontal: 14, color: colors.text, fontFamily: font.bold, fontSize: 16, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
        <T muted size={13} style={{ paddingHorizontal: 16, paddingVertical: 12, textAlign: rtl ? 'right' : 'left' }}>{t('pickInOrder')}</T>
        <ScrollView contentContainerStyle={{ flexDirection: dir, flexWrap: 'wrap', gap: 2, paddingBottom: insets.bottom + 30 }}>
          {waves.map((x) => {
            const at = picked.indexOf(x.id);
            return (
              <Press key={x.id} haptic scaleTo={0.96} onPress={() => setPicked((l) => (at >= 0 ? l.filter((i) => i !== x.id) : l.length >= 60 ? l : [...l, x.id]))} style={{ width: w, height: w * 1.33, backgroundColor: colors.raised }}>
                {x.poster || x.kind === 'photo' ? <Image source={{ uri: x.poster || x.video }} style={{ width: '100%', height: '100%', opacity: at >= 0 ? 0.65 : 1 }} contentFit="cover" /> : null}
                <View style={{ position: 'absolute', top: 6, right: 6, minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 5, borderWidth: 1.5, borderColor: '#fff', backgroundColor: at >= 0 ? '#fe2c55' : 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' }}>{at >= 0 ? <T weight="bold" size={12} style={{ color: '#fff' }}>{at + 1}</T> : null}</View>
                <View style={{ position: 'absolute', left: 6, bottom: 5, flexDirection: 'row', gap: 3, alignItems: 'center' }}><Icon name="play-outline" size={12} color="#fff" /><T weight="bold" size={11} style={{ color: '#fff' }}>{short(x.views)}</T></View>
              </Press>
            );
          })}
        </ScrollView>
      </KeyboardAvoidingView>
      <ToastHost />
    </Modal>
  );
}

/** On a wave that's part of a playlist: its name and where this one is in it; opens the list. */
export function SeriesBar({ series }: { series: NonNullable<Wave['series']> }) {
  const { t, rtl } = useSettings();
  return (
    <Press onPress={() => router.push({ pathname: '/wave-playlist' as any, params: { id: String(series.id), name: series.name } })} scaleTo={0.98} style={{ marginTop: 4, height: 36, borderRadius: 6, paddingHorizontal: 10, backgroundColor: 'rgba(255,255,255,0.16)', flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
      <Icon name="albums-outline" size={15} color="#fff" />
      <T weight="bold" size={13} numberOfLines={1} style={{ color: '#fff', flex: 1 }}>{t('playlistColon', { name: series.name })}</T>
      <T size={12} style={{ color: 'rgba(255,255,255,0.8)' }}>{series.at}/{series.count}</T>
      <Icon name="chevron-forward" size={14} color="#fff" flip />
    </Press>
  );
}
