// Long list of things to do with a song: like it, add it to a playlist, share it.
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Alert, Modal, Platform, Pressable, ScrollView, Share, View } from 'react-native';
import { useAccount } from '../lib/account';
import { API_BASE } from '../lib/api';
import type { Track } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { Cover, Glass, Icon, Press, T, useRow } from './ui';

type Menu = { open: (track: Track, options?: { playlistId?: number }) => void };
const MenuContext = createContext<Menu>({ open: () => {} });

export const shareTrack = (track: Track) =>
  Share.share({ message: `${track.title} — LuKa\n${API_BASE}/track/${track.id}`, url: `${API_BASE}/track/${track.id}` });

export function askName(title: string, initial: string, onDone: (name: string) => void, t: (k: any) => string) {
  // The text box in an alert only exists on iPhone; the web preview uses the browser's own.
  if (Platform.OS === 'web') {
    const value = typeof window !== 'undefined' ? window.prompt(title, initial) : null;
    const name = (value || '').trim();
    if (name) onDone(name);
    return;
  }
  Alert.prompt(title, undefined, [
    { text: t('cancel'), style: 'cancel' },
    { text: t('save'), onPress: (value?: string) => { const name = (value || '').trim(); if (name) onDone(name); } },
  ], 'plain-text', initial);
}

export function TrackMenuProvider({ children }: { children: ReactNode }) {
  const { t, colors } = useSettings();
  const account = useAccount();
  const row = useRow();
  const [track, setTrack] = useState<Track | null>(null);
  const [inPlaylist, setInPlaylist] = useState<number | undefined>();
  const [picking, setPicking] = useState(false);

  const open = useCallback((next: Track, options?: { playlistId?: number }) => { setTrack(next); setInPlaylist(options?.playlistId); setPicking(false); }, []);
  const close = () => { setTrack(null); setPicking(false); };

  const needAccount = () => { close(); router.push('/account'); };

  const action = (icon: any, label: string, onPress: () => void, danger = false) => (
    <Press key={label} onPress={onPress} scaleTo={0.98} style={[row, { gap: 16, paddingVertical: 14, paddingHorizontal: 20 }]}>
      <Icon name={icon} size={22} color={danger ? colors.danger : colors.text} />
      <T size={16} weight="medium" style={danger ? { color: colors.danger } : undefined}>{label}</T>
    </Press>
  );

  return (
    <MenuContext.Provider value={{ open }}>
      {children}
      <Modal visible={Boolean(track)} transparent animationType="slide" onRequestClose={close}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={close} />
        {track && (
          <Glass radius={28} intensity={70} style={{ borderBottomLeftRadius: 0, borderBottomRightRadius: 0, paddingBottom: 34, maxHeight: '70%' }}>
            <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.faint, marginTop: 10 }} />
            <View style={[row, { gap: 14, padding: 20 }]}>
              <Cover uri={track.cover} ratio={track.coverRatio} size={52} />
              <View style={{ flex: 1 }}>
                <T weight="bold" size={16} numberOfLines={1}>{track.title}</T>
                <T muted size={13}>LuKa</T>
              </View>
            </View>
            <View style={{ height: 1, backgroundColor: colors.line }} />
            {!picking ? (
              <ScrollView>
                {track.kind !== 'video' && action(account.isLiked(track.id) ? 'heart' : 'heart-outline', t('like'), () => { account.toggleLike(track.id); close(); })}
                {track.kind !== 'video' && action('add-circle-outline', t('addToPlaylist'), () => (account.listener ? setPicking(true) : needAccount()))}
                {inPlaylist !== undefined && action('remove-circle-outline', t('removeFromPlaylist'), () => { account.removeFromPlaylist(inPlaylist, track.id); close(); }, true)}
                {action('share-outline', t('share'), () => { shareTrack(track); close(); })}
              </ScrollView>
            ) : (
              <ScrollView>
                {action('add', t('newPlaylist'), () => askName(t('newPlaylist'), '', async (name) => {
                  const list = await account.createPlaylist(name);
                  await account.addToPlaylist(list.id, track.id);
                  close();
                }, t))}
                {account.playlists.map((list) => action('musical-notes-outline', list.name, async () => { await account.addToPlaylist(list.id, track.id); close(); }))}
              </ScrollView>
            )}
          </Glass>
        )}
      </Modal>
    </MenuContext.Provider>
  );
}

export const useTrackMenu = () => useContext(MenuContext);
