// Long list of things to do with a song: like it, add it to a playlist, share it.
import { placeOf } from '../lib/coverSize';
import { goBack } from '../lib/goBack';
import { remindSong } from '../lib/notifications';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Alert, Platform, View } from 'react-native';
import { useAccount } from '../lib/account';
import { useCatalog, type Track } from '../lib/catalog';
import { toggleHidden, toggleLater, useLists } from '../lib/extras';
import { usePlayer } from '../lib/player';
import { toggleRepost } from '../lib/social';
import { toggleSpotlight } from './ProfileExtras';
import { downloadProblem, downloadSongs, downloadsSupported, isDownloaded, removeDownloads } from '../lib/songCache';
import { useSettings } from '../lib/settings';
import { Icon, Press, T, useRow, WholeCover } from './ui';
import { DragSheet } from './DragSheet';
import { useFullMenu, useIsOfficial } from './FullMenu';

type Menu = { open: (track: Track, options?: { playlistId?: number; /** Straight to choosing a playlist. */ picking?: boolean; /** Above the rest, from the page it's opened on. */ first?: First[] }) => void };
type First = { icon: any; label: string; onPress: () => void; /** Laid over the whole row: a button of the system's own. */ over?: ReactNode };
const MenuContext = createContext<Menu>({ open: () => {} });

import { shareTrack } from './ShareSheet';

export { shareTrack };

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

export function TrackMenuProvider({ children, inPlayer = false }: { children: ReactNode; inPlayer?: boolean }) {
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const row = useRow();
  const [track, setTrack] = useState<Track | null>(null);
  const [inPlaylist, setInPlaylist] = useState<number | undefined>();
  const [picking, setPicking] = useState(false);
  const [first, setFirst] = useState<First[]>([]);
  const lists = useLists();
  const player = usePlayer();
  // Your own song: your listener uploads, or your artist page (artist mode).
  const owner = track ? catalog.artistOf(track) : null;
  const mine = Boolean(track && owner && ((owner.listenerPage && owner.personId === Number(account.listener?.id)) || (account.listener?.artist && owner.id === account.listener.artist.id)));

  // (What's asked after the menu closed is still about the song it was opened on.)
  const [about, setAbout] = useState({ id: 0, title: '' });
  // The song stays while the sheet slides away; it is let go once the sheet is gone.
  const [visible, setVisible] = useState(false);
  const open = useCallback((next: Track, options?: { playlistId?: number; picking?: boolean; first?: First[] }) => { setTrack(next); setFirst(options?.first || []); setAbout({ id: next.id, title: next.title }); setInPlaylist(options?.playlistId); setPicking(Boolean(options?.picking)); setVisible(true); }, []);
  const close = () => setVisible(false);
  const shown = track;

  // The app's own account: anyone's song, with the same menu (checked by the server each time).
  const official = useIsOfficial();
  const fullMenu = useFullMenu({ kind: 'track', id: track?.id || about.id, name: track?.title || about.title, done: () => {} });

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
      {/* Like Spotify: a card on the lower half that follows the finger (up for the whole list, down to close). */}
      <DragSheet visible={visible} onClose={close} onGone={() => { setTrack(null); setPicking(false); }} header={shown ? (
        <>
          <View style={[row, { gap: 14, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 }]}>
            <WholeCover track={shown} room={placeOf(52)} radius={13} />
            <View style={{ flex: 1 }}>
              <T weight="bold" size={16} numberOfLines={1}>{shown.title}</T>
              <T muted size={13} numberOfLines={1}>{catalog.artistOf(shown).name}</T>
            </View>
          </View>
          <View style={{ height: 1, backgroundColor: colors.line }} />
        </>
      ) : null}>
        {track ? (
              !picking ? (
                <>
                  {first.map((x) => (x.over ? <View key={x.label}>{action(x.icon, x.label, x.onPress)}{x.over}</View> : action(x.icon, x.label, () => { close(); setTimeout(x.onPress, 300); })))}
                  {/* Then share, liking and playlists, and the artist. */}
                  {action('share-outline', t('share'), () => { close(); setTimeout(() => shareTrack(track), 350); })}
                  {track.kind !== 'video' && account.listener && action('add-circle-outline', t('addToStory'), () => { const id = String(track.id); close(); if (inPlayer) goBack(); setTimeout(() => router.push({ pathname: '/story-create', params: { song: id } }), inPlayer ? 300 : 50); })}
                  {action('gift-outline', t('gift'), () => { if (!account.listener) { needAccount(); return; } const id = String(track.id); close(); if (inPlayer) goBack(); setTimeout(() => router.push({ pathname: '/gift', params: { id } }), inPlayer ? 300 : 50); })}
                  {track.kind !== 'video' && action(account.isLiked(track.id) ? 'heart' : 'heart-outline', t('like'), () => { account.toggleLike(track.id); close(); })}
                  {/* Your own upload (or your artist page's song): edit it, like SoundCloud. */}
                  {mine && action('create-outline', t('editTrack'), () => { const id = String(track.id); close(); if (inPlayer) goBack(); setTimeout(() => router.push({ pathname: '/edit-track', params: { id } }), inPlayer ? 300 : 50); })}
                  {mine && owner?.listenerPage && action('pin-outline', t('pinTrack'), async () => { close(); const on = await toggleSpotlight(Number(account.listener?.id), track.id, account.token).catch(() => null); if (on !== null) Alert.alert(on ? t('pinTrack') : t('unpinTrack')); })}
                  {track.kind !== 'video' && track.audioUrl && downloadsSupported && action(isDownloaded(track.audioUrl) ? 'arrow-down-circle' : 'arrow-down-circle-outline', isDownloaded(track.audioUrl) ? t('removeDownload') : t('download'), () => { const url = track.audioUrl; close(); if (isDownloaded(url)) removeDownloads([url]); else downloadSongs([url]).then((n) => { if (n) Alert.alert(t('downloaded')); else if (downloadProblem() === 'space') Alert.alert(t('noSpaceTitle'), t('noSpaceBody')); }); })}
                  {track.kind !== 'video' && track.audioUrl && action('play-forward-outline', t('playNext'), () => { player.addToQueue(track, true); close(); })}
                  {track.kind !== 'video' && track.audioUrl && action('list-outline', t('playLast'), () => { player.addToQueue(track, false); close(); })}
                  {track.kind !== 'video' && action('repeat', t('repost'), async () => { if (!account.listener) { needAccount(); return; } close(); await toggleRepost(track.id, true, account.token).catch(() => {}); Alert.alert(t('reposted')); })}
                  {track.kind !== 'video' && action('add-circle-outline', t('addToPlaylist'), () => (account.listener ? setPicking(true) : needAccount()))}
                  {track.kind !== 'video' && action(lists.later.includes(track.id) ? 'time' : 'time-outline', lists.later.includes(track.id) ? t('removeListenLater') : t('listenLater'), () => { if (!account.listener) { needAccount(); return; } toggleLater(track.id); close(); })}
                  {track.kind !== 'video' && Platform.OS !== 'web' && action('alarm-outline', t('remindSong'), () => {
                    const at = (days: number, hour: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
                    const set = (d: Date) => remindSong(track.id, track.title, t('remindSongBody'), d).then((ok) => Alert.alert(t(ok ? 'remindSongSet' : 'alertsOffPhone'))).catch(() => Alert.alert(t('somethingWrong')));
                    close();
                    setTimeout(() => Alert.alert(t('remindSong'), track.title, [{ text: t('inOneHour'), onPress: () => set(new Date(Date.now() + 36e5)) }, ...(new Date().getHours() < 20 ? [{ text: t('thisEvening'), onPress: () => set(at(0, 21)) }] : []), { text: t('tomorrowEvening'), onPress: () => set(at(1, 21)) }, { text: t('cancel'), style: 'cancel' as const }]), 350);
                  })}
                  {inPlaylist !== undefined && action('remove-circle-outline', t('removeFromPlaylist'), () => { account.removeFromPlaylist(inPlaylist, track.id); close(); }, true)}
                  {action('radio-outline', t('songRadio'), () => {
                    const id = String(track.id);
                    close();
                    if (inPlayer) goBack();
                    setTimeout(() => router.push({ pathname: '/radio', params: { track: id } }), inPlayer ? 250 : 0);
                  })}
                  {track.kind !== 'video' && action(lists.hidden.includes(track.id) ? 'eye-outline' : 'eye-off-outline', lists.hidden.includes(track.id) ? t('unhideSong') : t('hideSong'), () => {
                    if (!account.listener) { needAccount(); return; }
                    const id = track.id;
                    close();
                    toggleHidden(id).then((on) => { if (on) Alert.alert(t('songHidden')); });
                  })}
                  {!inPlayer && track.kind !== 'video' && action('chatbubble-outline', t('viewComments'), () => { close(); player.playList([track], track.id); setTimeout(() => router.push('/player'), 200); })}
                  {(catalog.artistOf(track).each || [catalog.artistOf(track)]).map((a, _, all) => action('person-outline', all.length > 1 ? t('goToArtist') + ' · ' + a.name : t('goToArtist'), () => {
                    const id = String(a.id);
                    close();
                    if (inPlayer) goBack();
                    setTimeout(() => router.push({ pathname: '/artist', params: { id } }), inPlayer ? 250 : 0);
                  }))}
                  {official && track.id > 0 ? fullMenu.items({ edit: true, hide: track.hidden === 'song' ? 'show' : track.hidden ? undefined : 'hide', delete: 'delete' }).map((x) => action(x.icon, x.label, () => { const away = inPlayer && x.icon === 'create-outline'; close(); if (away) goBack(); setTimeout(x.onPress, 350); }, x.danger)) : null}
                </>
              ) : (
                <>
                  {action('add', t('newPlaylist'), () => askName(t('newPlaylist'), '', async (name) => {
                    const list = await account.createPlaylist(name);
                    await account.addToPlaylist(list.id, track.id);
                    close();
                  }, t))}
                  {account.playlists.map((list) => action('musical-notes-outline', list.name, async () => { await account.addToPlaylist(list.id, track.id); close(); }))}
                </>
              )
        ) : null}
      </DragSheet>
      {fullMenu.sheet}
    </MenuContext.Provider>
  );
}

export const useTrackMenu = () => useContext(MenuContext);
