// A song in a row: its whole picture (a wide one is wider, none is cut), its name, and whose it is.
import type { Track } from '../lib/catalog';
import { useCatalog } from '../lib/catalog';
import { useCoverSize } from '../lib/coverSize';
import { warmTrack } from '../lib/player';
import { WholeCover, Press, T, tight } from './ui';

export function Card({ track, onPress, size = 150 }: { track: Track; onPress: () => void; size?: number }) {
  const { artistOf } = useCatalog(); const room = { width: size * 2, height: size }; const { width } = useCoverSize(track, room);
  return (
    <Press onPressIn={() => warmTrack(track)} onPress={onPress} scaleTo={0.95} style={{ width: Math.max(Math.round(size * 0.74), width) }}>
      <WholeCover track={track} room={room} radius={22} />
      <T weight="semi" size={16} numberOfLines={1} style={{ marginTop: 10, letterSpacing: tight(track.title, -0.4) }}>{track.title}</T>
      <T muted size={13.5} numberOfLines={1} style={{ marginTop: 1 }}>{artistOf(track).name}</T>
    </Press>
  );
}
