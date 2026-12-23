// New message (like SoundCloud): search people; before typing, your recent conversations and the
// people you follow. Tapping someone opens the conversation.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { loadGroups } from '../lib/groups';
import { leave, reflow } from '../lib/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { chatNow, useInbox, warmChat, type Person } from '../lib/social';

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
  // Picking several: a new group, or more people for one you're in.
  const { group: into, have, with: first } = useLocalSearchParams<{ group?: string; have?: string; /** A new group with this person in it. */ with?: string }>();
  const them = first ? chatNow(Number(first))?.person as Person | undefined : undefined;
  const [many, setMany] = useState(Boolean(into || first));
  const [picked, setPicked] = useState<Person[]>(them ? [them] : []);
  const [name, setName] = useState(''); const [busy, setBusy] = useState(false);
  const already = new Set((have || '').split(',').map(Number));
  const flip = (p: Person) => setPicked((l) => (l.some((x) => x.id === p.id) ? l.filter((x) => x.id !== p.id) : [...l, p].slice(0, 49)));
  const make = async () => {
    if (busy) return; setBusy(true);
    try {
      const r = into ? await api<any>(`/api/app/s/groups/${into}/people`, { method: 'POST', body: { people: picked.map((p) => p.id) }, token: account.token })
        : await api<any>('/api/app/s/groups', { method: 'POST', body: { name: name.trim(), people: picked.map((p) => p.id) }, token: account.token });
      loadGroups(account.token);
      if (r.left) Alert.alert(t('someNotAdded', { n: r.left }));
      if (into) router.back(); else router.replace({ pathname: '/group' as any, params: { id: String(r.id) } });
    } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    setBusy(false);
  };
  const open = (p: Person) => router.replace({ pathname: '/chat', params: { id: String(p.id) } });
  const row = (p: Person) => (
    <Press key={p.id} onPressIn={() => warmChat(p.id)} onPress={() => (many ? flip(p) : open(p))} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 12 }}>
      <Avatar name={p.name} uri={p.avatar || undefined} size={44} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
          <T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>
          {p.verified ? <VerifiedBadge size={13} owner={p.owner} /> : null}
        </View>
        {p.username ? <T muted size={12} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>@{p.username}</T> : null}
      </View>
      {many ? <Icon name={picked.some((x) => x.id === p.id) ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={picked.some((x) => x.id === p.id) ? colors.text : colors.faint} /> : null}
    </Press>
  );
  const group = (title: string, all: Person[]) => { const people = all.filter((p) => !already.has(p.id)); return people.length ? (
    <View style={{ gap: 6 }}>
      <T muted weight="bold" size={12} style={{ paddingHorizontal: 4 }}>{title}</T>
      <View style={{ borderRadius: 14, backgroundColor: colors.raised, paddingVertical: 4 }}>{people.map(row)}</View>
    </View>
  ) : null; };
  const recent = (threads || []).map((x) => x.person).filter((p) => p.id !== me).slice(0, 8);
  const recentIds = new Set(recent.map((p) => p.id));
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top > 30 ? 14 : insets.top + 8 }}>
      <View style={{ alignItems: 'center', paddingBottom: 10 }}>
        <View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: colors.faint, marginBottom: 10 }} />
        <T weight="bold" size={17}>{into ? t('addPeople') : many ? t('newGroup') : t('newMessage')}</T>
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
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: insets.bottom + 60 }}>
        {!many && !q.trim() ? (
          <Press onPress={() => setMany(true)} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.raised }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' }}><Icon name="people" size={21} color={colors.bg} /></View>
            <T weight="bold" size={15} style={{ flex: 1 }}>{t('newGroup')}</T><Icon name="chevron-forward" flip size={17} color={colors.muted} />
          </Press>
        ) : null}
        {many && !into ? (
          <TextInput value={name} onChangeText={setName} maxLength={40} placeholder={t('groupNameOptional')} placeholderTextColor={colors.faint}
            style={{ height: 46, borderRadius: 14, paddingHorizontal: 14, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlign: rtl ? 'right' : 'left' } as any} />
        ) : null}
        {picked.length ? (
          <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8 }}>
            {picked.map((p) => <Animated.View key={p.id} entering={ZoomIn.duration(160)} exiting={leave} layout={reflow}><Press onPress={() => flip(p)} style={{ flexDirection: dir, alignItems: 'center', gap: 6, height: 34, borderRadius: 17, backgroundColor: colors.raised, paddingHorizontal: 5 }}><Avatar name={p.name} uri={p.avatar || undefined} size={26} /><T weight="bold" size={12}>{p.name}</T><Icon name="close" size={14} color={colors.muted} /></Press></Animated.View>)}
          </View>
        ) : null}
        {q.trim()
          ? group(t('othersOnLuka'), found.filter((p) => p.id !== me))
          : <>{group(t('recentChats'), recent)}{group(t('peopleYouFollow'), following.filter((p) => !recentIds.has(p.id)))}</>}
      </ScrollView>
      {many && picked.length >= (into ? 1 : 2) ? (
        <Animated.View entering={FadeInDown.duration(200)} style={{ position: 'absolute', left: 20, right: 20, bottom: insets.bottom + 16 }}>
          <Press onPress={make} disabled={busy} style={{ height: 50, borderRadius: 25, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}><T weight="bold" size={15} style={{ color: colors.accentText }}>{into ? t('addN', { n: picked.length }) : t('makeGroup')}</T></Press>
        </Animated.View>
      ) : null}
    </View>
  );
}
