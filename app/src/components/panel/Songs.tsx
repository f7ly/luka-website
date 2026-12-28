// The panel's songs: found on the server as you write, and what can be done to each from a sheet.
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { PANEL, sure, useDo, usePages } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { Pills, SearchBox } from '../kit';
import { Icon } from '../ui';
import { MenuSheet, Sheet, toast } from '../WaveSheets';
import { ArtistPick } from './Add';
import { AMBER, EDGE, None, PickBar, Row } from './parts';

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

function Several({ ids, bottom, onClear, onDone }: { ids: number[]; bottom: number; onClear: () => void; onDone: () => void }) {
  const { t } = useSettings(); const { run, busy } = useDo(); const [moving, setMoving] = useState(false);
  const act = async (body: object) => { const r = await run<{ done: number }>(PANEL + '/songs/many', 'POST', { ids, ...body }); if (r) { toast(t('pnDone')); onDone(); } };
  return (
    <>
      <PickBar n={ids.length} bottom={bottom} busy={busy} onClear={onClear} acts={[{ icon: 'w-eye', label: t('pnPublish'), go: () => act({ act: 'show' }) }, { icon: 'w-eye-off', label: t('pnHide'), go: () => act({ act: 'hide' }) }, { icon: 'w-swap', label: t('pnMove'), go: () => setMoving(true) },
        { icon: 'w-bin', label: t('pnDelete'), red: true, go: () => sure(t('pnDelSongs', { n: ids.length }), t('pnDelete'), t('cancel'), () => { act({ act: 'delete', sure: true }); }) }]} />
      <Sheet open={moving} onClose={() => setMoving(false)} title={t('pnMove')}><ArtistPick value={0} onPick={(id) => { setMoving(false); if (id) act({ act: 'move', artist_id: id }); }} /></Sheet>
    </>
  );
}

export function PanelSongs({ foot, state, setState, artist, pick }: { foot: number; state: State; setState: (s: State) => void; /** One artist's alone. */ artist?: number; pick: (s: SongRow) => void }) {
  const { t, colors } = useSettings(); const { q, setQ, rows, failed, again, next, picked, flip, clear } = usePages<SongRow>(PANEL + '/songs?state=' + state + (artist ? '&artist=' + artist : ''), 'songs');
  return (
    <View style={{ flex: 1 }}>
    <FlatList data={rows || []} extraData={picked} keyExtractor={(s) => String(s.id)} onEndReached={next} onEndReachedThreshold={0.8} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}
      ListHeaderComponent={<View style={{ paddingTop: 6, paddingBottom: 8, gap: 12 }}><SearchBox value={q} onChange={setQ} placeholder={t('search')} style={{ marginHorizontal: EDGE }} /><Pills small pad={EDGE} value={state} onPick={setState} items={[{ key: '', label: t('pnAll') }, { key: 'on', label: t('pnOn') }, { key: 'draft', label: t('pnDrafts') }, { key: 'file', label: t('pnNoFile') }]} /></View>}
      ListEmptyComponent={<None load={!rows} again={!rows && failed && again} />}
      renderItem={({ item: s }) => { const on = picked.includes(s.id); return <View style={{ paddingHorizontal: EDGE }}><Row art={s.art} title={s.title} under={s.artist} dot={s.state === 'on' ? undefined : s.state === 'file' ? AMBER : colors.faint} onHold={() => flip(s.id)} onPress={() => (picked.length ? flip(s.id) : pick(s))} end={<Icon name={!picked.length ? 'w-more' : on ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={on ? colors.text : colors.muted} />} /></View>; }} />
    {picked.length ? <Several ids={picked} bottom={foot - 22} onClear={clear} onDone={() => { clear(); again(); }} /> : null}
    </View>
  );
}
