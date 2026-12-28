// app.lukahere.com/u/<id> opened as a link: that listener's profile.
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { openFromLink } from '../../lib/goBack';
import { useSettings } from '../../lib/settings';

export default function OpenPerson() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useSettings();
  useEffect(() => {
    openFromLink('person', { id: String(id) });
  }, [id]);
  return <View style={{ flex: 1, backgroundColor: colors.page }} />;
}
