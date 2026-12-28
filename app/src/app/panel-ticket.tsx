// A ticket, answered from the control panel: what they wrote, the ready answers, a picture, and closing it.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { None, pickPicture, useDir } from '../components/panel/parts';
import { mineIn, repliesOf, type Said, type Ticket } from '../components/panel/Tickets';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { MenuSheet, RowScroll, toast } from '../components/WaveSheets';
import { absolute, api } from '../lib/api';
import { goBack } from '../lib/goBack';
import { by, putFile, sure, useDo, usePanel } from '../lib/panel';
import { useSettings } from '../lib/settings';

function Picture({ uri }: { uri: string }) {
  const [ratio, setRatio] = useState(1); const { colors } = useSettings();
  return <Image source={{ uri: absolute(uri) }} style={{ width: 230, height: Math.min(340, 230 / ratio), borderRadius: 15, backgroundColor: colors.card }} contentFit="contain" onLoad={(e: any) => { const s = e?.source; if (s?.width && s?.height) setRatio(s.width / s.height); }} />;
}
export default function PanelTicket() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { t, colors, font, rtl } = useSettings(); const dir = useDir(); const insets = useSafeAreaInsets(); const { run, busy, setBusy, token } = useDo();
  const { data, failed, load, set } = usePanel<{ tickets: Ticket[] }>(by('tickets'), 4); const quick = usePanel<{ quickReplies: { title: string; text: string }[] }>(by('tickets/quick-replies'), 300);
  const tk = data?.tickets.find((x) => x.id === Number(id)); const [draft, setDraft] = useState(''); const [menu, setMenu] = useState(false); const scroll = useRef<any>(null); const told = useRef(0);
  const said = useMemo<Said[]>(() => { if (!tk) return []; const r = repliesOf(tk); return [{ sender: 'user', message: tk.message, image_url: tk.image_url, at: tk.created_at }, ...(r.length || !tk.admin_reply ? r : [{ sender: 'admin', message: tk.admin_reply, image_url: tk.admin_image_url, at: tk.admin_reply_at }])]; }, [tk]);
  useEffect(() => { const x = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80); return () => clearTimeout(x); }, [said.length]);
  const save = async (body: Record<string, unknown>, after?: () => void) => { const ok = await run(by('tickets/' + id), 'PUT', body); if (!ok) return false; if (data && body.status) set({ tickets: data.tickets.map((x) => (x.id === Number(id) ? { ...x, status: body.status as Ticket['status'] } : x)) }); after?.(); load(); return true; };
  const send = async () => { const words = draft.trim(); if (!words || busy) return; setDraft(''); if (!(await save({ admin_reply: words, ...(tk?.status === 'open' ? { status: 'in_progress' } : {}) }))) setDraft(words); };
  const picture = async () => { const p = await pickPicture(0.8); if (!p) return; setBusy(true); try { const url = await putFile(token, p); await save({ admin_reply: draft.trim(), admin_image_url: url }, () => setDraft('')); } catch (e: any) { toast(e?.message || t('somethingWrong')); } finally { setBusy(false); } };
  const write = (v: string) => { setDraft(v); if (v.trim() && Date.now() - told.current > 2500) { told.current = Date.now(); api(by('tickets/' + id + '/typing'), { method: 'PUT', body: {}, token, keep: false }).catch(() => {}); } };
  const name = tk?.listener?.name || tk?.name || '#' + id; const closed = tk?.status === 'closed';
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.page }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 14, paddingBottom: 10, flexDirection: dir, alignItems: 'center', gap: 11 }}>
        <GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} />
        <Press disabled={!tk?.listener} onPress={() => router.push({ pathname: '/panel-person', params: { id: String(tk!.listener!.id) } })} scaleTo={0.98} style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 11 }}>
          <Avatar name={name} uri={absolute(tk?.listener?.avatar) || undefined} size={40} />
          <View style={{ flex: 1 }}><View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}><T weight="bold" size={16.5} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</T>{tk?.listener?.verified ? <VerifiedBadge tone={tk.listener.verified} size={14} /> : null}</View><T muted size={13}>#{id}</T></View>
        </Press>
        {tk ? <Press onPress={() => save({ status: closed ? 'in_progress' : 'closed' }, () => toast(t(closed ? 'pnDone' : 'pnClosed')))} scaleTo={0.95} style={{ height: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="semi" size={14.5}>{t(closed ? 'pnReopen' : 'pnClose')}</T></Press> : null}
        <Press onPress={() => setMenu(true)} hitSlop={8} scaleTo={0.9} accessibilityLabel={t('more')}><Icon name="w-more" size={24} /></Press>
      </View>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} keyboardDismissMode="interactive" contentContainerStyle={{ padding: 16, gap: 9, flexGrow: 1, justifyContent: 'flex-end' }}>
        {!tk ? <None load={!data} again={!data && failed && load} /> : said.map((m, i) => { const mine = mineIn(m); return (
          <View key={i} style={{ alignSelf: mine !== rtl ? 'flex-end' : 'flex-start', maxWidth: '82%', gap: 7, borderRadius: 21, paddingHorizontal: m.image_url && !m.message ? 6 : 15, paddingVertical: m.image_url && !m.message ? 6 : 10, backgroundColor: mine ? colors.mine : colors.raised }}>
            {m.image_url ? <Picture uri={m.image_url} /> : null}{m.message ? <T size={16} selectable style={{ color: mine ? colors.mineText : colors.text, lineHeight: 23 }}>{m.message}</T> : null}
          </View>); })}
      </ScrollView>
      {tk && !closed ? (
        <View style={{ paddingBottom: insets.bottom + 8 }}>
          {!draft && quick.data?.quickReplies.length ? <RowScroll style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 14, paddingBottom: 10, flexDirection: dir }}>{quick.data.quickReplies.map((q, i) => <Press key={i} onPress={() => setDraft(q.text)} scaleTo={0.95} style={{ height: 38, paddingHorizontal: 15, borderRadius: 19, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="medium" size={14.5} numberOfLines={1} style={{ maxWidth: 200 }}>{q.title || q.text}</T></Press>)}</RowScroll> : null}
          <View style={{ flexDirection: dir, alignItems: 'flex-end', gap: 9, paddingHorizontal: 14 }}>
            <Press onPress={picture} disabled={busy} scaleTo={0.9} accessibilityLabel={t('pnPhoto')} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-picture" size={23} /></Press>
            <TextInput value={draft} onChangeText={write} placeholder={t('pnWrite')} placeholderTextColor={colors.muted} multiline numberOfLines={1} maxLength={5000} style={{ flex: 1, minHeight: 48, maxHeight: 130, ...font.regular, fontSize: 16, color: colors.text, textAlign: rtl ? 'right' : 'left', backgroundColor: colors.raised, borderRadius: 24, paddingHorizontal: 17, paddingTop: 13, paddingBottom: 13 }} />
            <Press haptic onPress={send} disabled={busy || !draft.trim()} scaleTo={0.9} accessibilityLabel={t('pnSend')} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: draft.trim() ? colors.solid : colors.raised, alignItems: 'center', justifyContent: 'center' }}>{busy ? <ActivityIndicator color={draft.trim() ? colors.solidText : colors.text} /> : <Icon name="arrow-up" size={22} color={draft.trim() ? colors.solidText : colors.muted} />}</Press>
          </View>
        </View>) : <View style={{ height: insets.bottom + 8 }} />}
      <MenuSheet open={menu} onClose={() => setMenu(false)} items={[{ icon: 'w-bin', label: t('pnDelete'), danger: true, onPress: () => sure(t('pnDelTicket'), t('pnDelete'), t('cancel'), async () => { if (await run(by('tickets/' + id), 'DELETE')) { toast(t('pnDeleted')); goBack(); } }) }]} />
    </KeyboardAvoidingView>
  );
}
