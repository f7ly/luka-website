// A playlist's picture: the first song's cover, or a music note on grey when it is still empty (like Spotify).
import { View } from 'react-native';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { Cover, Icon } from './ui';
import { ground } from '../lib/themes';

export function PlaylistArt({ items, size }: { items: number[]; size: number }) {
  const { colors } = useSettings();
  const catalog = useCatalog();
  const first = items.map((id) => catalog.byId(id)).find(Boolean);
  if (first) return <Cover uri={first.cover} ratio={first.coverRatio} size={size} radius={4} />;
  return (
    <View style={{ width: size, height: size, borderRadius: 4, backgroundColor: ground(colors, '#282a2e', '#e3e4e8'), alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="musical-notes-outline" size={size * 0.42} color={colors.muted} />
    </View>
  );
}
