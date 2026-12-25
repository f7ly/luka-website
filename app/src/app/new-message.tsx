// New message (like SoundCloud): search people; before typing, your recent conversations and the
// people you follow. Tapping someone opens the conversation.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, TextInput, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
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
  const { group: into, have, with: first, many: several } = useLocalSearchParams<{ /** Straight to making a group. */ many?: string; group?: string; have?: string; /** A new group with this person in it. */ with?: string }>();
  const them = first ? chatNow(Number(first))?.person as Person | undefined : undefined;
  const [many, setMany] = useState(Boolean(into || first || several));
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
    <Press key={p.id} onPressIn={() => warmChat(p.id)} onPress={() => open(p)} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 12 }}>
      <Avatar name={p.name} uri={p.avatar || undefined} size={44} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
          <T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>
          {p.verified ? <VerifiedBadge of={p} tone={p.verified} size={13} owner={p.owner} /> : null}
        </View>
        {p.username ? <T muted size={12} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>@{p.username}</T> : null}
      </View>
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
  // Making a group (or adding to one): everyone in one list with a circle beside each, and the button always at the foot.
  if (many) {
    const people = (q.trim() ? found.filter((p) => p.id !== me) : [...recent, ...following.filter((p) => !recentIds.has(p.id))]).filter((p) => !already.has(p.id));
    const can = picked.length >= (into ? 1 : 2);
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top > 30 ? 18 : insets.top + 10 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', height: 40, paddingHorizontal: 16 }}>
          <Press onPress={() => router.back()} hitSlop={12} accessibilityLabel={t('back')} style={{ width: 40, alignItems: rtl ? 'flex-end' : 'flex-start' }}><Icon name="chevron-back" flip size={26} /></Press>
          <T weight="bold" size={18} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{t(into ? 'addPeople' : 'createGroupChat')}</T>
          <View style={{ width: 40 }} />
        </View>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 9, height: 38, marginTop: 6, marginHorizontal: 16, paddingHorizontal: 11, borderRadius: 8, backgroundColor: colors.raised }}>
          <Icon name="search" size={19} color={colors.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder={t('searchNameOrUser')} placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false}
            style={{ flex: 1, color: colors.text, fontFamily: font.regular, fontSize: 15.5, paddingVertical: 0, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
          {q ? <Press onPress={() => setQ('')} hitSlop={10} accessibilityLabel={t('removeWord')}><Icon name="close-circle" size={18} color={colors.muted} /></Press> : null}
        </View>
        {picked.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 14 }} contentContainerStyle={{ minWidth: '100%', flexDirection: dir, gap: 14, paddingHorizontal: 16 }}>
            {picked.map((p) => (
              <Animated.View key={p.id} entering={ZoomIn.duration(160)} exiting={leave} layout={reflow}><Press onPress={() => flip(p)} accessibilityLabel={t('removeWord') + ' ' + p.name} style={{ width: 56, alignItems: 'center', gap: 4 }}>
                <View><Avatar name={p.name} uri={p.avatar || undefined} size={48} /><View style={{ position: 'absolute', top: -2, right: -2, width: 19, height: 19, borderRadius: 10, backgroundColor: colors.raised, borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={11} /></View></View>
                <T size={12} numberOfLines={1} style={{ textAlign: 'center' }}>{p.name}</T>
              </Press></Animated.View>
            ))}
          </ScrollView>
        ) : null}
        {can && !into ? (
          <TextInput value={name} onChangeText={setName} maxLength={40} placeholder={t('groupNameOptional')} placeholderTextColor={colors.muted}
            style={{ height: 40, marginTop: 14, marginHorizontal: 16, borderRadius: 8, paddingHorizontal: 12, backgroundColor: colors.raised, color: colors.text, fontFamily: font.regular, fontSize: 15.5, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
        ) : null}
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 24, paddingBottom: 20 }}>
          {people.length ? <T weight="medium" size={15.5} style={{ marginBottom: 6 }}>{t(q.trim() ? 'othersOnLuka' : 'suggestedWord')}</T> : null}
          {people.map((p) => { const on = picked.some((x) => x.id === p.id); return (
            <Press key={p.id} onPress={() => flip(p)} scaleTo={0.99} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ flexDirection: dir, alignItems: 'center', gap: 12, height: 64 }}>
              <Avatar name={p.name} uri={p.avatar || undefined} size={48} />
              <View style={{ flex: 1, gap: 1 }}>
                <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="medium" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={14} owner={p.owner} /> : null}</View>
                {p.username ? <T muted size={14} numberOfLines={1}>{p.username}</T> : null}
              </View>
              <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: on ? 0 : 1.7, borderColor: colors.faint, backgroundColor: on ? colors.solid : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{on ? <Icon name="checkmark" size={15} color={colors.solidText} /> : null}</View>
            </Press>
          ); })}
          {!people.length && q.trim() ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noResultsFor', { q: q.trim() })}</T> : null}
        </ScrollView>
        <View style={{ borderTopWidth: 0.5, borderTopColor: colors.line, paddingHorizontal: 16, paddingTop: 15, paddingBottom: Math.max(insets.bottom, 14) + 6 }}>
          <Press onPress={make} disabled={!can || busy} scaleTo={0.98} accessibilityState={{ disabled: !can || busy }} style={{ height: 48, borderRadius: 24, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center', opacity: can && !busy ? 1 : 0.45 }}><T weight="bold" size={16} style={{ color: colors.solidText }}>{into ? t('addN', { n: picked.length }) : t('createShort')}</T></Press>
        </View>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top > 30 ? 14 : insets.top + 8 }}>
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
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: insets.bottom + 60 }}>
        {!q.trim() ? (
          <Press onPress={() => setMany(true)} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.raised }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="people" size={21} color={colors.solidText} /></View>
            <T weight="bold" size={15} style={{ flex: 1 }}>{t('newGroup')}</T><Icon name="chevron-forward" flip size={17} color={colors.muted} />
          </Press>
        ) : null}
        {q.trim()
          ? group(t('othersOnLuka'), found.filter((p) => p.id !== me))
          : <>{group(t('recentChats'), recent)}{group(t('peopleYouFollow'), following.filter((p) => !recentIds.has(p.id)))}</>}
      </ScrollView>
    </View>
  );
}
