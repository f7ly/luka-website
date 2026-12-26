// A song as a square: its picture, its name, and whose it is.
import type { Track } from '../lib/catalog';
import { useCatalog } from '../lib/catalog';
import { warmTrack } from '../lib/player';
import { Cover, Press, T, tight } from './ui';

export function Card({ track, onPress, size = 150 }: { track: Track; onPress: () => void; size?: number }) {
  const { artistOf } = useCatalog();
  return (
    <Press onPressIn={() => warmTrack(track)} onPress={onPress} scaleTo={0.95} style={{ width: size }}>
      <Cover square uri={track.cover} ratio={track.coverRatio} size={size} radius={22} />
      <T weight="semi" size={16} numberOfLines={1} style={{ marginTop: 10, letterSpacing: tight(track.title, -0.4) }}>{track.title}</T>
      <T muted size={13.5} numberOfLines={1} style={{ marginTop: 1 }}>{artistOf(track).name}</T>
    </Press>
  );
}
