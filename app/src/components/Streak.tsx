// A streak: days in a row two people have written to each other. It shows from the third day; grey
// with an hourglass when today's messages are still missing, and a tap says how it stands.
import { Alert, View } from 'react-native';
import { useSettings } from '../lib/settings';
import type { StreakNow } from '../lib/social';
import { Press, T } from './ui';

export const STREAK_FROM = 3;
export function Streak({ s, name, size = 15, still }: { s?: StreakNow | null; name: string; size?: number; /** Only shown, not tapped (in a list). */ still?: boolean }) {
  const { t } = useSettings();
  if (!s || s.days < STREAK_FROM) return null;
  const look = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
      <T size={size * 0.95} style={{ opacity: s.today ? 1 : 0.55 }}>🔥</T>
      <T weight="bold" size={size} style={{ color: s.today ? '#ff8a3d' : '#9a9aa0' }}>{s.days}</T>
      {s.today ? null : <T size={size * 0.72}>⏳</T>}
    </View>
  );
  if (still) return look;
  return <Press hitSlop={8} onPress={() => Alert.alert(t('streakTitle', { n: s.days }), s.today ? t('streakSafe', { name }) : t(s.mineToday ? 'streakTheirs' : 'streakYours', { name }))}>{look}</Press>;
}
