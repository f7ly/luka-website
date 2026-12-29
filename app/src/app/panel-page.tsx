// One of the control panel's inner pages (More, and an artist's songs).
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PageHead } from '../components/kit';
import { PanelAdd } from '../components/panel/Add';
import { PanelArtists } from '../components/panel/Artists';
import { PanelActivity, PanelReports, PanelSite, PanelVerify } from '../components/panel/More';
import { PanelRights } from '../components/panel/Rights';
import { PanelSongs, SongSheets, type SongRow, type State } from '../components/panel/Songs';
import { PanelUse, type Use } from '../components/panel/Use';
import { PanelWaves } from '../components/panel/Waves';
import { goBack } from '../lib/goBack';
import { useSettings } from '../lib/settings';

const USE: Record<string, any> = { listens: 'pnListens', following: 'pnFollowing', likes: 'pnLikes', comments: 'pnComments', reports: 'pnReported2', tickets: 'pnTickets' };
export default function PanelInner() {
  const { page = '', id = '', name = '', use = 'listens' } = useLocalSearchParams<{ page: string; id: string; name: string; use: Use }>(); const { t, colors } = useSettings(); const foot = useSafeAreaInsets().bottom + 40; const [state, setState] = useState<State>(''); const [song, setSong] = useState<SongRow | null>(null); const [turn, setTurn] = useState(0);
  const title: Record<string, string> = { artists: t('pnArtists'), verify: t('pnVerification'), reports: t('pnReports'), rights: t('rights'), alert: t('pnAlert'), activity: t('pnActivity'), site: t('pnSite'), songs: String(name), waves: name ? String(name) : t('pnWaves'), use: t(USE[use] || 'pnUse') };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={title[page] || ''} onBack={() => goBack()} />
      <View style={{ flex: 1, paddingTop: 6 }}>
        {page === 'artists' ? <PanelArtists foot={foot} /> : page === 'verify' ? <PanelVerify foot={foot} first={Number(id) || undefined} /> : page === 'reports' ? <PanelReports foot={foot} /> : page === 'rights' ? <PanelRights foot={foot} /> : page === 'activity' ? <PanelActivity foot={foot} /> : page === 'site' ? <PanelSite foot={foot} /> : page === 'use' ? <PanelUse foot={foot} id={Number(id)} use={use} /> : page === 'waves' ? <PanelWaves foot={foot} account={Number(id) || undefined} /> : page === 'songs' ? <PanelSongs key={turn} foot={foot} state={state} setState={setState} artist={Number(id)} pick={setSong} /> : null}
      </View>
      {page === 'alert' ? <PanelAdd open first="alert" onClose={() => goBack()} /> : null}
      <SongSheets song={song} onClose={() => setSong(null)} onDone={() => setTurn((n) => n + 1)} />
    </View>
  );
}
