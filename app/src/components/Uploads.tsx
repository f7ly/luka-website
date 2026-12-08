// A listener's own songs on their profile (like SoundCloud). On your own profile: Upload and Insights.
import { router } from 'expo-router';
import { View } from 'react-native';
import { useAccount } from '../lib/account';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { startUpload } from '../lib/upload';
import { TrackRow } from './TrackRow';
import { useTrackMenu } from './TrackMenu';
import { Icon, Press, T, useRow } from './ui';

export function Uploads({ pageId, mine }: { pageId: number; mine?: boolean }) {
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const player = usePlayer();
  const menu = useTrackMenu();
  const row = useRow();
  const songs = pageId ? catalog.tracks.filter((x) => x.artistId === pageId) : [];
  if (!songs.length && !mine) return null;
  const pill = (icon: any, label: string, onPress: () => void, solid = false) => (
    <Press onPress={onPress} scaleTo={0.95} style={[row, { gap: 6, alignItems: 'center', paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: solid ? colors.text : colors.raised }]}>
      <Icon name={icon} size={17} color={solid ? colors.bg : colors.text} />
      <T weight="bold" size={14} style={{ color: solid ? colors.bg : colors.text }}>{label}</T>
    </Press>
  );
  return (
    <View style={{ marginTop: 18, marginBottom: 8 }}>
      <View style={[row, { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 8 }]}>
        <T weight="bold" size={20}>{t('tracksTitle')}</T>
        {songs.length ? (
          <Press haptic onPress={() => player.playList(songs)} hitSlop={8} scaleTo={0.85} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="play" size={20} color={colors.accentText} />
          </Press>
        ) : null}
      </View>
      {mine ? (
        <View style={[row, { gap: 8, paddingHorizontal: 16, marginBottom: 10 }]}>
          {pill('cloud-upload-outline', t('uploadSong'), () => startUpload(account as any, t), true)}
          {pageId ? pill('stats-chart-outline', t('insights'), () => router.push('/studio')) : null}
        </View>
      ) : null}
      {songs.map((track) => <TrackRow key={track.id} track={track} list={songs} onMenu={menu.open} />)}
    </View>
  );
}
