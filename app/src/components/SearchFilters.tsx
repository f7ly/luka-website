// Search filters, like TikTok's: the order, how long ago, and only ones not watched yet.
import { View } from 'react-native';
import { useSettings } from '../lib/settings';
import { Panel } from './Panel';
import { Press, T } from './ui';

export type Filters = { sort: '' | 'likes' | 'new'; days: number; fresh: boolean };

function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { colors } = useSettings();
  return <Press onPress={onPress} accessibilityState={{ selected: on }} style={{ paddingHorizontal: 16, height: 38, borderRadius: 19, justifyContent: 'center', backgroundColor: on ? colors.solid : colors.raised }}><T weight="semi" size={15} style={{ color: on ? colors.solidText : colors.text }}>{label}</T></Press>;
}

export function SearchFilters({ open, value, onClose, onChange }: { open: boolean; value: Filters; onClose: () => void; onChange: (f: Filters) => void }) {
  const { t, colors, rtl } = useSettings();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const group = (title: string, items: [string, boolean, Partial<Filters>][]) => (
    <View style={{ gap: 10 }}>
      <T weight="bold" size={14} muted>{title}</T>
      <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8 }}>
        {items.map(([label, on, patch]) => (
          <Choice key={label} label={label} on={on} onPress={() => onChange({ ...value, ...patch })} />
        ))}
      </View>
    </View>
  );
  return (
    <Panel open={open} onClose={onClose}>
      <View style={{ paddingHorizontal: 18, gap: 20 }}>
            <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'center' }}>
              <T weight="bold" size={18}>{t('filterWord')}</T>
              <Press onPress={() => onChange({ sort: '', days: 0, fresh: false })} hitSlop={10}><T weight="bold" size={14} muted>{t('resetWord')}</T></Press>
            </View>
            {group(t('sortBy'), [[t('sortTop'), !value.sort, { sort: '' }], [t('sortLikes'), value.sort === 'likes', { sort: 'likes' }], [t('sortNew'), value.sort === 'new', { sort: 'new' }]])}
            {group(t('datePosted'), [[t('dateAll'), !value.days, { days: 0 }], [t('dateDay'), value.days === 1, { days: 1 }], [t('dateWeek'), value.days === 7, { days: 7 }], [t('dateMonth'), value.days === 30, { days: 30 }]])}
            {group(t('watchedWord'), [[t('watchAll'), !value.fresh, { fresh: false }], [t('watchNew'), value.fresh, { fresh: true }]])}
      </View>
    </Panel>
  );
}
