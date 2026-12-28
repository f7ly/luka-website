// luka://join/<code> (a collaborative playlist invite): shows the playlist, then joins it.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../../lib/goBack';
import { PlaylistArt } from '../../components/PlaylistArt';
import { GlassIcon, Press, T } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { api } from '../../lib/api';
import { useSettings } from '../../lib/settings';

type Invite = { id: number; name: string; items: number[]; owner: { name: string; username: string } };

export default function Join() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { t, colors } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const [invite, setInvite] = useState<Invite | null | undefined>();
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<{ playlist: Invite }>('/api/app/playlists/invite?code=' + encodeURIComponent(String(code))).then((r) => setInvite(r.playlist)).catch(() => setInvite(null)); }, [code]);
  const join = async () => {
    if (!account.listener) { router.push('/account'); return; }
    setBusy(true);
    try { const id = await account.joinPlaylist(String(code)); router.replace({ pathname: '/playlist/[id]', params: { id: String(id) } }); } catch { setInvite(null); } finally { setBusy(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + 8, paddingHorizontal: 20 }}>
      <GlassIcon icon="close" onPress={() => goBack()} label={t('cancel')} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingBottom: 80 }}>
        {invite === undefined ? <ActivityIndicator color={colors.muted} /> : invite === null ? <T muted size={16}>{t('inviteExpired')}</T> : (
          <>
            <PlaylistArt items={invite.items} size={180} radius={24} alone />
            <T weight="bold" size={24} style={{ textAlign: 'center' }}>{invite.name}</T>
            <T muted size={14}>{t('collabBy', { name: invite.owner.name || '@' + invite.owner.username })} · {t('tracks', { n: invite.items.length })}</T>
            <Press haptic onPress={join} disabled={busy} scaleTo={0.96} style={{ marginTop: 10, height: 50, paddingHorizontal: 30, borderRadius: 25, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              {busy ? <ActivityIndicator color={colors.accentText} /> : <T weight="bold" size={16} style={{ color: colors.accentText }}>{t('collabJoin')}</T>}
            </Press>
          </>
        )}
      </View>
    </View>
  );
}
