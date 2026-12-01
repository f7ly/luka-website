// My library: liked songs and the listener's playlists, plus the way into the account.
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { View } from 'react-native';
import { Page } from '../../components/Page';
import { askName } from '../../components/TrackMenu';
import { Cover, Icon, Press, T, useRow } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { useCatalog } from '../../lib/catalog';
import { useSettings } from '../../lib/settings';

export default function Library() {
  const { t, colors } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const row = useRow();

  const newList = () => {
    if (!account.listener) { router.push('/account'); return; }
    askName(t('newPlaylist'), '', (name) => account.createPlaylist(name), t);
  };

  return (
    <Page>
      <View style={[row, { justifyContent: 'space-between', paddingHorizontal: 16, marginBottom: 18 }]}>
        <T weight="bold" size={26}>{t('yourLibrary')}</T>
        <View style={[row, { gap: 18 }]}>
          <Press onPress={newList} hitSlop={10}><Icon name="add" size={28} /></Press>
          <Press onPress={() => router.push(account.listener ? '/profile' : '/account')} hitSlop={10}><Icon name="person-circle-outline" size={28} /></Press>
          <Press onPress={() => router.push('/settings')} hitSlop={10}><Icon name="settings-outline" size={25} /></Press>
        </View>
      </View>

      <Press onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: 'liked' } })} scaleTo={0.98} style={[row, { gap: 14, paddingHorizontal: 16, paddingVertical: 8 }]}>
        <LinearGradient colors={['#4a4d55', '#0d0e10']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 64, height: 64, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="heart" size={26} color="#fff" />
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={16}>{t('liked')}</T>
          <T muted size={13}>{t('tracks', { n: account.likes.length })}</T>
        </View>
      </Press>

      {account.playlists.map((list) => {
        const first = catalog.byId(list.items[0]);
        return (
          <Press key={list.id} onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: String(list.id) } })} scaleTo={0.98} style={[row, { gap: 14, paddingHorizontal: 16, paddingVertical: 8 }]}>
            <Cover uri={first?.cover} ratio={first?.coverRatio} size={64} radius={6} />
            <View style={{ flex: 1 }}>
              <T weight="bold" size={16} numberOfLines={1}>{list.name}</T>
              <T muted size={13}>{t('tracks', { n: list.items.length })}</T>
            </View>
          </Press>
        );
      })}

      <Press onPress={newList} scaleTo={0.98} style={[row, { gap: 14, paddingHorizontal: 16, paddingVertical: 8 }]}>
        <View style={{ width: 64, height: 64, borderRadius: 6, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="add" size={30} color={colors.muted} />
        </View>
        <T weight="medium" size={16}>{t('newPlaylist')}</T>
      </Press>

      {!account.listener && (
        <View style={{ margin: 16, marginTop: 26, padding: 18, borderRadius: 18, backgroundColor: colors.raised, gap: 12 }}>
          <T size={15}>{t('signInToSave')}</T>
          <Press onPress={() => router.push('/account')} style={{ alignSelf: 'flex-start', paddingHorizontal: 22, paddingVertical: 11, borderRadius: 24, backgroundColor: colors.accent }}>
            <T weight="bold" size={15} style={{ color: colors.accentText }}>{t('signIn')}</T>
          </Press>
        </View>
      )}
    </Page>
  );
}
