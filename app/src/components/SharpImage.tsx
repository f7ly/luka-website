// A picture that is shown enlarged. The phone makes a picture ready for the size of its place, so one whose place is then
// enlarged came out soft: this one is made ready for the size it really has on the screen.
import { Image, type ImageProps } from 'expo-image';
import { View } from 'react-native';

export function SharpImage({ zoom, style, ...rest }: ImageProps & { /** How many times larger than its place it is shown. */ zoom: number }) {
  const z = Math.min(3, Math.round(zoom * 100) / 100);
  if (!(z > 1.01)) return <Image {...rest} style={style} />;
  const more = `${z * 100}%` as const;
  return (
    <View style={[{ overflow: 'hidden' }, style as any]}>
      <Image {...rest} style={{ position: 'absolute', top: 0, left: 0, width: more, height: more, transformOrigin: 'top left', transform: [{ scale: 1 / z }] }} />
    </View>
  );
}
