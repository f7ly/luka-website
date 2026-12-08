// Messages (like SoundCloud): your conversations, newest first, with a search.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { ago, refreshUnread, type Person } from '../lib/social';

type Thread = { person: Person; body: string; trackId: number | null; at: string; mine: boolean; unread: number };

export default function Messages() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [q, setQ] = useState('');
  useFocusEffect(useCallback(() => {
    api<{ threads: Thread[] }>('/api/app/s/inbox', { token: account.token }).then((r) => { setThreads(r.threads); refreshUnread(); }).catch(() => setThreads([]));
  }, [account.token]));
  const shown = (threads || []).filter((x) => !q.trim() || (x.person.name + ' ' + x.person.username + ' ' + x.body).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, gap: 12 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>
          <GlassIcon icon="chevron-back" flip onPress={() => router.back()} />
          <T weight="bold" size={22} style={{ flex: 1 }}>{t('messages')}</T>
        </View>
        <TextInput value={q} onChangeText={setQ} placeholder={t('searchMessages')} placeholderTextColor={colors.faint}
          style={{ height: 42, paddingHorizontal: 14, borderRadius: 21, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto' } as any} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 4, paddingBottom: insets.bottom + 120 }}>
        {!threads ? <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} /> : !shown.length ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noMessages')}</T> : shown.map((x) => (
          <Press key={x.person.id} onPress={() => router.push({ pathname: '/chat', params: { id: String(x.person.id) } })} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 10 }}>
            <Avatar name={x.person.name} uri={x.person.avatar || undefined} size={52} />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
                <T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{x.person.name}</T>
                {x.person.verified ? <VerifiedBadge size={13} /> : null}
              </View>
              <T muted={!x.unread} weight={x.unread ? 'bold' : 'medium'} size={13} numberOfLines={1}>{x.body || '🎵'} · {ago(x.at)}</T>
            </View>
            {x.unread ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><T weight="bold" size={11} style={{ color: colors.bg }}>{x.unread}</T></View> : null}
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}
