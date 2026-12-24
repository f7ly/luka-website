// A padlock that reads as one at any size: a tall ring standing on a solid body, with its keyhole.
import { View } from 'react-native';
import { useSettings } from '../lib/settings';

export function LockIcon({ size = 22, color, hole, line }: { size?: number; color?: string; /** Drawn in lines, like the outlined icons beside it. */ line?: boolean; /** What shows through the keyhole. */ hole?: string }) {
  const { colors } = useSettings();
  const ink = color ?? colors.text; const through = line ? ink : hole ?? colors.bg; const w = line ? 1.7 : 2.3; const u = size / 24;
  return (
    <View style={{ width: size, height: size, alignItems: 'center' }}>
      <View style={{ position: 'absolute', top: 1 * u, width: 11.5 * u, height: 9 * u, borderWidth: w * u, borderBottomWidth: 0, borderColor: ink, borderTopLeftRadius: 6 * u, borderTopRightRadius: 6 * u }} />
      <View style={{ position: 'absolute', top: 10 * u, width: 18 * u, height: 13 * u, borderRadius: 3 * u, alignItems: 'center', ...(line ? { borderWidth: w * u, borderColor: ink } : { backgroundColor: ink }) }}>
        <View style={{ marginTop: (line ? 2.7 : 4.2) * u, width: 2.2 * u, height: 4.6 * u, borderRadius: 1.1 * u, backgroundColor: through }} />
      </View>
    </View>
  );
}
