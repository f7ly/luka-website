// It couldn't be read (the network): says so, and reads it again by itself when that's back.
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { whenBack } from '../lib/net';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';

export function LoadFailed({ again, light }: { again: () => unknown; /** On black. */ light?: boolean }) {
  const { t, colors } = useSettings();
  const run = useRef(again); run.current = again;
  useEffect(() => {
    let off = () => {}; let n = 0;
    const next = () => { off = whenBack(() => { run.current(); n++; next(); }, n); };
    next();
    return () => off();
  }, []);
  const ink = light ? '#fff' : colors.text;
  return (
    <View style={{ alignItems: 'center', gap: 12, marginTop: light ? 0 : 50, paddingHorizontal: 30 }}>
      <Icon name="cloud-offline-outline" size={34} color={light ? 'rgba(255,255,255,0.7)' : colors.muted} />
      <T weight="medium" size={15} style={{ textAlign: 'center', color: ink }}>{t('loadFailed')}</T>
      <Press onPress={() => run.current()} style={{ height: 40, paddingHorizontal: 22, borderRadius: 20, justifyContent: 'center', backgroundColor: light ? 'rgba(255,255,255,0.16)' : colors.raised }}><T weight="bold" size={14} style={{ color: ink }}>{t('tryAgain')}</T></Press>
    </View>
  );
}
