// The panel's songs: found on the server as you write, and what can be done to each from a sheet.
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { api, peek } from '../../lib/api';
import { useFresh } from '../../lib/fresh';
import { PANEL, sure, useDo } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { Pills, SearchBox } from '../kit';
import type { IconName } from '../icons';
import { Icon, Press, T } from '../ui';
import { MenuSheet, Sheet, toast } from '../WaveSheets';
import { ArtistPick } from './Add';
import { AMBER, EDGE, None, Row, useDir } from './parts';

export type SongRow = { id: number; title: string; artistId: number | null; artist: string; art: string; state: 'on' | 'draft' | 'file' };
export type State = '' | 'on' | 'draft' | 'file';

/** What's done most to one song, over whatever page it was tapped on; the rest is on its own page. */
export function SongSheets({ song, onClose, onDone }: { song: SongRow | null; onClose: () => void; onDone: () => void }) {
  const { t } = useSettings(); const { run } = useDo(); const kept = useRef(song); if (song) kept.current = song; const s = song || kept.current;
  if (!s) return null;
  const show = async (published: boolean) => { if (await run(PANEL + '/songs/' + s.id, 'PATCH', { published })) { toast(t('pnDone')); onDone(); } };
  const drop = () => sure(t('pnDelSong', { name: s.title }), t('pnDelete'), t('cancel'), async () => { if (await run(PANEL + '/songs/' + s.id, 'DELETE', { sure: true })) { toast(t('pnDeleted')); onDone(); } });
  return (
    <MenuSheet open={Boolean(song)} onClose={onClose} header={<View style={{ paddingHorizontal: EDGE, paddingBottom: 6 }}><Row art={s.art} title={s.title} under={s.artist} /></View>} items={[
      { icon: 'w-pen', label: t('pnEdit'), onPress: () => router.push({ pathname: '/panel-song', params: { id: String(s.id) } }) }, { icon: 'w-play-line', label: t('pnOpenIt'), onPress: () => router.push(`/track/${s.id}`) },
      s.state === 'draft' ? { icon: 'w-eye', label: t('pnPublish'), onPress: () => show(true) } : { icon: 'w-eye-off', label: t('pnHide'), onPress: () => show(false) },
      { icon: 'w-bin', label: t('pnDelete'), danger: true, onPress: drop }]} />
  );
}

/** Several picked at once: a bar of what can be done to them. */
function Several({ ids, bottom, onClear, onDone }: { ids: number[]; bottom: number; onClear: () => void; onDone: () => void }) {
  const { t, colors } = useSettings(); const { run, busy } = useDo(); const [moving, setMoving] = useState(false); const dir = useDir();
  const act = async (body: object) => { const r = await run<{ done: number }>(PANEL + '/songs/many', 'POST', { ids, ...body }); if (r) { toast(t('pnDone')); onDone(); } };
  const one = (icon: IconName, label: string, go: () => void, red?: boolean) => <Press haptic disabled={busy} onPress={go} scaleTo={0.88} accessibilityLabel={label} style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={24} color={red ? colors.red : colors.text} /></Press>;
  return (
    <>
      <View style={{ position: 'absolute', left: EDGE, right: EDGE, bottom, height: 58, borderRadius: 29, paddingHorizontal: 8, flexDirection: dir, alignItems: 'center', backgroundColor: colors.raised, borderWidth: 0.5, borderColor: colors.line }}>
        {one('w-close', t('cancel'), onClear)}<T weight="semi" size={15.5} numberOfLines={1} style={{ flex: 1 }}>{t('nPicked', { n: ids.length })}</T>
        {one('w-eye', t('pnPublish'), () => act({ act: 'show' }))}{one('w-eye-off', t('pnHide'), () => act({ act: 'hide' }))}{one('w-swap', t('pnMove'), () => setMoving(true))}{one('w-bin', t('pnDelete'), () => sure(t('pnDelSongs', { n: ids.length }), t('pnDelete'), t('cancel'), () => { act({ act: 'delete', sure: true }); }), true)}
      </View>
      <Sheet open={moving} onClose={() => setMoving(false)} title={t('pnMove')}><ArtistPick value={0} onPick={(id) => { setMoving(false); if (id) act({ act: 'move', artist_id: id }); }} /></Sheet>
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
  const [picked, setPicked] = useState<number[]>([]); useEffect(() => setPicked([]), [base]); const flip = (id: number) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length < 100 ? [...l, id] : l));
  const next = () => { if (!more || busy.current || !rows) return; busy.current = true; api<{ songs: SongRow[]; more: boolean }>(base + '&from=' + rows.length, { token }).then((r) => { if (now.current !== base) return; deep.current = true; setRows((was) => [...(was || []), ...r.songs.filter((x) => !(was || []).some((y) => y.id === x.id))]); setMore(r.more); }).catch(() => {}).finally(() => { busy.current = false; }); };
  return (
    <View style={{ flex: 1 }}>
    <FlatList data={rows || []} extraData={picked} keyExtractor={(s) => String(s.id)} onEndReached={next} onEndReachedThreshold={0.8} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}
      ListHeaderComponent={<View style={{ paddingTop: 6, paddingBottom: 8, gap: 12 }}><SearchBox value={q} onChange={setQ} placeholder={t('search')} style={{ marginHorizontal: EDGE }} /><Pills small pad={EDGE} value={state} onPick={setState} items={[{ key: '', label: t('pnAll') }, { key: 'on', label: t('pnOn') }, { key: 'draft', label: t('pnDrafts') }, { key: 'file', label: t('pnNoFile') }]} /></View>}
      ListEmptyComponent={<None load={!rows} again={!rows && failed && load} />}
      renderItem={({ item: s }) => { const on = picked.includes(s.id); return <View style={{ paddingHorizontal: EDGE }}><Row art={s.art} title={s.title} under={s.artist} dot={s.state === 'on' ? undefined : s.state === 'file' ? AMBER : colors.faint} onHold={() => flip(s.id)} onPress={() => (picked.length ? flip(s.id) : pick(s))} end={<Icon name={!picked.length ? 'w-more' : on ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={on ? colors.text : colors.muted} />} /></View>; }} />
    {picked.length ? <Several ids={picked} bottom={foot - 22} onClear={() => setPicked([])} onDone={() => { setPicked([]); deep.current = false; load(); }} /> : null}
    </View>
  );
}
