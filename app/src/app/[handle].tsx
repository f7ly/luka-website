// app.lukahere.com/@name: that Waves profile, on its own address in the browser.
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import NotFound from './+not-found';
import WaveProfile from './wave-profile';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';

export default function ByName() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const { colors } = useSettings();
  const { token } = useAccount();
  const name = /^@[A-Za-z0-9._]{1,30}$/.test(String(handle)) ? String(handle).slice(1) : '';
  const [who, setWho] = useState<{ kind: string; id: number } | null | undefined>(undefined);
  useEffect(() => { if (!name) { setWho(null); return; } setWho(undefined); api<{ kind: string; id: number }>(`/api/app/w/profile/user/${encodeURIComponent(name)}`, { token }).then(setWho).catch(() => setWho(null)); }, [name, token]);
  if (who === null) return <NotFound />;
  if (!who) return <View style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.muted} /></View>;
  return <WaveProfile key={who.kind + who.id} who={{ kind: who.kind, id: String(who.id) }} />;
}
