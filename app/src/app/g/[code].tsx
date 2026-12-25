// app.lukahere.com/g/<code>: an invite to a group. What it is and who's in it, then Join.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GroupFace } from '../../components/GroupFace';
import { GlassIcon, Press, T } from '../../components/ui';
import { toast, ToastHost } from '../../components/WaveSheets';
import { useAccount } from '../../lib/account';
import { api } from '../../lib/api';
import { loadGroups } from '../../lib/groups';
import { useSettings } from '../../lib/settings';

type Invite = { id: number; name: string; count: number; inside: boolean; faces: any[] };
export default function JoinGroup() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { t, colors } = useSettings(); const { token } = useAccount(); const insets = useSafeAreaInsets();
  const [g, setG] = useState<Invite | null | undefined>(); const [busy, setBusy] = useState(false);
  const path = '/api/app/s/groups/invite/' + encodeURIComponent(String(code));
  useEffect(() => { api<{ group: Invite }>(path, { token }).then((r) => setG(r.group)).catch(() => setG(null)); }, [path, token]);
  const open = (id: number) => router.replace({ pathname: '/group', params: { id: String(id) } });
  const join = async () => { if (!g) return; if (g.inside) { open(g.id); return; } setBusy(true); try { const r = await api<{ id: number }>(path, { method: 'POST', token }); loadGroups(token); open(r.id); } catch (e: any) { toast(e?.message || t('somethingWrong')); setBusy(false); } };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + 8, paddingHorizontal: 20 }}>
      <GlassIcon icon="close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label={t('cancel')} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingBottom: 80 }}>
        {g === undefined ? <ActivityIndicator color={colors.muted} /> : g === null ? <T muted size={16}>{t('inviteExpired')}</T> : (
          <>
            <GroupFace faces={g.faces} size={112} />
            <T weight="bold" size={24} style={{ textAlign: 'center' }}>{g.name || t('groupInfo')}</T>
            <T muted size={14.5}>{t('peopleN', { n: g.count })}</T>
            <Press haptic onPress={join} disabled={busy} scaleTo={0.96} style={{ marginTop: 10, height: 50, minWidth: 190, paddingHorizontal: 30, borderRadius: 25, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>{busy ? <ActivityIndicator color={colors.brandText} /> : <T weight="bold" size={16} style={{ color: colors.brandText }}>{t(g.inside ? 'groupOpen' : 'groupJoin')}</T>}</Press>
          </>
        )}
      </View>
      <ToastHost />
    </View>
  );
}
