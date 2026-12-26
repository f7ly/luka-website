// Jam: start one (you are the host and choose the songs) or see who is listening with you.
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { placeOf } from '../../lib/coverSize';
import { goBack } from '../../lib/goBack';
import { Avatar, GlassIcon, Icon, Press, T, useRow, WholeCover } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { API_BASE } from '../../lib/api';
import { useCatalog } from '../../lib/catalog';
import { useJam } from '../../lib/jam';
import { useSettings } from '../../lib/settings';

export default function JamScreen() {
  const { t, colors } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const { jam, link, start, leave } = useJam();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const track = jam?.track_id ? catalog.byId(jam.track_id) : null;

  const invite = (url = link) => {
    if (!url) return;
    const message = t('jamHint');
    Share.share(Platform.OS === 'ios' ? { message, url } : { message: `${message}\n${url}` }).catch(() => {});
  };
  const begin = async () => {
    if (!account.listener) { router.push('/account'); return; }
    setBusy(true); setError('');
    try { const j = await start(); invite(`${API_BASE}/j/${j.code}`); } catch (e: any) { setError(String(e?.message || '')); } finally { setBusy(false); }
  };
  const button = (label: string, onPress: () => void, filled = true) => (
    <Press haptic onPress={onPress} disabled={busy} scaleTo={0.96} style={{ height: 50, borderRadius: 25, backgroundColor: filled ? colors.accent : 'transparent', borderWidth: filled ? 0 : 1, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' }}>
      {busy && filled ? <ActivityIndicator color={colors.accentText} /> : <T weight="bold" size={16} style={{ color: filled ? colors.accentText : colors.text }}>{label}</T>}
    </Press>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40, paddingHorizontal: 20, gap: 16 }}>
        <GlassIcon icon="close" onPress={() => goBack()} label={t('cancel')} />
        <View style={{ alignItems: 'center', gap: 10, marginTop: 10 }}>
          <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="people" size={40} />
          </View>
          <T weight="bold" size={28}>{t('jam')}</T>
          <T muted size={15} style={{ textAlign: 'center' }}>{jam ? (jam.mine ? t('jamHosting') : t('jamWith', { name: jam.host.name || '@' + jam.host.username })) : t('jamHint')}</T>
        </View>

        {!jam ? (
          <>
            {error ? <T size={14} style={{ color: colors.danger, textAlign: 'center' }}>{error}</T> : null}
            {button(t('jamStart'), begin)}
          </>
        ) : (
          <>
            {track ? (
              <View style={[row, { gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.raised }]}>
                <WholeCover track={track} room={placeOf(52)} radius={13} />
                <View style={{ flex: 1 }}>
                  <T weight="bold" size={15} numberOfLines={1}>{track.title}</T>
                  <T muted size={13} numberOfLines={1}>{catalog.artistOf(track).name}</T>
                </View>
                <Icon name={jam.playing ? 'volume-high' : 'pause'} size={20} color={colors.muted} />
              </View>
            ) : null}
            <View style={{ gap: 10 }}>
              {[jam.host, ...jam.members].map((p, i) => (
                <View key={p.id} style={[row, { gap: 12 }]}>
                  <Avatar name={p.name} uri={p.avatar} size={40} />
                  <T weight="medium" size={15} style={{ flex: 1 }} numberOfLines={1}>{p.name || '@' + p.username}</T>
                  {i === 0 ? <T muted size={12}>{t('jamHostTag')}</T> : null}
                </View>
              ))}
              {jam.mine && !jam.members.length ? <T muted size={14}>{t('jamNobody')}</T> : null}
              {!jam.mine ? <T muted size={13}>{t('jamGuestHint')}</T> : null}
            </View>
            {jam.mine ? button(t('jamInvite'), () => invite()) : null}
            {button(jam.mine ? t('jamEnd') : t('jamLeave'), async () => { await leave(); goBack(); }, false)}
          </>
        )}
      </ScrollView>
    </View>
  );
}
