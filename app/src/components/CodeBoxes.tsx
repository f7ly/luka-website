// The code from an email, one box for each digit it has. Digits fill the boxes in a row with no gaps
// (spaces and letters in a paste are dropped); once it's complete nothing more goes in, and it's sent.
import { useEffect, useRef } from 'react';
import { TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { Press, T } from './ui';

export function CodeBoxes({ value, onChange, digits, onFull, busy, wrong }: { value: string; onChange: (v: string) => void; digits: number; onFull: (code: string) => void; /** Being checked: it holds still. */ busy?: boolean; /** Changes each time a code was refused. */ wrong?: number }) {
  const { colors, t } = useSettings();
  const input = useRef<any>(null);
  const x = useSharedValue(0);
  const look = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  useEffect(() => { const id = setTimeout(() => input.current?.focus(), 300); return () => clearTimeout(id); }, []);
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
    <Animated.View style={look}>
      <Press onPress={() => input.current?.focus()} scaleTo={1} accessibilityLabel={t('codeTitle')} style={{ flexDirection: 'row', gap: 6, direction: 'ltr' } as any}>
        {Array.from({ length: digits }, (_, i) => (
          <View key={i} style={{ flex: 1, height: 54, borderRadius: 8, borderWidth: 1.5, borderColor: i === value.length || (busy && i < value.length) ? colors.text : colors.faint, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
            <T weight="bold" size={24} style={{ textAlign: 'center' }}>{value[i] ?? ''}</T>
          </View>
        ))}
      </Press>
      <TextInput ref={input} value={value} onChangeText={type} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" caretHidden
        style={{ position: 'absolute', opacity: 0.01, height: 54, left: 0, right: 0, color: 'transparent' }} />
    </Animated.View>
  );
}
