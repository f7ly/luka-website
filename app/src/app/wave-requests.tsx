// Who asked to follow you (private account): Confirm or Delete beside each, or several at once with Manage; then people to follow.
import { router } from 'expo-router';
import { says } from '../lib/searchIndex';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InboxRow, InboxShapes, PartTitle, useFit } from '../components/InboxRow';
import { PageHead, SearchBox } from '../components/kit';
import { AllRound } from '../lib/affiliates';
import { FollowButton, whySuggested, type Suggested } from '../components/SuggestedPeople';
import { Avatar, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { toast } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { apart } from '../lib/words';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { loadBadge } from '../lib/waves';

type Asker = Suggested & { at: string };
const PATH = '/api/app/w/follow-requests'; const MORE = '/api/app/w/suggested';

export default function WaveRequests() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets(); const fit = useFit();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [people, setPeople] = useState<Asker[] | null>(peek<{ people: Asker[] }>(PATH, account.token)?.people || null);
  const [suggested, setSuggested] = useState<Suggested[]>(peek<{ people: Suggested[] }>(MORE, account.token)?.people || []);
  const [gone, setGone] = useState<number[]>([]);
  const [q, setQ] = useState('');
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState<'' | 'yes' | 'no'>('');
  const sending = useRef(false);
  const read = useCallback(() => { if (!sending.current) api<{ people: Asker[] }>(PATH, { token: account.token }).then((r) => { if (!sending.current) setPeople(r.people); }).catch(() => {}); }, [account.token]);
  useEffect(() => { read(); api<{ people: Suggested[] }>(MORE, { token: account.token }).then((r) => setSuggested(r.people || [])).catch(() => {}); }, [read, account.token]);
  useFresh(read, { mine: false });
  useEffect(() => { if (people) return; const again = setInterval(read, 4000); return () => clearInterval(again); }, [!people, read]); // eslint-disable-line react-hooks/exhaustive-deps
  const answer = async (ids: number[], yes: boolean) => {
    const before = people || []; sending.current = true;
    if (ids.length > 1 || picking) setBusy(yes ? 'yes' : 'no'); else setPeople(before.filter((x) => !ids.includes(x.id)));
    try {
      await api(PATH, { method: 'POST', token: account.token, body: { ids, accept: yes } });
      setPeople((l) => (l || []).filter((x) => !ids.includes(x.id))); setPicking(false); setPicked([]); loadBadge(account.token);
    } catch (e: any) { setPeople(before); toast(e?.message || t('somethingWrong')); } finally { sending.current = false; setBusy(''); }
  };
  const needle = q.trim().toLowerCase().replace(/^@/, '');
  const list = (people || []).filter((p) => !needle || says(p.name + ' ' + p.username, needle));
  const chosen = picked.filter((x) => people?.some((p) => p.id === x)); const all = Boolean(people?.length) && chosen.length === people!.length;
  const open = (p: Suggested) => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } });
  const flip = (id: number) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const more = picking || needle ? [] : suggested.filter((p) => !gone.includes(p.id) && !people?.some((x) => x.id === p.id));
  const big = (label: string, main: boolean, on: boolean, go: () => void) => (
    <Press onPress={go} disabled={!on || Boolean(busy)} style={{ flex: 1, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? colors.solid : colors.raised, opacity: on ? 1 : 0.45 }}>
      {busy === (main ? 'yes' : 'no') ? <ActivityIndicator color={main ? colors.solidText : colors.text} /> : <T weight="semi" size={16} style={main ? { color: colors.solidText } : undefined}>{label}</T>}
    </Press>
  );
  const small = (label: string, main: boolean, go: () => void) => <Press haptic={main} onPress={go} scaleTo={0.95} style={{ height: 36, borderRadius: 18, paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? colors.solid : colors.raised }}><T weight="semi" size={14} numberOfLines={1} style={main ? { color: colors.solidText } : undefined}>{label}</T></Press>;
  const row = (p: Suggested, line: string, press: () => void, end: React.ReactNode) => (
    <View style={{ paddingHorizontal: 16 }}><InboxRow title={p.name || p.username} marks={p.verified ? <VerifiedBadge of={p} tone={p.verified} size={14} owner={p.owner} /> : null} face={<Avatar name={p.name || p.username} uri={p.avatar || undefined} size={fit.face} />} line={line} onPress={press} end={end} /></View>
  );
  return (
    <AllRound.Provider value>
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead plain size={19} close={picking} title={t('followRequests')} onBack={() => (picking ? (setPicking(false), setPicked([])) : router.canGoBack() ? router.back() : router.replace('/waves' as any))}
        end={people?.length ? <Press onPress={() => (!picking ? setPicking(true) : setPicked(all ? [] : people.map((p) => p.id)))} hitSlop={12} style={{ maxWidth: 110 }}><T weight="semi" size={16} numberOfLines={1}>{t(!picking ? 'manage' : all ? 'deselectAll' : 'selectAll')}</T></Press> : null} />
      <FlatList showsVerticalScrollIndicator={false} data={list} extraData={[picking, picked]} keyExtractor={(p) => String(p.id)} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        ListHeaderComponent={people?.length ? <View pointerEvents={picking ? 'none' : 'auto'} style={{ marginHorizontal: 16, marginTop: 8, marginBottom: 8, opacity: picking ? 0.5 : 1 }}><SearchBox value={q} onChange={setQ} placeholder={t('search')} /></View> : null}
        ListEmptyComponent={!people ? <View style={{ paddingHorizontal: 16 }}><InboxShapes /></View> : needle ? <T muted style={{ textAlign: 'center', marginTop: 40 }}>{t('noResultsFor', { q: q.trim() })}</T> : (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 60, paddingBottom: 24 }}><Icon name="person-add-outline" size={42} color={colors.muted} /><T weight="bold" size={16}>{t('noRequests')}</T></View>
        )}
        ListFooterComponent={people && more.length ? (
          <View>
            <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><PartTitle title={t('suggestedForYou')} /></View>
            {more.map((p) => <View key={p.id}>{row(p, whySuggested(p.reason, t), () => open(p), <View style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}><FollowButton person={p} pill back={p.reason === 'followsYou'} /><Press onPress={() => setGone((g) => [...g, p.id])} hitSlop={10} accessibilityLabel={t('removeWord')}><Icon name="w-close" size={18} color={colors.muted} /></Press></View>)}</View>)}
          </View>
        ) : null}
        renderItem={({ item: p }) => row(p, [p.username ? apart('@' + p.username) : '', ago(p.at)].filter(Boolean).join(' · '), () => (picking ? flip(p.id) : open(p)), picking ? <Icon name={chosen.includes(p.id) ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={chosen.includes(p.id) ? colors.text : colors.muted} /> : (
          <View style={{ flexDirection: dir, gap: 7 }}>{small(t('confirmAsk'), true, () => answer([p.id], true))}{small(t('delete'), false, () => answer([p.id], false))}</View>
        ))} />
      {picking ? (
        <View style={{ flexDirection: dir, gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 12, borderTopWidth: 0.5, borderTopColor: colors.line }}>
          {big(chosen.length ? t('deleteN', { n: chosen.length }) : t('delete'), false, chosen.length > 0, () => answer(chosen, false))}
          {big(chosen.length ? t('confirmN', { n: chosen.length }) : t('confirmAsk'), true, chosen.length > 0, () => answer(chosen, true))}
        </View>
      ) : null}
    </View>
    </AllRound.Provider>
  );
}
