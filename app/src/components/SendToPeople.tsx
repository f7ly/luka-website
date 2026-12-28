// Picking people to send something to, like Instagram's share list: a search, then your chats first
// and the people you follow, each with a circle to tick. The list is kept on the phone, so it shows at
// once the next time (and with no connection), and fills in from the server behind.
import { useEffect, useMemo, useState } from 'react';
import { says } from '../lib/searchIndex';
import { TextInput, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { localPeople, rememberPeople } from '../lib/localData';
import { useSettings } from '../lib/settings';
import { inboxNow, loadInbox, type Person } from '../lib/social';
import { PersonDot } from './FaceFrame';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export function SendToPeople({ chosen, onToggle, dark, limit = 40, action }: { chosen: number[]; onToggle: (p: Person) => void; /** On a story (white on black). */ dark?: boolean; limit?: number; /** A button of its own on each row (like Instagram's Send / Undo / Sent) instead of the circle. */ action?: (p: Person) => React.ReactNode }) {
  const account = useAccount();
  const { t, rtl, colors, font } = useSettings();
  const ink = dark ? '#fff' : colors.text;
  const faint = dark ? 'rgba(255,255,255,0.55)' : colors.muted;
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [q, setQ] = useState('');
  const [base, setBase] = useState<Person[]>(() => localPeople());
  const [found, setFound] = useState<Person[] | null>(null);

  // Chats first (newest), then who you follow; whatever the phone already knows shows straight away.
  useEffect(() => {
    if (!account.token || !account.listener) return;
    const merge = (more: Person[]) => setBase((now) => {
      const have = new Set(now.map((x) => x.id));
      const next = [...now, ...more.filter((x) => x && x.id && x.id !== account.listener?.id && !have.has(x.id))];
      rememberPeople(next);
      return next;
    });
    const chats = () => (inboxNow() || []).map((x) => x.person as Person);
    setBase((now) => { const c = chats(); const ids = new Set(c.map((x) => x.id)); return [...c, ...now.filter((x) => !ids.has(x.id))]; });
    if (!inboxNow()) loadInbox().then(() => merge(chats())).catch(() => {});
    api<{ people: Person[] }>(`/api/app/people/${account.listener.id}/following`, { token: account.token }).then((r) => merge(r.people || [])).catch(() => {});
  }, [account.token]); // eslint-disable-line react-hooks/exhaustive-deps

  // Searching: names on the phone at once, then anyone by name from the server.
  useEffect(() => {
    const term = q.trim().replace(/^@/, '');
    if (!term) { setFound(null); return; }
    const id = setTimeout(() => {
      api<{ people: Person[] }>('/api/app/w/search?q=' + encodeURIComponent('@' + term), { token: account.token })
        .then((r) => setFound((r.people || []).filter((p) => p.id !== account.listener?.id).slice(0, limit))).catch(() => {});
    }, 220);
    return () => clearTimeout(id);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const term = q.trim().replace(/^@/, '').toLowerCase();
  const near = useMemo(() => (term ? base.filter((p) => says(p.name + ' ' + p.username, term)) : base), [term, base]);
  const list = useMemo(() => {
    const seen = new Set<number>();
    return [...near, ...(found || [])].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true))).slice(0, limit);
  }, [near, found, limit]);

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 8, height: 38, marginHorizontal: 16, paddingHorizontal: 12, borderRadius: 10, backgroundColor: dark ? 'rgba(255,255,255,0.12)' : colors.raised }}>
        <Icon name="search" size={16} color={faint} />
        <TextInput value={q} onChangeText={setQ} placeholder={t('searchPeople')} placeholderTextColor={faint} autoCorrect={false} autoCapitalize="none"
          style={{ flex: 1, color: ink, ...font.regular, fontSize: 15, textAlign: rtl ? 'right' : 'left' }} />
      </View>
      {list.map((p) => {
        const on = chosen.includes(p.id);
        return (
          <Press key={p.id} onPress={() => onToggle(p)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }} accessibilityLabel={p.name}>
            <View><Avatar name={p.name} uri={p.avatar || undefined} size={44} /><PersonDot id={p.id} size={44} /></View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
                <T weight="bold" size={15} numberOfLines={1} style={{ color: ink, flexShrink: 1 }}>{p.name}</T>
                {p.verified ? <VerifiedBadge of={p} tone={p.verified} size={12} owner={p.owner} /> : null}
              </View>
              {p.username ? <T size={13} numberOfLines={1} style={{ color: faint }}>@{p.username}</T> : null}
            </View>
            {action ? action(p) : (
              <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: on ? 0 : 1.5, borderColor: faint, backgroundColor: on ? ink : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                {on ? <Icon name="checkmark" size={16} color={dark ? '#000' : colors.bg} /> : null}
              </View>
            )}
          </Press>
        );
      })}
    </View>
  );
}
