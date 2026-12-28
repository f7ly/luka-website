// A titled row you swipe sideways, with an arrow when there's more to see. Starts from the right in Arabic.
import { Children, type ReactNode } from 'react';
import { FlatList, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { arrive } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { PartTitle, SIDE } from './MusicParts';

export function Shelf({ title, children, onShowAll, gap = 13 }: { title: string; children: ReactNode; onShowAll?: () => void; gap?: number }) {
  const { rtl } = useSettings();
  const items = Children.toArray(children);
  return (
    <View style={{ marginBottom: 8 }}>
      <PartTitle title={title} onAll={onShowAll} />
      <FlatList
        horizontal
        inverted={rtl}
        data={items}
        keyExtractor={(_, i) => String(i)}
        renderItem={({ item, index }) => (
          <Animated.View entering={arrive(index, 6)}>{item as ReactNode}</Animated.View>
        )}
        initialNumToRender={6}
        windowSize={5}
        removeClippedSubviews
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: SIDE, paddingVertical: 14, gap, alignItems: 'flex-start' }}
      />
    </View>
  );
}
