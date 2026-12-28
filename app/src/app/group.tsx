// A group chat: who said what (see ChatView); its page (name, people, mute, leave) opens from the top.
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, Modal, ScrollView, Share, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReadersSheet, TimerSheet, timerWord } from '../components/ChatMore';
import { ChatHead, ChatView } from '../components/ChatView';
import { GroupFace } from '../components/GroupFace';
import { Card, CardRow } from '../components/kit';
import { Avatar, GlassIcon, Icon, Press, T } from '../components/ui';
import { toast, ToastHost } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { groupNote, groupTitle, loadGroups, type GroupMsg, type GroupPage } from '../lib/groups';
import { liveOn, onLive, subscribeLive } from '../lib/live';
import { setOpenLink } from '../lib/notifications';
import { handing } from '../lib/sending';
import { useSettings } from '../lib/settings';
import { refreshUnread, type Msg } from '../lib/social';

const TONES = ['#ff8a65', '#4fc3f7', '#aed581', '#ba68c8', '#ffd54f', '#f06292', '#4db6ac', '#9fa8da'];
/** The same ones, deep enough to read on a light page. */
const DEEP = ['#c4431c', '#0277a8', '#4d7c1f', '#8e24aa', '#946200', '#c2185b', '#00796b', '#4a5ab5'];

export default function Group() {
  const params = useLocalSearchParams<{ id: string; /** A line found by searching. */ at?: string }>(); const id = Number(params.id); const path = `/api/app/s/groups/${id}`; const place = useMemo(() => ({ id, group: true }), [id]);
  useFocusEffect(useCallback(() => { setOpenLink(`/group?id=${id}`); return () => setOpenLink(''); }, [id]));
  const { t, colors } = useSettings(); const account = useAccount(); const token = account.token; const me = Number(account.listener?.id);
  const [d, setD] = useState<GroupPage | null>(peek<GroupPage>(path, token) || null); const [gone, setGone] = useState(false); const [info, setInfo] = useState(false); const [typing, setTyping] = useState(''); const [readers, setReaders] = useState<GroupMsg | null>(null);
  const load = useCallback((sure?: boolean) => api<GroupPage>(path, { token }).then((r) => { if (!sure && handing(place)) return; setD(r); refreshUnread(); }).catch((e: any) => { if (e?.status === 404) setGone(true); }), [path, token, place]);
  const live = useSyncExternalStore(subscribeLive, liveOn, liveOn);
  useEffect(() => { load(); const timer = setInterval(load, live ? 20000 : 3000); return () => clearInterval(timer); }, [load, live]);
  const typingOff = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => onLive((note) => {
    if (note.id !== id) return;
    if (note.t === 'group') { setTyping(''); load(); }
    if (note.t === 'group-typing') { setTyping(note.name || ''); if (typingOff.current) clearTimeout(typingOff.current); typingOff.current = setTimeout(() => setTyping(''), 4500); }
  }), [id, load]);
  useEffect(() => () => { if (typingOff.current) clearTimeout(typingOff.current); }, []);
  const patch = (mid: number, x: Partial<Msg> | null) => setD((o) => (o ? { ...o, messages: x ? o.messages.map((m) => (m.id === mid ? { ...m, ...x } as GroupMsg : m)) : o.messages.filter((m) => m.id !== mid) } : o));
  const people = d?.group.people || []; const others = people.filter((p) => p.id !== me);
  // The last of yours that someone has read, and who.
  const seen = useMemo(() => {
    const read = (d?.read || []).filter((r) => r.id !== me);
    for (const m of [...(d?.messages || [])].reverse()) if (m.mine && !m.note) { const by = read.filter((r) => Date.parse(r.at) >= Date.parse(m.at)); if (by.length) return { m, faces: by.map((r) => people.find((p) => p.id === r.id)).filter(Boolean) as typeof people }; }
    return null;
  }, [d, me]); // eslint-disable-line react-hooks/exhaustive-deps

  if (gone) return (
    <View style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 30 }}>
      <T muted style={{ textAlign: 'center' }}>{t('groupGone')}</T>
      <Press onPress={() => (router.canGoBack() ? router.back() : router.replace('/messages'))}><T weight="bold">{t('back')}</T></Press>
    </View>
  );
  const name = d ? groupTitle(d.group, me) : ''; const writer = typing ? people.find((p) => p.name === typing) : null;
  return (
    <ChatView place={place} me={me} messages={d?.messages || []} loaded={Boolean(d)} draftKey={me + ':g' + id} name={name} foundAt={params.at} reload={() => load(true)} patch={patch} onLeft={() => loadGroups(token)} onTyping={() => { api(path + '/typing', { method: 'POST', token }).catch(() => {}); }}
      typing={typing ? writer || true : null} seen={seen ? { id: seen.m.id, faces: seen.faces, onPress: () => setReaders(seen.m) } : null}
      nameOf={(m) => <T weight="semi" size={12.5} style={{ color: (colors.dark ? TONES : DEEP)[(m.by?.id || 0) % TONES.length], paddingHorizontal: 8, marginBottom: 3 }}>{m.by?.name}</T>} noteOf={(m) => groupNote(t, m.note!, m.mine, m.by?.name || '', m.body)}
      more={(m) => ({ readers: m.mine ? () => setReaders(m as GroupMsg) : undefined, extra: m.mine ? [] : [{ icon: 'w-report', label: t('reportChat'), danger: true, onPress: () => { api(`${path}/report/${m.id}`, { method: 'POST', token }).catch(() => {}); toast(t('reportSent')); } }] })}
      head={<ChatHead onBack={() => (router.canGoBack() ? router.back() : router.replace('/messages'))} face={<GroupFace faces={others} size={44} />} name={name} line={typing ? t('someoneTyping', { name: typing }) : d ? t('peopleN', { n: people.length }) : ''} onPress={() => setInfo(true)} end={<GlassIcon icon="ellipsis-horizontal" onPress={() => setInfo(true)} label={t('groupInfo')} />} />}>
      <ReadersSheet m={readers} onClose={() => setReaders(null)} people={people} read={d?.read || []} me={me} />
      {d ? <Info open={info} onClose={() => setInfo(false)} page={d} me={me} path={path} token={token} reload={load} /> : null}
    </ChatView>
  );
}

/** The group's own page: its name, who is in it, mute and leave. */
function Info({ open, onClose, page, me, path, token, reload }: { open: boolean; onClose: () => void; page: GroupPage; me: number; path: string; token: string | null; reload: () => Promise<unknown> }) {
  const { t, colors, font, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const g = page.group;
  const [name, setName] = useState(g.name); const [muted, setMuted] = useState(g.muted); const [timing, setTiming] = useState(false); const [hours, setHours] = useState(page.timer || 0);
  useEffect(() => { setHours(page.timer || 0); }, [page.timer]);
  useEffect(() => { if (open) { setName(g.name); setMuted(g.muted); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (p: string, method: 'POST' | 'DELETE' | 'PATCH', body?: any) => api(path + p, { method, ...(body ? { body } : {}), token }).then(() => { reload(); loadGroups(token); }).catch((e: any) => toast(e?.message || t('somethingWrong')));
  const saveName = () => { if (name.trim() !== g.name) act('', 'PATCH', { name: name.trim() }); };
  const sure = (title: string, yes: string, go: () => void) => Alert.alert(title, undefined, [{ text: t('cancel'), style: 'cancel' }, { text: yes, style: 'default', onPress: go }]);
  const line = { flexDirection: dir, alignItems: 'center' as const, gap: 12, paddingHorizontal: 15, paddingVertical: 9 };
  const away = (x: Record<string, string>) => { saveName(); onClose(); setTimeout(() => router.push({ pathname: '/chat-info', params: { group: String(g.id), ...x } }), 300); };
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { saveName(); onClose(); }}>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={{ flexDirection: dir, alignItems: 'center', padding: 16 }}>
          <T weight="bold" size={18} style={{ flex: 1 }}>{t('groupInfo')}</T>
          <Press onPress={() => { saveName(); onClose(); }} hitSlop={8}><T weight="bold" size={15}>{t('done')}</T></Press>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 40, gap: 10 }}>
          <View style={{ alignItems: 'center', gap: 14, marginBottom: 6 }}>
            <GroupFace faces={g.people.filter((p) => p.id !== me)} size={104} />
            <TextInput value={name} onChangeText={setName} onSubmitEditing={saveName} maxLength={40} placeholder={t('groupName')} placeholderTextColor={colors.faint} returnKeyType="done"
              style={{ alignSelf: 'stretch', height: 46, borderRadius: 23, backgroundColor: colors.raised, color: colors.text, ...font.bold, fontSize: 17, textAlign: 'center', outlineStyle: 'none' } as any} />
          </View>
          <Card>
            <CardRow icon="w-mute" label={t('muteMessages')} on={muted} onSwitch={(v) => { setMuted(v); act('/mute', v ? 'POST' : 'DELETE'); }} />
            <CardRow icon="w-timer" label={t('timerWord')} value={timerWord(hours, t)} onPress={() => setTiming(true)} last />
          </Card>
          <Card>
            <CardRow icon="w-photo" label={t('photosAndMore')} onPress={() => away({ show: 'photos' })} />
            <CardRow icon="w-star" label={t('starredWord')} onPress={() => away({ show: 'stars' })} />
            <CardRow icon="w-search" label={t('searchThisChat')} onPress={() => away({ find: '1' })} last />
          </Card>
          <Card>
            <CardRow icon="person-add-outline" label={t('addPeople')} onPress={() => { saveName(); onClose(); setTimeout(() => router.push({ pathname: '/new-message', params: { group: String(g.id), have: g.people.map((p) => p.id).join(',') } }), 300); }} />
            <CardRow icon="link-outline" label={t('groupLink')} last={!g.runs} onPress={() => api<{ code: string }>(path + '/invite', { method: 'POST', token }).then((r) => { const link = 'https://app.lukahere.com/g/' + r.code; Share.share({ message: link, url: link }).catch(() => {}); }).catch((e: any) => toast(e?.message || t('somethingWrong')))} />
            {g.runs ? <CardRow icon="unlink-outline" label={t('groupLinkOff')} onPress={() => sure(t('groupLinkOffAsk'), t('groupLinkOff'), () => { act('/invite', 'DELETE'); toast(t('done')); })} last /> : null}
          </Card>
          <View style={{ gap: 8 }}>
            <T muted weight="bold" size={12} style={{ paddingHorizontal: 4 }}>{t('peopleN', { n: g.people.length })}</T>
            <View style={{ borderRadius: 24, backgroundColor: colors.raised, overflow: 'hidden' }}>
              {g.people.map((p) => (
                <Press key={p.id} onPress={() => { onClose(); setTimeout(() => router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(p.id) } }), 250); }} style={line}>
                  <Avatar name={p.name} uri={p.avatar || undefined} size={44} />
                  <View style={{ flex: 1 }}><T weight="semi" size={16} numberOfLines={1}>{p.id === me ? t('youWord') : p.name}</T>{p.id === g.owner ? <T muted size={12}>{t('groupOwner')}</T> : g.admins?.includes(p.id) ? <T muted size={12}>{t('groupAdmin')}</T> : null}</View>
                  {g.mine && p.id !== me ? <Press onPress={() => act('/people/' + p.id, 'PATCH', { admin: !g.admins?.includes(p.id) })} hitSlop={8} accessibilityLabel={t(g.admins?.includes(p.id) ? 'adminOff' : 'adminOn')} style={{ height: 30, paddingHorizontal: 11, borderRadius: 15, backgroundColor: colors.bg, justifyContent: 'center' }}><T weight="bold" size={12}>{t(g.admins?.includes(p.id) ? 'adminOff' : 'adminOn')}</T></Press> : null}
                  {p.id !== me && (g.mine || (g.runs && p.id !== g.owner && !g.admins?.includes(p.id))) ? <Press onPress={() => sure(t('removeFromGroup', { name: p.name }), t('remove'), () => act('/people/' + p.id, 'DELETE'))} hitSlop={8} accessibilityLabel={t('remove')}><Icon name="close" size={19} color={colors.muted} /></Press> : null}
                </Press>
              ))}
            </View>
          </View>
          <Press onPress={() => sure(t('leaveGroupQ'), t('leaveGroup'), () => { api(path + '/leave', { method: 'POST', token }).then(() => { loadGroups(token); onClose(); setTimeout(() => (router.canGoBack() ? router.back() : router.replace('/messages')), 250); }).catch((e: any) => toast(e?.message || t('somethingWrong'))); })} style={{ height: 54, borderRadius: 24, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" size={15} style={{ color: colors.red }}>{t('leaveGroup')}</T>
          </Press>
        </ScrollView>
        <TimerSheet kind="group" id={g.id} open={timing} onClose={() => setTiming(false)} hours={hours} onSet={setHours} />
        <ToastHost />
      </View>
    </Modal>
  );
}
