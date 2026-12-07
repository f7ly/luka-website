// A release card the way music apps show them: big square cover, then type, title and artist.
import { View } from 'react-native';
import type { Track } from '../lib/catalog';
import { useCatalog } from '../lib/catalog';
import { warmTrack } from '../lib/player';
import { useSettings } from '../lib/settings';
import { Cover, Press, T } from './ui';

export function Card({ track, onPress, size = 150 }: { track: Track; onPress: () => void; size?: number }) {
  const { t } = useSettings();
  const { artistOf } = useCatalog();
  const artist = artistOf(track);
  return (
    <Press onPressIn={() => warmTrack(track)} onPress={onPress} scaleTo={0.95} style={{ width: size }}>
      <Cover uri={track.cover} ratio={track.coverRatio} size={size} radius={4} />
      <View style={{ marginTop: 8, gap: 1 }}>
        <T muted size={12}>{track.kind === 'frequency' ? t('frequencyLabel') : t('single')}</T>
        <T weight="bold" size={14} numberOfLines={1}>{track.title}</T>
        <T muted size={13} numberOfLines={1}>{artist.name}</T>
      </View>
    </Press>
  );
}
