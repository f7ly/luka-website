// The number on the account: added, changed or removed from here (Settings › Account, and beside 2-step verification).
import { router } from 'expo-router';
import { useState } from 'react';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { MenuRow } from './kit';
import { ProveSheet, type Proof, type Security } from './ProveSheet';
import { MenuSheet, toast } from './WaveSheets';

export function PhoneRow({ data, onChange }: { data: Security | null; onChange: () => void }) {
  const { t } = useSettings(); const account = useAccount(); const [menu, setMenu] = useState(false); const [taking, setTaking] = useState(false);
  if (!data?.phone && !data?.phoneOn) return null;
  const shown = data.phone ? '\u2066' + data.phone + '\u2069' : ''; const write = () => router.push({ pathname: '/phone', params: { link: '1' } } as any);
  const remove = async (proof: Proof) => { await api('/api/app/me/ways/phone/off', { method: 'POST', token: account.token, body: proof }); setTaking(false); toast(t('wayDisconnected', { way: t('phoneNumber') })); onChange(); };
  return <>
    <MenuRow tall={64} icon="w-phone" label={t('phoneNumber')} value={shown || t('addWord2')} onPress={() => (shown ? setMenu(true) : write())} />
    <MenuSheet open={menu} onClose={() => setMenu(false)} title={shown} items={[...(data.phoneOn ? [{ icon: 'w-pen' as const, label: t('phoneChange'), onPress: write }] : []), { icon: 'w-trash' as const, label: t('phoneRemove'), danger: true, onPress: () => setTaking(true) }]} />
    <ProveSheet open={taking} onClose={() => setTaking(false)} onProof={remove} danger title={t('phoneRemove')} action={t('removeWord')} />
  </>;
}
