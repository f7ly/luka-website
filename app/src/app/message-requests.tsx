// Message requests: people you don't follow and never wrote to. "You may know" and Spam beside each other; the
// pencil picks several; a request opens as a chat to take in, clear away or block.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InboxRow, InboxShapes, useFit } from '../components/InboxRow';
import { PageHead, Segments } from '../components/kit';
import { AllRound } from '../lib/affiliates';
import { Avatar, Icon, Press, T, VerifiedBadge } from '../components/ui';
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
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const fit = useFit();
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
  const clearAll = () => Alert.alert(t('deleteAllRequests'), '', [{ text: t('cancel'), style: 'cancel' }, { text: t('deleteAll'), style: 'default', onPress: () => settle(older || !spam || !past ? { all: spam ? 'spam' : 'known' } : { ids: list.map((x) => x.person.id) }) }]);
  const lineOf = (x: Thread) => (x.media ? t(x.media === 'photo' ? 'sentAPhoto' : x.media === 'video' ? 'sentAVideo' : x.media === 'voice' ? 'sentAVoice' : x.media === 'poll' ? 'sentAPoll' : 'stickersWord') : x.story ? t('sentAStory') : x.trackId && !x.body ? t('sentASong') : /\/wave\?id=\d+\s*$/.test(x.body) ? t('sentAWave') : x.body.replace(/\s+/g, ' '));
  const flip = (id: number) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const pill = (label: string, press: () => void, on = true, main = false) => (
    <Press key={label} disabled={!on} onPress={press} scaleTo={0.96} style={{ height: 50, borderRadius: 25, paddingHorizontal: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? colors.solid : colors.raised, opacity: on ? 1 : 0.45 }}><T weight="semi" size={16} numberOfLines={1} style={{ color: main ? colors.solidText : colors.text }}>{label}</T></Press>
  );
  const link = (label: string, press: () => void, size = 14.5) => <Press onPress={press} hitSlop={10}><T weight="bold" size={size} style={{ color: colors.solidInk, textAlign: 'center' }}>{label}</T></Press>;
  const shut = both && ['none', 'followers'].includes(both.who);
  const empty = !both ? <View style={{ paddingHorizontal: 16 }}><InboxShapes /></View> : (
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
    <AllRound.Provider value>
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead plain size={19} close={picking} title={picking && chosen.length ? t('nPicked', { n: chosen.length }) : t('messageRequests')} onBack={() => (picking ? stop() : router.canGoBack() ? router.back() : router.replace('/messages'))}
        end={<Press disabled={!list.length} onPress={() => (picking ? setPicked(chosen.length === list.length ? [] : list.map((x) => x.person.id)) : setPicking(true))} hitSlop={12} scaleTo={0.88} accessibilityLabel={t(picking ? 'selectAll' : 'edit')} style={{ opacity: list.length ? 1 : 0.4 }}><Icon name={picking ? 'checkmark-done-outline' : 'w-pen'} size={24} /></Press>} />
      <Segments style={{ marginHorizontal: 16, marginTop: 8, marginBottom: 10 }} value={spam ? 'spam' : 'known'} onPick={(k) => go(k === 'spam')} items={[{ key: 'known', label: t('youMayKnow') }, { key: 'spam', label: t('spamWord') }]} />
      <FlatList style={{ flex: 1 }} data={list} extraData={[picking, picked]} keyExtractor={(x) => String(x.person.id)} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, paddingBottom: list.length ? insets.bottom + 100 : 20 }}
        ListEmptyComponent={empty}
        ListHeaderComponent={spam && list.length ? <View style={{ paddingHorizontal: 32, paddingTop: 12, paddingBottom: 16, borderBottomWidth: 0.5, borderColor: colors.line }}><T muted size={12} style={{ textAlign: 'center', lineHeight: 16 }}>{t('spamSaid')}</T></View> : null}
        ListFooterComponent={spam && list.length && past ? <Press onPress={() => setOlder(true)} style={{ paddingVertical: 18 }}><T muted size={12.5} style={{ textAlign: 'center' }}>{t('spamOld')} <T weight="bold" size={12.5}>{t('seeAllShort')}</T></T></Press> : null}
        renderItem={({ item: x }) => (
          <View style={{ paddingHorizontal: 16 }}>
            <InboxRow onPress={() => (picking ? flip(x.person.id) : router.push({ pathname: '/chat', params: { id: String(x.person.id) } }))} onLongPress={() => { setPicking(true); flip(x.person.id); }} bold={Boolean(x.unread)} title={x.person.name}
              face={<Avatar name={x.person.name} uri={x.person.avatar || undefined} size={fit.face} />} marks={x.person.verified ? <VerifiedBadge of={x.person} tone={x.person.verified} size={14} owner={x.person.owner} /> : null} line={apart(lineOf(x)) + ' · ' + ago(x.at)}
              end={picking ? <Icon name={picked.includes(x.person.id) ? 'checkmark-circle' : 'ellipse-outline'} size={25} color={picked.includes(x.person.id) ? colors.solidInk : colors.muted} /> : x.unread ? <View style={{ alignSelf: rtl ? 'flex-start' : 'flex-end', width: 10, height: 10, borderRadius: 5, backgroundColor: colors.solid }} /> : null} />
          </View>
        )} />
      {list.length ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 10, flexDirection: dir, justifyContent: 'center', gap: 10 }}>
          {picking ? <>{pill(t('delete'), () => settle({ ids: chosen, accept: false }), chosen.length > 0)}{pill(t('acceptWord'), () => settle({ ids: chosen, accept: true }), chosen.length > 0, true)}</> : pill(t('deleteAll'), clearAll)}
        </View>
      ) : null}
    </View>
    </AllRound.Provider>
  );
}
