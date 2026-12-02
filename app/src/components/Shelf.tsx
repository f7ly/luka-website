// A titled row you swipe sideways, with an optional "Show all". Starts from the right in Arabic.
import { Children, type ReactNode } from 'react';
import { FlatList, View } from 'react-native';
import Animated, { Easing, FadeInRight } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { Press, T, useRow } from './ui';

export function Shelf({ title, children, onShowAll }: { title: string; children: ReactNode; onShowAll?: () => void }) {
  const { t, rtl } = useSettings();
  const row = useRow();
  const items = Children.toArray(children);
  return (
    <View style={{ marginTop: 28 }}>
      <View style={[row, { justifyContent: 'space-between', paddingHorizontal: 16, marginBottom: 12 }]}>
        <T weight="bold" size={22}>{title}</T>
        {onShowAll ? <Press onPress={onShowAll} hitSlop={8}><T muted weight="bold" size={13}>{t('showAll')}</T></Press> : null}
      </View>
      <FlatList
        horizontal
        inverted={rtl}
        data={items}
        keyExtractor={(_, i) => String(i)}
        renderItem={({ item, index }) => (
          <Animated.View entering={index < 8 ? FadeInRight.delay(index * 110).duration(900).easing(Easing.out(Easing.cubic)) : undefined}>{item as ReactNode}</Animated.View>
        )}
        initialNumToRender={6}
        windowSize={5}
        removeClippedSubviews
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 14, alignItems: 'flex-start' }}
      />
    </View>
  );
}
