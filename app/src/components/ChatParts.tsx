// Parts both kinds of chat use: picking a song to share, and a wave shown as itself.
import { Image } from 'expo-image';
import { says } from '../lib/searchIndex';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { loadInbox, type Msg } from '../lib/social';
import { oneWave, type Wave } from '../lib/waves';
import { SendToPeople } from './SendToPeople';
import { toast } from './WaveSheets';
import { Avatar, Cover, Icon, Press, T } from './ui';

/** Pick a song to share in the conversation (search the catalog). */
export function SongPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (id: number) => void }) {
  const { t, colors, font, rtl } = useSettings();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [q, setQ] = useState('');
  const found = useMemo(() => {
    const n = q.trim().toLowerCase();
    const list = catalog.tracks.filter((x) => x.audioUrl);
    return (n ? list.filter((x) => says(x.title + ' ' + catalog.artistOf(x).name, n)) : list).slice(0, 40);
  }, [q, catalog.tracks]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: 16, gap: 12 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
          <T weight="bold" size={18} style={{ flex: 1 }}>{t('shareSong')}</T>
          <Press onPress={onClose} hitSlop={8}><T weight="bold" size={15}>{t('cancel')}</T></Press>
        </View>
        <TextInput value={q} onChangeText={setQ} autoFocus placeholder={t('searchSongs')} placeholderTextColor={colors.faint}
          style={{ height: 42, paddingHorizontal: 14, borderRadius: 21, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto' } as any} />
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 4, paddingBottom: insets.bottom + 40 }}>
          {found.map((x) => (
            <Press key={x.id} onPress={() => onPick(x.id)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <Cover uri={x.cover} size={46} radius={6} />
              <View style={{ flex: 1 }}><T weight="bold" size={14} numberOfLines={1}>{x.title}</T><T muted size={12} numberOfLines={1}>{catalog.artistOf(x).name}</T></View>
            </Press>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

const waveCache = new Map<number, Wave | null>();
export function WaveLink({ id }: { id: number }) {
  const account = useAccount();
  const { t } = useSettings();
  const [w, setW] = useState<Wave | null | undefined>(() => waveCache.get(id));
  useEffect(() => {
    if (waveCache.has(id)) return;
    oneWave(id, account.token).then((r) => { waveCache.set(id, r.wave); setW(r.wave); }).catch(() => { waveCache.set(id, null); setW(null); });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const cover = w ? w.poster || (w.kind === 'photo' ? w.photos?.[0] || w.video : '') : '';
  return (
    <Press onPress={() => router.push({ pathname: '/wave', params: { id: String(id) } })} scaleTo={0.97} style={{ width: 150, height: 210, borderRadius: 10, overflow: 'hidden', backgroundColor: '#111' }}>
      {cover ? <Image source={{ uri: cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        {w === null ? <T size={12} style={{ color: '#fff' }}>{t('waveGone')}</T> : <Icon name={w?.kind === 'photo' ? 'images' : 'play'} size={30} color="rgba(255,255,255,0.85)" />}
      </View>
      {w ? (
        <View style={{ position: 'absolute', left: 8, right: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Avatar name={w.author.name} uri={w.author.avatar || undefined} size={20} />
          <T weight="bold" size={12} numberOfLines={1} style={{ color: '#fff', flexShrink: 1, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{w.author.name}</T>
        </View>
      ) : null}
    </Press>
  );
}

/** Sending a message on to other people: tick them, send. */
export function ForwardSheet({ message, group, onClose }: { message: Msg | null; /** It comes from a group. */ group?: boolean; onClose: () => void }) {
  const { t, colors, rtl } = useSettings();
  const { token } = useAccount();
  const insets = useSafeAreaInsets();
  const [to, setTo] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (message) { setTo([]); setBusy(false); } }, [message?.id]);
  const send = async () => {
    if (!message || !to.length || busy) return;
    setBusy(true);
    const body = message.media ? { forward: message.id, forward_group: Boolean(group) } : { body: message.body, track_id: message.trackId };
    const out = await Promise.allSettled(to.map((id) => api(`/api/app/s/messages/${id}`, { method: 'POST', body, token })));
    const bad = out.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    onClose(); loadInbox();
    toast(bad.length ? (bad.length === to.length ? bad[0].reason?.message || t('somethingWrong') : t('sentToSome', { n: to.length - bad.length })) : t('sentWord'));
  };
  return (
    <Modal visible={Boolean(message)} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1 }} onPress={onClose} />
      <View style={{ height: '72%', borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: colors.bg, paddingTop: 14, paddingBottom: insets.bottom + 10, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 18 }}>
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8 }}>
          <Press onPress={onClose} hitSlop={10} accessibilityLabel={t('closeWord')} style={{ width: 60, alignItems: rtl ? 'flex-end' : 'flex-start' }}><Icon name="close" size={24} /></Press>
          <T weight="bold" size={16} style={{ flex: 1, textAlign: 'center' }}>{t('forwardTo')}</T>
          <View style={{ width: 60 }} />
        </View>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 20 }}>
          <SendToPeople chosen={to} onToggle={(p) => setTo((l) => (l.includes(p.id) ? l.filter((x) => x !== p.id) : l.length < 10 ? [...l, p.id] : l))} />
        </ScrollView>
        <Press onPress={send} disabled={!to.length || busy} style={{ marginHorizontal: 16, height: 48, borderRadius: 24, backgroundColor: to.length ? colors.solid : colors.raised, alignItems: 'center', justifyContent: 'center' }}>
          {busy ? <ActivityIndicator color={colors.solidText} /> : <T weight="bold" size={15} style={{ color: to.length ? colors.solidText : colors.muted }}>{t('sendWord')}{to.length > 1 ? ` (${to.length})` : ''}</T>}
        </Press>
      </View>
    </Modal>
  );
}
