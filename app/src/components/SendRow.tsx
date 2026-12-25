// Sending something inside the app in one tap: your chats and groups, the newest first, then the
// people you follow. Used when sharing a wave and when sharing a song.
import { useEffect, useMemo, useState } from 'react';
import { says } from '../lib/searchIndex';
import { Platform, TextInput, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { groupTitle, loadGroups, useGroups } from '../lib/groups';
import { arrive } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { loadInbox, useInbox, type Person } from '../lib/social';
import { Streak } from './Streak';
import { GroupFace } from './GroupFace';
import { Avatar, Icon, Press, T } from './ui';
import { RowScroll, toast } from './WaveSheets';

type To = { key: string; name: string; at: string; path: string; person?: Person; streak?: any; here?: boolean; faces?: { name: string; avatar: string }[] };

export function SendRow({ what, onSent, sheet, onClose, off }: { what: { body?: string; track_id?: number }; onSent?: () => void; /** The top of a sheet of its own: a search, the title, a way out, and everyone. */ sheet?: boolean; onClose?: () => void; /** Can't be sent to people yet. */ off?: boolean }) {
  const [q, setQ] = useState<string | null>(null);
  const account = useAccount();
  const { t, colors, rtl, font } = useSettings();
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
      ...(chats || []).map((x) => ({ key: 'p' + x.person.id, name: x.person.name, at: x.at, path: `/api/app/s/messages/${x.person.id}`, person: x.person as Person, streak: x.streak, here: x.active?.now })),
      ...(groups || []).map((g) => ({ key: 'g' + g.id, name: groupTitle(g), at: g.at, path: `/api/app/s/groups/${g.id}`, faces: g.faces })),
    ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, sheet ? 60 : 18);
    const have = new Set(talked.map((x) => x.key));
    return [...talked, ...following.filter((p) => !have.has('p' + p.id)).map((p) => ({ key: 'p' + p.id, name: p.name, at: '', path: `/api/app/s/messages/${p.id}`, person: p }))].slice(0, sheet ? 200 : 26);
  }, [chats, groups, following]);
  if (!sheet && (!account.token || !list.length)) return null;
  const send = (x: To) => {
    if (sent.includes(x.key)) return;
    setSent((l) => [...l, x.key]);
    api(x.path, { method: 'POST', body: { body: what.body || '', ...(what.track_id ? { track_id: what.track_id } : {}) }, token: account.token })
      .then(() => { onSent?.(); if (x.faces) loadGroups(account.token); else loadInbox(); })
      .catch((e: any) => { setSent((l) => l.filter((k) => k !== x.key)); toast(e?.message || t('somethingWrong')); });
  };
  if (sheet) {
    const dir = rtl ? 'row-reverse' as const : 'row' as const;
    const found = q?.trim() ? list.filter((x) => says(x.name + ' ' + (x.person?.username || ''), q)) : list;
    return (
      <View>
        <View style={{ height: 40, marginTop: -2, flexDirection: dir, alignItems: 'center', paddingHorizontal: 16, gap: 12 }}>
          <Press onPress={() => setQ((v) => (v === null ? '' : null))} hitSlop={12} disabled={off || !list.length} accessibilityLabel={t('searchPeople2')} style={{ width: 24, opacity: off || !list.length ? 0 : 1 }}><Icon name="search" size={22} /></Press>
          {q === null ? <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t(off ? 'shareTo' : 'sendTo')}</T>
            : <TextInput autoFocus value={q} onChangeText={setQ} placeholder={t('searchPeople2')} placeholderTextColor={colors.faint} style={{ flex: 1, minWidth: 0, height: 36, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 0, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />}
          <Press onPress={onClose} hitSlop={12} accessibilityLabel={t('closeWord')} style={{ width: 24, alignItems: 'center' }}><Icon name="close" size={23} /></Press>
        </View>
        {off || !account.token || !list.length ? null : (
          <>
            <RowScroll keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 7, paddingTop: 12, minHeight: 104, flexDirection: dir }}>
              {found.slice(0, 80).map((x) => (
                <Press key={x.key} haptic onPress={() => send(x)} scaleTo={0.92} accessibilityLabel={x.name} style={{ width: 68, alignItems: 'center' }}>
                  <View>
                    {x.faces ? <GroupFace faces={x.faces} size={48} /> : <Avatar name={x.name} uri={x.person?.avatar || undefined} size={48} />}
                    {sent.includes(x.key) ? <Animated.View entering={ZoomIn.springify().damping(12)} style={{ position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.brand, borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><Icon name="checkmark" size={11} color={colors.brandText} /></Animated.View>
                      : x.here ? <View style={{ position: 'absolute', right: -2, bottom: -2, width: 16, height: 16, borderRadius: 8, borderWidth: 2.5, borderColor: colors.bg, backgroundColor: '#35c46a' }} /> : null}
                  </View>
                  <T size={12} numberOfLines={1} style={{ textAlign: 'center', marginTop: 7, maxWidth: 64 }}>{sent.includes(x.key) ? t('sentWord') : x.name}</T>
                  <Streak s={x.streak} name={x.name} size={12.5} still />
                </Press>
              ))}
            </RowScroll>
            <View style={{ height: 0.5, backgroundColor: colors.line, marginBottom: 12 }} />
          </>
        )}
      </View>
    );
  }
  return (
    <View>
      <T weight="bold" size={13} style={{ paddingHorizontal: 16, marginBottom: 10, textAlign: rtl ? 'right' : 'left' }}>{t('sendTo')}</T>
      <RowScroll contentContainerStyle={{ paddingHorizontal: 10, flexDirection: rtl ? 'row-reverse' : 'row' }}>
        {list.map((x, i) => (
          <Animated.View key={x.key} entering={arrive(i, 6)}>
            <Press haptic onPress={() => send(x)} scaleTo={0.92} style={{ width: 72, alignItems: 'center', gap: 6 }}>
              <View>
                {x.faces ? <GroupFace faces={x.faces} size={50} /> : <Avatar name={x.name} uri={x.person?.avatar || undefined} size={50} />}
                {sent.includes(x.key) ? <Animated.View entering={ZoomIn.springify().damping(12)} style={{ position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.brand, borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><Icon name="checkmark" size={11} color={colors.brandText} /></Animated.View> : null}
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
