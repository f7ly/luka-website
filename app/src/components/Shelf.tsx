// A titled row of covers you can swipe sideways, like the shelves on a music app's home screen.
import { FlatList, View } from 'react-native';
import type { Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { Cover, Press, T } from './ui';

export function Shelf({ title, items, size = 148, onOpen }: { title: string; items: Track[]; size?: number; onOpen?: (track: Track) => void }) {
  const { rtl } = useSettings();
  const player = usePlayer();
  if (!items.length) return null;
  return (
    <View style={{ marginTop: 26 }}>
      <T weight="bold" size={21} style={{ paddingHorizontal: 16, marginBottom: 12 }}>{title}</T>
      <FlatList
        horizontal
        inverted={rtl}
        data={items}
        keyExtractor={(item) => String(item.id)}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 14 }}
        renderItem={({ item }) => (
          <Press onPress={() => (onOpen ? onOpen(item) : player.playList(items, item.id))} style={{ width: size, gap: 8 }}>
            <Cover uri={item.cover} size={size} radius={8} />
            <T weight="medium" size={14} numberOfLines={1}>{item.title}</T>
          </Press>
        )}
      />
    </View>
  );
}
