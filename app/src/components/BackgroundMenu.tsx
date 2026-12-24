// Changing your profile's background, the same from the editor and from the picture opened big: a photo, a GIF, or none.
import { useState } from 'react';
import { useAccount } from '../lib/account';
import { changeBackground, removeBackground } from '../lib/profilePhotos';
import { useSettings } from '../lib/settings';
import { useFitter } from './PhotoCropper';
import { MenuSheet, toast, type MenuItem } from './WaveSheets';

export function useBackgroundMenu({ has, now, shown, after }: { has: boolean; now: () => string; shown: (uri: string) => void; after?: () => void }) {
  const { t } = useSettings();
  const account = useAccount();
  const fitter = useFitter();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const change = async () => {
    const was = now();
    try { if (await changeBackground(account, { fit: fitter.fit, gifTooBig: t('gifTooBig'), photosOnly: t('photosOnly') }, (uri) => shown(uri ?? was), setBusy)) after?.(); }
    catch (problem: any) { toast(problem?.message || t('somethingWrong')); }
  };
  const remove = async () => {
    const was = now(); setBusy(true); shown('');
    try { await removeBackground(account); after?.(); } catch (problem: any) { shown(was); toast(problem?.message || t('somethingWrong')); } finally { setBusy(false); }
  };
  const items: MenuItem[] = [
    { icon: 'image-outline', label: t('choosePhotoBack'), onPress: change },
    { icon: 'trash-outline', label: t('removeBackground'), danger: true, onPress: remove },
  ];
  // None yet: straight to Photos.
  const open = () => { if (busy) toast(t('stillSaving')); else if (has) setOn(true); else change(); };
  return { open, busy, sheet: <><MenuSheet open={on} onClose={() => setOn(false)} title={t('backgroundWord')} items={items} />{fitter.page}</> };
}
