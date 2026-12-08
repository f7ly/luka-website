// One conversation: messages and shared songs (tap a song to play it).
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Cover, GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { refreshUnread, type Person } from '../lib/social';

type Msg = { id: number; mine: boolean; body: string; trackId: number | null; at: string };

export default function Chat() {
  const { id, track } = useLocalSearchParams<{ id: string; track?: string }>();
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [person, setPerson] = useState<Person | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState('');
  const [attach, setAttach] = useState<number | null>(track ? Number(track) : null);
  const scroll = useRef<any>(null);
  const load = useCallback(() => api<{ person: Person; messages: Msg[] }>(`/api/app/s/messages/${Number(id)}`, { token: account.token }).then((r) => { setPerson(r.person); setMsgs(r.messages); refreshUnread(); }).catch(() => {}), [id, account.token]);
  useEffect(() => { load(); const timer = setInterval(load, 4000); return () => clearInterval(timer); }, [load]);
  const send = async () => {
    const body = draft.trim();
    if (!body && !attach) return;
    setDraft('');
    const trackId = attach;
    setAttach(null);
    setMsgs([...msgs, { id: -Date.now(), mine: true, body, trackId, at: new Date().toISOString() }]);
    await api(`/api/app/s/messages/${Number(id)}`, { method: 'POST', body: { body, track_id: trackId }, token: account.token }).catch(() => {});
    load();
  };
  const song = (tid: number | null) => {
    const x = tid ? catalog.byId(tid) : undefined;
    if (!x) return null;
    return (
      <Press onPress={() => { player.playList([x], x.id); router.push('/player'); }} style={{ flexDirection: dir, alignItems: 'center', gap: 10, padding: 8, borderRadius: 12, backgroundColor: 'rgba(127,127,127,0.18)' }}>
        <Cover uri={x.cover} size={40} radius={6} />
        <View style={{ flex: 1 }}><T weight="bold" size={13} numberOfLines={1}>{x.title}</T><T muted size={12} numberOfLines={1}>{catalog.artistOf(x).name}</T></View>
        <Icon name="play-circle" size={26} />
      </Press>
    );
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, flexDirection: dir, alignItems: 'center', gap: 12, borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} />
        <Press onPress={() => person && router.push({ pathname: '/person', params: { id: String(person.id) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 10, flex: 1 }}>
          <Avatar name={person?.name || ''} uri={person?.avatar || undefined} size={36} />
          <T weight="bold" size={16} numberOfLines={1}>{person?.name}</T>
        </Press>
      </View>
      <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })} contentContainerStyle={{ padding: 16, gap: 8 }}>
        {msgs.map((m) => (
          <View key={m.id} style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '80%', gap: 6, padding: 10, borderRadius: 16, backgroundColor: m.mine ? colors.text : colors.raised }}>
            {song(m.trackId)}
            {m.body ? <T size={15} style={{ color: m.mine ? colors.bg : colors.text, writingDirection: 'auto' as any }}>{m.body}</T> : null}
          </View>
        ))}
      </ScrollView>
      <View style={{ padding: 10, paddingBottom: insets.bottom + 10, gap: 8, borderTopWidth: 0.5, borderTopColor: colors.line }}>
        {attach ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}><View style={{ flex: 1 }}>{song(attach)}</View><Press onPress={() => setAttach(null)} hitSlop={8}><Icon name="close" size={20} /></Press></View> : null}
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}>
          <TextInput value={draft} onChangeText={setDraft} placeholder={t('writeMessage')} placeholderTextColor={colors.faint} multiline maxLength={1000}
            style={{ flex: 1, minHeight: 42, maxHeight: 120, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 21, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto' } as any} />
          <Press onPress={send} hitSlop={8}><Icon name="arrow-up-circle" size={36} /></Press>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
