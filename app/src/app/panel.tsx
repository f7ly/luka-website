// LuKaWaves' control panel, for it and its partners: five pages and a +. The server asks who it is on every request (partner-panel.js).
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomBar, barTop, type BarItem } from '../components/BottomBar';
import { PanelAdd } from '../components/panel/Add';
import { PanelHome, type HomeData } from '../components/panel/Home';
import { PanelMore } from '../components/panel/More';
import { EDGE, useDir } from '../components/panel/parts';
import { PanelPeople } from '../components/panel/People';
import { PanelSongs, SongSheets, type SongRow, type State } from '../components/panel/Songs';
import { PanelTickets } from '../components/panel/Tickets';
import { Icon, Press, T } from '../components/ui';
import { goBack } from '../lib/goBack';
import { PANEL, usePanel } from '../lib/panel';
import { useSettings } from '../lib/settings';

type Tab = 'home' | 'songs' | 'people' | 'tickets' | 'more';
export default function PanelPage() {
  const { t, colors } = useSettings(); const dir = useDir(); const insets = useSafeAreaInsets(); const [tab, setTab] = useState<Tab>('home'); const [state, setState] = useState<State>(''); const [song, setSong] = useState<SongRow | null>(null); const [adding, setAdding] = useState(false);
  const { data, load } = usePanel<HomeData>(PANEL + '/home?days=30', 30); const foot = barTop(insets.bottom) + 30;
  // From the first page a song is known by what's on it there.
  const openSong = (id: number) => { const top = data?.top.find((x) => x.id === id); const todo = data?.todo.find((x) => x.kind === 'draft' && x.id === id); if (top) setSong({ id, title: top.title, artistId: null, artist: top.artist, art: top.art, state: 'on' }); else if (todo) setSong({ id, title: todo.title || '', artistId: null, artist: todo.artist || '', art: todo.picture || '', state: 'draft' }); };
  const name: Record<Tab, string> = { home: t('studioTab'), songs: t('pnSongs'), people: t('pnPeople'), tickets: t('pnTickets'), more: t('pnMore') };
  const item = (key: Tab, icon: any, iconOn: any, dot?: boolean): BarItem => ({ key, icon, iconOn, label: name[key], on: tab === key, dot, onPress: () => setTab(key) });
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: EDGE, paddingBottom: 6 }}>
        <View style={{ height: 50, flexDirection: dir, alignItems: 'center', gap: 12 }}>
          <Press onPress={() => goBack()} hitSlop={12} scaleTo={0.88} accessibilityLabel={t('back')}><Icon name="w-back" flip size={26} /></Press>
          <T weight="bold" size={26} style={{ flex: 1 }}>{name[tab]}</T>
          <Press haptic onPress={() => setAdding(true)} scaleTo={0.9} accessibilityLabel={t('pnAdd')} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-plus-b" size={20} color={colors.solidText} /></Press>
        </View>
      </View>
      <View style={{ flex: 1 }}>
        {tab === 'home' ? <PanelHome foot={foot} song={openSong} stuck={() => { setState('file'); setTab('songs'); }} /> : tab === 'songs' ? <PanelSongs foot={foot} state={state} setState={setState} pick={setSong} /> : tab === 'people' ? <PanelPeople foot={foot} /> : tab === 'tickets' ? <PanelTickets foot={foot} /> : <PanelMore foot={foot} counts={data?.counts} />}
      </View>
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        <BottomBar fade inset={insets.bottom} items={[item('home', 'w-home', 'w-home-on'), item('songs', 'w-song', 'w-song-on'), item('people', 'w-people', 'w-people-on'), item('tickets', 'w-inbox', 'w-inbox-on', Boolean(data?.counts.tickets)), item('more', 'w-menu', 'w-menu', Boolean((data?.counts.verify || 0) + (data?.counts.waves || 0)))]} />
      </View>
      <SongSheets song={song} onClose={() => setSong(null)} onDone={load} />
      <PanelAdd open={adding} onClose={() => { setAdding(false); load(); }} />
    </View>
  );
}
