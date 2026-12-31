// Going back from a row of pages: from its first one, the swipe the row has no use for is the way out.
import { useRef } from 'react';
import { Platform } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';

export function useBackSwipe(on: boolean, back: () => void) {
  const now = useRef(back); now.current = back; const go = () => now.current();
  return Gesture.Pan().enabled(on && Platform.OS !== 'web').maxPointers(1).activeOffsetX([-9999, 8]).failOffsetX([-8, 9999]).failOffsetY([-12, 12])
    .onEnd((e) => { if (e.translationX > 60 || e.velocityX > 600) runOnJS(go)(); });
}
