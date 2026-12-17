// Room for the keyboard, following it frame by frame on the UI thread (it rises and falls with the
// keyboard itself, no jump and no gap), in place of KeyboardAvoidingView.
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';

export function KeyboardSpace({ style, children, pointerEvents }: { style?: StyleProp<ViewStyle>; children?: ReactNode; pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto' }) {
  const keyboard = useAnimatedKeyboard();
  const room = useAnimatedStyle(() => ({ paddingBottom: Math.max(0, keyboard.height.value) }));
  return <Animated.View pointerEvents={pointerEvents} style={[style, room]}>{children}</Animated.View>;
}
