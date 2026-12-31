import { Tabs } from 'expo-router/js-tabs';
import { Ground } from '../../components/Backdrop';
import { TabBar } from '../../components/TabBar';
import { BehindBar } from '../../lib/barSize';
import { useSettings } from '../../lib/settings';

const ground = ({ children, route }: any) => <BehindBar.Provider value><Ground own={route.name === 'waves'}>{children}</Ground></BehindBar.Provider>;

export default function TabsLayout() {
  const { t, colors } = useSettings();
  return (
    <Tabs id={undefined} screenLayout={ground} tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
      <Tabs.Screen name="index" options={{ title: t('home') }} />
      <Tabs.Screen name="search" options={{ title: t('search') }} />
      <Tabs.Screen name="waves" options={{ title: t('wavesTab'), sceneStyle: { backgroundColor: '#000' } }} />
      <Tabs.Screen name="library" options={{ title: t('yourLibrary') }} />
      <Tabs.Screen name="create" options={{ title: t('createTab') }} />
    </Tabs>
  );
}
