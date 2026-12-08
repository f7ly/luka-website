// Uploading songs (like SoundCloud): any listener can, and stays a listener. The first time, after
// they confirm the songs are theirs to share, their songs get a page of their own (shown as them).
import { router } from 'expo-router';
import { Alert } from 'react-native';
import { api } from './api';

type Account = { token: string | null; listener: any; reload: () => Promise<unknown>; setAsArtist: (on: boolean) => void };

export function startUpload(account: Account, t: (key: any, vars?: any) => string) {
  if (!account.listener) { router.push('/account'); return; }
  const open = () => router.push({ pathname: '/studio-track', params: { id: 'new', release: '1' } });
  if (account.listener.artist || account.listener.uploadsPage) { open(); return; }
  Alert.alert(t('uploadTitle'), t('uploadRights'), [
    { text: t('cancel'), style: 'cancel' },
    { text: t('uploadAgree'), onPress: async () => {
      try {
        await api('/api/app/artist/become', { method: 'POST', body: { rights: true }, token: account.token });
        await account.reload();
        open();
      } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    } },
  ]);
}
