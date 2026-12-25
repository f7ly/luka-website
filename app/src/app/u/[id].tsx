// app.lukahere.com/u/<id> opened as a link: that listener's profile.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useSettings } from '../../lib/settings';

export default function OpenPerson() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useSettings();
  useEffect(() => {
    router.replace('/');
    setTimeout(() => router.push({ pathname: '/person', params: { id: String(id) } }), 50);
  }, [id]);
  return <View style={{ flex: 1, backgroundColor: colors.page }} />;
}
