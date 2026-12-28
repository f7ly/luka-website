// Under a chat that's still a request: who it is from, and Block, Delete or Accept in place of the writing bar.
import { router } from 'expo-router';
import { Alert, View } from 'react-native';
import { goBack } from '../lib/goBack';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { loadInbox, refreshUnread } from '../lib/social';
import { Press, T } from './ui';
import { toast } from './WaveSheets';

export function RequestBar({ id, name, token, onTaken }: { id: number; name: string; token: string | null; onTaken: () => void }) {
  const { t, colors, rtl } = useSettings();
  const failed = (e: any) => toast(e?.message || t('somethingWrong'));
  const leave = () => { loadInbox(); refreshUnread(); if (router.canGoBack()) goBack(); else router.replace('/messages'); };
  const answer = (accept: boolean) => api('/api/app/s/requests', { method: 'POST', body: { ids: [id], accept }, token });
  const block = () => Alert.alert(t('blockWord'), name, [{ text: t('cancel'), style: 'cancel' }, { text: t('blockWord'), style: 'default', onPress: () => { api(`/api/app/s/messages/${id}/block`, { method: 'POST', token }).then(() => answer(false)).then(leave).catch(failed); } }]);
  const clear = () => Alert.alert(t('delete'), name, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'default', onPress: () => { answer(false).then(leave).catch(failed); } }]);
  const take = () => { onTaken(); answer(true).then(() => { loadInbox(); refreshUnread(); }).catch(failed); };
  const button = (label: string, press: () => void, main?: boolean) => <Press key={label} onPress={press} style={{ flex: 1, height: 48, borderRadius: 24, backgroundColor: main ? colors.solid : colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: main ? colors.solidText : colors.text }}>{label}</T></Press>;
  return (
    <View style={{ gap: 6, paddingVertical: 6, paddingHorizontal: 4 }}>
      <T weight="bold" size={14.5} style={{ textAlign: 'center' }}>{t('acceptFrom', { name })}</T>
      <T muted size={12.5} style={{ textAlign: 'center', lineHeight: 17, marginBottom: 8 }}>{t('acceptSaid')}</T>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 8 }}>{button(t('blockWord'), block)}{button(t('delete'), clear)}{button(t('acceptWord'), take, true)}</View>
    </View>
  );
}
