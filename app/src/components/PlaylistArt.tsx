// A playlist's picture: the first song's cover, or a music note on grey when it is still empty (like Spotify).
import { View } from 'react-native';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { placeOf } from '../lib/coverSize';
import { Icon, RowPlace, WholeCover } from './ui';

/** `size`: how high. In a list it stands in the middle of a place every row has the same; `alone`: by itself. */
export function PlaylistArt({ items, size = 58, radius = 14, alone }: { items: number[]; size?: number; radius?: number; alone?: boolean }) {
  const { colors } = useSettings();
  const catalog = useCatalog();
  const first = items.map((id) => catalog.byId(id)).find(Boolean);
  const art = first ? <WholeCover track={first} room={placeOf(size)} radius={radius} /> : (
    <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="musical-notes-outline" size={size * 0.42} color={colors.muted} />
    </View>
  );
  return alone ? art : <RowPlace high={size}>{art}</RowPlace>;
}
