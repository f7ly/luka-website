// The listener's own page: name, counts, edit and share, then their playlists.
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Page } from '../components/Page';
import { askName } from '../components/TrackMenu';
import { Cover, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';

export default function Profile() {
  const { t, colors } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const me = account.listener;
  if (!me) { router.replace('/account'); return null; }

  return (
    <Page inTabs={false} top={false}>
      <LinearGradient colors={[colors.dark ? '#3a3d44' : '#cfd1d6', colors.bg]} style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 18 }}>
        <View style={[row, { justifyContent: 'space-between' }]}>
          <Press onPress={() => router.back()} hitSlop={10}><Icon name="chevron-back" size={26} flip /></Press>
          <Press onPress={() => router.push('/settings')} hitSlop={10}><Icon name="settings-outline" size={24} /></Press>
        </View>
        <View style={[row, { gap: 16, marginTop: 22 }]}>
          <View style={{ width: 110, height: 110, borderRadius: 55, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" size={46} style={{ color: colors.accentText, textAlign: 'center' }}>{me.name.slice(0, 1).toUpperCase()}</T>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <T weight="bold" size={26} numberOfLines={2}>{me.name}</T>
            <T muted size={13}>{t('followersLine', { a: account.playlists.length, b: account.likes.length })}</T>
          </View>
        </View>
        <View style={[row, { gap: 14, marginTop: 18 }]}>
          <Press onPress={() => askName(t('editName'), me.name, (name) => account.rename(name), t)} scaleTo={0.94}
            style={{ paddingHorizontal: 16, paddingVertical: 7, borderRadius: 18, borderWidth: 1, borderColor: colors.faint }}>
            <T weight="medium" size={13}>{t('edit')}</T>
          </Press>
          <Press onPress={() => Share.share({ message: `${me.name} — LuKa` })} hitSlop={10}><Icon name="share-outline" size={22} /></Press>
          <Press onPress={() => router.push('/settings')} hitSlop={10}><Icon name="settings-outline" size={22} /></Press>
        </View>
      </LinearGradient>

      <View style={[row, { justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 8, marginBottom: 6 }]}>
        <T weight="bold" size={20}>{t('playlists')}</T>
        <Press onPress={() => router.push('/library')} hitSlop={8} style={[row, { gap: 6 }]}><Icon name="pencil" size={15} color={colors.muted} /><T muted weight="bold" size={13}>{t('manage')}</T></Press>
      </View>
      <Press onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: 'liked' } })} scaleTo={0.98} style={[row, { gap: 14, paddingHorizontal: 16, paddingVertical: 8 }]}>
        <LinearGradient colors={['#4a4d55', '#0d0e10']} style={{ width: 56, height: 56, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="heart" size={22} color="#fff" />
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={15}>{t('liked')}</T>
          <T muted size={13}>{t('tracks', { n: account.likes.length })}</T>
        </View>
      </Press>
      {account.playlists.map((list) => (
        <Press key={list.id} onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: String(list.id) } })} scaleTo={0.98} style={[row, { gap: 14, paddingHorizontal: 16, paddingVertical: 8 }]}>
          <Cover uri={catalog.byId(list.items[0])?.cover} ratio={catalog.byId(list.items[0])?.coverRatio} size={56} radius={6} />
          <View style={{ flex: 1 }}>
            <T weight="bold" size={15} numberOfLines={1}>{list.name}</T>
            <T muted size={13}>{t('tracks', { n: list.items.length })}</T>
          </View>
        </Press>
      ))}
    </Page>
  );
}
