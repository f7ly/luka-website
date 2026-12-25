// A group's picture: the faces of two people in it, one over the other.
import { View } from 'react-native';
import { useSettings } from '../lib/settings';
import { Avatar } from './ui';

export function GroupFace({ faces, size }: { faces: { name: string; avatar?: string }[]; size: number }) {
  const { colors } = useSettings();
  const [a, b] = faces; const s = Math.round(size * 0.68);
  if (!b) return <Avatar name={a?.name || 'L'} uri={a?.avatar || undefined} size={size} />;
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', top: 0, left: 0 }}><Avatar name={a.name} uri={a.avatar || undefined} size={s} /></View>
      <View style={{ position: 'absolute', bottom: 0, right: 0, borderRadius: s, borderWidth: 3, borderColor: colors.bg }}><Avatar name={b.name} uri={b.avatar || undefined} size={Math.round(size * 0.71) - 6} /></View>
    </View>
  );
}
