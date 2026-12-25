// The accounts that belong with this one; or, for the app's own account, choosing the main account of one (`tie`).
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PeopleShapes, PersonLine, SearchPeople, type Face } from '../components/PeopleParts';
import { GlassIcon, T } from '../components/ui';
import { toast } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { readAffiliates, useAffiliates } from '../lib/affiliates';
import { api } from '../lib/api';
import { sayWhy } from '../lib/sayWhy';
import { useSettings } from '../lib/settings';

export default function Affiliates() {
  const { id, tie } = useLocalSearchParams<{ id?: string; /** The account being tied. */ tie?: string }>(); const { t, colors, rtl } = useSettings(); const { token } = useAccount(); const insets = useSafeAreaInsets();
  const theirs = useAffiliates(Number(id) || 0); const [q, setQ] = useState(''); const [found, setFound] = useState<Face[] | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { readAffiliates(); }, []);
  useEffect(() => {
    if (!tie) return; const n = q.trim().replace(/^@/, ''); if (!n) { setFound(null); return; }
    let live = true; const wait = setTimeout(() => { api<{ people: Face[] }>(`/api/app/people?q=${encodeURIComponent(n)}`, { token }).then((r) => { if (live) setFound(r.people.filter((p) => Number(p.id) !== Number(tie))); }).catch(() => {}); }, 250);
    return () => { live = false; clearTimeout(wait); };
  }, [q, tie, token]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const pick = (p: Face) => {
    if (!tie) { router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } }); return; }
    if (busy) return; setBusy(true);
    api(`/api/app/w/full/person/${Number(tie)}`, { method: 'POST', body: { act: 'tie', main: Number(p.id) }, token }).then(() => { toast(t('powerDone')); readAffiliates(); back(); }).catch((e) => { setBusy(false); toast(sayWhy(e, t)); });
  };
  const list = tie ? found || [] : theirs;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 8, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={back} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t(tie ? 'pickMain' : 'affiliatesWord')}</T><View style={{ width: 44 }} />
      </View>
      {tie ? <SearchPeople value={q} onChange={setQ} /> : null}
      <FlatList data={list} keyExtractor={(p) => String(p.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} renderItem={({ item }) => <PersonLine person={item} onPress={() => pick(item)} />}
        ListEmptyComponent={tie && q.trim() && !found ? <PeopleShapes rows={5} button={false} /> : null} />
    </View>
  );
}
