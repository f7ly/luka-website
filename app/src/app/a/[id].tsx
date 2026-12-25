// app.lukahere.com/a/<id> opened as a universal link: the artist's page.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useSettings } from '../../lib/settings';

export default function OpenArtist() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useSettings();
  useEffect(() => {
    router.replace('/');
    setTimeout(() => router.push({ pathname: '/artist', params: { id: String(id) } }), 50);
  }, [id]);
  return <View style={{ flex: 1, backgroundColor: colors.page }} />;
}
