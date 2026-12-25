// LuKa Studio home: the listeners who play this artist most, with a Follow button (like SoundCloud).
import { warmPerson } from '../lib/social';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useAccount } from '../lib/account';
import { followPerson } from '../lib/people';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';
import { Avatar, Press, T, VerifiedBadge } from './ui';

type Fan = { id: number; name: string; username: string; avatar: string; verified: boolean; plays: number; following: boolean };
let last: Fan[] | null = null;

export function TopListeners() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [fans, setFans] = useState<Fan[] | null>(last);
  const [all, setAll] = useState(false);
  useEffect(() => { api<{ listeners: Fan[] }>('/api/app/x/studio/listeners', { token: account.token }).then((r) => { last = r.listeners; setFans(r.listeners); }).catch(() => {}); }, [account.token]);
  useFresh(() => { api<{ listeners: Fan[] }>('/api/app/x/studio/listeners', { token: account.token }).then((r) => { last = r.listeners; setFans(r.listeners); }).catch(() => {}); }, { every: 60 });
  if (!fans?.length) return null;
  const follow = async (fan: Fan) => {
    const on = !fan.following;
    setFans(fans.map((f) => (f.id === fan.id ? { ...f, following: on } : f)));
    try { await followPerson(fan.id, on, account.token); }
    catch { setFans(fans); }
  };
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'center' }}>
        <T weight="bold" size={20}>{t('topListeners')}</T>
        {fans.length > 5 ? (
          <Press onPress={() => setAll(!all)} style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: colors.raised, justifyContent: 'center' }}>
            <T weight="bold" size={13}>{all ? t('showLess') : t('seeAllShort')}</T>
          </Press>
        ) : null}
      </View>
      {(all ? fans : fans.slice(0, 5)).map((fan) => (
        <Press key={fan.id} onPressIn={() => warmPerson(fan.id, account.token)} onPress={() => router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(fan.id) } })} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>
          <Avatar name={fan.name} uri={fan.avatar || undefined} size={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
              <T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{fan.username || fan.name}</T>
              {fan.verified ? <VerifiedBadge of={fan} tone={fan.verified} size={13} /> : null}
            </View>
            <T muted size={13}>{t('playsN', { n: fan.plays.toLocaleString('en-US') } as any)}</T>
          </View>
          <Press onPress={() => follow(fan)} scaleTo={0.94} style={{ paddingHorizontal: 18, height: 36, borderRadius: 18, borderWidth: 1, borderColor: fan.following ? colors.faint : colors.text, backgroundColor: fan.following ? 'transparent' : colors.solid, justifyContent: 'center' }}>
            <T weight="bold" size={14} style={{ color: fan.following ? colors.text : colors.solidText }}>{fan.following ? t('following') : t('followArtist')}</T>
          </Press>
        </Press>
      ))}
    </View>
  );
}
