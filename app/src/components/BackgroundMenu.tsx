// Changing your profile's background, the same from the editor and from the picture opened big: a photo, a short video, or none.
import { useState } from 'react';
import { useAccount } from '../lib/account';
import { changeBackground, removeBackground, type Back } from '../lib/profilePhotos';
import { useSettings } from '../lib/settings';
import { MenuSheet, toast, type MenuItem } from './WaveSheets';

export function useBackgroundMenu({ has, now, shown, after }: { has: boolean; now: () => Back | null; shown: (back: Back | null) => void; after?: () => void }) {
  const { t } = useSettings();
  const account = useAccount();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (job: (was: Back | null) => Promise<unknown>) => {
    if (busy) { toast(t('stillSaving')); return; }
    const was = now(); setBusy(true);
    try { if (await job(was)) after?.(); } catch (problem: any) { shown(was); toast(problem?.message || t('somethingWrong')); } finally { setBusy(false); }
  };
  const pick = (kind: 'photo' | 'video') => run((was) => changeBackground(account, kind, (b) => shown(b || was), t('videoTooHeavy')));
  const items: MenuItem[] = [
    { icon: 'image-outline', label: t('choosePhotoBack'), onPress: () => pick('photo') },
    { icon: 'videocam-outline', label: t('chooseVideoBack'), hint: t('chooseVideoBackHint'), onPress: () => pick('video') },
    ...(has ? [{ icon: 'trash-outline', label: t('removeBackground'), danger: true, onPress: () => { run(async () => { shown(null); await removeBackground(account); return true; }); } }] : []),
  ];
  return { open: () => setOn(true), busy, sheet: <MenuSheet open={on} onClose={() => setOn(false)} title={t('backgroundWord')} items={items} /> };
}
