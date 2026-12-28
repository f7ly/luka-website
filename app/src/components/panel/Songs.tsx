// The panel's songs: found on the server as you write, and what can be done to each from a sheet.
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { api, peek } from '../../lib/api';
import { useFresh } from '../../lib/fresh';
import { by, PANEL, putFile, sure, useDo } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { Pills, SearchBox } from '../kit';
import { Icon, T } from '../ui';
import { MenuSheet, Sheet, toast } from '../WaveSheets';
import { AMBER, EDGE, Field, n2, None, pickPicture, Pill, Row } from './parts';

export type SongRow = { id: number; title: string; artistId: number | null; artist: string; art: string; state: 'on' | 'draft' | 'file' };
export type State = '' | 'on' | 'draft' | 'file';
type Whole = { id: number; title: string; description: string; lyrics: string; youtube: string; file: boolean; published: boolean; listens: number };

/** Everything that can be done to one song, over whatever page it was tapped on. */
export function SongSheets({ song, onClose, onDone }: { song: SongRow | null; onClose: () => void; onDone: () => void }) {
  const { t } = useSettings(); const { run, busy, setBusy, token } = useDo(); const kept = useRef(song); if (song) kept.current = song; const s = song || kept.current;
  const [part, setPart] = useState<'' | 'edit' | 'words'>(''); const [whole, setWhole] = useState<Whole | null>(null); const [title, setTitle] = useState(''); const [about, setAbout] = useState(''); const [words, setWords] = useState('');
  useEffect(() => { if (!song) return; setWhole(null); setTitle(''); setAbout(''); setWords(''); api<Whole>(PANEL + '/songs/' + song.id, { token }).then((r) => { setWhole(r); setTitle(r.title); setAbout(r.description); setWords(r.lyrics); }).catch(() => {}); }, [song?.id, token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return null;
  const change = async (body: object, said = t('pnSaved')) => { const ok = await run(PANEL + '/songs/' + s.id, 'PATCH', body); if (ok) { toast(said); setPart(''); onDone(); } return ok; };
  const cover = async () => { const p = await pickPicture(); if (!p) return; setBusy(true); try { const url = await putFile(token, p); await change({ artwork_url: url }); } catch (e: any) { toast(e?.message || t('somethingWrong')); } finally { setBusy(false); } };
  const drop = () => sure(t('pnDelSong', { name: s.title }), t('pnDelete'), t('cancel'), async () => { if (await run(by('app/tracks/' + s.id), 'DELETE')) { toast(t('pnDeleted')); onDone(); } });
  return (
    <>
      <MenuSheet open={Boolean(song)} onClose={onClose} header={<View style={{ paddingHorizontal: EDGE, paddingBottom: 6 }}><Row art={s.art} title={s.title} under={s.artist} end={whole ? <T weight="semi" size={15.5}>{n2(whole.listens)}</T> : null} /></View>} items={[
        { icon: 'w-pen', label: t('pnEdit'), onPress: () => setPart('edit') }, { icon: 'w-align', label: t('pnLyrics'), onPress: () => setPart('words') }, { icon: 'w-picture', label: t('pnCover'), onPress: cover },
        { icon: 'w-play-line', label: t('pnOpenIt'), onPress: () => router.push(`/track/${s.id}`) },
        s.state === 'draft' ? { icon: 'w-eye', label: t('pnPublish'), onPress: () => change({ published: true }, t('pnDone')) } : { icon: 'w-eye-off', label: t('pnHide'), onPress: () => change({ published: false }, t('pnDone')) },
        { icon: 'w-bin', label: t('pnDelete'), danger: true, onPress: drop }]} />
      <Sheet open={part === 'edit'} onClose={() => setPart('')} title={t('pnEdit')}><Field label={t('pnTitle')} value={title} onChangeText={setTitle} maxLength={160} /><Field label={t('pnAbout')} value={about} onChangeText={setAbout} tall maxLength={1000} /><Pill label={t('save')} busy={busy || !whole} tall={52} onPress={() => { if (title.trim()) change({ title: title.trim(), description: about.trim() }); }} /></Sheet>
      <Sheet open={part === 'words'} onClose={() => setPart('')} title={t('pnLyrics')}><Field label={s.title} value={words} onChangeText={setWords} tall maxLength={12000} /><Pill label={t('save')} busy={busy || !whole} tall={52} onPress={async () => { if (await run(by('app/tracks/' + s.id + '/words'), 'PATCH', { lyrics: words })) { toast(t('pnSaved')); setPart(''); onDone(); } }} /></Sheet>
    </>
  );
}

export function PanelSongs({ foot, state, setState, artist, pick }: { foot: number; state: State; setState: (s: State) => void; /** One artist's alone. */ artist?: number; pick: (s: SongRow) => void }) {
  const { t, colors } = useSettings(); const { token } = useDo(); const [q, setQ] = useState(''); const [find, setFind] = useState('');
  useEffect(() => { const id = setTimeout(() => setFind(q.trim()), 250); return () => clearTimeout(id); }, [q]);
  const base = PANEL + '/songs?state=' + state + (artist ? '&artist=' + artist : '') + (find ? '&q=' + encodeURIComponent(find) : ''); const now = useRef(base); now.current = base;
  const [rows, setRows] = useState<SongRow[] | null>(() => peek<any>(base, token)?.songs || null); const [more, setMore] = useState(false); const [failed, setFailed] = useState(false); const busy = useRef(false); const deep = useRef(false);
  const load = useCallback(() => api<{ songs: SongRow[]; more: boolean }>(base, { token }).then((r) => { if (now.current !== base) return; setFailed(false); setRows((was) => (deep.current && was ? [...r.songs, ...was.filter((x) => !r.songs.some((y) => y.id === x.id))] : r.songs)); if (!deep.current) setMore(r.more); }).catch(() => { if (now.current === base) setFailed(true); }), [base, token]);
  useEffect(() => { deep.current = false; setRows(peek<any>(base, token)?.songs || null); load(); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(() => { deep.current = false; load(); }, { every: 40 });
  const next = () => { if (!more || busy.current || !rows) return; busy.current = true; api<{ songs: SongRow[]; more: boolean }>(base + '&from=' + rows.length, { token }).then((r) => { if (now.current !== base) return; deep.current = true; setRows((was) => [...(was || []), ...r.songs.filter((x) => !(was || []).some((y) => y.id === x.id))]); setMore(r.more); }).catch(() => {}).finally(() => { busy.current = false; }); };
  return (
    <FlatList data={rows || []} keyExtractor={(s) => String(s.id)} onEndReached={next} onEndReachedThreshold={0.8} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}
      ListHeaderComponent={<View style={{ paddingTop: 6, paddingBottom: 8, gap: 12 }}><SearchBox value={q} onChange={setQ} placeholder={t('search')} style={{ marginHorizontal: EDGE }} /><Pills small pad={EDGE} value={state} onPick={setState} items={[{ key: '', label: t('pnAll') }, { key: 'on', label: t('pnOn') }, { key: 'draft', label: t('pnDrafts') }, { key: 'file', label: t('pnNoFile') }]} /></View>}
      ListEmptyComponent={<None load={!rows} again={!rows && failed && load} />}
      renderItem={({ item: s }) => <View style={{ paddingHorizontal: EDGE }}><Row art={s.art} title={s.title} under={s.artist} dot={s.state === 'on' ? undefined : s.state === 'file' ? AMBER : colors.faint} onPress={() => pick(s)} end={<Icon name="w-more" size={22} color={colors.muted} />} /></View>} />
  );
}
