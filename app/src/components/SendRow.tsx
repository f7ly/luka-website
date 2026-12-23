// Sending something inside the app in one tap: your chats and groups, the newest first, then the
// people you follow. Used when sharing a wave and when sharing a song.
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { groupTitle, loadGroups, useGroups } from '../lib/groups';
import { arrive } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { loadInbox, useInbox, type Person } from '../lib/social';
import { GroupFace } from './GroupFace';
import { Avatar, Icon, Press, T } from './ui';
import { RowScroll, toast } from './WaveSheets';

type To = { key: string; name: string; at: string; path: string; person?: Person; faces?: { name: string; avatar: string }[] };

export function SendRow({ what, onSent }: { what: { body?: string; track_id?: number }; onSent?: () => void }) {
  const account = useAccount();
  const { t, colors, rtl } = useSettings();
  const chats = useInbox(); const groups = useGroups();
  const [following, setFollowing] = useState<Person[]>([]);
  const [sent, setSent] = useState<string[]>([]);
  useEffect(() => {
    if (!account.token || !account.listener) return;
    if (!chats) loadInbox();
    loadGroups(account.token);
    api<{ people: Person[] }>(`/api/app/people/${account.listener.id}/following`, { token: account.token }).then((r) => setFollowing(r.people || [])).catch(() => {});
  }, [account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo((): To[] => {
    const talked: To[] = [
      ...(chats || []).map((x) => ({ key: 'p' + x.person.id, name: x.person.name, at: x.at, path: `/api/app/s/messages/${x.person.id}`, person: x.person as Person })),
      ...(groups || []).map((g) => ({ key: 'g' + g.id, name: groupTitle(g), at: g.at, path: `/api/app/s/groups/${g.id}`, faces: g.faces })),
    ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 18);
    const have = new Set(talked.map((x) => x.key));
    return [...talked, ...following.filter((p) => !have.has('p' + p.id)).map((p) => ({ key: 'p' + p.id, name: p.name, at: '', path: `/api/app/s/messages/${p.id}`, person: p }))].slice(0, 26);
  }, [chats, groups, following]);
  if (!account.token || !list.length) return null;
  const send = (x: To) => {
    if (sent.includes(x.key)) return;
    setSent((l) => [...l, x.key]);
    api(x.path, { method: 'POST', body: { body: what.body || '', ...(what.track_id ? { track_id: what.track_id } : {}) }, token: account.token })
      .then(() => { onSent?.(); if (x.faces) loadGroups(account.token); else loadInbox(); })
      .catch((e: any) => { setSent((l) => l.filter((k) => k !== x.key)); toast(e?.message || t('somethingWrong')); });
  };
  return (
    <View>
      <T weight="bold" size={13} style={{ paddingHorizontal: 16, marginBottom: 10, textAlign: rtl ? 'right' : 'left' }}>{t('sendTo')}</T>
      <RowScroll contentContainerStyle={{ paddingHorizontal: 10, flexDirection: rtl ? 'row-reverse' : 'row' }}>
        {list.map((x, i) => (
          <Animated.View key={x.key} entering={arrive(i, 6)}>
            <Press haptic onPress={() => send(x)} scaleTo={0.92} style={{ width: 72, alignItems: 'center', gap: 6 }}>
              <View>
                {x.faces ? <GroupFace faces={x.faces} size={50} /> : <Avatar name={x.name} uri={x.person?.avatar || undefined} size={50} />}
                {sent.includes(x.key) ? <Animated.View entering={ZoomIn.springify().damping(12)} style={{ position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: '#fe2c55', borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><Icon name="checkmark" size={11} color="#fff" /></Animated.View> : null}
              </View>
              <T size={11} numberOfLines={1} style={{ textAlign: 'center' }}>{sent.includes(x.key) ? t('sentWord') : x.name}</T>
            </Press>
          </Animated.View>
        ))}
      </RowScroll>
      <View style={{ height: 0.5, backgroundColor: colors.line, marginTop: 12, marginHorizontal: 16 }} />
    </View>
  );
}
