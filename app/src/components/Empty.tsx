// A page with nothing on it yet: what comes here, and the button that starts it.
import { View } from 'react-native';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';

export function Empty({ icon, title, said, action, onPress }: { icon: any; title: string; said?: string; action?: string; onPress?: () => void }) {
  const { colors } = useSettings();
  return (
    <View style={{ alignItems: 'center', gap: 10, paddingHorizontal: 40, paddingVertical: 56 }}>
      <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}><Icon name={icon} size={36} color={colors.muted} /></View>
      <T weight="bold" size={17} style={{ textAlign: 'center' }}>{title}</T>
      {said ? <T muted size={14} style={{ textAlign: 'center', lineHeight: 21 }}>{said}</T> : null}
      {action ? <Press onPress={onPress} scaleTo={0.96} style={{ marginTop: 10, height: 44, paddingHorizontal: 26, borderRadius: 22, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={14.5} style={{ color: colors.solidText }}>{action}</T></Press> : null}
    </View>
  );
}
