// app.lukahere.com/a/<id> opened as a universal link: the artist's page.
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { openFromLink } from '../../lib/goBack';
import { useSettings } from '../../lib/settings';

export default function OpenArtist() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useSettings();
  useEffect(() => {
    openFromLink('artist', { id: String(id) });
  }, [id]);
  return <View style={{ flex: 1, backgroundColor: colors.page }} />;
}
