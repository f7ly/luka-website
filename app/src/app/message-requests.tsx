// Message requests: people you don't follow and never wrote to. "You may know" and Spam beside each other; the
// pencil picks several; a request opens as a chat to take in, clear away or block.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PeopleShapes } from '../components/PeopleParts';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { toast } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';
import { ago, loadInbox, refreshUnread, type Thread } from '../lib/social';
import { apart } from '../lib/words';

const PATH = '/api/app/s/requests'; const MONTH = 30 * 864e5;
type Both = { known: Thread[]; spam: Thread[]; who: string; hide: boolean };

export default function MessageRequests() {
  const { t, colors, rtl } = useSettings();
  const { token } = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const [both, setBoth] = useState<Both | null>(() => peek<Both>(PATH, token) || null);
  const [spam, setSpam] = useState(false);
  const [older, setOlder] = useState(false);
  const [picking, setPicking] = useState(false); const [picked, setPicked] = useState<number[]>([]);
  const read = useCallback(() => { api<Both>(PATH, { token }).then(setBoth).catch(() => {}); }, [token]);
  useFocusEffect(read); useFresh(read, { mine: false });
  useEffect(() => { if (both) return; const id = setInterval(read, 4000); return () => clearInterval(id); }, [!both, read]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = (spam ? both?.spam : both?.known) || [];
  const list = spam && !older ? all.filter((x) => Date.now() - Date.parse(x.at) < MONTH) : all;
  const past = all.length - list.length;
  const chosen = picked.filter((id) => list.some((x) => x.person.id === id));
  const stop = () => { setPicking(false); setPicked([]); };
  const go = (next: boolean) => { setSpam(next); stop(); };
  const settle = (body: { ids?: number[]; all?: string; accept?: boolean }) => {
    const out = (x: Thread) => !(body.all || body.ids?.includes(x.person.id));
    const was = both; if (both) setBoth(spam ? { ...both, spam: both.spam.filter(out) } : { ...both, known: both.known.filter(out) }); stop();
    api(PATH, { method: 'POST', body, token }).then(() => { read(); loadInbox(); refreshUnread(); }).catch((e: any) => { setBoth(was); toast(e?.message || t('somethingWrong')); });
  };
  const clearAll = () => Alert.alert(t('deleteAllRequests'), '', [{ text: t('cancel'), style: 'cancel' }, { text: t('deleteAll'), style: 'destructive', onPress: () => settle(older || !spam || !past ? { all: spam ? 'spam' : 'known' } : { ids: list.map((x) => x.person.id) }) }]);
  const lineOf = (x: Thread) => (x.media ? t(x.media === 'photo' ? 'sentAPhoto' : x.media === 'video' ? 'sentAVideo' : x.media === 'voice' ? 'sentAVoice' : x.media === 'poll' ? 'sentAPoll' : 'stickersWord') : x.story ? t('sentAStory') : x.trackId && !x.body ? t('sentASong') : /\/wave\?id=\d+\s*$/.test(x.body) ? t('sentAWave') : x.body.replace(/\s+/g, ' '));
  const flip = (id: number) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const tab = (on: boolean, label: string, n: number, press: () => void) => (
    <Pressable onPress={press} accessibilityRole="tab" accessibilityState={{ selected: on }} style={{ flex: 1, height: 30, borderRadius: 7, flexDirection: dir, gap: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.text : colors.raised }}>
      <T weight="bold" size={12.5} style={{ color: on ? colors.bg : colors.text }}>{label}</T>{n ? <T weight="medium" size={12.5} style={{ color: on ? colors.bg : colors.muted }}>{n}</T> : null}
    </Pressable>
  );
  const link = (label: string, press: () => void, size = 14.5) => <Press onPress={press} hitSlop={10}><T weight="bold" size={size} style={{ color: colors.brandInk, textAlign: 'center' }}>{label}</T></Press>;
  const shut = both && ['none', 'followers'].includes(both.who);
  const empty = !both ? <PeopleShapes button={false} /> : (
    <View style={{ flex: 1, alignItems: 'center', paddingTop: 96, paddingHorizontal: 40 }}>
      <View style={{ width: 86, height: 86, borderRadius: 43, borderWidth: 2, borderColor: colors.text, alignItems: 'center', justifyContent: 'center' }}><Icon name="paper-plane-outline" size={42} /></View>
      <T weight="bold" size={21} style={{ marginTop: 18, textAlign: 'center' }}>{t(spam ? 'noSpam' : 'noMessageRequests')}</T>
      <T muted size={14.5} style={{ marginTop: 14, textAlign: 'center', lineHeight: 20 }}>{t(spam ? 'noSpamSaid' : shut ? 'requestsOffSaid' : 'noRequestsSaid')}</T>
      {spam && past ? <Press onPress={() => setOlder(true)} hitSlop={8} style={{ marginTop: 18 }}><T muted size={12.5} style={{ textAlign: 'center' }}>{t('spamOld')} <T weight="bold" size={12.5}>{t('seeAllShort')}</T></T></Press> : null}
      <View style={{ height: 32 }} />
      {spam ? link(t('filterWordsManage'), () => router.push({ pathname: '/wave-settings', params: { page: 'keywords' } })) : link(t('manageRequests'), () => router.push({ pathname: '/wave-settings', params: { page: 'requests' } }))}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 4, paddingHorizontal: 15, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon={picking ? 'close' : 'chevron-back'} flip={!picking} onPress={() => (picking ? stop() : router.canGoBack() ? router.back() : router.replace('/messages'))} label={t('back')} />
        <T weight="bold" size={16} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{picking && chosen.length ? t('nPicked', { n: chosen.length }) : t('messageRequests')}</T>
        <View style={{ opacity: list.length ? 1 : 0.4 }}><GlassIcon icon={picking ? 'checkmark-done-outline' : 'pencil-outline'} disabled={!list.length} onPress={() => (picking ? setPicked(chosen.length === list.length ? [] : list.map((x) => x.person.id)) : setPicking(true))} label={t(picking ? 'selectAll' : 'edit')} /></View>
      </View>
      <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 15, paddingTop: 20, paddingBottom: 12 }}>
        {tab(!spam, t('youMayKnow'), both?.known.length || 0, () => go(false))}
        {tab(spam, t('spamWord'), both?.spam.length || 0, () => go(true))}
      </View>
      <FlatList style={{ flex: 1 }} data={list} extraData={[picking, picked]} keyExtractor={(x) => String(x.person.id)} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, paddingBottom: 20 }}
        ListEmptyComponent={empty}
        ListHeaderComponent={spam && list.length ? <View style={{ paddingHorizontal: 32, paddingTop: 12, paddingBottom: 16, borderBottomWidth: 0.5, borderColor: colors.line }}><T muted size={12} style={{ textAlign: 'center', lineHeight: 16 }}>{t('spamSaid')}</T></View> : null}
        ListFooterComponent={spam && list.length && past ? <Press onPress={() => setOlder(true)} style={{ paddingVertical: 18 }}><T muted size={12.5} style={{ textAlign: 'center' }}>{t('spamOld')} <T weight="bold" size={12.5}>{t('seeAllShort')}</T></T></Press> : null}
        renderItem={({ item: x }) => (
          <Press onPress={() => (picking ? flip(x.person.id) : router.push({ pathname: '/chat', params: { id: String(x.person.id) } }))} onLongPress={() => { setPicking(true); flip(x.person.id); }} scaleTo={0.985} style={{ flexDirection: dir, alignItems: 'center', gap: 12, height: 70, paddingHorizontal: 15 }}>
            <Avatar name={x.person.name} uri={x.person.avatar || undefined} size={54} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight={x.unread ? 'bold' : 'medium'} size={15} numberOfLines={1} style={{ flexShrink: 1, ...side }}>{x.person.name}</T>{x.person.verified ? <VerifiedBadge of={x.person} tone={x.person.verified} size={13} owner={x.person.owner} /> : null}</View>
              <View style={{ flexDirection: dir }}><T muted={!x.unread} weight={x.unread ? 'bold' : 'regular'} size={14} numberOfLines={1} style={{ flexShrink: 1, ...side }}>{apart(lineOf(x))}</T><T muted size={14}>{' · ' + ago(x.at)}</T></View>
            </View>
            {picking ? <Icon name={picked.includes(x.person.id) ? 'checkmark-circle' : 'ellipse-outline'} size={25} color={picked.includes(x.person.id) ? colors.brandInk : colors.muted} /> : null}
          </Press>
        )} />
      {list.length ? (
        <View style={{ borderTopWidth: 0.5, borderColor: colors.line, paddingBottom: insets.bottom + 4, flexDirection: dir }}>
          {picking ? (['accept', 'delete'] as const).map((k) => (
            <Press key={k} disabled={!chosen.length} onPress={() => settle({ ids: chosen, accept: k === 'accept' })} style={{ flex: 1, height: 50, alignItems: 'center', justifyContent: 'center', opacity: chosen.length ? 1 : 0.4 }}><T weight="bold" size={15} style={k === 'delete' ? { color: colors.danger } : undefined}>{t(k === 'accept' ? 'acceptWord' : 'delete')}</T></Press>
          )) : <Press onPress={clearAll} style={{ flex: 1, height: 50, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: colors.danger }}>{t('deleteAll')}</T></Press>}
        </View>
      ) : null}
    </View>
  );
}
