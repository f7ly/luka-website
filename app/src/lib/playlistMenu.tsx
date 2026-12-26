// Everything that can be done to one of your playlists: from its page and from the library.
import { Alert, Platform, Share } from 'react-native';
import { askName } from '../components/TrackMenu';
import type { MenuItem } from '../components/WaveSheets';
import { useAccount } from './account';
import { API_BASE } from './api';
import { useSettings } from './settings';

type Playlist = ReturnType<typeof useAccount>['playlists'][number];

/** `gone`: it was deleted, or left. */
export function usePlaylistMenu() {
  const { t } = useSettings(); const account = useAccount();
  // Shared with friends: a link lets them add their songs.
  const invite = (p: Playlist, code: string) => {
    if (!code) return;
    const link = `${API_BASE}/p/${code}`; const message = t('collabInviteText', { name: p.name });
    Share.share(Platform.OS === 'ios' ? { message, url: link } : { message: `${message}\n${link}` }).catch(() => {});
  };
  return (p: Playlist, gone?: () => void): MenuItem[] => {
    const remove = async () => { await account.deletePlaylist(p.id); gone?.(); };
    // A friend's playlist: they can only leave it.
    if (p.mine === false) return [{ icon: 'exit-outline', label: t('collabLeave'), danger: true, onPress: remove }];
    return [
      { icon: 'create-outline', label: t('rename'), onPress: () => askName(t('rename'), p.name, (name) => account.renamePlaylist(p.id, name), t) },
      p.collab ? { icon: 'person-add-outline', label: t('collabShare'), onPress: () => invite(p, p.invite || '') }
        : { icon: 'person-add-outline', label: t('collabOn'), onPress: async () => { invite(p, await account.setCollab(p.id, true).catch(() => '')); } },
      ...(p.collab ? [{ icon: 'people-outline', label: t('collabOff'), onPress: () => { account.setCollab(p.id, false).catch(() => {}); } }] : []),
      { icon: 'trash-outline', label: t('delete'), danger: true, onPress: () => Alert.alert(t('delete'), p.name, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'default', onPress: remove }]) },
    ];
  };
}
