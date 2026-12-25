// System notifications, like TikTok's: what LuKaWaves itself tells you. A wave taken down and why, a
// post that failed, a song found in your clip, a new sign-in. Held down, one can be taken off the list.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { onLive } from '../lib/live';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { lookOf, saidOf, whyOf, type SystemNote } from '../lib/systemNotes';
import { systemSeen } from '../lib/waves';
import { ink } from '../lib/themes';

type Answer = { notes: SystemNote[]; more: boolean };
const PATH = '/api/app/w/system';

export default function System() {
  const { t, colors, rtl } = useSettings();
  const { token } = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const [notes, setNotes] = useState<SystemNote[] | null>(peek<Answer>(PATH, token)?.notes || null);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const asking = useRef(false);
  // What was new when the page opened stays marked until you leave it.
  const fresh = useRef(new Set<number>());
  const take = (r: Answer) => { r.notes.forEach((n) => { if (n.unread) fresh.current.add(n.id); }); setMore(r.more); setFailed(false); };
  const load = () => api<Answer>(PATH, { token }).then((r) => { take(r); setNotes(r.notes); systemSeen(token); }).catch(() => setFailed(true));
  useEffect(() => { load(); return onLive((n) => { if (n.t === 'alert') load(); }); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const further = () => {
    if (!more || asking.current || !notes?.length) return;
    asking.current = true;
    api<Answer>(`${PATH}?before=${notes[notes.length - 1].id}`, { token }).then((r) => { take(r); setNotes((l) => [...(l || []), ...r.notes]); }).catch(() => {}).finally(() => { asking.current = false; });
  };
  const drop = (n: SystemNote) => Alert.alert(t('deleteNote'), '', [
    { text: t('cancel'), style: 'cancel' },
    { text: t('delete'), style: 'destructive', onPress: () => { setNotes((l) => (l || []).filter((x) => x.id !== n.id)); api(`${PATH}/${n.id}`, { method: 'DELETE', token }).catch(() => load()); } },
  ]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 8, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/waves' as any))} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('systemNotes')}</T>
        <View style={{ width: 44 }} />
      </View>
      <FlatList showsVerticalScrollIndicator={false} data={notes || []} keyExtractor={(n) => String(n.id)} onEndReached={further} onEndReachedThreshold={0.6}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl tintColor={colors.text} refreshing={busy} onRefresh={() => { setBusy(true); load().finally(() => setBusy(false)); }} />}
        ListEmptyComponent={notes ? (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 90 }}><Icon name="file-tray-outline" size={44} color={colors.muted} /><T weight="bold" size={16}>{t('noSystemNotes')}</T></View>
        ) : failed ? (
          <Press onPress={() => { setFailed(false); load(); }} style={{ alignItems: 'center', gap: 10, paddingTop: 90 }}><Icon name="cloud-offline-outline" size={40} color={colors.muted} /><T weight="bold" size={15}>{t('tryAgain')}</T></Press>
        ) : <ActivityIndicator color={colors.muted} style={{ marginTop: 50 }} />}
        renderItem={({ item: n }) => {
          const look = lookOf(n.kind); const said = saidOf(n, t); const why = whyOf(n.data, t);
          return (
            <Press onPress={() => { if (n.link) router.push(n.link as any); }} onLongPress={() => drop(n)} scaleTo={n.link ? 0.985 : 1} style={{ flexDirection: dir, gap: 12, paddingVertical: 13 }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: look.color, alignItems: 'center', justifyContent: 'center' }}><Icon name={look.icon as any} size={22} color="#fff" /></View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}>
                  <T weight="bold" size={15} style={[{ flexShrink: 1 }, side]}>{said.title}</T>
                  {fresh.current.has(n.id) ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand }} /> : null}
                </View>
                <T size={14} style={[{ color: colors.text, opacity: 0.86, lineHeight: 20 }, side]}>{said.body}</T>
                {why ? <T weight="bold" size={13} style={[{ color: ink(colors, '#e5484d') }, side]}>{t('reasonIs', { why })}</T> : null}
                <T muted size={12} style={side}>{ago(n.at)}</T>
              </View>
              {n.cover ? <Image source={{ uri: n.cover }} style={{ width: 44, height: 58, borderRadius: 5, backgroundColor: colors.raised }} contentFit="cover" blurRadius={['waveDown', 'storyDown', 'coverDown', 'staffDown'].includes(n.kind) ? 14 : 0} /> : null}
            </Press>
          );
        }} />
    </View>
  );
}
