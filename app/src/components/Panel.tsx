// What a sheet from the bottom is, all over the app: it stands 8 from the edges with round corners, slides up, follows the finger
// down by its handle, and closes with a tap outside.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InSheet, useSettings } from '../lib/settings';

export const SHEET_GAP = 8, SHEET_ROUND = 38, SHADE = 'rgba(0,0,0,0.5)';
/** Under the last thing in a sheet: clear of the phone's own line. */
export const sheetFoot = (inset: number) => Math.max(inset - SHEET_GAP, 16);
/** The handle at the top of a sheet. */
export function Handle({ color }: { color?: string }) {
  const { colors } = useSettings();
  return <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, marginTop: 10, backgroundColor: color || (colors.dark ? '#4a4d55' : '#c9ccd3') }} />;
}

export function Panel({ open, onClose, onGone, head, over, children, wide }: { /** From edge to edge, standing on the bottom of the screen. */ wide?: boolean; open: boolean; onClose: () => void; /** After it has slid away. */ onGone?: () => void; /** Under the handle; the sheet is pulled by it too. */ head?: ReactNode; /** Drawn over everything, the page behind too. */ over?: ReactNode; children: ReactNode }) {
  const { colors } = useSettings(); const insets = useSafeAreaInsets(); const { height: H } = useWindowDimensions();
  const [there, setThere] = useState(open);
  const y = useSharedValue(H); const dim = useSharedValue(0); const tall = useSharedValue(400); const placed = useRef(false);
  const goneRef = useRef(onGone); goneRef.current = onGone; const closeRef = useRef(onClose); closeRef.current = onClose;
  const gone = () => { setThere(false); placed.current = false; goneRef.current?.(); };
  useEffect(() => {
    if (open) { setThere(true); if (placed.current) y.value = withTiming(0, { duration: 200 }); dim.value = withTiming(1, { duration: 220 }); }
    else if (there) { dim.value = withTiming(0, { duration: 200 }); y.value = withTiming(tall.value + 40, { duration: 210, easing: Easing.in(Easing.quad) }, (done) => { if (done) runOnJS(gone)(); }); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // It comes up from just under the screen once it's known how tall it is.
  const measured = (h: number) => { tall.value = h; if (!placed.current && open) { placed.current = true; y.value = h + 40; y.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) }); } };
  const close = () => closeRef.current();
  const drag = Gesture.Pan().activeOffsetY([-6, 6])
    .onUpdate((e) => { y.value = e.translationY > 0 ? e.translationY : -Math.sqrt(-e.translationY) * 1.5; })
    .onEnd((e) => { if (e.translationY > tall.value * 0.3 || e.velocityY > 800) runOnJS(close)(); else y.value = withTiming(0, { duration: 200 }); });
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] })); const shade = useAnimatedStyle(() => ({ opacity: dim.value }));
  if (!there) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: SHADE }, shade]}><Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" /></Animated.View>
        <KeyboardAvoidingView pointerEvents="box-none" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', paddingTop: insets.top + 12 }}>
          <Animated.View accessibilityViewIsModal onLayout={(e) => measured(e.nativeEvent.layout.height)} style={[{ flexShrink: 1, alignSelf: 'center', width: '100%', maxWidth: 560, paddingHorizontal: wide ? 0 : SHEET_GAP, paddingBottom: wide ? 0 : SHEET_GAP }, place]}>
            <View style={{ flexShrink: 1, borderRadius: wide ? 0 : SHEET_ROUND, ...(wide ? { borderTopLeftRadius: 32, borderTopRightRadius: 32 } : {}), overflow: 'hidden', backgroundColor: colors.sheet, paddingBottom: wide ? Math.max(insets.bottom, 14) : sheetFoot(insets.bottom) }}>
              <InSheet>
                <GestureDetector gesture={drag}><View collapsable={false} style={{ paddingBottom: head ? 0 : 10 }}><Handle />{head}</View></GestureDetector>
                {children}
              </InSheet>
            </View>
          </Animated.View>
        </KeyboardAvoidingView>
        {over}
      </GestureHandlerRootView>
    </Modal>
  );
}
