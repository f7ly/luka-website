// Whose recording a song is, and what they want done when it's in someone's clip. From the artist's studio, or the panel (`staff`), which alone confirms.
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, CardRow, PageHead, Segments } from '../components/kit';
import { EDGE, Field, Head, None, Pill } from '../components/panel/parts';
import { MenuSheet, toast } from '../components/WaveSheets';
import { api } from '../lib/api';
import { goBack } from '../lib/goBack';
import { PANEL, useDo } from '../lib/panel';
import { useSettings } from '../lib/settings';

type Status = 'unconfirmed' | 'confirmed' | 'disputed'; type Policy = 'link' | 'mute' | 'block';
type Rights = { owner: string; distributor: string; isrc: string; upc: string; countries: string[] | null; status: Status; policy: Policy; proof: string };
type Form = Omit<Rights, 'countries'> & { countries: string };
const STATUS = { unconfirmed: 'rtUnconfirmed', confirmed: 'rtConfirmed', disputed: 'rtDisputed' } as const;
const form = (r: Rights): Form => ({ owner: r.owner, distributor: r.distributor, isrc: r.isrc, upc: r.upc, status: r.status, policy: r.policy, proof: r.proof, countries: (r.countries || []).join(', ') });

export default function SongRights() {
  const { id = '', staff } = useLocalSearchParams<{ id: string; staff?: string }>(); const { t, colors } = useSettings(); const insets = useSafeAreaInsets(); const { run, busy, token } = useDo();
  const road = staff ? PANEL + '/rights/song/' + Number(id) : '/api/app/artist/studio/tracks/' + Number(id) + '/rights';
  const [was, setWas] = useState<Form | null>(null); const [now, setNow] = useState<Form | null>(null); const [failed, setFailed] = useState(false); const [leaving, setLeaving] = useState(false);
  const load = useCallback(() => { setFailed(false); return api<Rights>(road, { token, keep: false }).then((r) => { setWas(form(r)); setNow(form(r)); }).catch(() => setFailed(true)); }, [road, token]); useEffect(() => { load(); }, [load]);
  const head = (end?: React.ReactNode) => <PageHead title={t('rights')} onBack={() => (dirty ? setLeaving(true) : goBack())} end={end} />;
  const changed = was && now ? (Object.keys(now) as (keyof Form)[]).filter((k) => now[k] !== was[k]) : []; const dirty = changed.length > 0;
  if (!now || !was) return <View style={{ flex: 1, backgroundColor: colors.page }}>{head()}<None load={!failed} again={failed && load} /></View>;
  const set = (part: Partial<Form>) => setNow((n) => (n ? { ...n, ...part } : n));
  const save = async () => {
    const codes = now.countries.toUpperCase().split(/[^A-Z]+/).filter(Boolean);
    const r = await run<Rights>(road, staff ? 'POST' : 'PUT', Object.fromEntries(changed.map((k) => [k, k === 'countries' ? (codes.length ? codes : null) : now[k]])));
    if (r) { setWas(form(r)); setNow(form(r)); toast(t('pnSaved')); }
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      {head(<View style={{ opacity: dirty ? 1 : 0.4 }} pointerEvents={dirty ? 'auto' : 'none'}><Pill label={t('save')} busy={busy} onPress={save} /></View>)}
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: EDGE, paddingTop: 14, paddingBottom: insets.bottom + 60 }}>
        <Field label={t('rtOwner')} value={now.owner} onChangeText={(owner) => set({ owner })} maxLength={160} />
        <Field label={t('rtDistributor')} value={now.distributor} onChangeText={(distributor) => set({ distributor })} maxLength={160} />
        <Field label="ISRC" value={now.isrc} onChangeText={(isrc) => set({ isrc })} autoCapitalize="characters" autoCorrect={false} maxLength={20} />
        <Field label="UPC" value={now.upc} onChangeText={(upc) => set({ upc })} keyboardType="number-pad" maxLength={20} />
        <Field label={t('rtCountries')} value={now.countries} onChangeText={(countries) => set({ countries })} placeholder={t('rtEverywhere')} autoCapitalize="characters" autoCorrect={false} maxLength={1000} />
        <Field label={t('rtProof')} value={now.proof} onChangeText={(proof) => set({ proof })} tall maxLength={2000} />
        <Head>{t('rtStatus')}</Head>
        {staff ? <Segments value={now.status} onPick={(status) => set({ status, ...(status !== 'confirmed' ? { policy: 'link' as const } : {}) })} items={(Object.keys(STATUS) as Status[]).map((k) => ({ key: k, label: t(STATUS[k]) }))} />
          : <Card><CardRow icon="w-shield" label={t(STATUS[now.status])} chevron={false} last /></Card>}
        <Head>{t('rtPolicy')}</Head>
        {now.status === 'confirmed' ? <Segments value={now.policy} onPick={(policy) => set({ policy })} items={[{ key: 'link', label: t('rtLink') }, { key: 'mute', label: t('rtMute') }, { key: 'block', label: t('rtBlock') }]} />
          : <Card><CardRow icon="w-link" label={t('rtLink')} chevron={false} last /></Card>}
      </ScrollView>
      <MenuSheet open={leaving} onClose={() => setLeaving(false)} title={t('discardAsk')} items={[{ icon: 'w-close', label: t('discardWord'), danger: true, onPress: () => goBack() }]} />
    </KeyboardAvoidingView>
  );
}
