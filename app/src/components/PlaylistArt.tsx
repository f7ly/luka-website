// A playlist's picture: the first song's cover, or a music note on grey when it is still empty (like Spotify).
import { View } from 'react-native';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { Cover, Icon } from './ui';

export function PlaylistArt({ items, size, radius = 14 }: { items: number[]; size: number; radius?: number }) {
  const { colors } = useSettings();
  const catalog = useCatalog();
  const first = items.map((id) => catalog.byId(id)).find(Boolean);
  if (first) return <Cover square uri={first.cover} ratio={first.coverRatio} size={size} radius={radius} />;
  return (
    <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="musical-notes-outline" size={size * 0.42} color={colors.muted} />
    </View>
  );
}
