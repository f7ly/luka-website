// Notes, as they look: the bubble over a picture (its two dots pointing at it), the row of them over the chats, and one
// opened: what it says, its song, and an answer sent as a message.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { loadNotes, useNotes, type Note, type NoteOf } from '../lib/notes';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { Sheet, toast } from './WaveSheets';
import { Avatar, Cover, Icon, Press, T } from './ui';
import { ground } from '../lib/themes';

export function Bubble({ note, hint, width = 104, tail = 'left', lines = 3, over }: { /** Standing on the picture itself: a little bigger. */ over?: boolean; lines?: number; note?: Note | null; /** Nothing written yet: what to write. */ hint?: string; width?: number; tail?: 'left' | 'right' }) {
  const { colors } = useSettings();
  const catalog = useCatalog();
  const song = note?.trackId ? catalog.byId(note.trackId) : undefined;
  const back = ground(colors, '#33353b', over ? '#e7e8eb' : '#ffffff');
  const dot = (size: number, side: number, bottom: number) => <View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: back, bottom, [tail]: side } as any} />;
  return (
    <Animated.View entering={ZoomIn.duration(180)} style={{ maxWidth: width, borderRadius: over ? 17 : 15, shadowColor: '#000', shadowOpacity: colors.dark ? 0.3 : 0.14, shadowRadius: 7, shadowOffset: { width: 0, height: 2 } }}>
      <View style={{ minWidth: 48, borderRadius: over ? 17 : 15, paddingHorizontal: over ? 13 : 11, paddingVertical: over ? 6 : 6.5, backgroundColor: back, alignItems: 'center', gap: 2 }}>
        {song ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Icon name="musical-notes" size={11} color={colors.brandInk} /><T weight="bold" size={11.5} numberOfLines={1} style={{ flexShrink: 1 }}>{song.title}</T></View> : null}
        {note?.body || !note ? <T size={over ? 13.5 : 12.5} weight={note ? 'medium' : 'regular'} muted={!note} numberOfLines={Math.max(1, song ? lines - 1 : lines)} style={{ textAlign: 'center', lineHeight: over ? 20 : 16.5, writingDirection: 'auto' as any }}>{note ? note.body : hint}</T> : null}
      </View>
      {over ? <>{dot(12, 18, -5)}{dot(5, 26, -11)}</> : <>{dot(11, 15, -4)}{dot(5.5, 24, -8)}</>}
    </Animated.View>
  );
}

/** Over the picture on a profile: yours (or the place to write one), or theirs. */
export function ProfileNote({ account: id, name, mine, tail, wide, over }: { over?: boolean; /** On one line, as far as it goes. */ wide?: boolean; account: number; name: string; mine: boolean; tail?: 'left' | 'right' }) {
  const { t } = useSettings();
  const { token } = useAccount();
  const all = useNotes();
  const [theirs, setTheirs] = useState<Note | null>(null); const [open, setOpen] = useState(false);
  useEffect(() => { if (mine) loadNotes(token); else if (id) api<{ note: Note | null }>('/api/app/w/notes/of/' + id, { token }).then((r) => setTheirs(r.note)).catch(() => {}); }, [id, mine, token]);
  const note = mine ? all.mine : theirs;
  if (!mine && !note) return null;
  return (
    <>
      <Press onPress={() => (mine ? router.push('/wave-note' as any) : setOpen(true))} scaleTo={0.95} accessibilityLabel={note ? note.body || t('noteWord') : t('noteAdd')}><Bubble note={note} hint={t('noteHint')} tail={tail} {...(wide ? { width: 180, lines: 1 } : over ? { width: 128, lines: 2, over } : {})} /></Press>
      {!mine && note ? <NoteSheet open={open} onClose={() => setOpen(false)} note={{ ...note, person: { id, name, username: '', avatar: '' } }} /> : null}
    </>
  );
}

/** One of someone's, opened: what it says, its song, and an answer. */
export function NoteSheet({ open, onClose, note }: { open: boolean; onClose: () => void; note: NoteOf }) {
  const { t, colors, font, rtl } = useSettings();
  const { token } = useAccount(); const catalog = useCatalog(); const player = usePlayer();
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false);
  const song = note.trackId ? catalog.byId(note.trackId) : undefined; const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const send = async (said: string) => {
    const v = said.trim(); if (!v || busy) return; setBusy(true);
    try { await api(`/api/app/s/messages/${note.person.id}`, { method: 'POST', body: { body: `💬 “${note.body || song?.title || ''}”\n${v}` }, token }); setText(''); onClose(); toast(t('sentWord')); }
    catch (e: any) { toast(e?.message || t('somethingWrong')); } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={onClose} title={note.person.name}>
      <View style={{ gap: 14, paddingTop: 4 }}>
        {note.body ? <T weight="bold" size={19} style={{ textAlign: 'center', lineHeight: 27, writingDirection: 'auto' as any }}>{note.body}</T> : null}
        <T muted size={13} style={{ textAlign: 'center' }}>{ago(note.at)}</T>
        {song ? <Press onPress={() => { onClose(); player.playList([song], song.id); router.push('/player'); }} style={{ flexDirection: dir, alignItems: 'center', gap: 11, padding: 9, borderRadius: 13, backgroundColor: colors.raised }}><Cover uri={song.cover} size={44} radius={7} /><View style={{ flex: 1, gap: 2 }}><T weight="bold" size={14.5} numberOfLines={1}>{song.title}</T><T muted size={13} numberOfLines={1}>{catalog.artistOf(song).name}</T></View><Icon name="play-circle" size={30} /></Press> : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6 }}>{['❤️', '😂', '😮', '😢', '🔥', '👏'].map((e) => <Press key={e} onPress={() => send(e)} scaleTo={0.85} hitSlop={6}><T size={30} style={{ lineHeight: 40 }}>{e}</T></Press>)}</View>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}>
          <TextInput value={text} onChangeText={setText} onSubmitEditing={() => send(text)} returnKeyType="send" maxLength={500} placeholder={t('noteReply', { name: note.person.name })} placeholderTextColor={colors.faint}
            style={{ flex: 1, height: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 15, writingDirection: 'auto', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
          {text.trim() ? <Press onPress={() => send(text)} disabled={busy} hitSlop={8} accessibilityLabel={t('sendWord')}><Icon name="arrow-up-circle" size={40} /></Press> : null}
        </View>
        <Press onPress={() => { onClose(); router.push({ pathname: '/wave-profile', params: note.person.artistId ? { kind: 'artist', id: String(note.person.artistId) } : { kind: 'person', id: String(note.person.id) } }); }} style={{ height: 40, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={14.5} style={{ color: colors.blueInk }}>{t('viewProfile')}</T></Press>
      </View>
    </Sheet>
  );
}
