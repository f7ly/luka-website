// In place of the whole app where it isn't open. (Drawn by itself: nothing of the app is up.)
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { api } from '../lib/api';
import { shownLang, translate } from '../lib/i18n';
import { readNow } from '../lib/storage';

export function ClosedHere() {
  const kept = readNow('luka.lang'); const lang = kept === 'ar' || kept === 'en' ? kept : shownLang(); const [busy, setBusy] = useState(false);
  const again = () => { setBusy(true); api('/api/app/ping').catch(() => {}).finally(() => setBusy(false)); };
  return (
    <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', padding: 28, gap: 28 }}>
      <Text style={{ color: '#fff', fontSize: 25, lineHeight: 36, fontWeight: '700', textAlign: 'center' }}>{translate(lang, 'closedHere')}</Text>
      <Pressable onPress={again} disabled={busy} accessibilityRole="button" style={({ pressed }) => ({ height: 50, minWidth: 190, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', opacity: pressed ? 0.75 : 1 })}>{busy ? <ActivityIndicator color="#000" /> : <Text style={{ color: '#000', fontSize: 16, fontWeight: '700' }}>{translate(lang, 'tryAgain')}</Text>}</Pressable>
    </View>
  );
}
