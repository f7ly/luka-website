// Song progress bar. With `locked` it only shows where the song is: touching it does nothing.
import { useMemo, useRef, useState } from 'react';
import { PanResponder, View, type LayoutChangeEvent } from 'react-native';
import { useSettings } from '../lib/settings';

export function Slider({ value, max, onSeek, locked = false }: { value: number; max: number; onSeek: (value: number) => void; locked?: boolean }) {
  const { colors } = useSettings();
  const width = useRef(1);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const seekRef = useRef(onSeek);
  seekRef.current = onSeek;
  const maxRef = useRef(max);
  maxRef.current = max;

  const at = (x: number) => Math.min(1, Math.max(0, x / width.current)) * maxRef.current;
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => setDragValue(at(e.nativeEvent.locationX)),
    onPanResponderMove: (e) => setDragValue(at(e.nativeEvent.locationX)),
    onPanResponderRelease: (e) => { seekRef.current(at(e.nativeEvent.locationX)); setDragValue(null); },
    onPanResponderTerminate: () => setDragValue(null),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  const active = dragValue !== null;
  const fraction = max > 0 ? Math.min(1, Math.max(0, (dragValue ?? value) / max)) : 0;
  const thumb = active ? 18 : 12;

  return (
    <View
      {...(locked ? {} : responder.panHandlers)}
      pointerEvents={locked ? 'none' : 'auto'}
      onLayout={(e: LayoutChangeEvent) => { width.current = e.nativeEvent.layout.width || 1; }}
      style={{ height: 30, justifyContent: 'center', direction: 'ltr' }}
      hitSlop={{ top: 10, bottom: 10 }}
    >
      <View pointerEvents="none" style={{ height: active ? 7 : 4, borderRadius: 4, backgroundColor: colors.theme ? colors.line : colors.dark ? 'rgba(255,255,255,0.22)' : 'rgba(17,17,17,0.15)', overflow: 'hidden' }}>
        <View style={{ width: `${fraction * 100}%`, height: '100%', backgroundColor: colors.solid }} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: `${fraction * 100}%`, marginLeft: -thumb / 2, width: thumb, height: thumb, borderRadius: thumb / 2, backgroundColor: colors.solid }} />
    </View>
  );
}
