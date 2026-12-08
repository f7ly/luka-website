// New message (like SoundCloud): search people; before typing, your recent conversations and the
// people you follow. Tapping someone opens the conversation.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { useInbox, warmChat, type Person } from '../lib/social';

let followingCache: Person[] | null = null;

export default function NewMessage() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const threads = useInbox();
  const [q, setQ] = useState('');
  const [following, setFollowing] = useState<Person[]>(followingCache || []);
  const [found, setFound] = useState<Person[]>([]);
  useEffect(() => {
    api<{ people: Person[] }>('/api/app/s/following', { token: account.token }).then((r) => { followingCache = r.people; setFollowing(r.people); }).catch(() => {});
  }, [account.token]);
  useEffect(() => {
    const n = q.trim();
    if (!n) { setFound([]); return; }
    const timer = setTimeout(() => {
      api<{ people: Person[] }>(`/api/app/people?q=${encodeURIComponent(n)}`, { token: account.token }).then((r) => setFound(r.people)).catch(() => {});
    }, 150);
    return () => clearTimeout(timer);
  }, [q, account.token]);
  const me = Number(account.listener?.id);
  const open = (p: Person) => router.replace({ pathname: '/chat', params: { id: String(p.id) } });
  const row = (p: Person) => (
    <Press key={p.id} onPressIn={() => warmChat(p.id)} onPress={() => open(p)} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 12 }}>
      <Avatar name={p.name} uri={p.avatar || undefined} size={44} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
          <T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>
          {p.verified ? <VerifiedBadge size={13} owner={p.owner} /> : null}
        </View>
        {p.username ? <T muted size={12} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>@{p.username}</T> : null}
      </View>
    </Press>
  );
  const group = (title: string, people: Person[]) => people.length ? (
    <View style={{ gap: 6 }}>
      <T muted weight="bold" size={12} style={{ paddingHorizontal: 4 }}>{title}</T>
      <View style={{ borderRadius: 14, backgroundColor: colors.raised, paddingVertical: 4 }}>{people.map(row)}</View>
    </View>
  ) : null;
  const recent = (threads || []).map((x) => x.person).filter((p) => p.id !== me).slice(0, 8);
  const recentIds = new Set(recent.map((p) => p.id));
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top > 30 ? 14 : insets.top + 8 }}>
      <View style={{ alignItems: 'center', paddingBottom: 10 }}>
        <View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: colors.faint, marginBottom: 10 }} />
        <T weight="bold" size={17}>{t('newMessage')}</T>
      </View>
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 16 }}>
        <View style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: colors.raised }}>
          <Icon name="search" size={17} color={colors.muted} />
          <TextInput value={q} onChangeText={setQ} autoFocus placeholder={t('searchFriends')} placeholderTextColor={colors.faint} autoCapitalize="none" autoCorrect={false}
            style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto' } as any} />
          {q ? <Press onPress={() => setQ('')} hitSlop={8}><Icon name="close-circle" size={17} color={colors.muted} /></Press> : null}
        </View>
        <Press onPress={() => router.back()} hitSlop={8}><T weight="bold" size={15}>{t('cancel')}</T></Press>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: insets.bottom + 60 }}>
        {q.trim()
          ? group(t('othersOnLuka'), found.filter((p) => p.id !== me))
          : <>{group(t('recentChats'), recent)}{group(t('peopleYouFollow'), following.filter((p) => !recentIds.has(p.id)))}</>}
      </ScrollView>
    </View>
  );
}
