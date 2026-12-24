// What the app's own account may do about someone, from the three dots: the server says which (and checks each one again).
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { router } from 'expo-router';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { againHidden, onAgain, setHiddenMusic } from '../lib/hiddenMusic';
import { sayWhy } from '../lib/sayWhy';
import { useSettings } from '../lib/settings';
import { MenuSheet, reportReasons, toast, type MenuItem } from './WaveSheets';

export type Full = { edit?: boolean; verify?: string; label?: string; special?: string; hide?: string; ban?: string; delete?: string; /** A page no account runs. */ alone?: boolean };

/** Only decides whether to ask: the server refuses everyone else. */
export const useIsOfficial = () => { const account = useAccount(); return Boolean(account.token) && Number(account.listener?.id) === 19; };
/** Keeps the hidden songs and pages with the rest of the catalog, for the app's own account. */
export function HiddenSync() {
  const account = useAccount(); const catalog = useCatalog(); const on = useIsOfficial(); const { token } = account;
  useEffect(() => {
    if (!on) { setHiddenMusic(null); return; }
    let live = true; let last = 0;
    const read = () => { const mine = ++last; api<any>('/api/app/w/full/hidden', { token, fresh: true } as any).then((r) => { if (live && mine === last) setHiddenMusic(r); }).catch((e) => { if (live && e?.status === 403) setHiddenMusic(null); }); };
    read(); const off = onAgain(read); const back = AppState.addEventListener('change', (s) => { if (s === 'active') read(); });
    return () => { live = false; off(); back.remove(); };
  }, [on, token]);
  // Whatever changed in the catalog may have changed here too.
  useEffect(() => { if (on) againHidden(); }, [on, catalog.config, catalog.all.length, catalog.artists.length]);
  return null;
}
export function useFullMenu({ kind, id, name, done }: { kind: string; id: number; name: string; /** After one is done; `gone` when it was deleted. */ done: (gone: boolean, full: Full | null) => void }) {
  const { t } = useSettings();
  const account = useAccount();
  const [menu, setMenu] = useState<{ title: string; items: MenuItem[] } | null>(null);
  const run = (act: string, more: object = {}) => {
    api<{ full: Full | null }>(`/api/app/w/full/${kind}/${id}`, { method: 'POST', body: { act, ...more }, token: account.token })
      .then((r) => { toast(t('powerDone')); if (kind !== 'person' || act.includes('ban')) againHidden(); done(act === 'delete', r.full); }).catch((e) => toast(sayWhy(e, t)));
  };
  // Asked before what hides, shuts out or deletes.
  const sure = (title: string, item: Omit<MenuItem, 'onPress'>, go: () => void) => setMenu({ title, items: [{ ...item, onPress: go }] });
  const items = (f?: Full | null): MenuItem[] => !f || !account.token ? [] : [
    ...(f.edit ? [{ icon: 'create-outline', label: t('editWord'), onPress: () => router.push({ pathname: '/full-edit' as any, params: { kind, id: String(id) } }) }] : []),
    ...(f.verify ? [{ icon: 'checkmark-circle-outline', label: t(f.verify === 'verify' ? 'giveVerify' : 'takeVerify'), onPress: () => run(f.verify!) }] : []),
    ...(f.label ? [{ icon: 'musical-note-outline', label: t(f.label === 'label' ? 'giveArtist' : 'takeArtist'), onPress: () => run(f.label!) }] : []),
    ...(f.special ? [{ icon: 'key-outline', label: t(f.special === 'special' ? 'giveSpecial' : 'takeSpecial'), onPress: () => run(f.special!) }] : []),
    ...(f.hide ? [f.hide === 'show' ? { icon: 'eye-outline', label: t('showAgain'), onPress: () => run('show') } : { icon: 'eye-off-outline', label: t(kind === 'track' ? 'hideForAll' : 'hideIt'), onPress: () => run('hide') }] : []),
    ...(f.ban === 'unban' ? [{ icon: 'hand-left-outline', label: t('unbanWord'), onPress: () => sure(t('unbanSure', { name }), { icon: 'hand-left-outline', label: t('unbanWord') } as any, () => run('unban')) }] : []),
    ...(f.ban === 'ban' ? [{ icon: 'hand-left-outline', label: t(f.alone ? 'banPage' : 'banWord'), danger: true, onPress: () => setMenu({ title: t('banWhy'), items: reportReasons(t as any, (reason) => sure(t(f.alone ? 'banPageSure' : 'banSure', { name }), { icon: 'hand-left-outline', label: t(f.alone ? 'banPage' : 'banWord'), danger: true } as any, () => run('ban', { reason }))) }) }] : []),
    ...(f.delete ? [{ icon: 'trash-outline', label: t('deleteForGood'), danger: true, onPress: () => sure(t('deleteForGoodSure', { name }), { icon: 'trash-outline', label: t('deleteForGood'), danger: true } as any, () => run('delete', { sure: true })) }] : []),
  ] as MenuItem[];
  return { items, sheet: <MenuSheet open={Boolean(menu)} onClose={() => setMenu(null)} title={menu?.title} items={menu?.items || []} /> };
}
