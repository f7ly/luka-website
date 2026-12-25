// The code from an email, in big digits over a line, as many as it has. They fill in a row with no gaps
// (spaces and letters in a paste are dropped); once it's complete nothing more goes in, and it's sent.
import { useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { Press, T } from './ui';

export function CodeBoxes({ value, onChange, digits, onFull, busy, wrong, now }: { /** Written to straight away. */ now?: boolean; value: string; onChange: (v: string) => void; digits: number; onFull: (code: string) => void; /** Being checked: it holds still. */ busy?: boolean; /** Changes each time a code was refused. */ wrong?: number }) {
  const { colors, t } = useSettings();
  const input = useRef<any>(null);
  const x = useSharedValue(0);
  const look = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const [wide, setWide] = useState(0); const half = digits > 5 && digits % 2 === 0 ? digits / 2 : 0;
  // As big as fits: 52 where there's room.
  const cell = Math.min(34, (wide - (half ? 15 : 0)) / Math.max(digits, 1)); const size = cell * 1.53;
  // On its page from the first moment, so the keyboard never drops between two steps; in a sheet once it's up.
  useEffect(() => { if (now) { input.current?.focus(); return; } const id = setTimeout(() => input.current?.focus(), 300); return () => clearTimeout(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!wrong) return;
    x.value = withSequence(withTiming(-6, { duration: 50 }), withTiming(6, { duration: 70 }), withTiming(0, { duration: 60 }));
    input.current?.focus();
  }, [wrong]); // eslint-disable-line react-hooks/exhaustive-deps
  const type = (v: string) => {
    if (busy) return;
    // Arabic digits count too.
    const next = v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');
    // Complete already: only taking some away changes it.
    if (value.length >= digits && next.length >= value.length) return;
    const code = next.slice(0, digits);
    onChange(code);
    if (code.length === digits) onFull(code);
  };
  return (
    <Animated.View style={look} onLayout={(e) => setWide(e.nativeEvent.layout.width)}>
      <Press onPress={() => input.current?.focus()} scaleTo={1} accessibilityLabel={t('codeTitle')} style={{ height: 60, flexDirection: 'row', alignItems: 'center', direction: 'ltr', opacity: busy ? 0.6 : 1 } as any}>
        {wide ? Array.from({ length: digits }, (_, i) => (
          <View key={i} style={{ width: cell, height: 60, marginLeft: half && i === half ? 15 : 0, justifyContent: 'center' }}>
            <T weight="bold" size={size} maxFontSizeMultiplier={1} style={{ lineHeight: 60, textAlign: 'left', color: value[i] ? colors.text : colors.dark ? '#3A3C43' : '#CBCED5', fontVariant: ['tabular-nums'] }}>{value[i] ?? '0'}</T>
          </View>
        )) : null}
      </Press>
      <View style={{ height: 2.5, borderRadius: 2, backgroundColor: colors.solid, marginTop: 8 }} />
      <TextInput ref={input} value={value} onChangeText={type} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" caretHidden
        style={{ position: 'absolute', opacity: 0.01, height: 60, left: 0, right: 0, color: 'transparent' }} />
    </Animated.View>
  );
}
