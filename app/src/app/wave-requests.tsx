// Who asked to follow you (private account): Confirm or Delete beside each, or several at once with Manage; then people to follow.
import { router } from 'expo-router';
import { says } from '../lib/searchIndex';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PeopleShapes, PersonLine, RowButton, SearchPeople } from '../components/PeopleParts';
import { FollowButton, whySuggested, type Suggested } from '../components/SuggestedPeople';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { toast } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { loadBadge } from '../lib/waves';

type Asker = Suggested & { at: string };
const PATH = '/api/app/w/follow-requests'; const MORE = '/api/app/w/suggested';

export default function WaveRequests() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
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
    <Press onPress={go} disabled={!on || Boolean(busy)} style={{ flex: 1, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? colors.brand : colors.raised, opacity: on ? 1 : 0.45 }}>
      {busy === (main ? 'yes' : 'no') ? <ActivityIndicator color={main ? colors.brandText : colors.text} /> : <T weight="bold" size={15} style={main ? { color: colors.brandText } : undefined}>{label}</T>}
    </Press>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 4, flexDirection: dir, alignItems: 'center' }}>
        <View style={{ width: 116, alignItems: rtl ? 'flex-end' : 'flex-start' }}><GlassIcon icon={picking ? 'close' : 'chevron-back'} flip={!picking} onPress={() => (picking ? (setPicking(false), setPicked([])) : router.canGoBack() ? router.back() : router.replace('/waves' as any))} label={t(picking ? 'cancel' : 'back')} /></View>
        <T weight="bold" size={16.5} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{t('followRequests')}</T>
        <View style={{ width: 116, alignItems: rtl ? 'flex-start' : 'flex-end' }}>{people?.length ? <Press onPress={() => (!picking ? setPicking(true) : setPicked(all ? [] : people.map((p) => p.id)))} hitSlop={8} style={{ height: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', backgroundColor: colors.raised }}><T weight="bold" size={14} numberOfLines={1}>{t(!picking ? 'manage' : all ? 'deselectAll' : 'selectAll')}</T></Press> : null}</View>
      </View>
      <FlatList showsVerticalScrollIndicator={false} data={list} extraData={[picking, picked]} keyExtractor={(p) => String(p.id)} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        ListHeaderComponent={people?.length ? <SearchPeople value={q} onChange={setQ} off={picking} /> : null}
        ListEmptyComponent={!people ? <PeopleShapes button={false} /> : needle ? <T muted style={{ textAlign: 'center', marginTop: 40 }}>{t('noResultsFor', { q: q.trim() })}</T> : (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 60, paddingBottom: 24 }}><Icon name="person-add-outline" size={42} color={colors.muted} /><T weight="bold" size={16}>{t('noRequests')}</T></View>
        )}
        ListFooterComponent={people && more.length ? (
          <View>
            <T weight="bold" size={15} style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, textAlign: rtl ? 'right' : 'left' }}>{t('suggestedForYou')}</T>
            {more.map((p) => <PersonLine key={p.id} person={p} under={whySuggested(p.reason, t)} onPress={() => open(p)} end={<View style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}><FollowButton person={p} back={p.reason === 'followsYou'} /><Press onPress={() => setGone((g) => [...g, p.id])} hitSlop={10} accessibilityLabel={t('removeWord')}><Icon name="close" size={20} color={colors.muted} /></Press></View>} />)}
          </View>
        ) : null}
        renderItem={({ item: p }) => (
          <PersonLine person={p} under={[p.name !== p.username ? p.name : '', ago(p.at)].filter(Boolean).join(' · ')} onPress={() => (picking ? flip(p.id) : open(p))}
            end={picking ? <Icon name={chosen.includes(p.id) ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={chosen.includes(p.id) ? colors.text : colors.muted} /> : (
              <View style={{ flexDirection: dir, gap: 6 }}><RowButton main label={t('confirmAsk')} onPress={() => answer([p.id], true)} /><RowButton label={t('delete')} onPress={() => answer([p.id], false)} /></View>
            )} />
        )} />
      {picking ? (
        <View style={{ flexDirection: dir, gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 12, borderTopWidth: 0.5, borderTopColor: colors.line }}>
          {big(chosen.length ? t('deleteN', { n: chosen.length }) : t('delete'), false, chosen.length > 0, () => answer(chosen, false))}
          {big(chosen.length ? t('confirmN', { n: chosen.length }) : t('confirmAsk'), true, chosen.length > 0, () => answer(chosen, true))}
        </View>
      ) : null}
    </View>
  );
}
