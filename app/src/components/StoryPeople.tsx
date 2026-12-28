// Who your stories are hidden from, and your close friends: search, tick, and it's kept when you're done. The ✕ leaves the list as it was.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import type { WordKey } from '../lib/i18n';
import { goBack } from '../lib/goBack';
import { useSettings } from '../lib/settings';
import { Avatar, GlassIcon, Icon, Press, T } from './ui';
import { MainButton, PageHead, SearchBox } from './kit';
import { toast } from './WaveSheets';

type Person = { id: number; name: string; username: string; avatar: string };
type Kind = 'hidden' | 'close';
const HIDDEN = '/api/app/w/stories/hidden'; const CLOSE = '/api/app/w/close-friends';
/** How many people, as it's said. */
export const peopleWords = (t: (k: WordKey, v?: Record<string, string | number>) => string, n: number) => (n === 0 ? t('noOne') : n === 1 ? t('onePerson') : n === 2 ? t('justTwo') : n > 10 ? t('manyPeople', { n }) : t('peopleN', { n }));
/** Changes on their way: the numbers on the page before are asked for after them. */
let going: Promise<unknown> = Promise.resolve();
/** How many are on each list. */
export function useStoryLists(on: boolean) {
  const { token } = useAccount();
  const [n, setN] = useState(() => ({ hidden: peek<any>(HIDDEN, token)?.people?.length as number | undefined, close: peek<any>(CLOSE, token)?.friends?.length as number | undefined }));
  const read = () => { if (!on || !token) return; going.then(() => {
    api<any>(HIDDEN, { token }).then((r) => setN((x) => ({ ...x, hidden: r.people.length }))).catch(() => {});
    api<any>(CLOSE, { token }).then((r) => setN((x) => ({ ...x, close: r.friends.length }))).catch(() => {});
  }); };
  return [n, read] as const;
}

export function StoryPeople({ kind }: { kind: Kind }) {
  const { colors, rtl, t } = useSettings(); const { token, listener } = useAccount(); const insets = useSafeAreaInsets();
  const me = Number(listener?.id) || 0; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const [had, setHad] = useState<Person[] | null>(null); const [others, setOthers] = useState<Person[]>([]);
  // The ones on the list as the page opened stay at the top, ticked or not; so nothing moves under your finger.
  const [top, setTop] = useState<Person[]>([]); const [picked, setPicked] = useState<Set<number>>(new Set());
  const [word, setWord] = useState(''); const [found, setFound] = useState<Person[] | null>(null); const asked = useRef('');
  const [failed, setFailed] = useState(0);
  useEffect(() => {
    let on = true;
    const take = (list: Person[], rest: Person[]) => { if (!on) return; setHad(list); setTop(list); setPicked(new Set(list.map((p) => p.id))); setOthers(rest); };
    const again = () => { if (on) setTimeout(() => { if (on) setFailed((n) => n + 1); }, 4000); };
    going.then(() => (kind === 'close' ? api<any>(CLOSE, { token }).then((r) => take(r.friends || [], r.suggested || []))
      : Promise.all([api<any>(HIDDEN, { token }), api<any>(`/api/app/people/${me}/followers`, { token }).catch(() => ({ people: [] }))]).then(([h, f]) => take(h.people || [], (f.people || []).slice(0, 100))))).catch(again);
    return () => { on = false; };
  }, [failed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kept once, when you're done or when the page is swiped away; not after the ✕.
  const over = useRef(false); const now = useRef({ had, picked }); now.current = { had, picked };
  const keep = () => {
    if (over.current) return; over.current = true;
    const { had: was, picked: is } = now.current; if (!was) return;
    const add = [...is].filter((id) => !was.some((p) => p.id === id)); const remove = was.filter((p) => !is.has(p.id)).map((p) => p.id);
    if (!add.length && !remove.length) return;
    going = api('/api/app/w/stories/people', { method: 'POST', body: { list: kind, add, remove }, token }).catch((e: any) => { toast(e?.message || t('somethingWrong')); });
  };
  useEffect(() => () => keep(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const done = () => { keep(); goBack(); };
  const drop = () => { over.current = true; goBack(); };

  const flip = (p: Person) => {
    const on = !picked.has(p.id);
    setPicked((x) => { const y = new Set(x); if (on) y.add(p.id); else y.delete(p.id); return y; });
    // Found by searching: with the picked ones once the search is over.
    if (on && word && !top.some((x) => x.id === p.id)) setTop((x) => [p, ...x]);
  };
  const search = (q: string) => {
    setWord(q); const term = q.trim().replace(/^@/, ''); asked.current = term;
    if (!term) { setFound(null); return; }
    api<any>('/api/app/w/search?q=' + encodeURIComponent('@' + term), { token }).then((r) => { if (asked.current === term) setFound((r.people || []).filter((p: Person) => p.id !== me).slice(0, 30)); }).catch(() => { if (asked.current === term) setFound([]); });
  };
  const rest = others.filter((p) => p.id !== me && !top.some((x) => x.id === p.id));
  const row = (p: Person) => {
    const on = picked.has(p.id);
    return (
      <Press key={p.id} onPress={() => flip(p)} scaleTo={0.985} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={p.name} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 13, paddingHorizontal: 18, minHeight: 70 }}>
        <Avatar name={p.name} uri={p.avatar || undefined} size={52} />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}><T weight="semi" size={16} numberOfLines={1} style={side}>{p.username || p.name}</T>{p.username ? <T muted size={14.5} numberOfLines={1} style={side}>{p.name}</T> : null}</View>
        <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: colors.faint, backgroundColor: on ? colors.solid : 'transparent' }}>{on ? <Icon name="w-check-b" size={16} color={colors.solidText} /> : null}</View>
      </Press>
    );
  };
  const close = kind === 'close';
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={t(close ? 'closeFriends' : 'hideStoryFrom')} close onBack={drop} end={close ? undefined : <GlassIcon icon="w-check-b" onPress={done} label={t('done')} />} />
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <T muted size={14} style={{ textAlign: 'center', paddingHorizontal: 34, paddingTop: 12, paddingBottom: 6 }}>{t(close ? 'closeFriendsQuiet' : 'hideStoryWhole')}</T>
        <SearchBox value={word} onChange={search} placeholder={t('search')} style={{ marginHorizontal: 16, marginTop: 8, marginBottom: 8 }} />
        {!had ? <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} /> : word.trim() ? (found ? found.length ? found.map(row) : <T muted style={{ textAlign: 'center', marginTop: 40 }}>{t('noOneYet')}</T> : null) : (
          <>
            {close ? (
              <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, height: 46 }}>
                <T weight="bold" size={16.5}>{peopleWords(t, picked.size)}</T>
                {picked.size ? <Press onPress={() => setPicked(new Set())} hitSlop={10}><T weight="semi" muted size={15.5}>{t('clearAll')}</T></Press> : null}
              </View>
            ) : null}
            {top.map(row)}
            {close && rest.length ? <T weight="bold" size={16.5} style={{ paddingHorizontal: 18, paddingTop: 16, paddingBottom: 6, ...side }}>{t('suggestedWord')}</T> : null}
            {rest.map(row)}
          </>
        )}
      </ScrollView>
      {close ? <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 14) }}><MainButton label={t('done')} onPress={done} disabled={!had} /></View> : null}
    </View>
  );
}
