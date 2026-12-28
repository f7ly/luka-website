// Sending something inside the app in one tap: your chats and groups, the newest first, then the
// people you follow. Used when sharing a wave and when sharing a song.
import { PersonDot } from './FaceFrame';
import { useEffect, useMemo, useState } from 'react';
import { says } from '../lib/searchIndex';
import { Platform, TextInput, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { groupTitle, loadGroups, useGroups } from '../lib/groups';
import { arrive } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { loadInbox, useInbox, type Person } from '../lib/social';
import { Streak } from './Streak';
import { GroupFace } from './GroupFace';
import { Avatar, Icon, Press, T } from './ui';
import { RowScroll, toast } from './WaveSheets';

type To = { key: string; name: string; at: string; path: string; person?: Person; streak?: any; faces?: { name: string; avatar: string }[] };

/** Your chats and groups, the newest first, then the people you follow. */
function useTo(most: number, all: number) {
  const account = useAccount();
  const chats = useInbox(); const groups = useGroups();
  // Everyone at once: whom you follow as last known, and what's new after that.
  const theirs = `/api/app/people/${account.listener?.id}/following`;
  const [following, setFollowing] = useState<Person[]>(() => (account.token && peek<{ people: Person[] }>(theirs, account.token)?.people) || []);
  useEffect(() => {
    if (!account.token || !account.listener) return;
    if (!chats) loadInbox();
    loadGroups(account.token);
    api<{ people: Person[] }>(theirs, { token: account.token }).then((r) => setFollowing(r.people || [])).catch(() => {});
  }, [account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo((): To[] => {
    const talked: To[] = [
      ...(chats || []).map((x) => ({ key: 'p' + x.person.id, name: x.person.name, at: x.at, path: `/api/app/s/messages/${x.person.id}`, person: x.person as Person, streak: x.streak })),
      ...(groups || []).map((g) => ({ key: 'g' + g.id, name: groupTitle(g), at: g.at, path: `/api/app/s/groups/${g.id}`, faces: g.faces })),
    ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, most);
    const have = new Set(talked.map((x) => x.key));
    return [...talked, ...following.filter((p) => !have.has('p' + p.id)).map((p) => ({ key: 'p' + p.id, name: p.name, at: '', path: `/api/app/s/messages/${p.id}`, person: p }))].slice(0, all);
  }, [chats, groups, following]);
  return list;
}

export function SendRow({ what, onSent }: { what: { body?: string; track_id?: number }; onSent?: () => void }) {
  const account = useAccount();
  const { t, colors, rtl } = useSettings();
  const list = useTo(18, 26);
  const [sent, setSent] = useState<string[]>([]);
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
                {x.faces ? null : <PersonDot id={x.person?.id} size={50} />}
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

/** The same people to pick from, as many as you like, with something to say; one button sends it to all of them. */
export function SendPick({ body, onSent, onDone }: { body: string; onSent?: () => void; onDone: () => void }) {
  const { token } = useAccount(); const { t, colors, rtl, font } = useSettings();
  const list = useTo(60, 200); const [picked, setPicked] = useState<string[]>([]); const [words, setWords] = useState(''); const [busy, setBusy] = useState(false);
  const [q, setQ] = useState<string | null>(null); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const shown = (q?.trim() ? list.filter((x) => says(x.name + ' ' + (x.person?.username || ''), q)) : list).slice(0, 80);
  if (!token || !list.length) return null;
  const send = async () => {
    if (busy || !picked.length) return;
    setBusy(true); const said = words.trim(); const failed: string[] = []; let why = '';
    await Promise.all(list.filter((x) => picked.includes(x.key)).map(async (x) => {
      try { await api(x.path, { method: 'POST', body: { body }, token }); if (said) await api(x.path, { method: 'POST', body: { body: said }, token }).catch((e: any) => { why = e?.message || t('somethingWrong'); }); }
      catch (e: any) { failed.push(x.key); why = e?.message || t('somethingWrong'); }
    }));
    loadInbox(); loadGroups(token); setBusy(false); setPicked(failed);
    if (failed.length < picked.length) onSent?.();
    if (why) { toast(why); return; }
    toast(t('sentWord')); setTimeout(onDone, 500);
  };
  return (
    <View>
      {q === null ? null : (
        <View style={{ height: 44, marginHorizontal: 14, marginBottom: 14, borderRadius: 22, paddingHorizontal: 15, flexDirection: dir, alignItems: 'center', gap: 9, backgroundColor: colors.inSheet }}>
          <Icon name="w-search" size={19} color={colors.muted} />
          <TextInput autoFocus value={q} onChangeText={setQ} placeholder={t('searchPeople2')} placeholderTextColor={colors.muted} style={{ flex: 1, minWidth: 0, color: colors.text, ...font.medium, fontSize: 15.5, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
          <Press onPress={() => setQ(null)} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="w-close" size={19} color={colors.muted} /></Press>
        </View>
      )}
      <RowScroll keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 10, paddingTop: 5, gap: 2, flexDirection: dir }}>
        {q === null && list.length > 12 ? <Press onPress={() => setQ('')} scaleTo={0.92} accessibilityLabel={t('searchPeople2')} style={{ width: 70, alignItems: 'center' }}><View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: colors.inSheet, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-search" size={24} /></View><T weight="medium" size={12.5} numberOfLines={1} style={{ marginTop: 9 }}>{t('search')}</T></Press> : null}
        {shown.map((x) => { const on = picked.includes(x.key); return (
          <Press key={x.key} haptic onPress={() => setPicked((l) => (on ? l.filter((k) => k !== x.key) : [...l, x.key]))} scaleTo={0.92} accessibilityLabel={x.name} accessibilityState={{ selected: on }} style={{ width: 70, alignItems: 'center' }}>
            <View>
              {on ? <View pointerEvents="none" style={{ position: 'absolute', top: -5, left: -5, right: -5, bottom: -5, borderRadius: 40, borderWidth: 2.5, borderColor: colors.solid }} /> : null}
              {x.faces ? <GroupFace faces={x.faces} size={58} /> : <Avatar name={x.name} uri={x.person?.avatar || undefined} size={58} />}
              {on ? <Animated.View entering={ZoomIn.duration(140)} style={{ position: 'absolute', right: -7, bottom: -7, width: 28, height: 28, borderRadius: 14, borderWidth: 3, borderColor: '#121317', backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-check-b" size={15} color={colors.solidText} /></Animated.View>
                : null}
              {x.faces ? null : <PersonDot id={x.person?.id} size={58} back={colors.sheet} />}
            </View>
            <T weight={on ? 'bold' : 'medium'} size={12.5} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ textAlign: 'center', marginTop: 9, maxWidth: 66 }}>{x.name}</T>
            <Streak s={x.streak} name={x.name} size={12.5} still />
          </Press>
        ); })}
      </RowScroll>
      <View style={{ marginTop: 16, marginHorizontal: 14, height: 54, borderRadius: 27, backgroundColor: colors.inSheet, flexDirection: dir, alignItems: 'center', gap: 8, paddingHorizontal: 6 }}>
        <TextInput value={words} onChangeText={setWords} maxLength={500} placeholder={t('saySomething')} placeholderTextColor={colors.muted} returnKeyType="send" onSubmitEditing={send} style={{ flex: 1, minWidth: 0, height: 54, paddingHorizontal: 12, color: colors.text, ...font.regular, fontSize: 16, writingDirection: 'auto', textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
        {picked.length ? <Press haptic onPress={send} disabled={busy} scaleTo={0.95} accessibilityLabel={t('sendToN', { n: picked.length })} style={{ height: 42, borderRadius: 21, paddingHorizontal: 20, backgroundColor: colors.solid, opacity: busy ? 0.6 : 1, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={15.5} style={{ color: colors.solidText }}>{t('sendToN', { n: picked.length })}</T></Press> : null}
      </View>
    </View>
  );
}
